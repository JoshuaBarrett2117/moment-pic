import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";
import { buildApp } from "../app.js";
import { deleteAlbumDb, insertAlbumWithAssetsDb } from "../repositories/album-repository.js";
import { deleteLibraryRootDb, upsertLibraryRootDb } from "../repositories/library-root-repository.js";
import { testSessionCookie } from "../test-support/session.js";

test("相册封面 URL 带内容版本 v，与图片列表一致并返回 immutable 长缓存", async () => {
  const id = randomUUID();
  const timestamp = new Date().toISOString();
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "cover-v-"));
  const imagePath = path.join(directory, "1.jpg");
  await sharp({ create: { width: 64, height: 48, channels: 3, background: "#996633" } }).jpeg().toFile(imagePath);
  upsertLibraryRootDb({ id, name: id, path: directory, enabled: true, lastScannedAt: null, createdAt: timestamp, updatedAt: timestamp });
  const asset = {
    id: `${id}-0`, albumId: id, name: "1.jpg", extension: "jpg", sourceType: "folder" as const, sourcePath: imagePath, relativePath: null, zipEntryPath: null,
    sortIndex: 1, width: 64, height: 48, sizeBytes: "1234", sourceMtime: "2026-12-01T00:00:00.000Z", thumbnailKey: null, createdAt: timestamp, updatedAt: timestamp
  };
  insertAlbumWithAssetsDb(
    { id, libraryRootId: id, name: `封面版本-${id}`, sourcePath: directory, sourceType: "folder", sourceMtime: null, assetsFingerprint: null, coverAssetId: asset.id, assetCount: 1, scanStatus: "ready", errorMessage: null, createdAt: timestamp, updatedAt: timestamp },
    [asset]
  );
  const app = buildApp();
  try {
    const cookie = testSessionCookie();
    const list = await app.inject({ url: `/api/v1/albums?pageSize=200&keyword=${encodeURIComponent(id)}`, headers: { cookie } });
    assert.equal(list.statusCode, 200);
    const item = list.json().data.items.find((entry: { id: string }) => entry.id === id);
    assert.ok(item, "列表里有测试图集");
    assert.match(item.coverUrl, /\/thumbnail\?fit=cover&v=[0-9a-f]{12}$/);
    const assets = await app.inject({ url: `/api/v1/albums/${id}/assets`, headers: { cookie } });
    const thumbV = new URL(assets.json().data.items[0].thumbnailUrl, "http://x").searchParams.get("v");
    assert.equal(new URL(item.coverUrl, "http://x").searchParams.get("v"), thumbV);
    const cover = await app.inject({ url: item.coverUrl, headers: { cookie } });
    assert.equal(cover.statusCode, 200);
    assert.match(String(cover.headers["cache-control"]), /immutable/);
  } finally {
    await app.close();
    deleteAlbumDb(id);
    deleteLibraryRootDb(id);
    await fs.rm(directory, { recursive: true, force: true });
  }
});
