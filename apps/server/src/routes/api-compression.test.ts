import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import zlib from "node:zlib";
import sharp from "sharp";
import { API_COMPRESSIBLE_TYPES, buildApp } from "../app.js";
import { deleteAlbumDb, insertAlbumWithAssetsDb } from "../repositories/album-repository.js";
import { deleteLibraryRootDb, upsertLibraryRootDb } from "../repositories/library-root-repository.js";
import { createAlbumShare } from "../services/album-service.js";
import { testSessionCookie } from "../test-support/session.js";

test("压缩白名单只含 JSON / 纯文本", () => {
  for (const type of ["application/json", "application/json; charset=utf-8", "text/plain; charset=utf-8"]) assert.ok(API_COMPRESSIBLE_TYPES.test(type), type);
  for (const type of ["image/webp", "image/jpeg", "image/svg+xml", "text/html; charset=utf-8", "application/javascript", "application/octet-stream", "application/jsonx"]) assert.ok(!API_COMPRESSIBLE_TYPES.test(type), type);
});

test("API JSON 按 br / gzip 压缩；小响应、图片、原图 Range 不压缩", async () => {
  const id = randomUUID();
  const timestamp = new Date().toISOString();
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "api-compress-"));
  const imagePath = path.join(directory, "1.jpg");
  await sharp({ create: { width: 64, height: 48, channels: 3, background: "#336699" } }).jpeg().toFile(imagePath);
  upsertLibraryRootDb({ id, name: id, path: directory, enabled: true, lastScannedAt: null, createdAt: timestamp, updatedAt: timestamp });
  const assets = Array.from({ length: 60 }, (_, index) => ({
    id: `${id}-${index}`, albumId: id, name: `${index}.jpg`, extension: "jpg", sourceType: "folder" as const, sourcePath: imagePath, relativePath: null, zipEntryPath: null,
    sortIndex: index + 1, width: 64, height: 48, sizeBytes: null, sourceMtime: null, thumbnailKey: null, createdAt: timestamp, updatedAt: timestamp
  }));
  insertAlbumWithAssetsDb(
    { id, libraryRootId: id, name: "压缩测试", sourcePath: directory, sourceType: "folder", sourceMtime: null, assetsFingerprint: null, coverAssetId: assets[0].id, assetCount: assets.length, scanStatus: "ready", errorMessage: null, createdAt: timestamp, updatedAt: timestamp },
    assets
  );
  const app = buildApp();
  try {
    const cookie = testSessionCookie();
    const url = `/api/v1/albums/${id}/assets?pageSize=60`;
    const plain = await app.inject({ url, headers: { cookie } });
    assert.equal(plain.statusCode, 200);
    assert.equal(plain.headers["content-encoding"], undefined, "不带 Accept-Encoding 时不压缩");
    assert.ok(plain.rawPayload.length > 4096);

    const br = await app.inject({ url, headers: { cookie, "accept-encoding": "br, gzip" } });
    assert.equal(br.headers["content-encoding"], "br");
    assert.match(String(br.headers.vary), /accept-encoding/i);
    assert.equal(zlib.brotliDecompressSync(br.rawPayload).toString(), plain.body);
    assert.ok(br.rawPayload.length < plain.rawPayload.length / 4, `br ${br.rawPayload.length} vs ${plain.rawPayload.length}`);

    const gz = await app.inject({ url, headers: { cookie, "accept-encoding": "gzip" } });
    assert.equal(gz.headers["content-encoding"], "gzip");
    assert.equal(zlib.gunzipSync(gz.rawPayload).toString(), plain.body);

    const health = await app.inject({ url: "/api/v1/health", headers: { "accept-encoding": "br" } });
    assert.equal(health.headers["content-encoding"], undefined, "小于 1KB 不压缩");

    const thumb = await app.inject({ url: `/api/v1/assets/${assets[0].id}/thumbnail?format=jpeg`, headers: { cookie, "accept-encoding": "br, gzip" } });
    assert.equal(thumb.statusCode, 200);
    assert.equal(thumb.headers["content-encoding"], undefined, "缩略图不压缩");

    const range = await app.inject({ url: `/api/v1/assets/${assets[0].id}/original`, headers: { cookie, "accept-encoding": "br, gzip", range: "bytes=0-99" } });
    assert.equal(range.statusCode, 206);
    assert.equal(range.headers["content-encoding"], undefined, "Range 响应不压缩");
    assert.equal(range.rawPayload.length, 100);

    const full = await app.inject({ url: `/api/v1/assets/${assets[0].id}/original`, headers: { cookie, "accept-encoding": "br, gzip" } });
    assert.equal(full.statusCode, 200);
    assert.equal(full.headers["content-encoding"], undefined, "原图不压缩");
  } finally {
    await app.close();
    deleteAlbumDb(id);
    deleteLibraryRootDb(id);
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("分享缩略图只接受固定档位（360 / 720 / 1080 正方形）", async () => {
  const id = randomUUID();
  const timestamp = new Date().toISOString();
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "share-tier-"));
  const imagePath = path.join(directory, "1.jpg");
  await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#996633" } }).jpeg().toFile(imagePath);
  upsertLibraryRootDb({ id, name: id, path: directory, enabled: true, lastScannedAt: null, createdAt: timestamp, updatedAt: timestamp });
  insertAlbumWithAssetsDb(
    { id, libraryRootId: id, name: "档位测试", sourcePath: directory, sourceType: "folder", sourceMtime: null, assetsFingerprint: null, coverAssetId: id, assetCount: 1, scanStatus: "ready", errorMessage: null, createdAt: timestamp, updatedAt: timestamp },
    [{ id, albumId: id, name: "1.jpg", extension: "jpg", sourceType: "folder", sourcePath: imagePath, relativePath: null, zipEntryPath: null, sortIndex: 1, width: 1600, height: 900, sizeBytes: null, sourceMtime: null, thumbnailKey: null, createdAt: timestamp, updatedAt: timestamp }]
  );
  const app = buildApp();
  try {
    const share = (await createAlbumShare(id, { password: "tier-pass", expiresAt: new Date(Date.now() + 3_600_000).toISOString(), origin: "https://photos.example" }))!;
    const base = `/api/v1/shares/${share.token}`;
    const login = await app.inject({ method: "POST", url: `${base}/auth`, payload: { password: "tier-pass" } });
    const cookie = String(login.headers["set-cookie"]).split(";")[0];
    const thumbUrl = `${base}/assets/${id}/thumbnail`;
    const size = async (query: string) => {
      const response = await app.inject({ url: `${thumbUrl}?${query}`, headers: { cookie, accept: "image/webp" } });
      if (response.statusCode !== 200) return response.statusCode;
      const meta = await sharp(response.rawPayload).metadata();
      return `${meta.width}x${meta.height}`;
    };
    assert.equal(await size("fit=cover&w=720&h=720"), "720x720");
    assert.equal(await size("fit=inside&w=1080&h=1080"), "1080x608");
    assert.equal(await size("fit=inside"), "360x203");
    assert.equal(await size("w=500&h=500"), 400, "非档位尺寸拒绝");
    assert.equal(await size("w=720&h=360"), 400, "非正方形框拒绝");
    assert.equal(await size("fit=fill&w=720&h=720"), 400);
  } finally {
    await app.close();
    deleteAlbumDb(id);
    deleteLibraryRootDb(id);
    await fs.rm(directory, { recursive: true, force: true });
  }
});
