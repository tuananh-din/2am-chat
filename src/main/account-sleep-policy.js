'use strict';
/**
 * Quyết định tài khoản nào được "thức" (có web view) — hàm thuần, không phụ thuộc Electron.
 * Luôn thức: tài khoản đang mở, tài khoản bật "Luôn thức", tài khoản đang được kiểm tra định kỳ.
 * Còn lại: thức nếu mới dùng trong sleepAfterMinutes (khi bật ngủ đông), ưu tiên dùng gần nhất,
 * tổng số thức không quá maxAwake (0 = không giới hạn). Tài khoản người dùng bấm "Ngủ ngay" thì ngủ
 * kể cả khi tắt ngủ đông, cho tới khi được mở lại.
 *
 * @param {object} input
 * @param {{id: string, alwaysAwake?: boolean}[]} input.accounts
 * @param {string|null} input.activeId
 * @param {Map<string, number>} input.lastActiveAt thời điểm dùng gần nhất (ms)
 * @param {number} input.now
 * @param {{sleepEnabled: boolean, sleepAfterMinutes: number, maxAwake: number}} input.settings
 * @param {Set<string>} [input.checkingIds]
 * @param {Set<string>} [input.forcedAsleep]
 * @returns {Set<string>}
 */
function computeAwakeSet({ accounts, activeId, lastActiveAt, now, settings, checkingIds = new Set(), forcedAsleep = new Set() }) {
  const awake = new Set();
  for (const account of accounts) {
    if (account.id === activeId || account.alwaysAwake || checkingIds.has(account.id)) awake.add(account.id);
  }
  const rest = accounts.filter((account) => !awake.has(account.id) && !forcedAsleep.has(account.id));
  if (!settings.sleepEnabled) {
    for (const account of rest) awake.add(account.id);
    return awake;
  }
  const idleMs = settings.sleepAfterMinutes * 60 * 1000;
  const lastUsed = (id) => lastActiveAt.get(id) ?? 0;
  const recent = rest
    .filter((account) => now - lastUsed(account.id) < idleMs)
    .sort((a, b) => lastUsed(b.id) - lastUsed(a.id));
  const room = settings.maxAwake > 0 ? Math.max(0, settings.maxAwake - awake.size) : recent.length;
  for (const account of recent.slice(0, room)) awake.add(account.id);
  return awake;
}

module.exports = { computeAwakeSet };
