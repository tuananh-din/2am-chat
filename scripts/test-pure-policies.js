'use strict';
/**
 * Kiểm tra các hàm thuần (chạy bằng node): node scripts/test-pure-policies.js
 * - computeAwakeSet: tài khoản nào được thức khi bật/tắt ngủ đông, giới hạn số thức
 * - isWithinSchedule / isAccountQuietNow: lịch tập trung của workspace, kể cả khung qua đêm
 * - TextSearch: tìm kiếm không dấu tiếng Việt
 */
const assert = require('assert');
const { computeAwakeSet } = require('../src/main/account-sleep-policy');
const { isWithinSchedule, isAccountQuietNow } = require('../src/main/workspace-schedule');
const TextSearch = require('../src/renderer/text-search-normalize');

const MIN = 60 * 1000;
const sorted = (set) => [...set].sort();

// ---- Ngủ đông ----
{
  const now = 1_000_000_000;
  const accounts = [{ id: 'a1' }, { id: 'a2' }, { id: 'a3', alwaysAwake: true }, { id: 'a4' }, { id: 'a5' }];
  const lastActiveAt = new Map([['a1', now], ['a2', now - 10 * MIN], ['a4', now - 5 * MIN], ['a5', now - 45 * MIN]]);
  const base = { accounts, activeId: 'a1', lastActiveAt, now };

  // Tắt ngủ đông → mọi tài khoản thức, trừ tài khoản bị bấm "Ngủ ngay"
  const off = computeAwakeSet({ ...base, settings: { sleepEnabled: false, sleepAfterMinutes: 30, maxAwake: 0 }, forcedAsleep: new Set(['a4']) });
  assert.deepStrictEqual(sorted(off), ['a1', 'a2', 'a3', 'a5']);

  // Tài khoản đang mở luôn thức kể cả khi bị đánh dấu ngủ
  const activeForced = computeAwakeSet({ ...base, settings: { sleepEnabled: false, sleepAfterMinutes: 30, maxAwake: 0 }, forcedAsleep: new Set(['a1']) });
  assert.ok(activeForced.has('a1'));

  // Bật ngủ đông 30 phút, không giới hạn → a5 (45 phút) ngủ; a3 luôn thức
  const on = computeAwakeSet({ ...base, settings: { sleepEnabled: true, sleepAfterMinutes: 30, maxAwake: 0 } });
  assert.deepStrictEqual(sorted(on), ['a1', 'a2', 'a3', 'a4']);

  // Giới hạn 3: a1 (đang mở) + a3 (luôn thức) chiếm 2 chỗ → chỉ thêm a4 (dùng gần nhất), a2 ngủ
  const capped = computeAwakeSet({ ...base, settings: { sleepEnabled: true, sleepAfterMinutes: 30, maxAwake: 3 } });
  assert.deepStrictEqual(sorted(capped), ['a1', 'a3', 'a4']);

  // Giới hạn nhỏ hơn số tài khoản bắt buộc thức → vẫn giữ tài khoản bắt buộc + đang kiểm tra định kỳ
  const tight = computeAwakeSet({ ...base, settings: { sleepEnabled: true, sleepAfterMinutes: 30, maxAwake: 1 }, checkingIds: new Set(['a5']) });
  assert.deepStrictEqual(sorted(tight), ['a1', 'a3', 'a5']);

  // Chưa từng mở (không có lastActiveAt) → ngủ khi bật ngủ đông
  const fresh = computeAwakeSet({ accounts: [{ id: 'b1' }, { id: 'b2' }], activeId: 'b1', lastActiveAt: new Map(), now, settings: { sleepEnabled: true, sleepAfterMinutes: 5, maxAwake: 0 } });
  assert.deepStrictEqual(sorted(fresh), ['b1']);
}

// ---- Lịch workspace ----
{
  const monday = new Date(2026, 11, 7);
  assert.strictEqual(monday.getDay(), 1, 'ngày gốc phải là thứ Hai');
  const at = (dayOffset, hh, mm = 0) => new Date(2026, 11, 7 + dayOffset, hh, mm);
  const office = { enabled: true, days: [1, 2, 3, 4, 5], start: '08:00', end: '17:30' };

  assert.strictEqual(isWithinSchedule({ ...office, enabled: false }, at(5, 3)), true, 'lịch tắt = luôn báo');
  assert.strictEqual(isWithinSchedule(office, at(0, 9)), true);
  assert.strictEqual(isWithinSchedule(office, at(0, 8, 0)), true, 'giờ bắt đầu tính là trong giờ');
  assert.strictEqual(isWithinSchedule(office, at(0, 17, 30)), false, 'giờ kết thúc tính là ngoài giờ');
  assert.strictEqual(isWithinSchedule(office, at(0, 7, 59)), false);
  assert.strictEqual(isWithinSchedule(office, at(5, 9)), false, 'thứ Bảy không trong lịch');

  // Ca đêm thứ Sáu 22:00 → 06:00 sáng thứ Bảy
  const night = { enabled: true, days: [5], start: '22:00', end: '06:00' };
  assert.strictEqual(isWithinSchedule(night, at(4, 23)), true, 'tối thứ Sáu');
  assert.strictEqual(isWithinSchedule(night, at(5, 2)), true, 'rạng sáng thứ Bảy thuộc ca thứ Sáu');
  assert.strictEqual(isWithinSchedule(night, at(5, 23)), false, 'tối thứ Bảy không có ca');
  assert.strictEqual(isWithinSchedule(night, at(4, 2)), false, 'rạng sáng thứ Sáu thuộc ca thứ Năm (không có)');

  // start === end → cả ngày
  const allDay = { enabled: true, days: [0], start: '00:00', end: '00:00' };
  assert.strictEqual(isWithinSchedule(allDay, at(6, 13)), true);
  assert.strictEqual(isWithinSchedule(allDay, at(0, 13)), false);

  const store = { getWorkspace: (id) => (id === 'w1' ? { id: 'w1', schedule: office } : null) };
  assert.strictEqual(isAccountQuietNow(store, { workspaceId: 'w1' }, at(5, 9)), true);
  assert.strictEqual(isAccountQuietNow(store, { workspaceId: 'w1' }, at(0, 9)), false);
  assert.strictEqual(isAccountQuietNow(store, { workspaceId: null }, at(5, 9)), false, 'không thuộc workspace = không im lặng');
  assert.strictEqual(isAccountQuietNow(store, { workspaceId: 'gone' }, at(5, 9)), false, 'workspace đã xoá = không im lặng');
}

// ---- Tìm kiếm không dấu ----
{
  assert.strictEqual(TextSearch.normalize('  Nguyễn   Văn ĐỨC '), 'nguyen van duc');
  assert.strictEqual(TextSearch.normalize(null), '');
  assert.strictEqual(TextSearch.matches('duc nguyen', 'Nguyễn Văn Đức'), true, 'không phụ thuộc thứ tự từ');
  assert.strictEqual(TextSearch.matches('shop', 'Zalo', 'Shop Hoa Hồng'), true, 'tìm trên nhiều trường');
  assert.strictEqual(TextSearch.matches('hong hoa', 'Shop Hoa Hồng'), true);
  assert.strictEqual(TextSearch.matches('xyz', 'Shop Hoa Hồng'), false);
  assert.strictEqual(TextSearch.matches('   ', 'bất kỳ'), true, 'câu tìm rỗng khớp tất cả');
}

console.log('pure-policies: ngủ đông, lịch workspace, tìm không dấu OK');
