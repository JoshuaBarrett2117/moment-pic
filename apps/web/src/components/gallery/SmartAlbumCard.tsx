import { Layers3 } from 'lucide-react';
import type { SmartAlbumListItemDTO } from '../../types/api';
import { ThrottledImage } from '../ThrottledImage';
import { CoverCard } from './CoverCard';

type SmartAlbumCardProps = {
  album: SmartAlbumListItemDTO;
  index: number;
  isMobile: boolean;
  onNavigateToAlbum: (albumId: string) => void;
};

/** 前 4 个成员图集封面拼成 2×2，和普通图集卡一眼区分开；不足 4 个时用单张封面。 */
export function SmartAlbumCollage({ urls, title }: { urls: string[]; title: string }) {
  return (
    <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[2px] bg-black/30" data-collage="">
      {urls.slice(0, 4).map((url, i) => (
        <ThrottledImage
          key={url}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          src={url}
          thumbnail={{ fit: 'cover' }}
          alt={i === 0 ? title : ''}
        />
      ))}
    </div>
  );
}

export function SmartAlbumCard({ album, index, onNavigateToAlbum }: SmartAlbumCardProps) {
  const urls = album.coverUrls ?? [];
  const collage = urls.length >= 4 ? <SmartAlbumCollage urls={urls} title={album.name} /> : undefined;
  return (
    <CoverCard
      index={index}
      title={album.name}
      meta={`${album.assetCount} 张`}
      coverUrl={album.coverUrl}
      placeholderIcon={<Layers3 className="h-12 w-12" />}
      tag={`${album.albumCount} 套图集`}
      cover={collage}
      onOpen={() => onNavigateToAlbum(album.id)}
    />
  );
}
