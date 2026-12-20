import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAlbumDate } from './AlbumCard';

test('卡片日期：今年只显示月/日，往年加年份', () => {
  const now = new Date(2026, 11, 20);
  assert.equal(formatAlbumDate(new Date(2026, 0, 5).toISOString(), now), '01/05');
  assert.equal(formatAlbumDate(new Date(2025, 11, 19).toISOString(), now), '2025/12/19');
  assert.equal(formatAlbumDate(null, now), '');
  assert.equal(formatAlbumDate('not-a-date', now), '');
});
