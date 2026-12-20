/** 查看器触摸手势的纯计算部分（与 React 无关，便于测试）。 */

export type SwipeAxis = 'none' | 'horizontal' | 'down' | 'locked';

/** 手指移动超过这个距离才判定方向 */
export const AXIS_LOCK_PX = 8;
/** 下滑关闭：距离阈值 / 快速下滑的最小距离 */
export const DISMISS_DISTANCE_PX = 120;
export const DISMISS_MIN_FLICK_PX = 40;
/** 左右切换：距离占屏宽比例 / 快速滑动的最小距离 */
export const SWIPE_DISTANCE_RATIO = 0.22;
export const SWIPE_MIN_FLICK_PX = 30;
/** 快速滑动的速度阈值（px/ms） */
export const FLICK_VELOCITY = 0.45;
/** 双击判定 */
export const DOUBLE_TAP_MS = 280;
export const DOUBLE_TAP_SLOP_PX = 30;
export const DOUBLE_TAP_SCALE = 2.5;
/** 没有相邻图时的橡皮筋阻尼 */
export const EDGE_RESISTANCE = 0.35;

/** 第一次明显移动时锁定方向：横向 = 切换，向下 = 关闭，向上 = 不处理。 */
export const resolveSwipeAxis = (dx: number, dy: number): SwipeAxis => {
  if (Math.abs(dx) < AXIS_LOCK_PX && Math.abs(dy) < AXIS_LOCK_PX) return 'none';
  if (Math.abs(dx) >= Math.abs(dy)) return 'horizontal';
  return dy > 0 ? 'down' : 'locked';
};

/** 跟手位移：方向上没有下一张时加阻尼（橡皮筋），提示到头了。 */
export const resolveDragOffset = (dx: number, canGoPrev: boolean, canGoNext: boolean): number => {
  if (dx > 0 && !canGoPrev) return dx * EDGE_RESISTANCE;
  if (dx < 0 && !canGoNext) return dx * EDGE_RESISTANCE;
  return dx;
};

export type HorizontalRelease = 'next' | 'previous' | 'cancel';

/** 松手：距离超过屏宽 22%，或快速滑动（≥0.45px/ms 且 ≥30px）就切换，否则回弹。 */
export const resolveHorizontalRelease = (dx: number, durationMs: number, viewportWidth: number): HorizontalRelease => {
  const velocity = Math.abs(dx) / Math.max(1, durationMs);
  const far = Math.abs(dx) > viewportWidth * SWIPE_DISTANCE_RATIO;
  const flick = velocity >= FLICK_VELOCITY && Math.abs(dx) >= SWIPE_MIN_FLICK_PX;
  if (!far && !flick) return 'cancel';
  return dx < 0 ? 'next' : 'previous';
};

/** 下滑松手：超过 120px，或快速下滑（≥40px）就关闭。 */
export const shouldDismissOnRelease = (dy: number, durationMs: number): boolean => {
  if (dy <= 0) return false;
  const velocity = dy / Math.max(1, durationMs);
  return dy > DISMISS_DISTANCE_PX || (velocity >= FLICK_VELOCITY && dy >= DISMISS_MIN_FLICK_PX);
};

/** 下拉时背景的不透明度：拉得越远越透明，最低 0.35。 */
export const dismissBackdropOpacity = (dy: number): number => Math.max(0.35, 1 - Math.max(0, dy) / 400);

export type TapPoint = { x: number; y: number; time: number };

export const isDoubleTap = (previous: TapPoint | null, current: TapPoint): boolean =>
  previous !== null
  && current.time - previous.time <= DOUBLE_TAP_MS
  && Math.hypot(current.x - previous.x, current.y - previous.y) <= DOUBLE_TAP_SLOP_PX;

/**
 * 以点击点为中心放大：图片按 `translate(pos) scale(s)` 绕自身中心（≈ 视口中心 c）变换，
 * 要让点击点 t 放大后仍在原处：pos = (1 - s) · (t - c)。
 */
export const zoomAtPoint = (
  point: { x: number; y: number },
  viewport: { width: number; height: number },
  scale: number,
): { x: number; y: number } => ({
  x: Math.round((1 - scale) * (point.x - viewport.width / 2)) || 0,
  y: Math.round((1 - scale) * (point.y - viewport.height / 2)) || 0,
});
