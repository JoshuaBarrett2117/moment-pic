/**
 * 部署新版本后，旧标签页里按需加载的页面 chunk 已不存在（404），动态 import 失败。
 * 这里统一判断这类错误，并自动刷新一次拿到新的 index.html；用 sessionStorage 记录刷新时间，
 * 短时间内再次失败就不再刷新（避免死循环），交给 ErrorBoundary 显示兜底页。
 */

export const CHUNK_RELOAD_KEY = 'moment-pic:chunk-reload-at';
/** 两次自动刷新之间的最短间隔；间隔内再次失败视为刷新无效 */
export const CHUNK_RELOAD_WINDOW_MS = 30_000;

type ReloadStorage = Pick<Storage, 'getItem' | 'setItem'>;

type ReloadEnv = {
  storage?: ReloadStorage | null;
  reload?: () => void;
  now?: () => number;
};

const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Unable to preload CSS/i,
  /Loading chunk [\w-]+ failed/i,
  /Loading CSS chunk/i,
  /'text\/html' is not a valid JavaScript MIME type/i,
];

export const isChunkLoadError = (error: unknown): boolean => {
  if (!error) return false;
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? `${error.name}: ${error.message}`
        : typeof (error as { message?: unknown }).message === 'string'
          ? String((error as { message: string }).message)
          : '';
  if (!message) return false;
  if ((error as { name?: string }).name === 'ChunkLoadError') return true;
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
};

const sessionStorageOrNull = (): ReloadStorage | null => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

/**
 * 尝试自动刷新一次。返回 true 表示已触发刷新；false 表示刚刷新过（或无法记录），调用方应显示兜底页。
 */
export const reloadOnceForChunkError = (env: ReloadEnv = {}): boolean => {
  const storage = env.storage === undefined ? sessionStorageOrNull() : env.storage;
  const now = (env.now ?? Date.now)();
  const reload = env.reload ?? (() => window.location.reload());
  if (!storage) return false;
  try {
    const last = Number(storage.getItem(CHUNK_RELOAD_KEY) ?? 0);
    if (Number.isFinite(last) && last > 0 && now - last < CHUNK_RELOAD_WINDOW_MS) return false;
    storage.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    return false;
  }
  reload();
  return true;
};

type PreloadErrorEvent = Event & { payload?: unknown };

/**
 * 监听 Vite 的 `vite:preloadError`（动态 import 或其依赖加载失败时派发）。
 * 能刷新就 preventDefault 并刷新；刚刷新过则放行，让错误交给 ErrorBoundary。
 */
export const installChunkReloadHandler = (
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
  env: ReloadEnv = {},
): (() => void) => {
  const onPreloadError = (event: Event) => {
    if (reloadOnceForChunkError(env)) {
      event.preventDefault();
      return;
    }
    console.error('[moment-pic] 页面模块加载失败，自动刷新已用过一次', (event as PreloadErrorEvent).payload);
  };
  target.addEventListener('vite:preloadError', onPreloadError);
  return () => target.removeEventListener('vite:preloadError', onPreloadError);
};
