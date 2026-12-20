import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { deleteLibraryRootDb, listLibraryRootsDb, upsertLibraryRootDb } from "../repositories/library-root-repository.js";
import { listDirectoryAlbums } from "./directory-album-service.js";

test("目录相册：只有一个启用的图库根时直接返回根目录内容；多个根时仍列出根", async () => {
  const before = listLibraryRootsDb();
  for (const root of before) upsertLibraryRootDb({ ...root, enabled: false });
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "dir-single-"));
  await fs.mkdir(path.join(directory, "子目录A"));
  await fs.mkdir(path.join(directory, "子目录B"));
  const ts = new Date().toISOString();
  const a = randomUUID();
  const b = randomUUID();
  try {
    upsertLibraryRootDb({ id: a, name: "唯一图库", path: directory, enabled: true, lastScannedAt: null, createdAt: ts, updatedAt: ts });
    const single = await listDirectoryAlbums();
    assert.equal(single.current.libraryRootId, a);
    assert.deepEqual(single.items.map((item) => item.name).sort(), ["子目录A", "子目录B"]);
    upsertLibraryRootDb({ id: b, name: "第二图库", path: path.join(directory, "子目录B"), enabled: true, lastScannedAt: null, createdAt: ts, updatedAt: ts });
    const multi = await listDirectoryAlbums();
    assert.equal(multi.current.libraryRootId, null);
    assert.equal(multi.items.length, 2);
  } finally {
    deleteLibraryRootDb(a);
    deleteLibraryRootDb(b);
    for (const root of before) upsertLibraryRootDb(root);
    await fs.rm(directory, { recursive: true, force: true });
  }
});
