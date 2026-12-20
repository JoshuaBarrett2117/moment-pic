import { type ImgHTMLAttributes, useEffect, useRef, useState } from 'react';
import { isScrollingRecently, observeVisibility } from '../lib/visibility-observer';
import { neededThumbnailPx, pickThumbnailTier, type ThumbnailFit, type ThumbnailTier, thumbnailUrlForTier } from '../lib/asset-thumbnail';

type ThrottledImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src: string;
  /**
   * 传入时 src 视为缩略图基础 URL：进入视口时按元素实际尺寸 × devicePixelRatio 选 360 / 720 / 1080 档，
   * 窗口尺寸或缩放变化后只升档不降档。不用 srcset：Chromium 在两档之间按几何平均取较小档，
   * DPR 1.25 等非整数缩放下会选到放大发虚的那一档。
   */
  thumbnail?: { fit: ThumbnailFit };
};

const VISIBLE_DEBOUNCE_MS = 250;
const MAX_RETRIES = 2;
const TRANSPARENT_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const measureTier = (node: HTMLElement | null): ThumbnailTier => {
  if (!node || typeof window === 'undefined') return pickThumbnailTier(0);
  const rect = node.getBoundingClientRect();
  return pickThumbnailTier(neededThumbnailPx(rect.width, rect.height, window.devicePixelRatio || 1));
};

/**
 * 进入视口即加载；只有在快速滚动中进入视口时才等 250ms（滚过去就不发请求）。
 * 所有图片共享一个 IntersectionObserver。失败最多重试 2 次（1s、2s 退避）。
 */
export function ThrottledImage({ src, onError, thumbnail, ...props }: ThrottledImageProps) {
  const ref = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [tier, setTier] = useState<ThumbnailTier | null>(null);
  const fit = thumbnail?.fit;

  useEffect(() => {
    setAttempt(0);
  }, [src]);

  useEffect(() => {
    const node = ref.current;
    if (!node || visible) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
    };
    const reveal = () => {
      if (fit) setTier(measureTier(ref.current));
      setVisible(true);
    };
    const stop = observeVisibility(node, (isIntersecting) => {
      clear();
      if (!isIntersecting) return;
      if (!isScrollingRecently()) {
        reveal();
        return;
      }
      timer = setTimeout(reveal, VISIBLE_DEBOUNCE_MS);
    });
    return () => {
      stop();
      clear();
    };
  }, [visible, fit]);

  // 窗口尺寸 / 浏览器缩放变化：重新量，只升档（降档会再下载一次，没有收益）
  useEffect(() => {
    if (!fit || !visible) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const next = measureTier(ref.current);
        setTier((current) => (current === null || next > current ? next : current));
      }, 200);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (timer) clearTimeout(timer);
    };
  }, [fit, visible]);

  const resolvedSrc = fit ? thumbnailUrlForTier(src, tier ?? pickThumbnailTier(0), fit) : src;
  const effectiveSrc = !visible ? TRANSPARENT_PIXEL : attempt === 0 ? resolvedSrc : `${resolvedSrc}${resolvedSrc.includes('?') ? '&' : '?'}retry=${attempt}`;

  return (
    <img
      {...props}
      ref={ref}
      src={effectiveSrc}
      decoding="async"
      onError={(event) => {
        if (!visible) return;
        if (attempt < MAX_RETRIES) {
          const next = attempt + 1;
          setTimeout(() => setAttempt(next), next * 1000);
          return;
        }
        onError?.(event);
      }}
    />
  );
}
