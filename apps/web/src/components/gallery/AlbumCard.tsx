import { useCurrentUser } from '../../app/current-user';
import { Images, Share2, Star } from 'lucide-react';
import type { AlbumListItemDTO } from '../../types/api';
import { CoverCard } from './CoverCard';

type AlbumCardProps = {
  album: AlbumListItemDTO;
  index: number;
  isMobile: boolean;
  onNavigateToAlbum: (albumId: string) => void;
  onFavoriteToggle?: (album: AlbumListItemDTO) => void;
  onShare?: (album: AlbumListItemDTO) => void;
};

/** 卡片日期：今年显示 `12/19`，往年加年份 `2025/12/19`，跨年的图集也分得清。 */
export const formatAlbumDate = (value: string | null | undefined, now: Date = new Date()): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const monthDay = `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}`;
  return date.getFullYear() === now.getFullYear() ? monthDay : `${date.getFullYear()}/${monthDay}`;
};

export function AlbumCard({ album, index, onNavigateToAlbum, onFavoriteToggle, onShare }: AlbumCardProps) {
  const { isAdmin } = useCurrentUser();
  const date = formatAlbumDate(album.updatedAt);

  return (
    <CoverCard
      index={index}
      title={album.name}
      meta={`${album.assetCount} 张${date ? ` · ${date}` : ''}`}
      coverUrl={album.coverUrl}
      placeholderIcon={<Images className="h-12 w-12" />}
      onOpen={() => onNavigateToAlbum(album.id)}
      notice={album.scanStatus === 'error'
        ? <p role="status" className="mb-2 text-xs text-error">扫描部分失败，已保留原图片，请检查媒体目录后重试</p>
        : undefined}
      badge={album.isFavorite ? <Star className="h-4 w-4 fill-current text-favorite drop-shadow" aria-label="已收藏" /> : undefined}
      actions={isAdmin ? [
        {
          key: 'share',
          label: '分享图集',
          icon: <Share2 className="h-4 w-4" />,
          onSelect: () => onShare?.(album),
        },
        {
          key: 'favorite',
          label: album.isFavorite ? '取消收藏' : '收藏图集',
          icon: <Star className={`h-4 w-4 ${album.isFavorite ? 'fill-current' : ''}`} />,
          onSelect: () => onFavoriteToggle?.(album),
          pressed: album.isFavorite,
          className: album.isFavorite ? 'text-favorite' : 'text-on-surface-variant hover:text-favorite',
        },
      ] : undefined}
    />
  );
}
