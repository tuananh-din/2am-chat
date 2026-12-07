'use strict';
/**
 * Tổng tin chưa đọc (bỏ qua tài khoản tắt tiếng) → badge Dock (macOS) / badge count (Linux),
 * tiêu đề cửa sổ "(5) 2AM Chat" và icon chồng trên taskbar Windows (ảnh do giao diện vẽ, xem setTaskbarOverlay).
 */
const { app, nativeImage } = require('electron');

const APP_TITLE = '2AM Chat';
const MAX_OVERLAY_DATA_URL = 20000;
let lastLabel = null;

function computeUnread(store, views) {
  let total = 0;
  let hasDot = false;
  for (const account of store.accounts) {
    if (account.muted) continue;
    const badge = views.badgeOf(account.id);
    if (badge > 0) total += badge;
    else if (badge < 0) hasDot = true;
  }
  return { total, hasDot };
}

function updateUnreadIndicators({ store, views, mainWindow }) {
  const { total, hasDot } = computeUnread(store, views);
  let label = '';
  if (total > 0) label = total > 99 ? '99+' : String(total);
  else if (hasDot) label = '•';
  if (label === lastLabel) return;
  lastLabel = label;

  if (process.platform === 'darwin' && app.dock) app.dock.setBadge(label);
  else if (process.platform === 'linux') app.setBadgeCount(total);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitle(total > 0 ? `(${label}) ${APP_TITLE}` : APP_TITLE);
}

/** Windows: chấm đỏ có số trên icon taskbar. dataUrl = PNG do renderer vẽ bằng canvas, '' = xoá. */
function setTaskbarOverlay(mainWindow, dataUrl, description) {
  if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed()) return;
  const valid = typeof dataUrl === 'string' && dataUrl.startsWith('data:image/png;base64,') && dataUrl.length <= MAX_OVERLAY_DATA_URL;
  const image = valid ? nativeImage.createFromDataURL(dataUrl) : null;
  mainWindow.setOverlayIcon(image && !image.isEmpty() ? image : null, image ? String(description || '').slice(0, 80) : '');
}

module.exports = { updateUnreadIndicators, computeUnread, setTaskbarOverlay };
