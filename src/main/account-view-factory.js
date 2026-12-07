'use strict';
/**
 * Tạo WebContentsView cho một tài khoản: partition riêng, preload thông báo, quyền theo domain,
 * chính sách link/popup, menu chuột phải, chặn WebRTC lộ IP khi dùng proxy.
 * CHƯA tải trang — người gọi áp proxy xong mới loadURL (tránh request đầu tiên đi thẳng, lộ IP thật).
 */
const path = require('path');
const { WebContentsView, session } = require('electron');
const { accountHosts } = require('./services-catalog');
const { configureSession } = require('./session-permissions');
const { partitionName } = require('./storage-usage');
const { attachLinkPolicy } = require('./web-contents-link-policy');
const { attachWebviewContextMenu } = require('./webview-context-menu');
const { attachAccountViewEvents } = require('./account-view-events');
const { applyWebRtcPolicy } = require('./account-proxy');

const SERVICE_PRELOAD = path.join(__dirname, '..', 'preload', 'service-preload.js');

/**
 * @param {object} account
 * @param {{onBadge: Function, onFavicon: Function, onHtmlFullscreen: Function, onChildWindow: Function,
 *   isForeignFrameName: Function, isLocked: Function}} hooks
 * @returns {{view: Electron.WebContentsView, ses: Electron.Session}}
 */
function buildAccountView(account, hooks) {
  const partition = partitionName(account.id);
  const ses = session.fromPartition(partition);
  configureSession(ses, accountHosts(account));

  // Dùng chung cho popup của tài khoản: cùng partition (proxy + cookie) và preload (thông báo).
  const isolation = { partition, preload: SERVICE_PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true };
  const view = new WebContentsView({
    webPreferences: {
      ...isolation,
      backgroundThrottling: false // tài khoản ẩn vẫn nhận tin/thông báo đúng lúc
    }
  });
  view.setBackgroundColor('#ffffff');
  view.setVisible(false);

  const wc = view.webContents;
  applyWebRtcPolicy(wc, account.proxy);
  attachAccountViewEvents(wc, {
    onBadge: hooks.onBadge,
    onFavicon: hooks.onFavicon,
    onHtmlFullscreen: hooks.onHtmlFullscreen
  });
  attachLinkPolicy(wc, account, {
    popupWebPreferences: isolation,
    isForeignFrameName: hooks.isForeignFrameName,
    isLocked: hooks.isLocked,
    onChildWindow: (child, frameName) => {
      applyWebRtcPolicy(child.webContents, account.proxy);
      hooks.onChildWindow(child, frameName);
    }
  });
  attachWebviewContextMenu(wc);
  return { view, ses };
}

module.exports = { buildAccountView };
