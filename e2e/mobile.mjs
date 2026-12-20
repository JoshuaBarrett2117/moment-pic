// 手机端与查看器回归：卡片密度、触控热区、详情 3 列 / 等高拼图、查看器跟手滑动 / 双击放大 / 下滑关闭 / 结束弹窗 / 加载失败降级。
// node e2e/mobile.mjs   环境变量：BASE、E2E_ALBUM（大图集 id）、E2E_OUT（截图目录）
import { BASE, MOBILE, api, createReport, launch, newContext, shot, trackErrors } from "./lib.mjs";

const report = createReport("mobile");
const browser = await launch();
const step = async (name, fn) => {
  try {
    await fn();
  } catch (error) {
    report.check(name, false, String(error?.message ?? error).split("\n")[0]);
  }
};

/** CDP 触摸：从 (x0,y0) 拖到 (x1,y1)，可选在松手前回调（检查跟手位移） */
const touchDrag = async (page, from, to, { steps = 8, beforeRelease } = {}) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from[0], y: from[1] }] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from[0] + ((to[0] - from[0]) * i) / steps, y: from[1] + ((to[1] - from[1]) * i) / steps }] });
    await page.waitForTimeout(16);
  }
  if (beforeRelease) await beforeRelease();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
};
const tapAt = async (page, x, y) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
};
const counter = (page) => page.evaluate(() => Number((document.querySelector(".viewer-counter")?.textContent ?? "").split("/")[0].trim()));
const tilesPerRow = (page) => page.evaluate(() => {
  const tops = [...document.querySelectorAll('button[aria-label^="查看 "]')].map((el) => Math.round(el.getBoundingClientRect().top));
  return tops.filter((top) => top === tops[0]).length;
});
const closeViewerIfOpen = async (page) => {
  if (await page.$(".viewer-gallery")) {
    await page.locator(".viewer-close").click({ force: true });
    await page.waitForSelector(".viewer-gallery", { state: "detached", timeout: 5000 });
  }
};
const openAlbum = async (page, albumId) => {
  await page.goto(`${BASE}/?view=albums&screen=album&albumId=${albumId}`);
  await page.waitForSelector('button[aria-label^="查看 "]', { timeout: 15000 });
  await page.waitForTimeout(800);
  await closeViewerIfOpen(page); // 有阅读进度时会自动续读
};

const ctx = await newContext(browser, { ...MOBILE, signedIn: true, detailLayout: "grid" });
const page = await ctx.newPage();
const errors = trackErrors(page);
let bigId = process.env.E2E_ALBUM ?? "";
let small = null;

await step("相册列表密度与触控热区", async () => {
  await page.goto(`${BASE}/?view=albums`);
  await page.waitForSelector(".mp-cover-card", { timeout: 15000 });
  await page.waitForTimeout(800);
  const list = await api(page, "/albums?pageSize=50&sortBy=name&sortOrder=asc");
  bigId ||= list.body.data.items.reduce((a, b) => (b.assetCount > a.assetCount ? b : a)).id;
  // 结束弹窗要有「下一个图集」：排除界面默认排序下的最后一个图集（默认排序与 name 排序不一定一致）
  const ordered = (await api(page, "/albums?pageSize=50")).body.data.items;
  const lastId = ordered.at(-1)?.id;
  small = list.body.data.items.filter((item) => item.id !== bigId && item.id !== lastId).sort((a, b) => a.assetCount - b.assetCount)[0];
  const layout = await page.evaluate(() => {
    const cards = [...document.querySelectorAll(".mp-cover-card")].map((el) => el.getBoundingClientRect());
    const firstTop = Math.round(cards[0]?.top ?? 0);
    const controls = [...document.querySelectorAll("main button, main input, main select")].filter((el) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return r.width > 0 && r.top < innerHeight && r.bottom > 0 && style.visibility !== "hidden" && style.opacity !== "0" && style.pointerEvents !== "none";
    });
    const small = controls.filter((el) => {
      // 输入框的点击区域是外层 label（点 label 即聚焦）
      const r = (el.tagName === "INPUT" ? el.closest("label") ?? el : el).getBoundingClientRect();
      const before = getComputedStyle(el, "::before");
      const hit = before.content !== "none" && before.position === "absolute" ? Math.max(parseFloat(before.width), parseFloat(before.height)) : 0;
      return Math.max(r.width, hit) < 44 || Math.max(r.height, hit) < 44;
    }).map((el) => el.getAttribute("aria-label") || el.tagName);
    return { perRow: cards.filter((r) => Math.round(r.top) === firstTop).length, small };
  });
  report.check("手机相册列表一行 3 张", layout.perRow === 3, `perRow=${layout.perRow}`);
  report.check("手机列表可见控件触控热区 ≥44px", layout.small.length === 0, layout.small.join(","));
  const overlays = await page.locator('.mp-cover-card button[aria-label="分享图集"]').count();
  report.check("触屏卡片封面上不常驻分享 / 收藏按钮", overlays === 0, `overlay buttons=${overlays}`);
  await page.locator('button[aria-label$="的更多操作"]').first().click();
  report.check("卡片「⋯」打开操作菜单", (await page.locator('[role="menu"] [role="menuitem"]').count()) >= 2);
  await page.keyboard.press("Escape");
  await shot(page, "20-mobile-albums");
});

await step("详情页 3 列网格", async () => {
  await openAlbum(page, bigId);
  report.check("手机详情网格一行 3 张", (await tilesPerRow(page)) === 3, `perRow=${await tilesPerRow(page)}`);
});

await step("查看器：跟手滑动 / 双击放大 / 下滑关闭", async () => {
  await page.locator('button[aria-label^="查看 "]').nth(1).click();
  await page.waitForSelector(".viewer-gallery");
  await page.waitForTimeout(1200);
  const before = await counter(page);
  let midTransform = "";
  await touchDrag(page, [260, 520], [100, 525], { beforeRelease: async () => {
    midTransform = await page.evaluate(() => document.querySelector(".viewer-track")?.style.transform ?? "");
  } });
  await page.waitForTimeout(600);
  report.check("滑动时图片跟手移动", /translate3d\(-\d/.test(midTransform), midTransform);
  report.check("左滑切到下一张", (await counter(page)) === before + 1, `${before} → ${await counter(page)}`);
  // 双击放大
  await tapAt(page, 200, 420);
  await page.waitForTimeout(80);
  await tapAt(page, 200, 420);
  await page.waitForTimeout(400);
  const zoomed = await page.evaluate(() => document.querySelector(".viewer-image:not(.viewer-image-placeholder)")?.style.transform ?? "");
  report.check("双击放大到 2.5×", /scale\(2\.5\)/.test(zoomed), zoomed);
  await tapAt(page, 200, 420);
  await page.waitForTimeout(80);
  await tapAt(page, 200, 420);
  await page.waitForTimeout(400);
  // 下滑关闭
  await touchDrag(page, [200, 300], [205, 520], { steps: 10 });
  await page.waitForTimeout(600);
  report.check("下滑关闭查看器", (await page.$(".viewer-gallery")) === null);
});

await step("结束弹窗（手机滑动到达）", async () => {
  if (!small) throw new Error("没有第二个图集");
  await openAlbum(page, small.id);
  const tiles = page.locator('button[aria-label^="查看 "]');
  await tiles.nth((await tiles.count()) - 1).click();
  await page.waitForSelector(".viewer-gallery");
  await page.waitForTimeout(1000);
  await touchDrag(page, [260, 520], [40, 525]);
  await page.waitForSelector('[role="dialog"][aria-labelledby="viewer-end-title"]', { timeout: 8000 });
  const text = await page.locator('[role="dialog"][aria-labelledby="viewer-end-title"]').innerText();
  report.check("结束弹窗显示下一个图集名字与张数", /下一个图集/.test(text) && /\d+ 张/.test(text), text.replace(/\s+/g, " ").slice(0, 60));
  await shot(page, "21-mobile-end-dialog");
  await page.getByRole("button", { name: "取消" }).click();
  await closeViewerIfOpen(page);
});

await step("查看器加载失败：原图降级到预览，仍失败显示重试", async () => {
  await openAlbum(page, bigId);
  await page.route(/\/api\/v1\/assets\/[^/]+\/original/, (route) => route.fulfill({ status: 500, body: "x" }));
  await page.locator('button[aria-label^="查看 "]').nth(5).click();
  await page.waitForSelector(".viewer-gallery");
  await page.waitForTimeout(1500);
  const state1 = await page.evaluate(() => ({ notice: document.querySelector(".viewer-fallback-notice")?.textContent ?? "", src: document.querySelector(".viewer-image:not(.viewer-image-placeholder)")?.getAttribute("src") ?? "" }));
  const qualityLabel = await page.evaluate(() => document.querySelector(".viewer-counter")?.textContent ?? "");
  report.check("原图失败自动改用预览", /preview/.test(state1.src) || !/原图/.test(qualityLabel), JSON.stringify(state1));
  await page.route(/\/api\/v1\/assets\/[^/]+\/preview/, (route) => route.fulfill({ status: 500, body: "x" }));
  await touchDrag(page, [260, 520], [60, 525]);
  await page.waitForTimeout(1800);
  const hasError = await page.locator(".viewer-error").count();
  report.check("原图和预览都失败时显示错误态与重试", hasError === 1 && (await page.getByRole("button", { name: "重试" }).count()) === 1);
  await shot(page, "22-mobile-viewer-error");
  await page.unroute(/\/api\/v1\/assets\/[^/]+\/preview/);
  await page.unroute(/\/api\/v1\/assets\/[^/]+\/original/);
  await page.getByRole("button", { name: "重试" }).click();
  await page.waitForFunction(() => document.querySelector(".viewer-image-container")?.getAttribute("data-viewer-state") === "ready", null, { timeout: 10000 });
  report.check("重试后恢复显示", true);
});

report.check("页面无未捕获异常", !errors.some((e) => e.startsWith("pageerror")), errors.slice(0, 3).join(" | "));
await browser.close();
report.finish();
