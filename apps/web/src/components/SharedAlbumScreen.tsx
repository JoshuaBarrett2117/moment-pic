import { type FC, type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Camera, Clock, ImageOff, Images, Loader2, LockKeyhole, Play, RefreshCw } from 'lucide-react';
import { authenticateAlbumShare, fetchSharedAlbumAssets, fetchSharedAlbumSession, useMobile } from '../hooks';
import type { AssetListItemDTO, SharedAlbumAuthDTO } from '../types/api';
import { formatShareExpiry, formatShareExpiryExact } from '../lib/share-expiry';
import { AssetTile } from './AssetTile';
import { ThrottledImage } from './ThrottledImage';
import { ViewerGallery } from './ViewerGallery';
import { VirtualGrid } from './VirtualGrid';

const PAGE_SIZE = 96;

type SharedAlbumScreenProps = {
  token: string;
};

type Phase = 'checking' | 'locked' | 'gone' | 'open';

const BRAND = 'Moment Pic';

/** 居中的玻璃卡片：锁屏、失效、加载失败共用。 */
const CenterCard: FC<{ children: ReactNode; label?: string }> = ({ children, label }) => (
  <div className="flex h-[100dvh] w-full items-center justify-center px-4">
    <section aria-label={label} className="mp-glass-panel w-full max-w-sm rounded-[20px] p-6 md:p-7">
      <p className="mp-eyebrow mb-5">{BRAND}</p>
      {children}
    </section>
  </div>
);

export const SharedAlbumScreen: FC<SharedAlbumScreenProps> = ({ token }) => {
  const isMobile = useMobile();
  const [phase, setPhase] = useState<Phase>('checking');
  const [password, setPassword] = useState('');
  const [auth, setAuth] = useState<SharedAlbumAuthDTO | null>(null);
  const [items, setItems] = useState<AssetListItemDTO[]>([]);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalItems, setTotalItems] = useState<number | null>(null);
  const [passwordError, setPasswordError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadedItemsRef = useRef<AssetListItemDTO[]>([]);
  const loadingRef = useRef(false);
  const scrollRef = useRef<HTMLElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const hasMore = totalItems !== null && items.length < totalItems;
  const expiresLabel = useMemo(() => formatShareExpiry(auth?.expiresAt), [auth?.expiresAt]);
  const expiresTitle = useMemo(() => formatShareExpiryExact(auth?.expiresAt), [auth?.expiresAt]);

  const loadPage = useCallback(async (page: number, append: boolean): Promise<boolean> => {
    if (loadingRef.current) return false;
    loadingRef.current = true;
    if (append) setIsLoadingMore(true);
    const result = await fetchSharedAlbumAssets(token, { page, pageSize: PAGE_SIZE });
    loadingRef.current = false;
    setIsLoadingMore(false);
    if (!result) {
      // 首页拿不到：链接已失效（Cookie 过期 / 分享被取消）；翻页失败只提示，不清空已加载内容
      if (!append) setLoadError('gone');
      else setLoadError('more');
      return false;
    }
    setLoadError('');
    setCurrentPage(result.pagination.page);
    setTotalItems(result.pagination.total);
    setItems((prev) => {
      if (!append) {
        loadedItemsRef.current = result.items;
        return result.items;
      }
      const prevIds = new Set(prev.map((item) => item.id));
      const merged = [...prev, ...result.items.filter((item) => !prevIds.has(item.id))];
      loadedItemsRef.current = merged;
      return merged;
    });
    return result.items.length > 0;
  }, [token]);

  // 刷新页面时，若本浏览器已输过密码（HttpOnly Cookie 仍有效），直接恢复
  useEffect(() => {
    let cancelled = false;
    void fetchSharedAlbumSession(token).then(async (session) => {
      if (cancelled) return;
      if (!session) {
        setPhase('locked');
        return;
      }
      setAuth(session);
      setPhase('open');
      await loadPage(1, false);
    });
    return () => { cancelled = true; };
  }, [loadPage, token]);

  const handleAuthenticate = async (event?: FormEvent) => {
    event?.preventDefault();
    setPasswordError('');
    if (!password.trim()) {
      setPasswordError('请输入分享密码');
      return;
    }
    setIsAuthenticating(true);
    const result = await authenticateAlbumShare(token, password);
    setIsAuthenticating(false);
    if (!result.ok) {
      if (result.reason === 'gone') setPhase('gone');
      else setPasswordError(result.reason === 'password' ? '密码不正确，请重新输入' : result.reason === 'rate-limited' ? '尝试次数过多，请稍后再试' : '网络异常，请稍后重试');
      return;
    }
    setAuth(result.auth);
    setPhase('open');
    await loadPage(1, false);
  };

  const handleLoadMore = useCallback(async (): Promise<boolean> => {
    if (loadingRef.current || totalItems === null || loadedItemsRef.current.length >= totalItems) return false;
    return loadPage(currentPage + 1, true);
  }, [currentPage, loadPage, totalItems]);

  // 滚动到底部附近自动加载下一页
  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || !hasMore || phase !== 'open') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void handleLoadMore();
    }, { root: scrollRef.current, rootMargin: '600px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [handleLoadMore, hasMore, phase, items.length]);

  if (phase === 'checking') {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center text-on-surface-variant" role="status">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        正在打开分享…
      </div>
    );
  }

  if (phase === 'gone' || (phase === 'open' && loadError === 'gone')) {
    return (
      <CenterCard label="分享已失效">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant">
          <Clock className="h-6 w-6" />
        </div>
        <h1 className="mp-title mt-4 text-xl">分享链接已失效</h1>
        <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">链接可能已过期，或已被分享者取消。请联系分享者重新获取链接。</p>
      </CenterCard>
    );
  }

  if (phase === 'locked' || !auth) {
    return (
      <CenterCard label="输入分享密码">
        <form onSubmit={(event) => void handleAuthenticate(event)} noValidate>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
              <LockKeyhole className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="mp-title text-xl">查看分享图集</h1>
              <p className="mt-1 text-[13px] text-on-surface-variant">这个图集设置了访问密码</p>
            </div>
          </div>
          <label htmlFor="share-password" className="mt-6 block text-[13px] font-medium text-on-surface-variant">
            分享密码
          </label>
          <input
            id="share-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            autoFocus
            autoComplete="off"
            placeholder="输入分享者给你的密码"
            aria-invalid={Boolean(passwordError)}
            aria-describedby={passwordError ? 'share-password-error' : undefined}
            className="mt-2 h-11 w-full rounded-[12px] border border-outline-variant bg-surface-container-low px-3.5 text-[15px] text-on-surface placeholder:text-outline transition-colors focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          />
          {passwordError && (
            <p id="share-password-error" role="alert" className="mt-2 text-[13px] text-error">
              {passwordError}
            </p>
          )}
          <button
            type="submit"
            disabled={isAuthenticating}
            className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-primary px-4 text-[15px] font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isAuthenticating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            进入图集
            {!isAuthenticating && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>
      </CenterCard>
    );
  }

  const cover = items[0];
  const metaParts = [totalItems !== null ? `${totalItems} 张照片` : null, expiresLabel || null].filter(Boolean);

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden">
      <main
        ref={scrollRef}
        className="custom-scrollbar h-full overflow-y-auto px-3 pb-[calc(env(safe-area-inset-bottom)+2.5rem)] pt-[calc(env(safe-area-inset-top)+0.75rem)] md:px-6 md:pt-5"
      >
        <header className="relative overflow-hidden rounded-[18px] border border-outline-variant">
          <div
            aria-hidden="true"
            className="absolute -inset-8 bg-cover bg-center"
            style={{
              backgroundImage: cover ? `url("${cover.thumbnailUrl}")` : undefined,
              filter: 'var(--mp-banner-filter, blur(28px) brightness(0.6) saturate(1.2))',
            }}
          />
          <div aria-hidden="true" className="absolute inset-0" style={{ background: 'var(--mp-banner-overlay, linear-gradient(180deg, rgba(7,7,8,0.15), rgba(7,7,8,0.78)))' }} />
          <div className="relative flex flex-col gap-4 p-4 md:flex-row md:items-end md:gap-6 md:p-7">
            <p className="mp-eyebrow absolute left-4 top-4 md:left-7 md:top-6">{BRAND} · 分享</p>
            <div className="mt-8 flex items-end gap-4 md:mt-8 md:gap-6">
              <div className="mp-cover-card h-28 w-[5.6rem] shrink-0 md:h-44 md:w-36">
                {cover ? (
                  <ThrottledImage src={cover.thumbnailUrl} thumbnail={{ fit: 'cover' }} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-surface-container-high text-outline">
                    <Camera className="h-8 w-8" />
                  </div>
                )}
              </div>
              <div className="min-w-0 pb-1">
                <h1 className="mp-title line-clamp-2 text-[22px] leading-tight md:text-[32px]">{auth.name}</h1>
                {metaParts.length > 0 && (
                  <p className="mt-2 text-[13px] tabular-nums text-on-surface-variant" title={expiresTitle}>
                    {metaParts.join(' · ')}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 md:ml-auto">
              <button
                type="button"
                onClick={() => setSelectedImageIndex(0)}
                disabled={items.length === 0}
                className="flex h-10 items-center gap-2 rounded-[10px] bg-primary px-4 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                开始浏览
              </button>
            </div>
          </div>
        </header>

        <div className="mt-4 md:mt-6">
          {totalItems === null ? (
            <div className="grid gap-2.5 md:gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile ? 104 : 200}px, 1fr))` }} aria-hidden="true">
              {Array.from({ length: isMobile ? 9 : 12 }, (_, index) => (
                <div key={index} className="aspect-square animate-pulse rounded-[var(--mp-radius-card)] bg-surface-container-high" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center gap-3 text-on-surface-variant">
              <Images className="h-8 w-8 text-outline" />
              <p>这个图集里还没有照片</p>
            </div>
          ) : (
            <VirtualGrid
              items={items}
              getKey={(asset) => asset.id}
              renderItem={(asset, index) => <AssetTile asset={asset} onOpen={() => setSelectedImageIndex(index)} />}
              minItemWidth={isMobile ? 104 : 200}
              gap={isMobile ? 6 : 12}
              estimateRowHeight={(itemWidth) => itemWidth}
              scrollElementRef={scrollRef}
              ariaLabel={`${auth.name} 的照片`}
            />
          )}
          {hasMore && <div ref={sentinelRef} className="h-2 w-full" />}
          {isLoadingMore && (
            <div className="mt-8 flex justify-center text-outline" role="status" aria-label="正在加载更多">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          )}
          {loadError === 'more' && (
            <div className="mt-8 flex flex-col items-center gap-3 text-on-surface-variant">
              <p className="flex items-center gap-2 text-sm"><ImageOff className="h-4 w-4" />加载更多照片失败</p>
              <button type="button" onClick={() => void handleLoadMore()} className="flex h-9 items-center gap-2 rounded-[10px] border border-outline-variant mp-glass-panel px-3 text-sm text-on-surface">
                <RefreshCw className="h-4 w-4" />
                重试
              </button>
            </div>
          )}
        </div>
      </main>

      {selectedImageIndex !== null && (
        <ViewerGallery
          items={items}
          isOpen
          initialIndex={selectedImageIndex}
          onClose={() => setSelectedImageIndex(null)}
          onRequestMoreItems={handleLoadMore}
          hasMoreItems={hasMore}
          isLoadingMoreItems={isLoadingMore}
          defaultQualityPreset="balanced"
          lanQualityPreset="original"
          network={auth.network ?? null}
          preloadBefore={1}
          preloadAfter={2}
        />
      )}
    </div>
  );
};
