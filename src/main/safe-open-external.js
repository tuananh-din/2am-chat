'use strict';
/**
 * Mở link bằng trình duyệt/app mặc định — chỉ với giao thức an toàn (chặn file:, javascript:, smb:...)
 * và giới hạn số lần mở trong thời gian ngắn để trang web không spam trình duyệt.
 */
const { shell } = require('electron');

const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);
const RATE_WINDOW_MS = 10000;
const MAX_OPENS_PER_WINDOW = 5;
let recentOpens = [];

function safeOpenExternal(url) {
  try {
    if (!EXTERNAL_PROTOCOLS.has(new URL(url).protocol)) return false;
  } catch {
    return false;
  }
  const now = Date.now();
  recentOpens = recentOpens.filter((time) => now - time < RATE_WINDOW_MS);
  if (recentOpens.length >= MAX_OPENS_PER_WINDOW) {
    console.warn('[open-external] Bỏ qua: trang mở quá nhiều link trong thời gian ngắn');
    return false;
  }
  recentOpens.push(now);
  shell.openExternal(url).catch((err) => console.warn('[open-external]', err.message));
  return true;
}

module.exports = { safeOpenExternal };
