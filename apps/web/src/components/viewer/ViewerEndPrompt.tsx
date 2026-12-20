import { useEffect, useRef } from 'react';
import { Images } from 'lucide-react';
import { ThrottledImage } from '../ThrottledImage';
import { useModal } from '../../hooks/useModal';

export type ViewerNextAlbumStatus = 'ready' | 'loading' | 'none';

/** 结束弹窗里展示的下一个图集 */
export type ViewerNextAlbum = {
  id: string;
  name: string;
  coverUrl?: string | null;
  assetCount?: number | null;
};

type ViewerEndPromptProps = {
  /** ready：有下一个图集；loading：还在确认（按钮先禁用，确认后自动可点）；none：确实是最后一个 */
  nextAlbumStatus: ViewerNextAlbumStatus;
  /** 下一个图集的名字 / 封面 / 张数；拿不到时只显示文字 */
  nextAlbum?: ViewerNextAlbum | null;
  onDismiss: () => void;
  onEnterNextAlbum: () => void;
};

/**
 * 图集看完时的弹窗：显示下一个图集的封面、名字和张数。
 * 主按钮自动聚焦（Enter 进入）；Esc 取消；→ / 空格也算进入（和翻页同一个手势）。
 */
export function ViewerEndPrompt({
  nextAlbumStatus,
  nextAlbum = null,
  onDismiss,
  onEnterNextAlbum,
}: ViewerEndPromptProps) {
  const hasNext = nextAlbumStatus !== 'none';
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  // 查看器之内再套一层模态：焦点锁在弹窗里，关闭后回到查看器（Esc 在下面的捕获阶段处理）
  useModal(dialogRef, { initialFocusRef: primaryRef });
  const ready = nextAlbumStatus === 'ready';

  useEffect(() => {
    primaryRef.current?.focus({ preventScroll: true });
  }, [ready, hasNext]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onDismiss();
        return;
      }
      if (event.key === 'ArrowRight' && ready) {
        event.preventDefault();
        onEnterNextAlbum();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onDismiss, onEnterNextAlbum, ready]);

  return (
    <div className="fixed inset-0 z-[100000] flex items-end justify-center mp-scrim px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:items-center sm:pb-0" onClick={onDismiss}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="viewer-end-title"
        className="w-full max-w-md mp-glass-solid rounded-3xl p-6"
        onClick={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
        onTouchEnd={(event) => event.stopPropagation()}
      >
        <h3 id="viewer-end-title" className="font-headline text-xl font-bold text-white">当前图集已经结束</h3>
        {hasNext && nextAlbum ? (
          <div className="mt-4 flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-3">
            <div className="h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-white/10">
              {nextAlbum.coverUrl ? (
                <ThrottledImage src={nextAlbum.coverUrl} thumbnail={{ fit: 'cover' }} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-white/40"><Images className="h-6 w-6" /></div>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs text-white/60">下一个图集</p>
              <p className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug text-white">{nextAlbum.name}</p>
              {typeof nextAlbum.assetCount === 'number' && <p className="mt-1 text-xs tabular-nums text-white/60">{nextAlbum.assetCount} 张</p>}
            </div>
          </div>
        ) : (
          <p className="mt-3 text-sm leading-6 text-white/75">
            {hasNext ? '是否进入下一个图集继续浏览？' : '已经是最后一个图集了。'}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          {hasNext ? (
            <>
              <button
                onClick={onDismiss}
                className="min-h-11 rounded-full px-4 py-2 text-sm font-semibold text-white/75 transition-colors hover:bg-white/10"
              >
                取消
              </button>
              <button
                ref={primaryRef}
                onClick={onEnterNextAlbum}
                disabled={nextAlbumStatus !== 'ready'}
                aria-busy={nextAlbumStatus === 'loading'}
                className="min-h-11 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition-all hover:brightness-110 disabled:cursor-wait disabled:opacity-60 disabled:hover:brightness-100"
              >
                {nextAlbumStatus === 'loading' ? '正在查找下一个图集…' : '进入下一个图集'}
              </button>
            </>
          ) : (
            <button
              ref={primaryRef}
              onClick={onDismiss}
              className="min-h-11 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition-all hover:brightness-110"
            >
              知道了
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
