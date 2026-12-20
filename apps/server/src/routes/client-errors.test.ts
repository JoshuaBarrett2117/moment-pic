import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../app.js";
import { sanitizeClientError } from "./client-errors.js";

test("前端错误清洗：截断、去控制字符、页面只留路径、未知类型归为 error", () => {
  const report = sanitizeClientError({ message: `boom\u0000${"x".repeat(900)}`, stack: "s".repeat(5000), page: "https://a.example/s/tok?token=secret#x", kind: "weird" });
  assert.ok(report);
  assert.equal(report.message.length, 500);
  assert.ok(!report.message.includes("\u0000"));
  assert.equal(report.stack?.length, 2000);
  assert.equal(report.page, "/s/tok");
  const shared = sanitizeClientError({ message: "at https://a/share/AbCdEf123456789/x", page: "/share/AbCdEf123456789" });
  assert.equal(shared?.page, "/share/:token");
  assert.ok(!shared?.message.includes("AbCdEf123456789"));
  assert.equal(report.kind, "error");
  assert.equal(sanitizeClientError({ message: "   " }), null);
  assert.equal(sanitizeClientError("nope"), null);
});

test("POST /api/v1/client-errors：无需登录，204；缺 message 400；超出每 IP 限额 429", async () => {
  const app = buildApp();
  try {
    const send = (payload: unknown, ip = "203.0.113.9") => app.inject({ method: "POST", url: "/api/v1/client-errors", payload: payload as object, remoteAddress: ip });
    assert.equal((await send({ message: "TypeError: x is undefined", kind: "error", page: "/" })).statusCode, 204);
    assert.equal((await send({ kind: "error" }, "203.0.113.10")).statusCode, 400);
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await send({ message: `e${i}` }, "203.0.113.11")).statusCode);
    assert.deepEqual(codes.slice(0, 10), Array(10).fill(204));
    assert.equal(codes[10], 429);
    const big = await app.inject({ method: "POST", url: "/api/v1/client-errors", payload: { message: "m", stack: "s".repeat(20_000) }, remoteAddress: "203.0.113.12" });
    assert.equal(big.statusCode, 413);
  } finally {
    await app.close();
  }
});
