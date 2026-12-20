// 缩略图清晰度测量：桌面 DPR 1/1.25/2/3、手机 DPR 2/3，图集列表封面、详情网格、详情等高拼图。
// node e2e/sharpness.mjs <albumId> [--assert]   （--assert：各场景 min ≥ 0.98，桌面 DPR3 等高拼图 ≥ 0.8，否则退出码 1）
import { BASE, createReport, launch, measureSharpness, newContext, waitImagesSettled } from "./lib.mjs";

const [albumId] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const assert = process.argv.includes("--assert");
const report = createReport("sharpness");
const browser = await launch();
const scenarios = [
  ...[1, 1.25, 2, 3].map((dpr) => ({ label: `desktop@${dpr}`, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr } })),
  ...[2, 3].map((dpr) => ({ label: `mobile@${dpr}`, options: { viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true } }))
];
const out = [];
for (const s of scenarios) {
  for (const view of ["albums", "grid", "justified"]) {
    const ctx = await newContext(browser, { ...s.options, detailLayout: view === "justified" ? "justified" : "grid", signedIn: true });
    const page = await ctx.newPage();
    const url = view === "albums" ? "/?view=albums" : `/?view=albums&screen=album&albumId=${albumId}`;
    const sel = view === "albums" ? ".mp-cover-card img" : 'button[aria-label^="查看 "] img';
    await page.goto(BASE + url);
    await page.waitForSelector(sel, { timeout: 15000 });
    await waitImagesSettled(page, sel);
    await page.waitForTimeout(600);
    const m = await measureSharpness(page, sel);
    out.push({ scenario: s.label, view, ...m });
    console.log(`${s.label.padEnd(13)} ${view.padEnd(10)} n=${String(m.count).padStart(2)} min=${m.min} median=${m.median} worst=${m.worst?.css} natural=${m.worst?.natural}`);
    // 桌面 DPR 3 的等高拼图大格子需要 >1080px，超出最大档（1080），只要求 ≥ 0.8；其它场景 ≥ 0.98
    const floor = s.label === "desktop@3" && view === "justified" ? 0.8 : 0.98;
    if (assert) report.check(`${s.label} ${view} min ≥ ${floor}`, m.min !== null && m.min >= floor, `min=${m.min}`);
    await ctx.close();
  }
}
await browser.close();
if (process.env.SHARPNESS_JSON) (await import("node:fs")).writeFileSync(process.env.SHARPNESS_JSON, JSON.stringify(out, null, 2));
if (assert) report.finish();
