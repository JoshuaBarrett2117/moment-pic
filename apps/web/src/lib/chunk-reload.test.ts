import assert from 'node:assert/strict';
import test from 'node:test';
import { CHUNK_RELOAD_KEY, CHUNK_RELOAD_WINDOW_MS, installChunkReloadHandler, isChunkLoadError, reloadOnceForChunkError } from './chunk-reload';

const memoryStorage = () => {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), map };
};

test('isChunkLoadError 识别各浏览器的动态 import 失败文案', () => {
  assert.equal(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: http://x/assets/SettingsScreen-abc.js')), true);
  assert.equal(isChunkLoadError(new TypeError('error loading dynamically imported module')), true);
  assert.equal(isChunkLoadError(new TypeError('Importing a module script failed.')), true);
  assert.equal(isChunkLoadError(new Error('Unable to preload CSS for /assets/x.css')), true);
  assert.equal(isChunkLoadError({ name: 'ChunkLoadError', message: 'x' }), true);
  assert.equal(isChunkLoadError(new Error('Cannot read properties of undefined')), false);
  assert.equal(isChunkLoadError(null), false);
});

test('reloadOnceForChunkError 只在窗口期内刷新一次，过期后可再次刷新', () => {
  const storage = memoryStorage();
  let reloads = 0;
  let now = 1_000_000;
  const env = { storage, reload: () => { reloads += 1; }, now: () => now };
  assert.equal(reloadOnceForChunkError(env), true);
  assert.equal(reloads, 1);
  assert.equal(storage.map.get(CHUNK_RELOAD_KEY), String(now));
  now += 5_000;
  assert.equal(reloadOnceForChunkError(env), false, '刚刷新过不再刷新，避免死循环');
  assert.equal(reloads, 1);
  now += CHUNK_RELOAD_WINDOW_MS;
  assert.equal(reloadOnceForChunkError(env), true, '窗口期过后（如下一次部署）可再次自动刷新');
  assert.equal(reloads, 2);
});

test('reloadOnceForChunkError 无 sessionStorage 时不刷新（交给兜底页）', () => {
  let reloads = 0;
  assert.equal(reloadOnceForChunkError({ storage: null, reload: () => { reloads += 1; } }), false);
  const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined };
  assert.equal(reloadOnceForChunkError({ storage: throwing, reload: () => { reloads += 1; } }), false);
  assert.equal(reloads, 0);
});

test('installChunkReloadHandler 拦截 vite:preloadError：首次刷新并 preventDefault，再次失败放行', () => {
  const target = new EventTarget();
  const storage = memoryStorage();
  let reloads = 0;
  const originalError = console.error;
  console.error = () => undefined;
  const dispose = installChunkReloadHandler(target as unknown as Window, { storage, reload: () => { reloads += 1; }, now: () => 42_000 });
  try {
    const first = new Event('vite:preloadError', { cancelable: true });
    target.dispatchEvent(first);
    assert.equal(first.defaultPrevented, true);
    assert.equal(reloads, 1);
    const second = new Event('vite:preloadError', { cancelable: true });
    target.dispatchEvent(second);
    assert.equal(second.defaultPrevented, false, '放行后 Vite 会抛出错误，由 ErrorBoundary 显示兜底页');
    assert.equal(reloads, 1);
  } finally {
    dispose();
    console.error = originalError;
  }
  const third = new Event('vite:preloadError', { cancelable: true });
  target.dispatchEvent(third);
  assert.equal(reloads, 1, '卸载后不再处理');
});
