export function GalleryLoadingAlbumCards({ isMobile, isCompact = false }: { isMobile: boolean; isCompact?: boolean }) {
  return (
    <>
      {Array.from({ length: isCompact ? 12 : isMobile ? 6 : 10 }).map((_, index) => (
        <div key={index} className="mp-cover-card animate-pulse" aria-hidden="true">
          <div className={`${isCompact ? 'aspect-square' : 'aspect-[4/5]'} w-full bg-surface-container-high`} />
          {isCompact && <div className="h-10" />}
        </div>
      ))}
    </>
  );
}
