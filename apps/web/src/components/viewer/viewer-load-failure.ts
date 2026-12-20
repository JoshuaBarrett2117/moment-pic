import type { ImageQualityPreset } from '../../lib/viewer-quality';

/** 当前图片的加载失败状态：fallback = 原图失败、已自动改用高清预览；failed = 仍然失败，显示错误态。 */
export type ViewerLoadFailure = { imageId: string; stage: 'fallback' | 'failed' };

/** 图片 onError 时的下一状态：原图第一次失败 → 自动降级到预览；其余（预览也失败）→ 错误态。 */
export const resolveLoadFailure = (
  previous: ViewerLoadFailure | null,
  imageId: string,
  preset: ImageQualityPreset,
): ViewerLoadFailure => {
  const sameImage = previous?.imageId === imageId;
  if (preset === 'original' && !sameImage) return { imageId, stage: 'fallback' };
  return { imageId, stage: 'failed' };
};
