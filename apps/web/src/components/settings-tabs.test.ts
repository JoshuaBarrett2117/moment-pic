import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveScrollFade } from './SettingsTabs';

test('设置标签横向滚动：还有内容的一侧显示渐隐', () => {
  assert.deepEqual(resolveScrollFade(0, 360, 360), { start: false, end: false }, '放得下时两端都不渐隐');
  assert.deepEqual(resolveScrollFade(0, 360, 560), { start: false, end: true });
  assert.deepEqual(resolveScrollFade(100, 360, 560), { start: true, end: true });
  assert.deepEqual(resolveScrollFade(200, 360, 560), { start: true, end: false });
});
