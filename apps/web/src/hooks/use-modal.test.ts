import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTrapTarget } from './useModal';
import { resolveViewerKey } from '../components/viewer/useViewerDesktopControls';

test('焦点陷阱：首尾循环，焦点在外面时拉回', () => {
  const items = ['a', 'b', 'c'];
  assert.equal(resolveTrapTarget(items, 'c', false), 'a', '最后一个按 Tab 回到第一个');
  assert.equal(resolveTrapTarget(items, 'a', true), 'c', '第一个按 Shift+Tab 到最后一个');
  assert.equal(resolveTrapTarget(items, 'b', false), null, '中间交给浏览器');
  assert.equal(resolveTrapTarget(items, null, false), 'a', '焦点不在弹层里');
  assert.equal(resolveTrapTarget(items, null, true), 'c');
  assert.equal(resolveTrapTarget([], null, false), null);
});

test('查看器快捷键：← → Esc + − 0 F Home End；带修饰键不处理', () => {
  const key = (k: string, mods: Partial<KeyboardEvent> = {}) => resolveViewerKey({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods });
  assert.equal(key('ArrowLeft'), 'previous');
  assert.equal(key('ArrowRight'), 'next');
  assert.equal(key('Escape'), 'close');
  assert.equal(key('+'), 'zoomIn');
  assert.equal(key('='), 'zoomIn');
  assert.equal(key('-'), 'zoomOut');
  assert.equal(key('0'), 'reset');
  assert.equal(key('f'), 'fullscreen');
  assert.equal(key('Home'), 'first');
  assert.equal(key('End'), 'last');
  assert.equal(key('a'), null);
  assert.equal(key('-', { ctrlKey: true }), null, 'Ctrl − 是浏览器缩放');
});
