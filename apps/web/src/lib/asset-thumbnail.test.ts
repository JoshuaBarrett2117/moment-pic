import assert from 'node:assert/strict';
import test from 'node:test';
import { getAssetThumbnailPresentation } from './asset-thumbnail';

test('详情缩略图使用原图比例，缺失或非法尺寸预留方形', () => {
  assert.equal(getAssetThumbnailPresentation({ thumbnailUrl: '/page', width: 120, height: 300 }).aspectRatio, 0.4);
  for (const width of [null, 0, -1]) assert.equal(getAssetThumbnailPresentation({ thumbnailUrl: '/page', width, height: 300 }).aspectRatio, 1);
});

test('详情 inside 覆盖旧 fit 并保留其他查询参数', () => {
  const value = getAssetThumbnailPresentation({ thumbnailUrl: '/page?fit=cover&accessToken=token', width: null, height: null });
  assert.equal(value.fit, 'inside');
  assert.equal(value.src, '/page?fit=inside&accessToken=token');
});

test('档位选择：够用的最小档，2% 容差，超出取最大档', async () => {
  const { pickThumbnailTier, neededThumbnailPx } = await import('./asset-thumbnail');
  assert.equal(pickThumbnailTier(200), 360);
  assert.equal(pickThumbnailTier(366), 360);
  assert.equal(pickThumbnailTier(372), 720);
  assert.equal(pickThumbnailTier(538), 720);
  assert.equal(pickThumbnailTier(807), 1080);
  assert.equal(pickThumbnailTier(5000), 1080);
  assert.equal(pickThumbnailTier(Number.NaN), 360);
  assert.equal(neededThumbnailPx(269, 269, 1.25), 337);
  assert.equal(neededThumbnailPx(201, 251, 2), 502);
});

test('档位 URL 保留版本与其他参数，覆盖 fit / w / h', async () => {
  const { thumbnailUrlForTier } = await import('./asset-thumbnail');
  assert.equal(thumbnailUrlForTier('/api/v1/assets/a/thumbnail?v=abc', 720, 'cover'), '/api/v1/assets/a/thumbnail?v=abc&fit=cover&w=720&h=720');
  assert.equal(thumbnailUrlForTier('/x/thumbnail?fit=inside&w=100&v=1', 360, 'cover'), '/x/thumbnail?fit=cover&w=360&v=1&h=360');
});
