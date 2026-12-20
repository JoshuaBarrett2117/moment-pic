import { type ReactNode, useEffect, useRef, useState } from 'react';
import { m } from 'motion/react';
import { MoreHorizontal } from 'lucide-react';
import { ThrottledImage } from '../ThrottledImage';
import { useMediaQuery } from '../../hooks/useResponsive';
import { galleryCardItemVariants } from './gallery-card-motion';
import { COMPACT_CARD_QUERY } from './card-size';
import { useLongPress } from './use-long-press';

/** 卡片上的操作（分享、收藏…）：桌面悬停时显示为图标按钮，触屏收进「⋯」菜单 / 长按菜单。 */
export type CoverCardAction = {
  key: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  /** 开关类操作（收藏）当前是否开启 */
  pressed?: boolean;
  /** 悬停按钮的颜色类 */
  className?: string;
};

type CoverCardProps = {
  title: string;
  meta: ReactNode;
  coverUrl: string | null;
  placeholderIcon: ReactNode;
  /** 左上角小标签（智能相册的套数等） */
  tag?: ReactNode;
  /** 右上角常驻标记（收藏星标） */
  badge?: ReactNode;
  /** 卡片操作：悬停按钮（桌面）/ 菜单（触屏） */
  actions?: CoverCardAction[];
  /** 封面上方的提示（扫描错误等），显示在卡片外 */
  notice?: ReactNode;
  onOpen: () => void;
  ariaLabel?: string;
  /** 在所属网格中的序号：决定级联入场延迟（只有前 12 张做级联） */
  index?: number;
  /** 自定义封面（智能相册拼贴），替代 coverUrl */
  cover?: ReactNode;
};

/**
 * 封面卡片。
 * - 常规：封面 4:5 铺满，标题叠在底部渐变上；
 * - 紧凑（手机窄屏）：封面 1:1，标题和张数放在图下，一行 3 张；
 * 纸感主题自动加相框（--mp-photo-frame）。
 */
export function CoverCard({ title, meta, coverUrl, placeholderIcon, tag, badge, actions, notice, onOpen, ariaLabel, index = 0, cover }: CoverCardProps) {
  const compact = useMediaQuery(COMPACT_CARD_QUERY);
  const canHover = useMediaQuery('(hover: hover)');
  const [menuOpen, setMenuOpen] = useState(false);
  const hasActions = Boolean(actions?.length);
  const longPress = useLongPress(() => {
    if (hasActions) setMenuOpen(true);
  });

  const coverNode = cover ?? (coverUrl ? (
    <ThrottledImage
      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      src={coverUrl}
      thumbnail={{ fit: 'cover' }}
      alt={title}
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center text-outline/40">{placeholderIcon}</div>
  ));

  const showHoverButtons = hasActions && canHover;
  const showMenuButton = hasActions && !canHover;

  return (
    <m.div variants={galleryCardItemVariants} custom={index} className="group relative" data-compact={compact || undefined}>
      {notice}
      <div className={`mp-cover-card mp-cv ${compact ? 'mp-cover-card-compact' : ''}`}>
        <button
          type="button"
          onClick={(event) => {
            if (longPress.consumeClick()) {
              event.preventDefault();
              return;
            }
            onOpen();
          }}
          {...longPress.handlers}
          onContextMenu={(event) => {
            // 触屏长按会触发系统菜单：有自己的菜单时拦下
            if (hasActions && !canHover) event.preventDefault();
          }}
          aria-label={ariaLabel ?? title}
          className="mp-no-callout block w-full text-left"
        >
          <div className={`relative w-full overflow-hidden bg-surface-container-high ${compact ? 'aspect-square' : 'aspect-[4/5]'}`}>
            {coverNode}
            {!compact && (
              <div className="mp-cover-caption pointer-events-none absolute inset-x-0 bottom-0 px-3.5 pb-3 pt-10">
                <h3 className={`truncate text-[15px] font-semibold leading-tight tracking-[0.04em] ${showMenuButton ? 'pr-8' : ''}`} title={title}>
                  {title}
                </h3>
                <p className="mp-on-photo-2 mt-1 text-xs tabular-nums">{meta}</p>
              </div>
            )}
          </div>
          {compact && (
            <div className={`px-1.5 pb-1.5 pt-1.5 ${showMenuButton ? 'pr-7' : ''}`}>
              <h3 className="truncate text-[13px] font-semibold leading-tight text-on-surface" title={title}>{title}</h3>
              <p className="mt-0.5 truncate text-[11px] tabular-nums text-on-surface-variant">{meta}</p>
            </div>
          )}
        </button>
        {tag && (
          <div className={`mp-photo-chip pointer-events-none absolute rounded-full font-medium ${compact ? 'left-1.5 top-1.5 px-1.5 py-px text-[10px]' : 'left-2.5 top-2.5 px-2 py-0.5 text-[11px]'}`}>
            {tag}
          </div>
        )}
        {badge && (
          <div className={`pointer-events-none absolute ${compact ? 'right-1.5 top-1.5' : 'right-2.5 top-2.5'} transition-opacity duration-200 ${showHoverButtons ? 'group-hover:opacity-0 group-focus-within:opacity-0' : ''}`}>
            {badge}
          </div>
        )}
        {showHoverButtons && (
          <div className="pointer-events-none absolute right-2.5 top-2.5 flex gap-2 opacity-0 transition-opacity duration-200 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
            {actions!.map((action) => (
              <button
                key={action.key}
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  action.onSelect();
                }}
                className={`mp-hit flex h-8 w-8 items-center justify-center mp-photo-btn rounded-full transition-colors ${action.className ?? 'text-on-surface-variant hover:text-primary'}`}
                title={action.label}
                aria-label={action.label}
                aria-pressed={action.pressed}
              >
                {action.icon}
              </button>
            ))}
          </div>
        )}
        {showMenuButton && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen((open) => !open);
            }}
            className={`mp-hit absolute flex items-center justify-center rounded-full ${compact
              ? 'bottom-1.5 right-0.5 h-7 w-7 text-on-surface-variant'
              : 'bottom-2.5 right-2 h-8 w-8 mp-on-photo-2'}`}
            aria-label={`${title} 的更多操作`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        )}
      </div>
      {menuOpen && actions && <CardActionMenu actions={actions} onClose={() => setMenuOpen(false)} />}
    </m.div>
  );
}

/** 触屏卡片的操作菜单：贴在卡片底部，点外面 / Esc 关闭。 */
function CardActionMenu({ actions, onClose }: { actions: CoverCardAction[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    // 下一帧再监听，避免打开菜单的那次点击立刻把它关掉
    const timer = window.setTimeout(() => document.addEventListener('pointerdown', onPointer), 0);
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div ref={ref} role="menu" className="mp-glass-solid absolute inset-x-1 bottom-1 z-30 overflow-hidden rounded-[12px] py-1 shadow-lg">
      {actions.map((action) => (
        <button
          key={action.key}
          type="button"
          role="menuitem"
          onClick={(event) => {
            event.stopPropagation();
            onClose();
            action.onSelect();
          }}
          className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-[13px] text-on-surface hover:bg-white/5"
        >
          <span className={action.pressed ? 'text-favorite' : 'text-on-surface-variant'}>{action.icon}</span>
          {action.label}
        </button>
      ))}
    </div>
  );
}
