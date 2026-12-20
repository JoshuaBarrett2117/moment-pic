import { stmt } from "../db/sqlite.js";
import { assetVersion, withVersion } from "./media-cache.js";

type CoverRow = { source_mtime: unknown; size_bytes: unknown; zip_entry_path: unknown };

/**
 * 封面缩略图 URL 带上与图集图片相同的内容版本 `v`，服务端据此返回 immutable 长缓存。
 * 主键点查（语句已缓存），封面资产不存在时退回不带版本的 URL（短缓存 + 重新验证）。
 */
export const coverThumbnailUrl = (assetId: string | null | undefined, query = ""): string | null => {
  if (!assetId) return null;
  const base = `/api/v1/assets/${assetId}/thumbnail${query ? `?${query}` : ""}`;
  const row = stmt("SELECT source_mtime, size_bytes, zip_entry_path FROM assets WHERE id = ?").get(assetId) as CoverRow | undefined;
  if (!row) return base;
  return withVersion(
    base,
    assetVersion({
      sourceMtime: row.source_mtime ? String(row.source_mtime) : null,
      sizeBytes: row.size_bytes ? String(row.size_bytes) : null,
      zipEntryPath: row.zip_entry_path ? String(row.zip_entry_path) : null
    })
  );
};
