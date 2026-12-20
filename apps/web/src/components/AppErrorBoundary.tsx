import { Component, type ErrorInfo, type ReactNode } from 'react';
import { isChunkLoadError, reloadOnceForChunkError } from '../lib/chunk-reload';
import { reportClientError } from '../lib/error-reporter';

type AppErrorBoundaryProps = {
  children: ReactNode;
  /** 测试注入：自动刷新（默认按 sessionStorage 防循环刷新一次） */
  tryAutoReload?: () => boolean;
  /** 测试注入：用户点「刷新」 */
  onReload?: () => void;
};

type AppErrorBoundaryState = {
  error: unknown;
  kind: 'none' | 'reloading' | 'updated' | 'crashed';
};

/**
 * 顶层错误边界：页面 chunk 加载失败（多为部署后旧标签页）时先自动刷新一次；
 * 刷新过仍失败、或其它运行时错误，显示带「刷新」按钮的兜底页，而不是整页白屏。
 */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { error: null, kind: 'none' };

  static getDerivedStateFromError(error: unknown): Partial<AppErrorBoundaryState> {
    return { error, kind: isChunkLoadError(error) ? 'updated' : 'crashed' };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[moment-pic] 页面渲染出错', error, info.componentStack);
    reportClientError(isChunkLoadError(error) ? 'chunk' : 'boundary', error, info.componentStack?.trim().split('\n')[0]);
    if (isChunkLoadError(error)) {
      const reloading = (this.props.tryAutoReload ?? (() => reloadOnceForChunkError()))();
      if (reloading) this.setState({ kind: 'reloading' });
    }
  }

  private handleReload = () => {
    (this.props.onReload ?? (() => window.location.reload()))();
  };

  render() {
    const { kind } = this.state;
    if (kind === 'none') return this.props.children;

    const title = kind === 'crashed' ? '页面出错了' : '页面已更新';
    const description =
      kind === 'reloading'
        ? '检测到新版本，正在刷新…'
        : kind === 'updated'
          ? '应用刚刚更新过，刷新后即可继续浏览。'
          : '遇到了意外错误。刷新页面通常可以恢复，你的浏览进度不会丢失。';

    return (
      <div role="alert" data-app-error={kind} className="flex h-[100dvh] w-full items-center justify-center bg-background p-6 text-on-surface">
        <div className="mp-glass-panel flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl px-6 py-8 text-center">
          <p className="mp-eyebrow">Moment Pic</p>
          <h1 className="mp-title text-xl">{title}</h1>
          <p className="text-sm leading-relaxed text-on-surface-variant">{description}</p>
          {kind !== 'reloading' && (
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-2 flex h-10 items-center rounded-[10px] bg-primary px-5 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90"
            >
              刷新页面
            </button>
          )}
        </div>
      </div>
    );
  }
}
