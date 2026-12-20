import assert from 'node:assert/strict';
import test from 'node:test';
import { getViewerHintLines, hasSeenViewerHints, markViewerHintsSeen, VIEWER_HINTS_SEEN_KEY } from './viewer-hints';

test('查看器操作提示每台设备只自动显示一次', () => {
  const map = new Map<string, string>();
  const storage = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value) };
  assert.equal(hasSeenViewerHints(storage), false);
  markViewerHintsSeen(storage);
  assert.equal(map.get(VIEWER_HINTS_SEEN_KEY), '1');
  assert.equal(hasSeenViewerHints(storage), true);
});

test('无法读写 localStorage 时不自动弹出提示', () => {
  assert.equal(hasSeenViewerHints(null), true);
  const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.equal(hasSeenViewerHints(throwing), true);
  assert.doesNotThrow(() => markViewerHintsSeen(throwing));
});

test('触屏与桌面的提示内容不同', () => {
  assert.ok(getViewerHintLines(false).some((line) => line.keys === 'Esc'));
  assert.ok(getViewerHintLines(true).some((line) => line.keys === '左右滑动'));
  assert.ok(!getViewerHintLines(true).some((line) => line.keys === 'Esc'));
});
