'use strict';
/**
 * Đọc số tin chưa đọc từ tiêu đề trang web chat.
 * Ví dụ: "(3) Messenger", "(12) WhatsApp", "Telegram (5)", "Inbox (1,234) - a@gmail.com - Gmail",
 * "Hộp thư đến (3) - a@gmail.com - Gmail", "• Discord" (chỉ có chấm chưa đọc).
 */
const COUNT = '\\((\\d[\\d.,]*)\\+?\\)';
const PATTERNS = [
  new RegExp(`^\\s*${COUNT}`), // "(3) Messenger"
  new RegExp(`${COUNT}\\s*$`), // "Telegram (5)"
  new RegExp(`^[^()]*${COUNT}\\s+[-–|]\\s`) // "Inbox (3) - … - Gmail"
];
const DOT_PREFIX = /^\s*[•●∙*]/;

function toCount(text) {
  const value = parseInt(String(text).replace(/[.,]/g, ''), 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * @param {string} title tiêu đề trang
 * @returns {number} số > 0; -1 nếu chỉ có chấm chưa đọc; 0 nếu không có tin mới
 */
function parseBadgeFromTitle(title) {
  if (typeof title !== 'string' || !title) return 0;
  for (const pattern of PATTERNS) {
    const match = title.match(pattern);
    if (match) {
      const count = toCount(match[1]);
      if (count > 0) return count;
    }
  }
  return DOT_PREFIX.test(title) ? -1 : 0;
}

module.exports = { parseBadgeFromTitle };
