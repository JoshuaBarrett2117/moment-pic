// 布局稳定性（CLS）：图集列表冷加载、图集详情（网格）冷加载、从列表点进详情。每项跑 RUNS 次取最大值。
// node e2e/cls.mjs [albumId] [--assert]   阈值 CLS_MAX（默认 0.1）
import { BASE, createReport, launch, newContext, observeLayoutShift, readCls, resetCls } from "./lib.mjs";

const args = process.argv.slice(2);
const albumId = args.find((a) => !a.startsWith("--"));
const assert = args.includes("--assert");
const RUNS = Number(process.env.RUNS ?? 3);
const LIMIT = Number(process.env.CLS_MAX ?? 0.1);
const report = createReport("cls");
const browser = await launch();
const devices = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
};
const coldNoCache = async (ctx, url) => {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await page.goto(BASE + url);
  await page.waitForSelector(".mp-cover-card", { timeout: 20000 });
  await page.waitForTimeout(2500);
  const result = await readCls(page);
  await page.close();
  return result;
};
const summary = {};
for (const [device, options] of Object.entries(devices)) {
  const add = (key, value, detail) => { (summary[`${device} ${key}`] ??= []).push(value); if (detail && value > 0.01) console.log(device, key, JSON.stringify(detail.slice(0, 3))); };
  for (let run = 0; run < RUNS; run++) {
    const ctx = await newContext(browser, { ...options, detailLayout: "grid", signedIn: true });
    await observeLayoutShift(ctx);
    const list = await coldNoCache(ctx, "/?view=albums");
    add("albums-cold", list.cls, list.shifts);
    {
      // 列表分步滚动：新行进入视口时卡片不应改变尺寸 / 推动其它行
      const page = await ctx.newPage();
      await page.goto(BASE + "/?view=albums");
      await page.waitForSelector(".mp-cover-card");
      await page.waitForTimeout(1500);
      await resetCls(page);
      await page.evaluate(async () => {
        const scroller = [...document.querySelectorAll("*")].find((node) => node.scrollHeight > node.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(node).overflowY));
        if (!scroller) return;
        for (let i = 0; i < 8; i++) { scroller.scrollTop += Math.round(scroller.clientHeight * 0.8); await new Promise((r) => setTimeout(r, 350)); }
      });
      await page.waitForTimeout(1000);
      const scrolled = await readCls(page);
      add("albums-scroll", scrolled.cls, scrolled.shifts);
      await page.close();
    }
    if (albumId) {
      const detail = await coldNoCache(ctx, `/?view=albums&screen=album&albumId=${albumId}`);
      add("detail-cold", detail.cls, detail.shifts);
      const page = await ctx.newPage();
      await page.goto(BASE + "/?view=albums");
      await page.waitForSelector(".mp-cover-card");
      await page.waitForTimeout(1500);
      // 列表滚动到底再回顶，触发虚拟网格换行与 content-visibility 区域重新进入视口
      await page.evaluate(async () => { const el = document.querySelector("main, [data-scroll-container]") ?? document.scrollingElement; for (const node of document.querySelectorAll("*")) { if (node.scrollHeight > node.clientHeight + 200 && getComputedStyle(node).overflowY.match(/auto|scroll/)) { node.scrollTop = node.scrollHeight; await new Promise((r) => setTimeout(r, 600)); node.scrollTop = 0; break; } } void el; });
      await page.waitForTimeout(1200);
      await resetCls(page);
      await page.locator(`.mp-cover-card button[aria-label]`).first().click();
      await page.waitForTimeout(2500);
      const nav = await readCls(page);
      add("list→detail", nav.cls, nav.shifts);
      await page.close();
    }
    await ctx.close();
  }
}
await browser.close();
for (const [key, values] of Object.entries(summary)) {
  const max = Math.max(...values);
  console.log(`${key.padEnd(22)} runs=${values.map((v) => v.toFixed(4)).join(",")} max=${max.toFixed(4)}`);
  if (assert) report.check(`${key} CLS < ${LIMIT}`, max < LIMIT, `max=${max.toFixed(4)}`);
}
if (assert) report.finish();
