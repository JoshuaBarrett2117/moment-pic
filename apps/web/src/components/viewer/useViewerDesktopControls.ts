import { useEffect } from 'react';

type UseViewerDesktopControlsInput = {
  isEnabled: boolean;
  isOpen: boolean;
  imageCount: number;
  showEndPrompt: boolean;
  onPrevious: () => void;
  onNext: () => void | Promise<void>;
  onClose: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset?: () => void;
  onToggleFullscreen?: () => void;
  onFirst?: () => void;
  onLast?: () => void;
};

/** 查看器键盘快捷键 → 动作（纯函数，便于测试）。修饰键组合不处理，留给浏览器。 */
export type ViewerKeyAction = 'previous' | 'next' | 'close' | 'zoomIn' | 'zoomOut' | 'reset' | 'fullscreen' | 'first' | 'last' | null;
export const resolveViewerKey = (event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): ViewerKeyAction => {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  switch (event.key) {
    case 'ArrowLeft': return 'previous';
    case 'ArrowRight': return 'next';
    case 'Escape': return 'close';
    case '+':
    case '=': return 'zoomIn';
    case '-':
    case '_': return 'zoomOut';
    case '0': return 'reset';
    case 'f':
    case 'F': return 'fullscreen';
    case 'Home': return 'first';
    case 'End': return 'last';
    default: return null;
  }
};

export function useViewerDesktopControls({
  isEnabled,
  isOpen,
  imageCount,
  showEndPrompt,
  onPrevious,
  onNext,
  onClose,
  onZoomIn,
  onZoomOut,
  onReset,
  onToggleFullscreen,
  onFirst,
  onLast,
}: UseViewerDesktopControlsInput) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOpen || imageCount === 0 || showEndPrompt) {
        return;
      }

      if (event.defaultPrevented) return;
      const action = resolveViewerKey(event);
      if (!action) return;
      event.preventDefault();
      if (action === 'previous') onPrevious();
      else if (action === 'next') void onNext();
      else if (action === 'close') onClose();
      else if (action === 'zoomIn') onZoomIn();
      else if (action === 'zoomOut') onZoomOut();
      else if (action === 'reset') onReset?.();
      else if (action === 'fullscreen') onToggleFullscreen?.();
      else if (action === 'first') onFirst?.();
      else if (action === 'last') onLast?.();
    };

    const handleWheel = (event: WheelEvent) => {
      if (!isOpen || imageCount === 0) {
        return;
      }

      event.preventDefault();

      if (event.deltaY < 0) {
        onZoomIn();
      } else {
        onZoomOut();
      }
    };

    if (isEnabled) {
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('wheel', handleWheel, { passive: false });
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('wheel', handleWheel);
    };
  }, [imageCount, isEnabled, isOpen, onClose, onFirst, onLast, onNext, onPrevious, onReset, onToggleFullscreen, onZoomIn, onZoomOut, showEndPrompt]);
}
