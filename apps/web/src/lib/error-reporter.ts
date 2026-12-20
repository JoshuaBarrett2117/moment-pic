/**
 * 前端错误上报：window.onerror、未处理的 Promise 拒绝、AppErrorBoundary 捕获的渲染错误
 * 发到 POST /api/v1/client-errors（服务端限流后只写日志）。
 * 每个页面生命周期最多报 MAX_REPORTS 条，同一条消息只报一次；浏览器扩展脚本、跨域 "Script error." 忽略。
 */
export type ClientErrorKind = 'error' | 'unhandledrejection' | 'boundary' | 'chunk';
export type ClientErrorReport = { kind: ClientErrorKind; message: string; stack?: string; source?: string; page?: string };

export const CLIENT_ERROR_ENDPOINT = '/api/v1/client-errors';
export const MAX_REPORTS = 5;

const IGNORED = [/^Script error\.?$/i, /ResizeObserver loop/i, /^AbortError/i, /The (operation|user) (was|aborted)/i];
const EXTENSION_SOURCE = /^(chrome|moz|safari(-web)?)-extension:/i;

export const describeError = (error: unknown): { message: string; stack?: string } => {
  if (error instanceof Error) return { message: `${error.name}: ${error.message}`, stack: error.stack };
  if (typeof error === 'string') return { message: error };
  try {
    return { message: JSON.stringify(error) ?? String(error) };
  } catch {
    return { message: String(error) };
  }
};

export const shouldReport = (report: Pick<ClientErrorReport, 'message' | 'source' | 'stack'>): boolean => {
  if (!report.message.trim()) return false;
  if (IGNORED.some((pattern) => pattern.test(report.message))) return false;
  if (report.source && EXTENSION_SOURCE.test(report.source)) return false;
  if (report.stack && EXTENSION_SOURCE.test(report.stack.split('\n').find((line) => /:\d+:\d+/.test(line))?.trim().replace(/^at\s+(.*\()?/, '') ?? '')) return false;
  return true;
};

type Sender = (body: string) => void;
const defaultSender: Sender = (body) => {
  void fetch(CLIENT_ERROR_ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true, credentials: 'same-origin' }).catch(() => undefined);
};

export const createErrorReporter = (send: Sender = defaultSender, max = MAX_REPORTS) => {
  const seen = new Set<string>();
  let count = 0;
  return (report: ClientErrorReport): boolean => {
    if (count >= max || !shouldReport(report)) return false;
    const key = `${report.kind}|${report.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    count += 1;
    send(JSON.stringify({ ...report, page: report.page ?? (typeof location !== 'undefined' ? location.pathname : undefined) }));
    return true;
  };
};

let reporter: ReturnType<typeof createErrorReporter> | null = null;

export const reportClientError = (kind: ClientErrorKind, error: unknown, source?: string) => {
  reporter ??= createErrorReporter();
  const { message, stack } = describeError(error);
  return reporter({ kind, message, stack, source });
};

export const installErrorReporter = (target: Window = window) => {
  target.addEventListener('error', (event) => {
    // 资源加载失败（img / script）不是 ErrorEvent，也不冒泡到 window，这里只处理脚本错误
    if (!(event instanceof ErrorEvent)) return;
    reportClientError('error', event.error ?? event.message, event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined);
  });
  target.addEventListener('unhandledrejection', (event) => {
    reportClientError('unhandledrejection', event.reason);
  });
};
