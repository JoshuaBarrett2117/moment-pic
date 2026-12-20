// 浏览器冒烟回归：登录、图集列表、详情网格 CLS、查看器开关、部署后 chunk 404 自动恢复、分享页（锁屏 → 密码 → 网格 → 查看器）。
// node e2e/smoke.mjs   环境变量：BASE、E2E_ALBUM（详情用的图集 id，缺省取列表第一个）、E2E_SHARE_TOKEN / E2E_SHARE_PASSWORD（缺省跳过分享页）、E2E_OUT（截图目录）
import { BASE, MOBILE, PASS, USER, api, createReport, launch, newContext, observeLayoutShift, readCls, shot, trackErrors } from "./lib.mjs";

const report = createReport("smoke");
const browser = await launch();
const step = async (name, fn) => {
  try {
    await fn();
  } catch (error) {
    report.check(name, false, String(error?.message ?? error).split("\n")[0]);
  }
};

let albumId = process.env.E2E_ALBUM ?? "";

// 1. 真实界面登录（只登录这一次：服务端登录有限流）
const ctx = await newContext(browser, { detailLayout: "grid" });
await observeLayoutShift(ctx);
const page = await ctx.newPage();
const errors = trackErrors(page);
await step("登录", async () => {
  await page.goto(BASE + "/");
  await page.waitForSelector("input[type=password]", { timeout: 20000 });
  const inputs = await page.$$("input");
  await inputs[0].fill(USER);
  await inputs[1].fill(PASS);
  await page.keyboard.press("Enter");
  await page.waitForSelector(".mp-cover-card", { timeout: 20000 });
  const half = await page.evaluate(() => document.body.innerText.includes("账号密码登录"));
  report.check("登录后进入图库（不卡在登录页）", !half);
  await shot(page, "01-home");
});

await step("图集列表", async () => {
  await page.goto(BASE + "/?view=albums");
  await page.waitForSelector(".mp-cover-card", { timeout: 15000 });
  const list = await api(page, "/albums?pageSize=5");
  report.check("图集列表 API 200", list.status === 200, `status=${list.status}`);
  albumId ||= list.body?.data?.items?.find((item) => item.assetCount > 0)?.id ?? "";
  report.check("至少有一个图集", Boolean(albumId));
  await shot(page, "02-albums");
});

await step("详情网格 CLS", async () => {
  const p = await ctx.newPage();
  await p.goto(`${BASE}/?view=albums&screen=album&albumId=${albumId}`);
  await p.waitForSelector('button[aria-label^="查看 "]', { timeout: 15000 });
  await p.waitForTimeout(2500);
  const { cls } = await readCls(p);
  report.check("详情网格冷加载 CLS < 0.1", cls < 0.1, `cls=${cls}`);
  const dom = await p.locator('button[aria-label^="查看 "]').count();
  report.check("虚拟网格只渲染有限格子", dom > 0 && dom <= 400, `tiles=${dom}`);
  await shot(p, "03-detail-grid");
  // 查看器：打开、显示图片、Esc 关闭
  await p.locator('button[aria-label^="查看 "]').first().click();
  await p.waitForSelector(".viewer-gallery", { timeout: 10000 });
  await p.waitForFunction(() => [...document.querySelectorAll(".viewer-gallery img")].some((img) => img.complete && img.naturalWidth > 1), null, { timeout: 15000 });
  report.check("查看器打开并显示图片", true);
  await shot(p, "04-viewer");
  await p.keyboard.press("Escape");
  await p.waitForTimeout(800);
  report.check("Esc 关闭查看器", (await p.$(".viewer-gallery")) === null);
  await p.close();
});

// 2. 部署后旧 chunk 404：只 404 一次 → 自动刷新恢复；一直 404 → 刷新一次后显示兜底页（不白屏、不死循环）
for (const mode of ["once", "always"]) {
  await step(`chunk 404（${mode}）`, async () => {
    const p = await ctx.newPage();
    await p.goto(BASE + "/?view=albums");
    await p.waitForSelector(".mp-cover-card", { timeout: 15000 });
    let blocked = 0;
    await p.route(/SettingsScreen-[\w-]+\.js$/, async (route) => {
      if (mode === "always" || blocked === 0) {
        blocked += 1;
        return route.fulfill({ status: 404, body: "not found" });
      }
      return route.continue();
    });
    await p.evaluate(() => { window.__alive = 1; });
    await p.getByRole("button", { name: "设置" }).first().click();
    await p.waitForTimeout(4000);
    const state = await p.evaluate(() => ({
      root: document.getElementById("root")?.childElementCount ?? 0,
      fallback: document.querySelector("[data-app-error]") !== null,
      settings: /图库与浏览|外观/.test(document.body.innerText)
    }));
    if (mode === "once") report.check("chunk 404 一次：自动刷新后进入设置", blocked >= 1 && state.settings, JSON.stringify({ blocked, ...state }));
    else report.check("chunk 404 持续：显示兜底页而非白屏", state.root > 0 && (state.fallback || state.settings) && blocked <= 3, JSON.stringify({ blocked, ...state }));
    await p.close();
  });
}
report.check("页面无未捕获异常", !errors.some((e) => e.startsWith("pageerror")), errors.slice(0, 3).join(" | "));
await ctx.close();

// 3. 分享页（访客，无登录态）：桌面 + 手机
const shareToken = process.env.E2E_SHARE_TOKEN;
const sharePassword = process.env.E2E_SHARE_PASSWORD;
if (shareToken && sharePassword) {
  for (const [label, options] of [["desktop", {}], ["mobile", MOBILE]]) {
    await step(`分享页（${label}）`, async () => {
      const c = await newContext(browser, options);
      const p = await c.newPage();
      const shareErrors = trackErrors(p);
      await p.goto(`${BASE}/share/${shareToken}`);
      const input = p.locator("#share-password");
      await input.waitFor({ timeout: 15000 });
      report.check(`分享锁屏：密码框有标签（${label}）`, (await p.locator('label[for="share-password"]').count()) === 1);
      report.check(`分享锁屏：自动聚焦（${label}）`, await input.evaluate((el) => el === document.activeElement));
      await shot(p, `10-share-locked-${label}`);
      await input.fill("wrong-password-x");
      await p.keyboard.press("Enter");
      await p.locator("#share-password-error").waitFor({ timeout: 10000 });
      report.check(`分享锁屏：密码错误提示（${label}）`, /密码不正确/.test(await p.locator("#share-password-error").innerText()));
      await input.fill(sharePassword);
      await p.keyboard.press("Enter");
      await p.waitForSelector('button[aria-label^="查看 "]', { timeout: 15000 });
      const header = await p.locator("header").innerText();
      report.check(`分享页标题区：张数 + 有效期（${label}）`, /\d+ 张照片/.test(header) && /(到期|还剩|小时)/.test(header), header.replace(/\s+/g, " ").slice(0, 80));
      const columns = await p.evaluate(() => {
        const tops = [...document.querySelectorAll('button[aria-label^="查看 "]')].map((el) => Math.round(el.getBoundingClientRect().top));
        return tops.filter((top) => top === tops[0]).length;
      });
      report.check(`分享页每行多于 1 张（${label}）`, columns >= (label === "mobile" ? 3 : 4), `columns=${columns}`);
      await shot(p, `11-share-open-${label}`);
      // Cookie 保持：刷新后不必重新输入密码
      await p.reload();
      await p.waitForSelector('button[aria-label^="查看 "]', { timeout: 15000 });
      report.check(`分享页刷新后免密恢复（${label}）`, true);
      await p.getByRole("button", { name: "开始浏览" }).click();
      await p.waitForSelector(".viewer-gallery", { timeout: 10000 });
      report.check(`分享页「开始浏览」打开查看器（${label}）`, true);
      report.check(`分享页无未捕获异常（${label}）`, !shareErrors.some((e) => e.startsWith("pageerror")), shareErrors.slice(0, 3).join(" | "));
      await c.close();
    });
  }
  await step("失效分享", async () => {
    const c = await newContext(browser);
    const p = await c.newPage();
    await p.goto(`${BASE}/share/${"x".repeat(24)}`);
    const input = p.locator("#share-password");
    await input.waitFor({ timeout: 15000 });
    await input.fill("whatever");
    await p.keyboard.press("Enter");
    await p.getByText("分享链接已失效").waitFor({ timeout: 10000 });
    report.check("不存在 / 过期的分享显示失效页", true);
    await c.close();
  });
}

await browser.close();
report.finish();
