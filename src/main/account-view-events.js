'use strict';
/**
 * Sự kiện vòng đời cho web view của một tài khoản:
 * - badge từ tiêu đề (giữ số vài giây khi trang nhấp nháy tiêu đề, vd Messenger "(1) Messenger" ↔ "X đã nhắn tin"),
 * - favicon, toàn màn hình video,
 * - tự tải lại khi lỗi mạng/crash với số lần và độ trễ tăng dần có giới hạn,
 * - bỏ qua hộp "Rời trang?" để Tải lại/Về trang chủ luôn chạy,
 * - vô hiệu CSS kéo cửa sổ (-webkit-app-region) của trang.
 */
const { parseBadgeFromTitle } = require('./badge-title-parser');

const BADGE_CLEAR_DELAY_MS = 3000;
const MAX_RETRIES = 6;
const CRASH_RETRY_BASE_MS = 2000;
const LOAD_RETRY_BASE_MS = 15000;
const MAX_RETRY_DELAY_MS = 5 * 60 * 1000;
const ERR_ABORTED = -3;
const NO_DRAG_CSS = '*{-webkit-app-region:no-drag !important}';
const isCertificateError = (code) => code <= -200 && code > -300;

/**
 * @param {Electron.WebContents} wc
 * @param {{ onBadge: (n: number) => void, onFavicon: (url: string) => void, onHtmlFullscreen: (on: boolean) => void }} hooks
 */
function attachAccountViewEvents(wc, { onBadge, onFavicon, onHtmlFullscreen }) {
  let shownBadge = 0;
  let badgeClearTimer = null;
  let retryTimer = null;
  let attempts = 0;
  let lastLoadFailed = false;

  const applyBadge = (value) => {
    shownBadge = value;
    onBadge(value);
  };

  wc.on('page-title-updated', (_event, title) => {
    const value = parseBadgeFromTitle(title);
    clearTimeout(badgeClearTimer);
    if (value === 0 && shownBadge !== 0) {
      badgeClearTimer = setTimeout(() => applyBadge(0), BADGE_CLEAR_DELAY_MS);
      return;
    }
    applyBadge(value);
  });

  // Chỉ nhận https hoặc data:image (không http/file...), ưu tiên PNG (ICO nhiều kích thước nặng, Windows/macOS
  // không phải lúc nào cũng giải mã được); việc tải + chuyển thành data URL do views manager làm.
  wc.on('page-favicon-updated', (_event, favicons) => {
    const usable = (favicons || []).filter((url) => typeof url === 'string' && (url.startsWith('https://') || url.startsWith('data:image/')));
    const icon = usable.find((url) => /^data:image\/png|\.png(\?|#|$)/i.test(url)) || usable[0];
    if (icon) onFavicon(icon);
  });

  const scheduleRetry = (baseMs, reason) => {
    if (attempts >= MAX_RETRIES) {
      console.warn(`[views] ${reason} — ngừng tự tải lại sau ${attempts} lần`);
      return;
    }
    const delay = Math.min(baseMs * 2 ** attempts, MAX_RETRY_DELAY_MS);
    attempts += 1;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { if (!wc.isDestroyed()) wc.reload(); }, delay);
    console.warn(`[views] ${reason} — thử lại sau ${Math.round(delay / 1000)}s (lần ${attempts}/${MAX_RETRIES})`);
  };

  wc.on('did-start-loading', () => { lastLoadFailed = false; });
  wc.on('did-finish-load', () => {
    if (lastLoadFailed) return;
    attempts = 0;
    clearTimeout(retryTimer);
  });
  wc.on('did-fail-load', (_event, errorCode, description, _url, isMainFrame) => {
    if (!isMainFrame || errorCode === ERR_ABORTED) return;
    lastLoadFailed = true;
    if (isCertificateError(errorCode)) {
      console.warn(`[views] Lỗi chứng chỉ (${errorCode} ${description}) — không tự tải lại`);
      return;
    }
    scheduleRetry(LOAD_RETRY_BASE_MS, `Tải trang lỗi (${errorCode} ${description})`);
  });
  wc.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    scheduleRetry(CRASH_RETRY_BASE_MS, `Tiến trình trang dừng (${details.reason})`);
  });

  wc.on('will-prevent-unload', (event) => event.preventDefault());
  wc.on('dom-ready', () => { wc.insertCSS(NO_DRAG_CSS).catch(() => {}); });
  wc.on('enter-html-full-screen', () => onHtmlFullscreen(true));
  wc.on('leave-html-full-screen', () => onHtmlFullscreen(false));
  wc.once('destroyed', () => {
    clearTimeout(badgeClearTimer);
    clearTimeout(retryTimer);
  });
}

module.exports = { attachAccountViewEvents };
