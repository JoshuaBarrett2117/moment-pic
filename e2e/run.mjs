// 一键跑浏览器回归：生成临时图库 → 启动已构建的服务端（apps/server/dist + apps/web/dist）→ 建分享 → 依次跑 smoke / cls / sharpness / mobile / a11y / settings。
// 用法：npm run build:server && npm run build:web && node e2e/run.mjs
// 需要 chromium-headless-shell：npx playwright-core install --with-deps chromium-headless-shell（CI）或 npx playwright-core install chromium-headless-shell（本地）
// 环境变量：E2E_PORT（默认 3399）、E2E_OUT（截图目录）、E2E_KEEP=1（保留临时目录）
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "apps/server/package.json"));
const sharp = require("sharp");

const port = Number(process.env.E2E_PORT ?? 3399);
const base = `http://127.0.0.1:${port}`;
const password = "admin12345";
const work = fs.mkdtempSync(path.join(os.tmpdir(), "moment-pic-e2e-"));
const library = path.join(work, "library");

// 带细节的合成照片（渐变 + 网格线 + 噪点），横竖混排，用来验证缩略图档位和清晰度
const makeImage = async (file, index) => {
  const portrait = index % 3 === 1;
  const width = portrait ? 1100 : 1600;
  const height = portrait ? 1600 : 1000;
  const hue = (index * 37) % 360;
  const lines = Array.from({ length: 40 }, (_, i) => `<line x1="${i * 40}" y1="0" x2="${i * 40 + 300}" y2="${height}" stroke="hsl(${(hue + 180) % 360},70%,70%)" stroke-width="2" opacity="0.5"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},60%,45%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},60%,25%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>${lines}<text x="60" y="${height - 80}" font-size="120" font-family="sans-serif" fill="white">#${index + 1}</text></svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toFile(file);
};
const albums = [["01-大图集", 60], ["02-山", 12], ["03-海", 12], ["04-城", 8]];
let counter = 0;
for (const [name, count] of albums) {
  fs.mkdirSync(path.join(library, name), { recursive: true });
  for (let i = 0; i < count; i++) await makeImage(path.join(library, name, `${String(i + 1).padStart(3, "0")}.jpg`), counter++);
}
console.log(`临时图库：${library}（${counter} 张）`);

const server = spawn(process.execPath, ["dist/index.js"], {
  cwd: path.join(root, "apps/server"),
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: String(port),
    LIBRARY_ROOTS: library,
    CACHE_DIR: path.join(work, "cache"),
    SQLITE_PATH: path.join(work, "gallery.sqlite"),
    ADMIN_PASSWORD: password,
    SESSION_SECRET: "e2e-session-secret-0123456789abcdef",
    LOG_LEVEL: "warn"
  },
  stdio: ["ignore", "inherit", "inherit"]
});
const stop = () => { if (server.exitCode === null) server.kill("SIGTERM"); };
process.on("exit", stop);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const waitFor = async (label, fn, timeoutMs = 60000) => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
    } catch { /* 继续等 */ }
    if (Date.now() > deadline) throw new Error(`等待超时：${label}`);
    await sleep(500);
  }
};

let exitCode = 0;
try {
  await waitFor("服务端健康", async () => (await fetch(`${base}/api/v1/health`)).ok);
  const login = await fetch(`${base}/api/v1/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "admin", password }) });
  const cookie = String(login.headers.get("set-cookie")).split(";")[0];
  const authed = (url, init = {}) => fetch(`${base}/api/v1${url}`, { ...init, headers: { "content-type": "application/json", cookie, ...(init.headers ?? {}) } }).then((r) => r.json());
  const list = await waitFor("首次扫描完成", async () => {
    const health = await authed("/health");
    const body = await authed("/albums?pageSize=50");
    return !health.data.scan?.busy && body.data.items.length === albums.length ? body.data.items : null;
  }, 120000);
  const big = list.find((item) => item.assetCount === 60);
  const share = await authed(`/albums/${big.id}/share`, { method: "POST", body: JSON.stringify({ password: "e2e-share", expiresAt: new Date(Date.now() + 3 * 86400000 + 3600000).toISOString() }) });
  const env = { ...process.env, BASE: base, E2E_PASS: password, E2E_ALBUM: big.id, E2E_SHARE_TOKEN: share.data.token, E2E_SHARE_PASSWORD: "e2e-share" };
  for (const [script, ...args] of [["smoke.mjs"], ["cls.mjs", big.id, "--assert"], ["sharpness.mjs", big.id, "--assert"], ["mobile.mjs"], ["a11y.mjs"], ["settings.mjs"]]) {
    console.log(`\n=== ${script} ===`);
    const code = await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(root, "e2e", script), ...args], { env, stdio: "inherit" });
      child.on("exit", (status) => resolve(status ?? 1));
    });
    if (code !== 0) exitCode = 1;
  }
} catch (error) {
  console.error(error);
  exitCode = 1;
} finally {
  stop();
  await sleep(500);
  if (!process.env.E2E_KEEP) fs.rmSync(work, { recursive: true, force: true });
}
console.log(exitCode === 0 ? "\n全部浏览器回归通过" : "\n浏览器回归有失败项");
process.exit(exitCode);
