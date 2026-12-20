const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * 分享有效期的友好写法：
 * 已过期 → “已过期”；不到 1 小时 → “不到 1 小时后到期”；当天内 → “N 小时后到期”；
 * 8 天内 → “还剩 N 天”（按整天向下取，3 天 5 分钟算 3 天）；更远 → “12 月 31 日到期”（跨年加年份）。
 */
export const formatShareExpiry = (expiresAt: string | null | undefined, now: Date = new Date()): string => {
  if (!expiresAt) return '';
  const expires = new Date(expiresAt);
  const ms = expires.getTime() - now.getTime();
  if (!Number.isFinite(ms)) return '';
  if (ms <= 0) return '已过期';
  if (ms < HOUR) return '不到 1 小时后到期';
  if (ms < DAY) return `${Math.floor(ms / HOUR)} 小时后到期`;
  if (ms < 8 * DAY) return `还剩 ${Math.floor(ms / DAY)} 天`;
  const date = `${expires.getMonth() + 1} 月 ${expires.getDate()} 日`;
  return expires.getFullYear() === now.getFullYear() ? `${date}到期` : `${expires.getFullYear()} 年 ${date}到期`;
};

/** 完整到期时间（悬停提示用），精确到分钟。 */
export const formatShareExpiryExact = (expiresAt: string | null | undefined): string => {
  if (!expiresAt) return '';
  const expires = new Date(expiresAt);
  if (!Number.isFinite(expires.getTime())) return '';
  return `有效期至 ${expires.toLocaleString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
};
