import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dismissBackdropOpacity,
  isDoubleTap,
  resolveDragOffset,
  resolveHorizontalRelease,
  resolveSwipeAxis,
  shouldDismissOnRelease,
  zoomAtPoint,
} from './viewer-swipe';
import { resolveLoadFailure } from './viewer-load-failure';

test('滑动方向：小于 8px 不锁定；横向为切换，向下为关闭，向上不处理', () => {
  assert.equal(resolveSwipeAxis(3, 4), 'none');
  assert.equal(resolveSwipeAxis(-30, 10), 'horizontal');
  assert.equal(resolveSwipeAxis(5, 40), 'down');
  assert.equal(resolveSwipeAxis(5, -40), 'locked');
});

test('跟手位移：没有相邻图时橡皮筋阻尼', () => {
  assert.equal(resolveDragOffset(-100, true, true), -100);
  assert.equal(resolveDragOffset(-100, true, false), -35);
  assert.equal(resolveDragOffset(100, false, true), 35);
});

test('松手：超过屏宽 22% 或快速滑动才切换，否则回弹', () => {
  assert.equal(resolveHorizontalRelease(-100, 600, 390), 'next', '100 > 390×0.22');
  assert.equal(resolveHorizontalRelease(80, 600, 390), 'cancel', '慢且短');
  assert.equal(resolveHorizontalRelease(60, 100, 390), 'previous', '快速轻扫');
  assert.equal(resolveHorizontalRelease(-20, 10, 390), 'cancel', '太短不算轻扫');
});

test('下滑关闭：超过 120px 或快速下滑；背景透明度随距离降低', () => {
  assert.equal(shouldDismissOnRelease(130, 800), true);
  assert.equal(shouldDismissOnRelease(60, 80), true);
  assert.equal(shouldDismissOnRelease(60, 800), false);
  assert.equal(shouldDismissOnRelease(-200, 100), false);
  assert.equal(dismissBackdropOpacity(0), 1);
  assert.equal(dismissBackdropOpacity(200), 0.5);
  assert.equal(dismissBackdropOpacity(1000), 0.35);
});

test('双击判定与以点击点为中心放大', () => {
  assert.equal(isDoubleTap(null, { x: 0, y: 0, time: 0 }), false);
  assert.equal(isDoubleTap({ x: 100, y: 100, time: 0 }, { x: 110, y: 105, time: 200 }), true);
  assert.equal(isDoubleTap({ x: 100, y: 100, time: 0 }, { x: 110, y: 105, time: 400 }), false);
  assert.equal(isDoubleTap({ x: 100, y: 100, time: 0 }, { x: 200, y: 100, time: 100 }), false);
  // 点在中心：不平移；点在右下：图片往左上移，让该点留在原处
  assert.deepEqual(zoomAtPoint({ x: 195, y: 422 }, { width: 390, height: 844 }, 2.5), { x: 0, y: 0 });
  assert.deepEqual(zoomAtPoint({ x: 295, y: 522 }, { width: 390, height: 844 }, 2.5), { x: -150, y: -150 });
});

test('加载失败：原图第一次失败自动降级为预览，预览也失败才进错误态', () => {
  const first = resolveLoadFailure(null, 'a', 'original');
  assert.deepEqual(first, { imageId: 'a', stage: 'fallback' });
  assert.deepEqual(resolveLoadFailure(first, 'a', 'high'), { imageId: 'a', stage: 'failed' });
  assert.deepEqual(resolveLoadFailure(null, 'b', 'balanced'), { imageId: 'b', stage: 'failed' });
  assert.deepEqual(resolveLoadFailure(first, 'c', 'original'), { imageId: 'c', stage: 'fallback' }, '换了一张图重新计');
});
