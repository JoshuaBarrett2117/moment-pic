import { type FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAssetThumbnailPresentation } from '../lib/asset-thumbnail';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useMobile } from '../hooks';
import { useModal } from '../hooks/useModal';
import { type ImageQualityPreset, type NetworkKind, type QualitySource, readDeviceQualityMode, resolveViewerDefaultQuality } from '../lib/viewer-quality';
import type { AssetListItemDTO } from '../types/api';
import {
  getPreloadHint,
  getQualityLabel,
  QUALITY_OPTIONS,
  resolveImageSrc,
  resolveViewerIndexAfterImagesChange,
  resolveViewerInitialIndex,
} from './viewer-gallery-utils';
import { ViewerGalleryStyles } from './ViewerGalleryStyles';
import { ViewerEndPrompt, type ViewerNextAlbum, type ViewerNextAlbumStatus } from './viewer/ViewerEndPrompt';
import { ViewerImageStage } from './viewer/ViewerImageStage';
import { ViewerToolbar } from './viewer/ViewerToolbar';
import { ViewerHelpPanel } from './viewer/ViewerHelpPanel';
import { hasSeenViewerHints, markViewerHintsSeen, VIEWER_HINTS_AUTO_HIDE_MS } from './viewer/viewer-hints';
import { readViewerQualityPreset, saveViewerQualityPreset } from './viewer/viewer-quality-session';
import { useViewerDesktopControls } from './viewer/useViewerDesktopControls';
import { useViewerGestures } from './viewer/useViewerGestures';
import { useViewerPreloader } from './viewer/useViewerPreloader';
import { dismissBackdropOpacity } from './viewer/viewer-swipe';
import { resolveLoadFailure, type ViewerLoadFailure } from './viewer/viewer-load-failure';

interface ViewerGalleryProps {
  items: AssetListItemDTO[];
  isOpen: boolean;
  onClose: () => void;
  onRequestNextAlbum?: () => void;
  /** 未传时按 onRequestNextAlbum 是否存在推断（分享页等没有下一个图集） */
  nextAlbumStatus?: ViewerNextAlbumStatus;
  /** 下一个图集的名字 / 封面 / 张数（结束弹窗里展示） */
  nextAlbum?: ViewerNextAlbum | null;
  onRequestMoreItems?: () => Promise<boolean>;
  onRequestPreviousItems?: () => Promise<boolean>;
  hasPreviousItems?: boolean;
  totalItems?: number;
  onAssetChange?: (assetId: string, assetIndex: number) => void;
  hasMoreItems?: boolean;
  isLoadingMoreItems?: boolean;
  initialIndex?: number;
  /** 外网默认画质 */
  defaultQualityPreset?: ImageQualityPreset;
  /** 内网默认画质（network 为 lan 时使用） */
  lanQualityPreset?: ImageQualityPreset;
  /** 服务端判定的当前网络；未知按外网 */
  network?: NetworkKind | null;
  preloadBefore?: number;
  preloadAfter?: number;
}

export const ViewerGallery: FC<ViewerGalleryProps> = ({
  items,
  isOpen,
  onClose,
  onRequestNextAlbum,
  nextAlbumStatus,
  nextAlbum = null,
  onRequestMoreItems,
  onRequestPreviousItems,
  hasPreviousItems = false,
  totalItems,
  onAssetChange,
  hasMoreItems = false,
  isLoadingMoreItems = false,
  initialIndex = 0,
  defaultQualityPreset = 'original',
  lanQualityPreset = 'original',
  network = null,
  preloadBefore = 0,
  preloadAfter = 0,
}) => {
  const isMobile = useMobile();
  const useTouchInteractions = isMobile;
  const safeItems = useMemo(() => items ?? [], [items]);
  const images = useMemo(() => {
    if (!Array.isArray(safeItems)) {
      return [];
    }

    return safeItems
      .filter((item) => item && item.originalUrl)
      .map((item) => ({
        id: item.id,
        originalSrc: item.originalUrl,
        backdropSrc: item.thumbnailUrl ? getAssetThumbnailPresentation(item).src : undefined,
        alt: item.name,
      }));
  }, [safeItems]);

  const [activeIndex, setActiveIndex] = useState(() => resolveViewerInitialIndex(initialIndex, images.length) ?? 0);
  const [showControls, setShowControls] = useState(false);
  const [isImageLoading, setIsImageLoading] = useState(true);
  const [showEndPrompt, setShowEndPrompt] = useState(false);
  const [qualityPreset, setQualityPreset] = useState<ImageQualityPreset>(defaultQualityPreset);
  const [qualitySource, setQualitySource] = useState<QualitySource>('wan');
  const [showQualityPanel, setShowQualityPanel] = useState(false);
  // 操作提示：每台设备首次打开时自动显示几秒，之后只能通过工具栏「?」查看
  const [showHelp, setShowHelp] = useState(() => isOpen && !hasSeenViewerHints());
  const isFirstRunHintRef = useRef(showHelp);
  const [isRequestingMoreItems, setIsRequestingMoreItems] = useState(false);
  const [pendingAdvanceAfterLoad, setPendingAdvanceAfterLoad] = useState(false);
  const [pendingRetreatAfterLoad, setPendingRetreatAfterLoad] = useState(false);
  const [loadFailure, setLoadFailure] = useState<ViewerLoadFailure | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const previousImagesRef = useRef(images);
  const resetViewRef = useRef<() => void>(() => undefined);
  const hasInitializedOpenSessionRef = useRef(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  // 真正的模态：背景 inert、焦点进查看器并在其中循环、关闭后回到点开的那张缩略图（Esc 由桌面快捷键处理）
  useModal(rootRef, { open: isOpen && images.length > 0, initialFocusRef: closeButtonRef });

  useEffect(() => {
    if (!isFirstRunHintRef.current) return;
    isFirstRunHintRef.current = false;
    markViewerHintsSeen();
    const timer = window.setTimeout(() => setShowHelp(false), VIEWER_HINTS_AUTO_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const handleImageLoadingReset = useCallback(() => {
    setIsImageLoading(true);
  }, []);

  const goToPrev = useCallback(async () => {
    if (images.length === 0) return;
    if (activeIndex === 0 && hasPreviousItems && onRequestPreviousItems) {
      if (isLoadingMoreItems || isRequestingMoreItems) return;
      setPendingRetreatAfterLoad(true); setIsRequestingMoreItems(true);
      try { if (!(await onRequestPreviousItems())) setPendingRetreatAfterLoad(false); }
      catch { setPendingRetreatAfterLoad(false); }
      finally { setIsRequestingMoreItems(false); }
      return;
    }
    setActiveIndex((prev) => (prev > 0 ? prev - 1 : images.length - 1));
    resetViewRef.current();
  }, [activeIndex, hasPreviousItems, images.length, isLoadingMoreItems, isRequestingMoreItems, onRequestPreviousItems]);

  const goToNext = useCallback(async () => {
    if (images.length === 0) {
      return;
    }

    if (activeIndex < images.length - 1) {
      setActiveIndex((prev) => prev + 1);
      resetViewRef.current();
      return;
    }

    if (hasMoreItems && onRequestMoreItems) {
      if (isLoadingMoreItems || isRequestingMoreItems) {
        return;
      }

      setPendingAdvanceAfterLoad(true);
      setIsRequestingMoreItems(true);
      setShowEndPrompt(false);

      try {
        const didLoadMore = await onRequestMoreItems();
        if (!didLoadMore) {
          setPendingAdvanceAfterLoad(false);
          setShowEndPrompt(true);
        }
      } catch {
        setPendingAdvanceAfterLoad(false);
        setShowEndPrompt(true);
      } finally {
        setIsRequestingMoreItems(false);
      }

      return;
    }

    setShowEndPrompt(true);
  }, [activeIndex, hasMoreItems, images.length, isLoadingMoreItems, isRequestingMoreItems, onRequestMoreItems]);

  const {
    viewState: { scale, rotation, position, isDragging, drag },
    resetView,
    handleZoomIn,
    handleZoomOut,
    handleWheelZoomIn,
    handleWheelZoomOut,
    handleRotate,
    stageHandlers,
    rootTouchHandlers,
  } = useViewerGestures({
    showEndPrompt,
    useTouchInteractions,
    canGoPrevious: activeIndex > 0,
    canGoNext: activeIndex < images.length - 1,
    onPrevious: goToPrev,
    onNext: goToNext,
    onClose: () => handleCloseRef.current(),
    onToggleControls: () => setShowControls((prev) => !prev),
    onImageLoadingReset: handleImageLoadingReset,
  });

  resetViewRef.current = resetView;
  const handleCloseRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!isOpen) {
      hasInitializedOpenSessionRef.current = false;
      return;
    }

    if (hasInitializedOpenSessionRef.current) {
      return;
    }

    const validIndex = resolveViewerInitialIndex(initialIndex, images.length);
    if (validIndex === null) {
      return;
    }

    const resolved = resolveViewerDefaultQuality({
      sessionPreset: readViewerQualityPreset(),
      deviceMode: readDeviceQualityMode(),
      network,
      lanPreset: lanQualityPreset,
      wanPreset: defaultQualityPreset,
    });
    setActiveIndex(validIndex);
    setQualityPreset(resolved.preset);
    setQualitySource(resolved.source);
    resetView();
    setShowControls(true);
    setShowQualityPanel(false);
    setShowEndPrompt(false);
    hasInitializedOpenSessionRef.current = true;
  }, [defaultQualityPreset, images.length, initialIndex, isOpen, lanQualityPreset, network, resetView]);

  useEffect(() => {
    const previous = previousImagesRef.current;
    previousImagesRef.current = images;
    if (!images.length || previous === images) return;
    setActiveIndex((prev) => {
      const matched = images.findIndex((image) => image.id === previous[prev]?.id);
      const index = matched >= 0 ? matched : resolveViewerIndexAfterImagesChange(prev, images.length) ?? 0;
      return Math.max(0, Math.min(images.length - 1, index + (pendingAdvanceAfterLoad ? 1 : pendingRetreatAfterLoad ? -1 : 0)));
    });
    setPendingAdvanceAfterLoad(false); setPendingRetreatAfterLoad(false);
    resetViewRef.current();
  }, [images, pendingAdvanceAfterLoad, pendingRetreatAfterLoad]);

  useEffect(() => {
    const image = images[activeIndex];
    const asset = items.find((item) => item.id === image?.id);
    if (isOpen && asset && hasInitializedOpenSessionRef.current) onAssetChange?.(asset.id, asset.sortIndex - 1);
  }, [activeIndex, images, isOpen, items, onAssetChange]);

  // 打开后才拿到网络判定 / 配置（首次请求较慢）时，未手动切换过就按新结果更新默认画质
  useEffect(() => {
    if (!isOpen || !hasInitializedOpenSessionRef.current || qualitySource === 'session') return;
    const resolved = resolveViewerDefaultQuality({
      sessionPreset: null,
      deviceMode: readDeviceQualityMode(),
      network,
      lanPreset: lanQualityPreset,
      wanPreset: defaultQualityPreset,
    });
    setQualityPreset(resolved.preset);
    setQualitySource(resolved.source);
  }, [defaultQualityPreset, isOpen, lanQualityPreset, network, qualitySource]);

  const handleSelectQuality = useCallback((preset: ImageQualityPreset) => {
    setQualityPreset(preset);
    setQualitySource('session');
    saveViewerQualityPreset(preset);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setIsImageLoading(true);
    setShowQualityPanel(false);
    setLoadFailure(null);
  }, [activeIndex, isOpen, qualityPreset]);

  const handleEnterNextAlbum = useCallback(() => {
    setShowEndPrompt(false);
    onRequestNextAlbum?.();
  }, [onRequestNextAlbum]);

  const handleDismissPrompt = useCallback(() => {
    setShowEndPrompt(false);
  }, []);

  useEffect(() => {
    if (!useTouchInteractions || !isOpen) {
      return;
    }

    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, useTouchInteractions]);

  useEffect(() => {
    if (!useTouchInteractions || !isOpen) {
      return;
    }

    const timer = window.setTimeout(() => {
      setShowControls(false);
    }, 2400);

    return () => {
      clearTimeout(timer);
    };
  }, [activeIndex, isOpen, useTouchInteractions]);

  useEffect(() => {
    if (!showControls) {
      setShowQualityPanel(false);
    }
  }, [showControls]);

  const handleClose = useCallback(() => {
    setActiveIndex(0);
    resetView();
    setShowQualityPanel(false);
    setShowEndPrompt(false);
    onClose();
  }, [onClose, resetView]);
  handleCloseRef.current = handleClose;

  const handleImageLoad = useCallback(() => setIsImageLoading(false), []);

  const handleToggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    else void rootRef.current?.requestFullscreen?.().catch(() => undefined);
  }, []);
  const handleFirst = useCallback(() => {
    setActiveIndex(0);
    resetViewRef.current();
  }, []);
  const handleLast = useCallback(() => {
    setActiveIndex(Math.max(0, images.length - 1));
    resetViewRef.current();
  }, [images.length]);

  useViewerPreloader({
    isOpen,
    images,
    activeIndex,
    qualityPreset,
    preloadBefore,
    preloadAfter,
  });

  useViewerDesktopControls({
    isEnabled: !isMobile,
    isOpen,
    imageCount: images.length,
    showEndPrompt,
    onPrevious: goToPrev,
    onNext: goToNext,
    onClose: handleClose,
    onZoomIn: handleWheelZoomIn,
    onZoomOut: handleWheelZoomOut,
    onReset: resetView,
    onToggleFullscreen: handleToggleFullscreen,
    onFirst: handleFirst,
    onLast: handleLast,
  });

  if (!isOpen || images.length === 0) {
    return null;
  }

  const currentImage = images[activeIndex];
  if (!currentImage) {
    return null;
  }

  const toolbarBtnSize = isMobile ? 56 : 44;
  const closeBtnSize = isMobile ? 56 : 48;
  const navBtnSize = isMobile ? 64 : 56;
  const failure = loadFailure?.imageId === currentImage.id ? loadFailure : null;
  // 原图加载失败时自动改用高清预览；仍失败才显示错误态
  const effectivePreset = failure?.stage === 'fallback' ? 'high' : qualityPreset;
  const currentImageSrc = resolveImageSrc(currentImage, effectivePreset);
  const previousImage = images[activeIndex - 1];
  const nextImage = images[activeIndex + 1];
  const dragOpacity = dismissBackdropOpacity(drag.y);
  const qualityLabel = `${getQualityLabel(qualityPreset)}${qualitySource === 'lan' ? ' · 内网' : ''}`;
  const preloadHint = getPreloadHint(qualityPreset);
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`图片查看器：${currentImage.alt}`}
      className="viewer-gallery mp-theme-dark fixed inset-0 z-[99999] flex items-center justify-center touch-none"
      // 下拉关闭时背景跟着变透明，露出后面的网格
      style={{ backgroundColor: `rgba(5, 6, 8, ${dragOpacity})` }}
      {...rootTouchHandlers}
      onMouseEnter={() => !useTouchInteractions && !showEndPrompt && setShowControls(true)}
      onMouseLeave={() => !useTouchInteractions && !showEndPrompt && setShowControls(false)}
    >
      <ViewerGalleryStyles showControls={showControls} showQualityPanel={showQualityPanel} />

      {/* 氛围背景：复用网格里已缓存的缩略图，强模糊 + 压暗；不再为每页触发一次 1600px 预览生成 */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ opacity: dragOpacity }}>
        <img
          alt=""
          src={currentImage.backdropSrc ?? resolveImageSrc(currentImage, 'low')}
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-[48px] saturate-150"
        />
        <div className="absolute inset-0 bg-black/45" />
      </div>

      <button ref={closeButtonRef} className="viewer-close" onClick={handleClose} title="关闭（Esc）" aria-label="关闭查看器" style={{ width: closeBtnSize, height: closeBtnSize }}>
        <X size={isMobile ? 28 : 24} />
      </button>

       <button className="viewer-nav-btn prev" onClick={goToPrev} title="上一张" aria-label="上一张" tabIndex={showControls ? 0 : -1} style={{ width: navBtnSize, height: navBtnSize }}>
        <ChevronLeft size={isMobile ? 44 : 36} />
      </button>

       <button className="viewer-nav-btn next" onClick={goToNext} title="下一张" aria-label="下一张" tabIndex={showControls ? 0 : -1} style={{ width: navBtnSize, height: navBtnSize }}>
        <ChevronRight size={isMobile ? 44 : 36} />
      </button>

      <ViewerImageStage
        imageSrc={currentImageSrc}
        retryKey={retryKey}
        placeholderSrc={currentImage.backdropSrc}
        previousSrc={previousImage ? resolveImageSrc(previousImage, qualityPreset) : null}
        nextSrc={nextImage ? resolveImageSrc(nextImage, qualityPreset) : null}
        alt={currentImage.alt}
        position={position}
        scale={scale}
        rotation={rotation}
        isDragging={isDragging}
        drag={drag}
        isImageLoading={isImageLoading}
        loadFailed={failure?.stage === 'failed'}
        fallbackNotice={failure?.stage === 'fallback' ? '原图加载失败，已改用高清预览' : null}
        onImageLoad={handleImageLoad}
        onImageError={() => {
          const next = resolveLoadFailure(failure, currentImage.id, effectivePreset);
          setLoadFailure(next);
          // 自动降级时继续显示加载中（预览图在加载）；彻底失败才收起加载态
          setIsImageLoading(next.stage === 'fallback');
        }}
        onRetry={() => {
          setLoadFailure(null);
          setIsImageLoading(true);
          setRetryKey((key) => key + 1);
        }}
        onUseBalanced={effectivePreset === 'balanced' || effectivePreset === 'low' ? undefined : () => handleSelectQuality('balanced')}
        {...stageHandlers}
      />

      <div className="viewer-counter" aria-live="polite">
        {totalItems ? (items.find((item) => item.id === currentImage.id)?.sortIndex ?? activeIndex + 1) : activeIndex + 1} / {totalItems ?? images.length} · {qualityLabel}
      </div>

      <div className="viewer-quality-panel">
        {QUALITY_OPTIONS.map((option) => (
          <button
            key={option.value}
            className="viewer-quality-option"
            data-active={option.value === qualityPreset}
            aria-pressed={option.value === qualityPreset}
            tabIndex={showControls && showQualityPanel ? 0 : -1}
            onClick={() => handleSelectQuality(option.value)}
            title={option.label}
          >
            <span>{option.label}</span>
            <span className="text-xs text-white/70">{option.description}</span>
          </button>
        ))}
        {/* 预加载说明放在画质面板里，不再压在照片上 */}
        {preloadHint && <p className="viewer-quality-note">{preloadHint}</p>}
      </div>

      <ViewerHelpPanel open={showHelp} touch={useTouchInteractions} />

      <ViewerToolbar
        buttonSize={toolbarBtnSize}
        iconSize={isMobile ? 28 : 22}
        onToggleQualityPanel={() => {
          setShowHelp(false);
          setShowQualityPanel((prev) => !prev);
        }}
        onZoomOut={handleZoomOut}
        onZoomIn={handleZoomIn}
        onRotate={handleRotate}
        onReset={resetView}
        helpOpen={showHelp}
        qualityOpen={showQualityPanel}
        onToggleHelp={() => {
          setShowQualityPanel(false);
          setShowHelp((prev) => !prev);
        }}
      />

      {showEndPrompt && (
        <ViewerEndPrompt
          nextAlbumStatus={onRequestNextAlbum ? 'ready' : nextAlbumStatus === 'loading' ? 'loading' : 'none'}
          nextAlbum={onRequestNextAlbum ? nextAlbum : null}
          onDismiss={handleDismissPrompt}
          onEnterNextAlbum={handleEnterNextAlbum}
        />
      )}
    </div>
  );
};
