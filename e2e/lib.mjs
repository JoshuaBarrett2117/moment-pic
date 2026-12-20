// 浏览器回归脚本公共部分：playwright-core + chromium-headless-shell。
// 环境变量：BASE（默认 http://127.0.0.1:3399）、E2E_USER / E2E_PASS（默认 admin / admin12345）、E2E_OUT（截图目录，可选）。
import { chromium, request } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

export const BASE = process.env.BASE ?? "http://127.0.0.1:3399";
export const USER = process.env.E2E_USER ?? "admin";
export const PASS = process.env.E2E_PASS ?? "admin12345";
export const OUT = process.env.E2E_OUT ?? "";

export const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
export const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

export const launch = () => chromium.launch({ args: ["--no-sandbox"] });

let cachedAuthState = null;
/** 只登录一次（服务端登录限流 10 次 / 窗口），之后各上下文复用 Cookie。 */
export const authState = async () => {
  if (cachedAuthState) return cachedAuthState;
  const req = await request.newContext({ baseURL: BASE });
  const response = await req.post("/api/v1/auth/login", { data: { username: USER, password: PASS } });
  if (!response.ok()) throw new Error(`登录失败：${response.status()} ${await response.text()}`);
  cachedAuthState = await req.storageState();
  await req.dispose();
  return cachedAuthState;
};

/** 新上下文：可选主题、详情布局、是否带登录态（signedIn）。 */
export const newContext = async (browser, { theme, detailLayout, signedIn = false, ...options } = {}) => {
  const ctx = await browser.newContext({ locale: "zh-CN", ...DESKTOP, ...options, ...(signedIn ? { storageState: await authState() } : {}) });
  await ctx.addInitScript(([t, layout, signed]) => {
    try {
      if (t) localStorage.setItem("moment-pic:theme", t);
      if (layout) localStorage.setItem("moment-pic:detail-layout", layout);
      localStorage.setItem("moment-pic:viewer-hints-seen", "1");
      if (signed) localStorage.setItem("auth_token", "authenticated");
    } catch { /* ignore */ }
  }, [theme ?? "", detailLayout ?? "", signedIn]);
  return ctx;
};

export const trackErrors = (page) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(`console: ${message.text()}`); });
  return errors;
};

export const login = async (page, { user = USER, pass = PASS } = {}) => {
  await page.goto(BASE + "/");
  await page.waitForSelector("input[type=password]", { timeout: 20000 });
  const inputs = await page.$$("input");
  await inputs[0].fill(user);
  await inputs[1].fill(pass);
  await page.keyboard.press("Enter");
  await page.waitForSelector(".mp-cover-card", { timeout: 20000 });
};

/** 用 fetch 走 API（共享页面 Cookie）。 */
export const api = (page, url, init) => page.evaluate(async ([u, i]) => {
  const response = await fetch("/api/v1" + u, { credentials: "include", headers: { "content-type": "application/json" }, ...i });
  return { status: response.status, body: await response.json().catch(() => null) };
}, [url, init ?? {}]);

/** 在页面里累计 layout-shift（忽略用户输入后 500ms 内的）。需在导航前调用。 */
export const observeLayoutShift = (ctx) => ctx.addInitScript(() => {
  window.__mpShifts = [];
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        window.__mpShifts.push({ t: Math.round(entry.startTime), v: entry.value, src: (entry.sources ?? []).map((s) => String(s.node?.className ?? s.node?.nodeName ?? "?").slice(0, 60)).slice(0, 2) });
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch { /* ignore */ }
});
export const readCls = async (page) => {
  const shifts = await page.evaluate(() => window.__mpShifts ?? []);
  return { cls: +shifts.reduce((sum, s) => sum + s.v, 0).toFixed(4), shifts };
};
export const resetCls = (page) => page.evaluate(() => { window.__mpShifts = []; });

/**
 * 清晰度比：图片实际像素 ÷ 显示所需的设备像素（object-fit: cover 按覆盖比例计算）。
 * ≥ 1 表示不放大；< 1 表示被拉伸发虚。只统计视口内已加载完成的图片。
 */
export const measureSharpness = (page, selector) => page.evaluate((sel) => {
  const dpr = window.devicePixelRatio;
  const rows = [];
  for (const img of document.querySelectorAll(sel)) {
    const rect = img.getBoundingClientRect();
    if (!img.complete || !img.naturalWidth || img.naturalWidth <= 1 || rect.width < 4 || rect.bottom < 0 || rect.top > innerHeight) continue;
    const scale = Math.max(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
    rows.push({ ratio: +(1 / (scale * dpr)).toFixed(3), css: `${Math.round(rect.width)}x${Math.round(rect.height)}`, natural: `${img.naturalWidth}x${img.naturalHeight}`, src: img.currentSrc.replace(location.origin, "") });
  }
  rows.sort((a, b) => a.ratio - b.ratio);
  const ratios = rows.map((r) => r.ratio);
  return { dpr, count: rows.length, min: ratios[0] ?? null, median: ratios[Math.floor(ratios.length / 2)] ?? null, worst: rows[0] ?? null };
}, selector);

export const shot = async (page, name, options = {}) => {
  if (!OUT) return;
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}.png`), ...options });
};

/** 简单断言收集：失败不抛出，最后统一给出退出码。 */
export const createReport = (title) => {
  const results = [];
  return {
    check(name, ok, detail = "") {
      results.push({ name, ok: Boolean(ok), detail });
      console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
    },
    finish() {
      const failed = results.filter((r) => !r.ok);
      console.log(`\n${title}: ${results.length - failed.length}/${results.length} passed`);
      if (failed.length) process.exitCode = 1;
      return results;
    }
  };
};

export const waitImagesSettled = (page, selector, timeout = 15000) => page.waitForFunction((sel) => {
  const imgs = [...document.querySelectorAll(sel)].filter((img) => { const r = img.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 4; });
  return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 1);
}, selector, { timeout }).catch(() => undefined);
