import type { AssetListItemDTO } from '../types/api';

export type ThumbnailFit = 'cover' | 'inside';

/**
 * 缩略图档位（长边像素）：360 = 1x，720 = 2x，1080 = 3x 手机 / 高分屏大格子。
 * 服务端只允许 80–1080，按需生成并缓存（见 thumbnail-options.ts），不在启动时批量生成。
 */
export const THUMBNAIL_TIERS = [360, 720, 1080] as const;
export type ThumbnailTier = (typeof THUMBNAIL_TIERS)[number];

/** 所需设备像素 → 最小够用的档位；容差 2%，避免 361px 这种情况白白翻倍。超出最大档时用最大档。 */
export const pickThumbnailTier = (neededDevicePx: number): ThumbnailTier => {
  if (!Number.isFinite(neededDevicePx) || neededDevicePx <= 0) return THUMBNAIL_TIERS[0];
  return THUMBNAIL_TIERS.find((tier) => tier >= neededDevicePx * 0.98) ?? THUMBNAIL_TIERS[THUMBNAIL_TIERS.length - 1];
};

/**
 * 元素显示需要的缩略图长边（设备像素）。
 * - cover：缩略图是 tier×tier 正方形，要铺满 w×h 的框，边长需 ≥ max(w, h)。
 * - inside：缩略图长边 = tier，框按原图比例显示，长边 = max(w, h)。
 * 两种情况都是 max(w, h) × DPR。
 */
export const neededThumbnailPx = (cssWidth: number, cssHeight: number, devicePixelRatio: number) =>
  Math.ceil(Math.max(cssWidth, cssHeight) * (devicePixelRatio > 0 ? devicePixelRatio : 1));

/** 在服务端给的 URL（保留版本 v、分享 token 等参数）上设置档位与裁切方式。 */
export const thumbnailUrlForTier = (baseUrl: string, tier: number, fit: ThumbnailFit) => {
  const [path, query] = baseUrl.split('?');
  const params = new URLSearchParams(query);
  params.set('fit', fit);
  params.set('w', String(tier));
  params.set('h', String(tier));
  return `${path}?${params}`;
};

export const getAssetThumbnailPresentation = (asset: Pick<AssetListItemDTO, 'thumbnailUrl' | 'width' | 'height'>): { src: string; fit: 'inside'; aspectRatio: number } => {
  const [path, query] = asset.thumbnailUrl.split('?');
  const params = new URLSearchParams(query);
  params.set('fit', 'inside');
  return {
    src: `${path}?${params}`,
    fit: 'inside',
    aspectRatio: asset.width && asset.height && asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 1,
  };
};
