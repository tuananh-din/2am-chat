'use strict';
/**
 * Trả lời từ Hộp tin gộp: nhờ trang mở đúng cuộc trò chuyện (gọi onclick của thông báo trang đã bắn ra),
 * chờ trang đưa con trỏ vào ô soạn tin rồi CHÈN chữ. Không bao giờ bấm gửi — người dùng tự kiểm tra và gửi.
 * Không chắc chèn đúng chỗ thì trả lý do để nơi gọi chép nội dung vào clipboard.
 *
 * Trước mỗi bước hỏi `isStillTarget()` (tài khoản vẫn đang hiện, cửa sổ vẫn được focus, chưa có lần trả lời mới hơn):
 * người dùng mở bảng khác / đổi tài khoản / khoá app / chuyển app giữa chừng thì DỪNG. View bị ẩn vẫn nhận phím gõ,
 * nên focus nó lúc đó là để phím Enter tiếp theo của người dùng gửi nhầm tin.
 * Chỉ nhận webContents + hàm chờ/đồng hồ (không require Electron) để test được bằng node.
 */
const DEFAULTS = {
  timeoutMs: 2500, // tổng thời gian chờ trang mở cuộc trò chuyện, tính theo đồng hồ (gồm cả lúc chờ ổn định)
  pollMs: 150,
  settleMs: 250, // thấy ô soạn tin thì chờ khung chat vẽ xong rồi kiểm tra lại
  readyMs: 500, // chờ trang thật sự hiện + có focus trước khi bấm thông báo
  scriptTimeoutMs: 1500 // trang treo: mỗi lần chạy script / chèn chữ quá giờ = thất bại, không chờ mãi
};

/**
 * Bỏ focus khỏi ô đang gõ trước khi bấm thông báo: trang không chuyển cuộc trò chuyện thì sẽ không còn ô soạn
 * nào được focus → không chèn nhầm vào cuộc trò chuyện cũ. Trả true chỉ khi trang đã gọi xử lý click của thông báo.
 */
const openConversationScript = (notificationId) => `(() => {
  const active = document.activeElement;
  if (active && active !== document.body && typeof active.blur === 'function') active.blur();
  return typeof window.__mcNotificationClick === 'function'
    && window.__mcNotificationClick(${JSON.stringify(String(notificationId))}) === true;
})()`;

/** Trang đã hiện và có focus: để trang tự focus ô soạn của cuộc trò chuyện cũ XONG, rồi mới blur + bấm thông báo. */
const PAGE_SHOWN_SCRIPT = `document.visibilityState === 'visible' && document.hasFocus()`;

/** Ô soạn tin của trang chat: vùng contenteditable hoặc textarea. Bỏ qua <input> (thường là ô tìm kiếm). */
const COMPOSER_FOCUSED_SCRIPT = `(() => {
  const active = document.activeElement;
  return Boolean(active && (active.isContentEditable || active.tagName === 'TEXTAREA') && !active.disabled && !active.readOnly);
})()`;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Promise không xong trong `ms` → trả `fallback` (executeJavaScript/insertText của trang treo không chặn mãi). */
function withTimeout(promise, ms, fallback) {
  let timer;
  const expired = new Promise((resolve) => { timer = setTimeout(resolve, ms, fallback); });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}

/**
 * executeJavaScript của Electron chờ main frame tải xong → trang đang tải (vừa đánh thức, vừa tải lại) sẽ treo lâu.
 * Trang vừa tải lại cũng đã mất danh sách thông báo cũ, nên coi như không mở được cuộc trò chuyện.
 */
const pageReady = (wc) => Boolean(wc) && !wc.isDestroyed() && Boolean(wc.getURL()) && !wc.isLoadingMainFrame();

/**
 * @param {Electron.WebContents} wc trang của tài khoản (đang hiện)
 * @param {string} notificationId id thông báo mới nhất của cuộc trò chuyện
 * @param {string} text nội dung người dùng gõ
 * @param {{isStillTarget?: () => boolean, wait?: Function, now?: () => number, timeoutMs?: number, pollMs?: number,
 *   settleMs?: number, readyMs?: number, scriptTimeoutMs?: number}} [options]
 * @returns {Promise<'inserted'|'not-opened'|'no-composer'|'interrupted'|'insert-failed'|'insert-uncertain'>}
 */
async function insertReplyIntoConversation(wc, notificationId, text, options = {}) {
  const opts = { ...DEFAULTS, wait: delay, now: Date.now, isStillTarget: () => true, ...options };
  const { wait, now, isStillTarget } = opts;
  // Chỉ script bấm thông báo cần "thao tác người dùng" (để trang được focus/mở cửa sổ); các lần dò thì không.
  const run = (code, userGesture = false) => withTimeout(
    wc.executeJavaScript(code, userGesture).then((value) => value === true, () => false), opts.scriptTimeoutMs, false);

  if (!notificationId || !pageReady(wc)) return 'not-opened';
  const readyBy = now() + opts.readyMs;
  while (now() < readyBy && pageReady(wc) && !(await run(PAGE_SHOWN_SCRIPT))) await wait(50);
  if (!isStillTarget()) return 'interrupted';
  if (!pageReady(wc) || !(await run(openConversationScript(notificationId), true))) return 'not-opened';

  const deadline = now() + opts.timeoutMs;
  while (now() < deadline) {
    await wait(opts.pollMs);
    if (!isStillTarget()) return 'interrupted';
    if (!pageReady(wc)) return 'not-opened';
    if (!(await run(COMPOSER_FOCUSED_SCRIPT))) continue;
    await wait(opts.settleMs); // trang có thể còn đang vẽ khung chat mới: chờ rồi kiểm tra lại trước khi chèn
    if (!pageReady(wc) || !(await run(COMPOSER_FOCUSED_SCRIPT))) continue;
    if (!isStillTarget()) return 'interrupted'; // kiểm tra lần cuối ngay trước khi lấy focus
    wc.focus();
    const outcome = Promise.resolve(wc.insertText(text)).then(() => 'inserted', () => 'insert-failed');
    // Hết giờ: lệnh chèn đã tới trang (trang chỉ đang bận) → chữ có thể vẫn vào sau → báo "không chắc", không báo "chưa chèn".
    return withTimeout(outcome, opts.scriptTimeoutMs, 'insert-uncertain');
  }
  return 'no-composer';
}

module.exports = { insertReplyIntoConversation };
