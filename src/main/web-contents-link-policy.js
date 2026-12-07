'use strict';
/**
 * Quy tắc mở link cho trang dịch vụ:
 * - Popup thuộc domain của dịch vụ hoặc trang đăng nhập chung (Google/Apple/Microsoft) mở trong cửa sổ con,
 *   dùng chung phiên đăng nhập. Link khác mở bằng trình duyệt mặc định.
 * - Cửa sổ con LUÔN nhận webPreferences của tài khoản (partition + preload): Cmd/Ctrl/Shift/chuột giữa + bấm
 *   (noopener) không kế thừa từ trang mẹ → nếu thiếu sẽ rơi vào session mặc định (IP thật, cookie dùng chung).
 * - Chuỗi features của window.open ("kiosk=yes,alwaysOnTop=yes,...") được Electron chuyển thành tuỳ chọn BrowserWindow
 *   → ghi đè cứng mọi tuỳ chọn nguy hiểm (kiosk, trong suốt, luôn trên cùng, không đóng được...).
 * - Popup trùng tên với popup đang mở của tài khoản khác bị từ chối (Electron sẽ nạp nó vào cửa sổ của tài khoản kia).
 * - Cửa sổ con chuyển hướng (khung chính) ra ngoài → mở bằng trình duyệt; nếu cửa sổ con chưa có lịch sử
 *   (chỉ là trang chuyển tiếp như l.facebook.com) thì đóng luôn.
 * - Dịch vụ strictNavigation: khung tài khoản không được tự chuyển sang domain lạ (chống trang giả mạo
 *   hiện dưới tên "Gmail"/"Zalo"); link đó mở bằng trình duyệt.
 */
const { getService, accountHosts, urlMatchesHosts, IDENTITY_PROVIDER_HOSTS } = require('./services-catalog');
const { safeOpenExternal } = require('./safe-open-external');
const { attachWebviewContextMenu } = require('./webview-context-menu');

// undefined = coi như không đặt (bỏ giá trị trang truyền qua features).
const POPUP_OPTIONS = {
  width: 1000, height: 720, autoHideMenuBar: true,
  x: undefined, y: undefined, minWidth: 0, minHeight: 0, maxWidth: undefined, maxHeight: undefined, type: undefined,
  frame: true, titleBarStyle: 'default', transparent: false, opacity: 1, hasShadow: true, icon: undefined,
  kiosk: false, fullscreen: false, simpleFullscreen: false, fullscreenable: true, alwaysOnTop: false,
  focusable: true, skipTaskbar: false, closable: true, minimizable: true, maximizable: true, movable: true,
  resizable: true, modal: false, hiddenInMissionControl: false, enableLargerThanScreen: false
};

/** Electron 33: thông tin nằm trên event; tham số vị trí (url, isInPlace, isMainFrame) là dạng cũ. */
function navigationInfo(event, url, _isInPlace, isMainFrame) {
  return { url: event.url || url, isMainFrame: event.isMainFrame ?? isMainFrame };
}

function guardChildWindow(child, hosts) {
  const childWc = child.webContents;
  const guard = (event, ...args) => {
    const { url, isMainFrame } = navigationInfo(event, ...args);
    if (!isMainFrame || urlMatchesHosts(url, hosts)) return;
    event.preventDefault();
    safeOpenExternal(url);
    if (!child.isDestroyed() && !childWc.navigationHistory.canGoBack()) child.destroy();
  };
  childWc.on('will-navigate', guard);
  childWc.on('will-redirect', guard);
  childWc.setWindowOpenHandler(({ url }) => {
    safeOpenExternal(url);
    return { action: 'deny' };
  });
  attachWebviewContextMenu(childWc);
}

/**
 * @param {Electron.WebContents} wc web view của tài khoản
 * @param {object} account tài khoản
 * @param {object} hooks
 * @param {object} hooks.popupWebPreferences webPreferences của tài khoản (partition, preload, sandbox...)
 * @param {(child: Electron.BrowserWindow, frameName: string) => void} hooks.onChildWindow
 * @param {(frameName: string) => boolean} hooks.isForeignFrameName tên popup đang thuộc tài khoản khác
 * @param {() => boolean} hooks.isLocked app đang khoá → tạo popup ẩn (không loé lên, không kéo app ra trước)
 */
function attachLinkPolicy(wc, account, { popupWebPreferences, onChildWindow, isForeignFrameName, isLocked }) {
  const hosts = [...accountHosts(account), ...IDENTITY_PROVIDER_HOSTS];

  wc.setWindowOpenHandler(({ url, frameName }) => {
    const allowed = url === 'about:blank' || urlMatchesHosts(url, hosts);
    if (allowed && isForeignFrameName(frameName)) {
      console.warn(`[popup] Từ chối popup "${String(frameName).slice(0, 40)}": tên đang được tài khoản khác dùng`);
      return { action: 'deny' };
    }
    if (allowed) {
      return { action: 'allow', overrideBrowserWindowOptions: { ...POPUP_OPTIONS, show: !isLocked(), webPreferences: { ...popupWebPreferences } } };
    }
    safeOpenExternal(url);
    return { action: 'deny' };
  });

  wc.on('did-create-window', (child, details) => {
    guardChildWindow(child, hosts);
    onChildWindow(child, (details && details.frameName) || '');
  });

  if (getService(account.serviceId).strictNavigation) {
    wc.on('will-navigate', (event, ...args) => {
      const { url, isMainFrame } = navigationInfo(event, ...args);
      if (!isMainFrame || urlMatchesHosts(url, hosts)) return;
      event.preventDefault();
      safeOpenExternal(url);
    });
  }
}

module.exports = { attachLinkPolicy };
