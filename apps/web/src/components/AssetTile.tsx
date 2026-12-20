import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { ThrottledImage } from './ThrottledImage';
import { getAssetThumbnailPresentation } from '../lib/asset-thumbnail';
import type { AssetListItemDTO } from '../types/api';

/** 图集详情 / 分享页共用的缩略图格子：网格模式正方形裁切，等高拼图保留原图比例。 */
export function AssetTile({ asset, onOpen, justifiedRowHeight }: { asset: AssetListItemDTO; onOpen: () => void; justifiedRowHeight?: number }) {
  const [failed, setFailed] = useState(false);
  const presentation = getAssetThumbnailPresentation(asset);
  const ratio = Math.min(3, Math.max(0.33, presentation.aspectRatio));
  const style = justifiedRowHeight
    ? { flexGrow: ratio, flexBasis: `${Math.round(justifiedRowHeight * ratio)}px`, aspectRatio: String(ratio) }
    : undefined;

  return (
    <button
      type="button"
      onClick={onOpen}
      style={style}
      aria-label={`查看 ${asset.name}`}
      // 网格模式已由 VirtualGrid 控制 DOM 数量，不再用 content-visibility：首帧按占位尺寸（320px）布局、
      // 下一帧才按真实格子尺寸绘制，会造成整片网格跳动（CLS）。等高拼图不虚拟化，仍保留 mp-cv。
      className={`mp-cover-card group ${justifiedRowHeight ? 'mp-cv max-h-[60vh]' : 'aspect-square w-full'}`}
    >
      {failed ? (
        <span className="flex h-full w-full flex-col items-center justify-center gap-2 bg-surface-container-high text-outline">
          <ImageOff className="h-6 w-6" />
          <span className="text-xs">预览不可用</span>
        </span>
      ) : (
        <ThrottledImage
          src={asset.thumbnailUrl}
          // 网格是正方形格子：直接要正方形裁切图；等高拼图保留原图比例
          thumbnail={{ fit: justifiedRowHeight ? 'inside' : 'cover' }}
          alt={asset.name}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          onError={() => setFailed(true)}
        />
      )}
    </button>
  );
}
