// 设置页回归：管理员从侧栏（桌面）/「我的」弹层（手机）进入 设置 → 智能相册，能直接看到「AI 自动归纳配置」。
// 先用 API 造 60 条规则（模拟 AI 全自动生成几百条规则的库），确认 AI 配置不会被规则列表挤到页面最底下，规则列表分页显示。
// node e2e/settings.mjs   环境变量：BASE、E2E_USER / E2E_PASS、E2E_OUT
import { BASE, DESKTOP, MOBILE, api, createReport, launch, newContext, shot, trackErrors } from "./lib.mjs";

const report = createReport("settings");
const browser = await launch();
const RULES = 60;
const step = async (name, fn) => {
  try {
    await fn();
  } catch (error) {
    report.check(name, false, String(error?.message ?? error).split("\n")[0]);
  }
};

const setupCtx = await newContext(browser, { signedIn: true });
const setup = await setupCtx.newPage();
await setup.goto(BASE + "/");
const created = [];
await step("造规则", async () => {
  for (let i = 0; i < RULES; i++) {
    const res = await api(setup, "/smart-album-rules", { method: "POST", body: JSON.stringify({
      name: `e2e 规则 ${i + 1}`, enabled: false, priority: 10, scope: "albumName", matchMode: "contains", patterns: [`e2e-kw-${i + 1}`],
      normalizeOptions: { trimSpaces: true, normalizeCase: true, stripSequenceNo: true, stripDate: true, stripPageStats: true, stripSizeStats: true },
      action: "assignSmartAlbum", targetName: null, targetNameTemplate: "{{token}}", minAlbumCount: 2, minConfidence: 1
    }) });
    if (res.status !== 200 && res.status !== 201) throw new Error(`创建规则失败 ${res.status} ${JSON.stringify(res.body)}`);
    created.push(res.body.data.id);
  }
  report.check(`API 造 ${RULES} 条规则`, created.length === RULES);
});

for (const [dev, options] of [["desktop", DESKTOP], ["mobile", MOBILE]]) {
  await step(`${dev}：设置 → 智能相册 显示 AI 配置`, async () => {
    const ctx = await newContext(browser, { signedIn: true, ...options });
    const page = await ctx.newPage();
    const errors = trackErrors(page);
    await page.goto(BASE + "/");
    await page.waitForSelector(".mp-cover-card", { timeout: 20000 });
    if (dev === "desktop") {
      await page.getByRole("button", { name: "设置", exact: true }).first().click();
    } else {
      await page.getByRole("button", { name: "我的" }).click();
      await page.waitForSelector('[role="dialog"][aria-labelledby="me-sheet-title"]', { timeout: 5000 });
      await page.locator('[role="dialog"]').getByRole("button", { name: "设置", exact: true }).click();
    }
    await page.getByRole("tab", { name: "智能相册" }).click();
    const heading = page.getByText("AI 自动归纳配置", { exact: true });
    await heading.waitFor({ timeout: 10000 });
    const geo = await page.evaluate(() => {
      const find = (text) => [...document.querySelectorAll("h3")].find((h) => h.textContent.trim() === text);
      const ai = find("AI 自动归纳配置");
      const list = find("规则列表");
      const tab = document.querySelector('[role="tab"][aria-selected="true"]');
      return {
        aiTop: Math.round(ai.getBoundingClientRect().top - tab.getBoundingClientRect().top),
        aiBeforeList: Boolean(ai.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING),
        viewport: innerHeight,
        ruleCards: document.querySelectorAll('button[aria-label="删除规则"]').length
      };
    });
    report.check(`${dev}：AI 配置在规则列表之前`, geo.aiBeforeList, JSON.stringify(geo));
    report.check(`${dev}：AI 配置离标签栏不超过 1.5 屏`, geo.aiTop < geo.viewport * 1.5, `aiTop=${geo.aiTop} viewport=${geo.viewport}`);
    report.check(`${dev}：规则列表分页（只渲染 20 条）`, geo.ruleCards <= 20, `cards=${geo.ruleCards}`);
    await heading.scrollIntoViewIfNeeded();
    await shot(page, `settings-smart-ai-${dev}`);
    report.check(`${dev}：无前端报错`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
}

await step("清理规则", async () => {
  // DELETE 不能带 content-type: application/json（空 body 会被 Fastify 拒绝），所以覆盖掉默认 headers
  for (const id of created) await api(setup, `/smart-album-rules/${id}`, { method: "DELETE", headers: {} });
  const left = await api(setup, "/smart-album-rules");
  const items = left.body?.data?.items ?? [];
  report.check("清理造的规则", !items.some((rule) => rule.name.startsWith("e2e 规则")));
});

await setupCtx.close();
await browser.close();
report.finish();

