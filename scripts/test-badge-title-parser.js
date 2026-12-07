'use strict';
/** Kiểm tra nhanh bộ đọc badge từ tiêu đề trang: node scripts/test-badge-title-parser.js */
const assert = require('assert');
const { parseBadgeFromTitle } = require('../src/main/badge-title-parser');

const cases = [
  ['(3) Messenger', 3],
  ['(12) WhatsApp', 12],
  ['Telegram (5)', 5],
  ['Inbox (1,234) - someone@gmail.com - Gmail', 1234],
  ['Hộp thư đến (7) - someone@gmail.com - Gmail', 7],
  ['(99+) Zalo', 99],
  ['• Discord | #general', -1],
  ['Discord | #general', 0],
  ['Zalo Web', 0],
  ['', 0],
  [null, 0]
];

for (const [title, expected] of cases) {
  assert.strictEqual(parseBadgeFromTitle(title), expected, `"${title}" → mong đợi ${expected}`);
}
console.log(`badge-title-parser: ${cases.length} trường hợp OK`);
