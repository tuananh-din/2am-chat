'use strict';
/**
 * Lịch tập trung của workspace (hàm thuần): ngoài giờ đã đặt, tài khoản của workspace không hiện thông báo.
 * Hỗ trợ khung giờ qua đêm (vd 22:00 → 06:00: phần sau nửa đêm tính theo ngày bắt đầu).
 */
const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

/**
 * @param {{enabled: boolean, days: number[], start: string, end: string}} schedule days: 0 = Chủ nhật … 6 = Thứ bảy
 * @param {Date} date
 * @returns {boolean} true nếu đang trong giờ hoạt động (hoặc lịch không bật)
 */
function isWithinSchedule(schedule, date) {
  if (!schedule || !schedule.enabled) return true;
  const day = date.getDay();
  const minutes = date.getHours() * 60 + date.getMinutes();
  const start = toMinutes(schedule.start);
  const end = toMinutes(schedule.end);
  const days = schedule.days || [];
  if (start === end) return days.includes(day);
  if (start < end) return days.includes(day) && minutes >= start && minutes < end;
  const yesterday = (day + 6) % 7;
  return (days.includes(day) && minutes >= start) || (days.includes(yesterday) && minutes < end);
}

/** Tài khoản đang trong giờ "im lặng" theo lịch của workspace chứa nó. */
function isAccountQuietNow(store, account, date = new Date()) {
  const workspace = account.workspaceId ? store.getWorkspace(account.workspaceId) : null;
  return Boolean(workspace) && !isWithinSchedule(workspace.schedule, date);
}

module.exports = { isWithinSchedule, isAccountQuietNow };
