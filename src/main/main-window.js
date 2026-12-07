'use strict';
/**
 * Cửa sổ chính: renderer vẽ sidebar + thanh tiêu đề; web view của tài khoản được đặt vào vùng nội dung bên phải.
 * SIDEBAR_WIDTH / TOPBAR_HEIGHT phải khớp biến CSS --sidebar-w / --topbar-h trong renderer/main-window.css.
 * INBOX_LIST_* / INBOX_PANE_HEADER phải khớp .inbox-side / .inbox-pane-head trong renderer/unified-inbox-panel.css.
 */
const path = require('path');
const { app, BrowserWindow, nativeTheme } = require('electron');

const SIDEBAR_WIDTH = 76;
const TOPBAR_HEIGHT = 48;
const INBOX_LIST_WIDTH = 340; // cột danh sách cuộc trò chuyện của Hộp tin gộp
const INBOX_LIST_WIDTH_NARROW = 260; // cửa sổ hẹp (CSS: @media (max-width: 820px))
const INBOX_NARROW_MAX = 820;
const INBOX_PANE_HEADER = 52; // dải tiêu đề cuộc trò chuyện phía trên trang chat
const UI_PRELOAD = path.join(__dirname, '..', 'preload', 'ui-preload.js');
const LAYOUT_EVENTS = ['resize', 'maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen'];

let quitting = false;
app.on('before-quit', () => { quitting = true; });

function uiWebPreferences() {
  return { preload: UI_PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false };
}

function windowBackground() {
  return nativeTheme.shouldUseDarkColors ? '#0f1222' : '#f4f5f9';
}

/** Cửa sổ giao diện của app không được điều hướng ra ngoài hay mở popup. */
function hardenUiWindow(win) {
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

/**
 * @param {{onLayout: Function, hideOnCloseOnWindows?: () => boolean, onHiddenToTray?: Function}} options
 *   hideOnCloseOnWindows: Windows/Linux — đóng cửa sổ thì ẩn xuống khay thay vì thoát (cài đặt "closeToTray").
 */
function createMainWindow({ onLayout, hideOnCloseOnWindows = () => false, onHiddenToTray = () => {} }) {
  const isMac = process.platform === 'darwin';
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 500,
    title: '2AM Chat',
    show: false,
    backgroundColor: windowBackground(),
    autoHideMenuBar: !isMac,
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 16 } } : {}),
    webPreferences: uiWebPreferences()
  });

  hardenUiWindow(win);
  // Giữ tiêu đề do app đặt (có số tin chưa đọc), không để <title> của trang ghi đè.
  win.on('page-title-updated', (event) => event.preventDefault());
  win.once('ready-to-show', () => win.show());
  for (const name of LAYOUT_EVENTS) win.on(name, onLayout);

  win.on('close', (event) => {
    if (quitting) return;
    if (!isMac) {
      if (!hideOnCloseOnWindows()) return;
      event.preventDefault();
      win.hide();
      onHiddenToTray();
      return;
    }
    // macOS: đóng cửa sổ = ẩn đi, app vẫn chạy nền để nhận thông báo (giống các app chat).
    event.preventDefault();
    if (win.isFullScreen()) {
      win.once('leave-full-screen', () => win.hide());
      win.setFullScreen(false);
    } else {
      win.hide();
    }
  });
  win.on('closed', () => { if (!isMac) app.quit(); });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'))
    .catch((err) => console.error('[main-window] Không tải được giao diện:', err.message));
  return win;
}

/** Vùng đặt web view của tài khoản (toạ độ trong cửa sổ). */
function contentAreaBounds(win) {
  if (!win || win.isDestroyed()) return { x: SIDEBAR_WIDTH, y: TOPBAR_HEIGHT, width: 0, height: 0 };
  const [width, height] = win.getContentSize();
  return {
    x: SIDEBAR_WIDTH,
    y: TOPBAR_HEIGHT,
    width: Math.max(0, width - SIDEBAR_WIDTH),
    height: Math.max(0, height - TOPBAR_HEIGHT)
  };
}

/**
 * Hộp tin gộp chia đôi: vùng đặt trang chat của cuộc trò chuyện đang chọn — bên phải cột danh sách,
 * dưới dải tiêu đề cuộc trò chuyện.
 */
function inboxPaneBounds(win) {
  const content = contentAreaBounds(win);
  if (!win || win.isDestroyed()) return content;
  const listWidth = win.getContentSize()[0] <= INBOX_NARROW_MAX ? INBOX_LIST_WIDTH_NARROW : INBOX_LIST_WIDTH;
  return {
    x: content.x + listWidth,
    y: content.y + INBOX_PANE_HEADER,
    width: Math.max(0, content.width - listWidth),
    height: Math.max(0, content.height - INBOX_PANE_HEADER)
  };
}

/** Toàn bộ vùng nội dung cửa sổ (dùng khi trang phát video toàn màn hình). */
function fullContentBounds(win) {
  if (!win || win.isDestroyed()) return { x: 0, y: 0, width: 0, height: 0 };
  const [width, height] = win.getContentSize();
  return { x: 0, y: 0, width, height };
}

module.exports = { createMainWindow, contentAreaBounds, inboxPaneBounds, fullContentBounds, uiWebPreferences, hardenUiWindow, windowBackground };
