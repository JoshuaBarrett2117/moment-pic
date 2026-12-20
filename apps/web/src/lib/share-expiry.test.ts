import assert from 'node:assert/strict';
import test from 'node:test';
import { formatShareExpiry, formatShareExpiryExact } from './share-expiry';

const now = new Date(2026, 11, 20, 12, 0, 0);
const at = (ms: number) => new Date(now.getTime() + ms).toISOString();
const H = 3_600_000;

test('分享有效期：过期 / 小时 / 天 / 日期', () => {
  assert.equal(formatShareExpiry(at(-1), now), '已过期');
  assert.equal(formatShareExpiry(at(20 * 60_000), now), '不到 1 小时后到期');
  assert.equal(formatShareExpiry(at(5 * H + 10), now), '5 小时后到期');
  assert.equal(formatShareExpiry(at(25 * H), now), '还剩 1 天');
  assert.equal(formatShareExpiry(at(3 * 24 * H + 5 * 60_000), now), '还剩 3 天');
  assert.equal(formatShareExpiry(at(7 * 24 * H + 23 * H), now), '还剩 7 天');
  assert.equal(formatShareExpiry(at(3 * 24 * H), now), '还剩 3 天');
  assert.equal(formatShareExpiry(new Date(2026, 11, 31, 8, 0).toISOString(), now), '12 月 31 日到期');
  assert.equal(formatShareExpiry(new Date(2027, 0, 31, 8, 0).toISOString(), now), '2027 年 1 月 31 日到期');
  assert.equal(formatShareExpiry('', now), '');
  assert.equal(formatShareExpiry('bad', now), '');
});

test('完整到期时间只到分钟', () => {
  assert.match(formatShareExpiryExact(new Date(2027, 0, 31, 8, 5).toISOString()), /^有效期至 2027\/1\/31 08:05$/);
  assert.equal(formatShareExpiryExact(null), '');
});
