import { type MouseEventHandler, useCallback } from 'react';
import { ImageOff, RotateCcw } from 'lucide-react';
import type { ViewerDragState } from './useViewerGestures';
import { SLIDE_MS } from './useViewerGestures';

type ViewerImageStageProps = {
  imageSrc: string;
  /** 换一个值就重新挂载 <img>（重试加载） */
  retryKey?: number;
  /** 网格里已缓存的缩略图，主图加载完之前当模糊占位 */
  placeholderSrc?: string;
  /** 左右相邻图：跟手滑动时从屏外跟进 */
  previousSrc?: string | null;
  nextSrc?: string | null;
  alt: string;
  position: { x: number; y: number };
  scale: number;
  rotation: number;
  isDragging: boolean;
  /** 跟手位移（横向切换 / 下拉关闭） */
  drag: ViewerDragState;
  isImageLoading: boolean;
  /** 加载失败（已自动降级过仍失败）：显示错误态 */
  loadFailed: boolean;
  /** 原图失败后自动改用预览时的提示 */
  fallbackNotice?: string | null;
  onImageLoad: () => void;
  onImageError: () => void;
  onRetry: () => void;
  /** 改用均衡画质（当前已经是均衡 / 省流时不传） */
  onUseBalanced?: () => void;
  onMouseDown: MouseEventHandler<HTMLDivElement>;
  onMouseMove: MouseEventHandler<HTMLDivElement>;
  onMouseUp: MouseEventHandler<HTMLDivElement>;
  onDoubleClick: MouseEventHandler<HTMLDivElement>;
};

const NEIGHBOR_GAP_PX = 16;

export function ViewerImageStage({
  imageSrc,
  retryKey = 0,
  placeholderSrc,
  previousSrc,
  nextSrc,
  alt,
  position,
  scale,
  rotation,
  isDragging,
  drag,
  isImageLoading,
  loadFailed,
  fallbackNotice,
  onImageLoad,
  onImageError,
  onRetry,
  onUseBalanced,
  onMouseDown,
  onMouseMove,
  onMouseUp,
  onDoubleClick,
}: ViewerImageStageProps) {
  // 已在浏览器缓存里的图（预加载 / 相邻图滑进来的那张）：提交阶段就标记加载完成，切换时不闪模糊占位
  const mainImageRef = useCallback((node: HTMLImageElement | null) => {
    if (node && node.complete && node.naturalWidth > 0) onImageLoad();
  }, [onImageLoad]);

  const sliding = drag.x !== 0 || drag.animating;
  const pullDown = Math.max(0, drag.y);
  const trackTransform = `translate3d(${drag.x}px, ${pullDown}px, 0) scale(${pullDown ? Math.max(0.85, 1 - pullDown / 1500) : 1})`;

  return (
    <div
      className="viewer-image-container"
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      onDoubleClick={onDoubleClick}
      data-viewer-state={loadFailed ? 'error' : isImageLoading ? 'loading' : 'ready'}
      style={{ cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in' }}
    >
      <div
        className="viewer-track"
        data-sliding={sliding || undefined}
        style={{
          transform: trackTransform,
          transition: drag.animating ? `transform ${SLIDE_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)` : 'none',
        }}
      >
        {sliding && previousSrc && (
          <img src={previousSrc} alt="" aria-hidden="true" className="viewer-neighbor" style={{ transform: `translateX(calc(-100% - ${NEIGHBOR_GAP_PX}px))` }} draggable={false} />
        )}
        {sliding && nextSrc && (
          <img src={nextSrc} alt="" aria-hidden="true" className="viewer-neighbor" style={{ transform: `translateX(calc(100% + ${NEIGHBOR_GAP_PX}px))` }} draggable={false} />
        )}
        {isImageLoading && placeholderSrc && !loadFailed && (
          <img
            key={`placeholder-${placeholderSrc}`}
            src={placeholderSrc}
            alt=""
            aria-hidden="true"
            className="viewer-image viewer-image-placeholder"
            style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${scale}) rotate(${rotation}deg)` }}
            draggable={false}
          />
        )}
        {isImageLoading && !loadFailed && (
          <div className="viewer-loading" data-viewer-loading="true">
            <div className="viewer-loading-spinner" />
          </div>
        )}
        {!loadFailed && (
          <img
            key={`${imageSrc}#${retryKey}`}
            ref={mainImageRef}
            src={imageSrc}
            alt={alt}
            className="viewer-image"
            style={{
              transform: `translate(${position.x}px, ${position.y}px) scale(${scale}) rotate(${rotation}deg)`,
              opacity: isImageLoading ? 0 : 1,
            }}
            onLoad={onImageLoad}
            onError={onImageError}
            draggable={false}
          />
        )}
      </div>
      {loadFailed && (
        <div className="viewer-error" role="alert" onDoubleClick={(event) => event.stopPropagation()}>
          <ImageOff className="h-10 w-10 text-white/60" aria-hidden="true" />
          <p className="text-[15px] font-medium text-white">图片加载失败</p>
          <p className="text-[13px] text-white/60">网络不稳定或文件暂时无法读取</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button type="button" className="viewer-error-btn primary" onClick={onRetry}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              重试
            </button>
            {onUseBalanced && (
              <button type="button" className="viewer-error-btn" onClick={onUseBalanced}>
                改用均衡画质
              </button>
            )}
          </div>
        </div>
      )}
      {fallbackNotice && !loadFailed && <p className="viewer-fallback-notice" role="status">{fallbackNotice}</p>}
    </div>
  );
}
