// 可访问性回归：图标按钮有名字、表单焦点可见、查看器 / 分享弹窗 / 手机「我的」是真正的模态（焦点陷阱、背景 inert、Esc、焦点归还）、
// 查看器快捷键、减少动态效果时不做无限动画。
// node e2e/a11y.mjs   环境变量：BASE、E2E_ALBUM（图集 id，缺省取最大的）、E2E_OUT（截图目录）
import { BASE, MOBILE, api, createReport, launch, newContext, shot, trackErrors } from "./lib.mjs";

const report = createReport("a11y");
const browser = await launch();
const step = async (name, fn) => {
  try {
    await fn();
  } catch (error) {
    report.check(name, false, String(error?.message ?? error).split("\n")[0]);
  }
};
const unnamedButtons = (page, scope = "body") => page.evaluate((sel) => [...document.querySelector(sel).querySelectorAll("button")].filter((el) => {
  const r = el.getBoundingClientRect();
  if (!r.width || getComputedStyle(el).visibility === "hidden" || el.closest("[inert]")) return false;
  return !(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.innerText.trim());
}).map((el) => el.outerHTML.slice(0, 80)), scope);
const activeInfo = (page) => page.evaluate(() => {
  const el = document.activeElement;
  return { label: el?.getAttribute("aria-label") ?? el?.textContent?.trim().slice(0, 20) ?? "", inDialog: Boolean(el?.closest('[role="dialog"][aria-modal="true"]')), tag: el?.tagName };
});
const closeViewerIfOpen = async (page) => {
  if (await page.$(".viewer-gallery")) {
    await page.locator(".viewer-close").click({ force: true });
    await page.waitForSelector(".viewer-gallery", { state: "detached", timeout: 5000 });
  }
};

const ctx = await newContext(browser, { signedIn: true, detailLayout: "grid" });
const page = await ctx.newPage();
const errors = trackErrors(page);
let albumId = process.env.E2E_ALBUM ?? "";

await step("相册列表：按钮名字与焦点样式", async () => {
  await page.goto(`${BASE}/?view=albums`);
  await page.waitForSelector(".mp-cover-card", { timeout: 15000 });
  await page.waitForTimeout(600);
  const list = await api(page, "/albums?pageSize=50");
  albumId ||= list.body.data.items.reduce((a, b) => (b.assetCount > a.assetCount ? b : a)).id;
  const unnamed = await unnamedButtons(page);
  report.check("相册列表的按钮都有可访问名称", unnamed.length === 0, unnamed.slice(0, 3).join(" | "));
  await page.locator('input[aria-label="搜索"]').focus();
  await page.waitForTimeout(400); // 边框 / 阴影有过渡
  const ring = await page.evaluate(() => getComputedStyle(document.activeElement.closest(".mp-field")).boxShadow);
  report.check("搜索框聚焦时有可见焦点环", /\dpx \dpx \dpx [1-9]/.test(ring ?? ""), ring);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await shot(page, "30-a11y-focus-toolbar");
});

await step("查看器：键盘打开、焦点陷阱、背景 inert、Esc 关闭、焦点归还", async () => {
  await page.goto(`${BASE}/?view=albums&screen=album&albumId=${albumId}`);
  await page.waitForSelector('button[aria-label^="查看 "]', { timeout: 15000 });
  await page.waitForTimeout(800);
  await closeViewerIfOpen(page);
  const tile = page.locator('button[aria-label^="查看 "]').nth(2);
  const tileLabel = await tile.getAttribute("aria-label");
  await tile.focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector(".viewer-gallery", { timeout: 10000 });
  await page.waitForTimeout(600);
  const dialog = await page.evaluate(() => {
    const el = document.querySelector(".viewer-gallery");
    return { role: el.getAttribute("role"), modal: el.getAttribute("aria-modal"), label: el.getAttribute("aria-label") ?? "" };
  });
  report.check("查看器 role=dialog + aria-modal", dialog.role === "dialog" && dialog.modal === "true", JSON.stringify(dialog));
  const first = await activeInfo(page);
  report.check("打开后焦点在查看器里", first.inDialog, JSON.stringify(first));
  const escaped = [];
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    const info = await activeInfo(page);
    if (!info.inDialog) escaped.push(info.label || info.tag);
  }
  report.check("连按 14 次 Tab 焦点不逃出查看器", escaped.length === 0, escaped.slice(0, 3).join(","));
  const inert = await page.evaluate(() => Boolean(document.querySelector("section.custom-scrollbar")?.closest("[inert]")));
  report.check("查看器打开时背景网格 inert", inert);
  const unnamed = await unnamedButtons(page, ".viewer-gallery");
  report.check("查看器按钮都有可访问名称", unnamed.length === 0, unnamed.slice(0, 3).join(" | "));
  // 快捷键
  const counter = () => page.evaluate(() => Number((document.querySelector(".viewer-counter")?.textContent ?? "").split("/")[0].trim()));
  await page.keyboard.press("Home");
  await page.waitForTimeout(300);
  const atFirst = await counter();
  await page.keyboard.press("End");
  await page.waitForTimeout(300);
  const atLast = await counter();
  report.check("Home / End 跳到第一张 / 最后一张（已加载范围）", atFirst === 1 && atLast > 1, `${atFirst} / ${atLast}`);
  await page.keyboard.press("+");
  await page.waitForTimeout(200);
  const zoomed = await page.evaluate(() => document.querySelector(".viewer-image:not(.viewer-image-placeholder)")?.style.transform ?? "");
  await page.keyboard.press("0");
  await page.waitForTimeout(200);
  const reset = await page.evaluate(() => document.querySelector(".viewer-image:not(.viewer-image-placeholder)")?.style.transform ?? "");
  report.check("+ 放大、0 还原", /scale\(1\.[1-9]/.test(zoomed) && /scale\(1\)/.test(reset), `${zoomed} → ${reset}`);
  await shot(page, "31-a11y-viewer-focus");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".viewer-gallery", { state: "detached", timeout: 5000 });
  const back = await activeInfo(page);
  report.check("关闭后焦点回到打开它的缩略图", back.label === tileLabel, `${back.label} vs ${tileLabel}`);
  const restored = await page.evaluate(() => document.querySelectorAll("[inert]").length);
  report.check("关闭后背景不再 inert", restored === 0, `inert=${restored}`);
});

await step("分享弹窗：模态、焦点陷阱、Esc、焦点归还", async () => {
  const shareButton = page.locator('header button[aria-label="分享图集"]');
  await shareButton.focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector('[role="dialog"][aria-labelledby="album-share-title"]', { timeout: 5000 });
  const first = await activeInfo(page);
  report.check("分享弹窗打开后焦点在弹窗里", first.inDialog, JSON.stringify(first));
  const escaped = [];
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Tab");
    const info = await activeInfo(page);
    if (!info.inDialog) escaped.push(info.label || info.tag);
  }
  report.check("分享弹窗 Tab 不逃出", escaped.length === 0, escaped.slice(0, 3).join(","));
  const ring = await page.evaluate(() => {
    const input = document.querySelector('[role="dialog"] input[type="text"]');
    input.focus();
    return new Promise((resolve) => setTimeout(() => resolve(getComputedStyle(input).boxShadow), 400));
  });
  report.check("分享弹窗输入框焦点环可见", /\dpx \dpx \dpx [1-9]/.test(ring ?? ""), ring);
  await shot(page, "32-a11y-share-dialog");
  await page.keyboard.press("Escape");
  await page.waitForSelector('[role="dialog"][aria-labelledby="album-share-title"]', { state: "detached", timeout: 5000 });
  const back = await activeInfo(page);
  report.check("Esc 关闭后焦点回到「分享」按钮", back.label === "分享图集", back.label);
});
report.check("页面无未捕获异常", !errors.some((e) => e.startsWith("pageerror")), errors.slice(0, 3).join(" | "));
await ctx.close();

await step("减少动态效果：空状态图标不无限摆动", async () => {
  const c = await newContext(browser, { signedIn: true, reducedMotion: "reduce" });
  const p = await c.newPage();
  await p.goto(`${BASE}/?view=favorites`);
  await p.waitForTimeout(1500);
  const sample = () => p.evaluate(() => {
    const el = document.querySelector(".col-span-full .absolute");
    return el ? getComputedStyle(el).transform : "missing";
  });
  const samples = [];
  for (let i = 0; i < 6; i++) {
    samples.push(await sample());
    await p.waitForTimeout(250);
  }
  if (samples[0] === "missing") report.check("减少动态效果：空状态图标静止（收藏不为空，跳过）", true, "skip");
  else report.check("减少动态效果：空状态图标静止", new Set(samples).size === 1, samples.join(" | ").slice(0, 160));
  await c.close();
});

await step("手机「我的」弹层：模态与 Esc", async () => {
  const c = await newContext(browser, { ...MOBILE, signedIn: true });
  const p = await c.newPage();
  await p.goto(`${BASE}/?view=albums`);
  await p.waitForSelector(".mp-cover-card", { timeout: 15000 });
  await p.getByRole("button", { name: "我的" }).click();
  await p.waitForSelector('[role="dialog"][aria-labelledby="me-sheet-title"]', { timeout: 5000 });
  const modal = await p.evaluate(() => document.querySelector('[role="dialog"][aria-labelledby="me-sheet-title"]').getAttribute("aria-modal"));
  const focus = await activeInfo(p);
  report.check("「我的」弹层 aria-modal 且焦点在弹层内", modal === "true" && focus.inDialog, JSON.stringify(focus));
  await p.keyboard.press("Escape");
  await p.waitForSelector('[role="dialog"][aria-labelledby="me-sheet-title"]', { state: "detached", timeout: 5000 });
  report.check("Esc 关闭「我的」弹层", true);
  await c.close();
});

await browser.close();
report.finish();
