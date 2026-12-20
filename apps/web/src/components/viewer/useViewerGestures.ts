import { type MouseEventHandler, type TouchEventHandler, type TouchList, useCallback, useEffect, useRef, useState } from 'react';
import { getTouchPointsDistance } from '../viewer-gallery-utils';
import {
  DOUBLE_TAP_MS,
  DOUBLE_TAP_SCALE,
  isDoubleTap,
  resolveDragOffset,
  resolveHorizontalRelease,
  resolveSwipeAxis,
  shouldDismissOnRelease,
  type SwipeAxis,
  type TapPoint,
  zoomAtPoint,
} from './viewer-swipe';

type ViewerPosition = {
  x: number;
  y: number;
};

/** 跟手位移：x 横向切换，y 下拉关闭；animating 时带过渡（松手后的滑出 / 回弹）。 */
export type ViewerDragState = {
  x: number;
  y: number;
  animating: boolean;
};

type UseViewerGesturesInput = {
  showEndPrompt: boolean;
  useTouchInteractions: boolean;
  /** 左 / 右有没有可以滑进来的相邻图（没有时橡皮筋阻尼，松手不做滑出动画） */
  canGoPrevious: boolean;
  canGoNext: boolean;
  onPrevious: () => void;
  onNext: () => void | Promise<void>;
  onClose: () => void;
  onToggleControls: () => void;
  onImageLoadingReset: () => void;
};

type ViewerStageHandlers = {
  onMouseDown: MouseEventHandler<HTMLDivElement>;
  onMouseMove: MouseEventHandler<HTMLDivElement>;
  onMouseUp: MouseEventHandler<HTMLDivElement>;
  onDoubleClick: MouseEventHandler<HTMLDivElement>;
};

type ViewerRootTouchHandlers = {
  onTouchStart: TouchEventHandler<HTMLDivElement>;
  onTouchMove: TouchEventHandler<HTMLDivElement>;
  onTouchEnd: TouchEventHandler<HTMLDivElement>;
  onTouchCancel: TouchEventHandler<HTMLDivElement>;
};

const MIN_SCALE = 0.1;
const MAX_SCALE = 6;
/** 松手后滑出 / 回弹的时长；减少动态效果时为 0 */
export const SLIDE_MS = 220;

const clampScale = (value: number) => Math.min(Math.max(value, MIN_SCALE), MAX_SCALE);

const getTouchDistance = (touches: TouchList) => {
  if (touches.length < 2) {
    return 0;
  }

  return getTouchPointsDistance(touches[0], touches[1]);
};

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const viewportSize = () => ({
  width: typeof window === 'undefined' ? 390 : window.innerWidth,
  height: typeof window === 'undefined' ? 844 : window.innerHeight,
});

const REST: ViewerDragState = { x: 0, y: 0, animating: false };

export function useViewerGestures({
  showEndPrompt,
  useTouchInteractions,
  canGoPrevious,
  canGoNext,
  onPrevious,
  onNext,
  onClose,
  onToggleControls,
  onImageLoadingReset,
}: UseViewerGesturesInput) {
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [position, setPosition] = useState<ViewerPosition>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<ViewerPosition>({ x: 0, y: 0 });
  const [drag, setDrag] = useState<ViewerDragState>(REST);
  const touchStart = useRef<{ x: number; y: number; time: number } | null>(null);
  const touchDragStart = useRef<ViewerPosition>({ x: 0, y: 0 });
  const axis = useRef<SwipeAxis>('none');
  const lastTouchDistance = useRef<number>(0);
  /** 这次触摸里出现过双指 / 平移：松手时不算点击也不算滑动 */
  const gestureConsumed = useRef<boolean>(false);
  const lastTap = useRef<TapPoint | null>(null);
  const singleTapTimer = useRef<number | null>(null);
  const settleTimer = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (singleTapTimer.current !== null) window.clearTimeout(singleTapTimer.current);
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    singleTapTimer.current = null;
    settleTimer.current = null;
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  const resetView = useCallback(() => {
    setScale(1);
    setRotation(0);
    setPosition({ x: 0, y: 0 });
    setDrag(REST);
    onImageLoadingReset();
  }, [onImageLoadingReset]);

  const handleZoomIn = useCallback(() => {
    setScale((prev) => clampScale(prev * 1.2));
  }, []);

  const handleZoomOut = useCallback(() => {
    setScale((prev) => clampScale(prev / 1.2));
  }, []);

  const handleWheelZoomIn = useCallback(() => {
    setScale((prev) => clampScale(prev * 1.1));
  }, []);

  const handleWheelZoomOut = useCallback(() => {
    setScale((prev) => clampScale(prev / 1.1));
  }, []);

  const handleRotate = useCallback(() => {
    setRotation((prev) => (prev + 90) % 360);
  }, []);

  /** 双击 / 双指轻点：1× ↔ 2.5×，以点击点为中心 */
  const toggleZoomAt = useCallback((x: number, y: number) => {
    if (scale > 1.01) {
      setScale(1);
      setPosition({ x: 0, y: 0 });
      return;
    }
    setScale(DOUBLE_TAP_SCALE);
    setPosition(zoomAtPoint({ x, y }, viewportSize(), DOUBLE_TAP_SCALE));
  }, [scale]);

  /** 松手后的过渡：先带动画移到 target，SLIDE_MS 后执行 then 并回到静止 */
  const settle = useCallback((target: { x: number; y: number }, then?: () => void) => {
    const duration = prefersReducedMotion() ? 0 : SLIDE_MS;
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    if (duration === 0) {
      then?.();
      setDrag(REST);
      return;
    }
    setDrag({ ...target, animating: true });
    settleTimer.current = window.setTimeout(() => {
      settleTimer.current = null;
      then?.();
      setDrag(REST);
    }, duration);
  }, []);

  const handleMouseDown = useCallback<MouseEventHandler<HTMLDivElement>>((event) => {
    if (scale > 1) {
      setIsDragging(true);
      setDragStart({ x: event.clientX - position.x, y: event.clientY - position.y });
    }
  }, [position, scale]);

  const handleMouseMove = useCallback<MouseEventHandler<HTMLDivElement>>((event) => {
    if (isDragging && scale > 1) {
      setPosition({
        x: event.clientX - dragStart.x,
        y: event.clientY - dragStart.y,
      });
    }
  }, [dragStart, isDragging, scale]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleDoubleClick = useCallback<MouseEventHandler<HTMLDivElement>>((event) => {
    if (useTouchInteractions) return; // 触屏的双击在 touchend 里处理
    toggleZoomAt(event.clientX, event.clientY);
  }, [toggleZoomAt, useTouchInteractions]);

  const handleTouchStart = useCallback<TouchEventHandler<HTMLDivElement>>((event) => {
    if (showEndPrompt) {
      return;
    }

    if (event.touches.length === 1) {
      const touch = event.touches[0];
      touchStart.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
      touchDragStart.current = { x: touch.clientX - position.x, y: touch.clientY - position.y };
      axis.current = 'none';
      gestureConsumed.current = false;
      setIsDragging(scale > 1);
    } else if (event.touches.length === 2) {
      gestureConsumed.current = true;
      axis.current = 'locked';
      setIsDragging(false);
      setDrag(REST);
      lastTouchDistance.current = getTouchDistance(event.touches);
    }
  }, [position, scale, showEndPrompt]);

  const handleTouchMove = useCallback<TouchEventHandler<HTMLDivElement>>((event) => {
    if (showEndPrompt) {
      return;
    }

    if (event.touches.length === 2) {
      gestureConsumed.current = true;
      const distance = getTouchDistance(event.touches);
      if (lastTouchDistance.current > 0) {
        const scaleChange = distance / lastTouchDistance.current;
        setScale((prev) => clampScale(prev * scaleChange));
      }
      lastTouchDistance.current = distance;
      return;
    }

    if (event.touches.length !== 1 || !touchStart.current) return;
    const touch = event.touches[0];
    const dx = touch.clientX - touchStart.current.x;
    const dy = touch.clientY - touchStart.current.y;

    // 放大状态：单指平移图片
    if (scale > 1) {
      setPosition({
        x: touch.clientX - touchDragStart.current.x,
        y: touch.clientY - touchDragStart.current.y,
      });
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) gestureConsumed.current = true;
      return;
    }

    if (axis.current === 'none') axis.current = resolveSwipeAxis(dx, dy);
    if (axis.current === 'horizontal') {
      setDrag({ x: resolveDragOffset(dx, canGoPrevious, canGoNext), y: 0, animating: false });
    } else if (axis.current === 'down') {
      setDrag({ x: 0, y: Math.max(0, dy), animating: false });
    }
  }, [canGoNext, canGoPrevious, scale, showEndPrompt]);

  const handleTouchEnd = useCallback<TouchEventHandler<HTMLDivElement>>((event) => {
    if (showEndPrompt) {
      return;
    }

    lastTouchDistance.current = 0;

    if (event.touches.length === 1) {
      // 双指松开一指：剩下那根手指接着平移
      const touch = event.touches[0];
      touchStart.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
      touchDragStart.current = { x: touch.clientX - position.x, y: touch.clientY - position.y };
      setIsDragging(scale > 1);
      return;
    }

    setIsDragging(false);
    // 双指缩小到 1 以下：松手回到适应屏幕
    if (scale < 1) {
      setScale(1);
      setPosition({ x: 0, y: 0 });
    }

    const start = touchStart.current;
    const end = event.changedTouches?.[0];
    touchStart.current = null;
    if (!start || !end) {
      setDrag(REST);
      return;
    }
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    const duration = Date.now() - start.time;

    if (axis.current === 'horizontal') {
      const release = resolveHorizontalRelease(dx, duration, viewportSize().width);
      if (release === 'cancel') {
        settle({ x: 0, y: 0 });
        return;
      }
      const width = viewportSize().width;
      if (release === 'next') {
        // 有下一张：先滑出再切换；没有（最后一张 / 需要加载更多）：直接交给 onNext（结束弹窗 / 加载）并回弹
        if (canGoNext) settle({ x: -width - 16, y: 0 }, () => void onNext());
        else {
          void onNext();
          settle({ x: 0, y: 0 });
        }
      } else if (canGoPrevious) {
        settle({ x: width + 16, y: 0 }, onPrevious);
      } else {
        onPrevious();
        settle({ x: 0, y: 0 });
      }
      return;
    }

    if (axis.current === 'down') {
      if (shouldDismissOnRelease(dy, duration)) {
        setDrag(REST);
        onClose();
      } else {
        settle({ x: 0, y: 0 });
      }
      return;
    }

    if (gestureConsumed.current || axis.current === 'locked') {
      return;
    }

    const touchTarget = event.target as HTMLElement | null;
    if (touchTarget?.closest('button')) {
      return;
    }

    if (!useTouchInteractions) return;

    // 点击：双击放大 / 还原；单击（等双击窗口过去）切换控件显示
    const tap: TapPoint = { x: end.clientX, y: end.clientY, time: Date.now() };
    if (isDoubleTap(lastTap.current, tap)) {
      lastTap.current = null;
      if (singleTapTimer.current !== null) window.clearTimeout(singleTapTimer.current);
      singleTapTimer.current = null;
      toggleZoomAt(tap.x, tap.y);
      return;
    }
    lastTap.current = tap;
    if (singleTapTimer.current !== null) window.clearTimeout(singleTapTimer.current);
    singleTapTimer.current = window.setTimeout(() => {
      singleTapTimer.current = null;
      onToggleControls();
    }, DOUBLE_TAP_MS);
  }, [canGoNext, canGoPrevious, onClose, onNext, onPrevious, onToggleControls, position, scale, settle, showEndPrompt, toggleZoomAt, useTouchInteractions]);

  const handleTouchCancel = useCallback<TouchEventHandler<HTMLDivElement>>(() => {
    touchStart.current = null;
    lastTouchDistance.current = 0;
    setIsDragging(false);
    settle({ x: 0, y: 0 });
  }, [settle]);

  return {
    viewState: {
      scale,
      rotation,
      position,
      isDragging,
      drag,
    },
    resetView,
    handleZoomIn,
    handleZoomOut,
    handleWheelZoomIn,
    handleWheelZoomOut,
    handleRotate,
    stageHandlers: {
      onMouseDown: handleMouseDown,
      onMouseMove: handleMouseMove,
      onMouseUp: handleMouseUp,
      onDoubleClick: handleDoubleClick,
    } satisfies ViewerStageHandlers,
    rootTouchHandlers: {
      onTouchStart: handleTouchStart,
      onTouchMove: handleTouchMove,
      onTouchEnd: handleTouchEnd,
      onTouchCancel: handleTouchCancel,
    } satisfies ViewerRootTouchHandlers,
  };
}
