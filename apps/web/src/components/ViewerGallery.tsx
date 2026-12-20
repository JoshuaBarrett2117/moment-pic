import { type FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAssetThumbnailPresentation } from '../lib/asset-thumbnail';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useMobile } from '../hooks';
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
import { ViewerEndPrompt, type ViewerNextAlbumStatus } from './viewer/ViewerEndPrompt';
import { ViewerImageStage } from './viewer/ViewerImageStage';
import { ViewerToolbar } from './viewer/ViewerToolbar';
import { ViewerHelpPanel } from './viewer/ViewerHelpPanel';
import { hasSeenViewerHints, markViewerHintsSeen, VIEWER_HINTS_AUTO_HIDE_MS } from './viewer/viewer-hints';
import { readViewerQualityPreset, saveViewerQualityPreset } from './viewer/viewer-quality-session';
import { useViewerDesktopControls } from './viewer/useViewerDesktopControls';
import { useViewerGestures } from './viewer/useViewerGestures';
import { useViewerPreloader } from './viewer/useViewerPreloader';

interface ViewerGalleryProps {
  items: AssetListItemDTO[];
  isOpen: boolean;
  onClose: () => void;
  onRequestNextAlbum?: () => void;
  /** 未传时按 onRequestNextAlbum 是否存在推断（分享页等没有下一个图集） */
  nextAlbumStatus?: ViewerNextAlbumStatus;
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
  const previousImagesRef = useRef(images);
  const resetViewRef = useRef<() => void>(() => undefined);
  const hasInitializedOpenSessionRef = useRef(false);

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
    viewState: { scale, rotation, position, isDragging },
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
    onPrevious: goToPrev,
    onNext: goToNext,
    onToggleControls: () => setShowControls((prev) => !prev),
    onImageLoadingReset: handleImageLoadingReset,
  });

  resetViewRef.current = resetView;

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
  const currentImageSrc = resolveImageSrc(currentImage, qualityPreset);
  const qualityLabel = `${getQualityLabel(qualityPreset)}${qualitySource === 'lan' ? ' · 内网' : ''}`;
  const preloadHint = getPreloadHint(qualityPreset);
  return (
    <div
      className="viewer-gallery mp-theme-dark fixed inset-0 z-[99999] flex items-center justify-center bg-[#050608] touch-none"
      {...rootTouchHandlers}
      onMouseEnter={() => !useTouchInteractions && !showEndPrompt && setShowControls(true)}
      onMouseLeave={() => !useTouchInteractions && !showEndPrompt && setShowControls(false)}
    >
      <ViewerGalleryStyles showControls={showControls} showQualityPanel={showQualityPanel} />

      {/* 氛围背景：复用网格里已缓存的缩略图，强模糊 + 压暗；不再为每页触发一次 1600px 预览生成 */}
      <img
        aria-hidden="true"
        alt=""
        src={currentImage.backdropSrc ?? resolveImageSrc(currentImage, 'low')}
        className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-[48px] saturate-150"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black/45" />

      <button className="viewer-close" onClick={handleClose} title="关闭" style={{ width: closeBtnSize, height: closeBtnSize }}>
        <X size={isMobile ? 28 : 24} />
      </button>

      <button className="viewer-nav-btn prev" onClick={goToPrev} title="上一张" style={{ width: navBtnSize, height: navBtnSize }}>
        <ChevronLeft size={isMobile ? 44 : 36} />
      </button>

      <button className="viewer-nav-btn next" onClick={goToNext} title="下一张" style={{ width: navBtnSize, height: navBtnSize }}>
        <ChevronRight size={isMobile ? 44 : 36} />
      </button>

      <ViewerImageStage
        imageSrc={currentImageSrc}
        placeholderSrc={currentImage.backdropSrc}
        alt={currentImage.alt}
        position={position}
        scale={scale}
        rotation={rotation}
        isDragging={isDragging}
        isImageLoading={isImageLoading}
        onImageLoadSettled={() => setIsImageLoading(false)}
        {...stageHandlers}
      />

      <div className="viewer-counter">
        {totalItems ? (items.find((item) => item.id === currentImage.id)?.sortIndex ?? activeIndex + 1) : activeIndex + 1} / {totalItems ?? images.length} · {qualityLabel}
      </div>

      <div className="viewer-quality-panel">
        {QUALITY_OPTIONS.map((option) => (
          <button
            key={option.value}
            className="viewer-quality-option"
            data-active={option.value === qualityPreset}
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
        onToggleHelp={() => {
          setShowQualityPanel(false);
          setShowHelp((prev) => !prev);
        }}
      />

      {showEndPrompt && (
        <ViewerEndPrompt
          nextAlbumStatus={onRequestNextAlbum ? 'ready' : nextAlbumStatus === 'loading' ? 'loading' : 'none'}
          onDismiss={handleDismissPrompt}
          onEnterNextAlbum={handleEnterNextAlbum}
        />
      )}
    </div>
  );
};
