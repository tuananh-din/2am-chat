'use strict';
/**
 * Phần "chỉ báo + thao tác trên trang" của AccountViewsManager (gắn vào prototype): badge, favicon, lỗi proxy,
 * URL mở lại sau khi ngủ, tìm webContents của tài khoản, điều hướng, báo click thông báo. `this` là AccountViewsManager.
 */

const CLICK_TIMEOUT_MS = 8000; // trang vừa thức có thể tải vài giây trước khi chạy được script
const { getService, accountHosts, urlMatchesHosts } = require('./services-catalog');
const { fetchFaviconDataUrl } = require('./notification-avatar-fetcher');

function effectiveUrl(account) {
  return account.url || getService(account.serviceId).url;
}

class PageActions {
  restoreUrl(account) {
    const last = this.lastUrls.get(account.id);
    this.lastUrls.delete(account.id);
    return last && urlMatchesHosts(last, accountHosts(account)) ? last : effectiveUrl(account);
  }

  setProxyError(id, message) {
    if ((this.proxyErrors.get(id) || null) === message) return;
    if (message) this.proxyErrors.set(id, message);
    else this.proxyErrors.delete(id);
    this.emit('indicators-changed');
  }

  isSleeping(accountId) {
    return !this.views.has(accountId) && Boolean(this.store.getAccount(accountId));
  }

  setBadge(accountId, value) {
    if (!this.views.has(accountId) || this.badgeOf(accountId) === value) return;
    this.badges.set(accountId, value);
    this.emit('indicators-changed');
  }

  badgeOf(accountId) {
    return this.badges.get(accountId) || 0;
  }

  accountIdFor(webContents) {
    return this.wcToAccount.get(webContents.id) || null;
  }

  getWebContents(accountId) {
    const view = this.views.get(accountId);
    return view && !view.webContents.isDestroyed() ? view.webContents : null;
  }

  /** webContents còn sống của tài khoản: trang + popup. */
  allWebContents(accountId) {
    const wc = this.getWebContents(accountId);
    return [...(wc ? [wc] : []), ...this.popups.webContentsOf(accountId)];
  }

  /** PID của tiến trình trang + popup của tài khoản (đo RAM). */
  processIds(accountId) {
    return this.allWebContents(accountId).map((wc) => wc.getOSProcessId());
  }

  reload(accountId) {
    this.getWebContents(accountId)?.reload();
  }

  navigate(accountId, action) {
    const wc = this.getWebContents(accountId);
    if (!wc) return;
    const history = wc.navigationHistory;
    if (action === 'back' && history.canGoBack()) history.goBack();
    else if (action === 'forward' && history.canGoForward()) history.goForward();
    else if (action === 'reload') wc.reload();
    else if (action === 'home') {
      // Chưa áp proxy xong (hoặc proxy lỗi) thì không tải trang — tránh request đi thẳng bằng IP thật.
      const account = this.store.getAccount(accountId);
      if (account && this.proxyReady.has(accountId)) wc.loadURL(effectiveUrl(account)).catch(() => {});
    }
  }

  /** Báo cho trang biết người dùng đã bấm vào thông báo (gọi onclick của Notification giả lập). */
  /**
   * Nhờ trang mở cuộc trò chuyện của thông báo. Promise<boolean>: true = trang đã chạy xử lý click của thông báo;
   * false = không có trang / trang đã mất thông báo (vừa tải lại, vừa thức) / quá CLICK_TIMEOUT_MS (trang đang tải lâu).
   */
  dispatchNotificationClick(accountId, notificationId) {
    const wc = this.getWebContents(accountId);
    if (!wc || !notificationId) return Promise.resolve(false);
    const code = `Boolean(window.__mcNotificationClick && window.__mcNotificationClick(${JSON.stringify(notificationId)}) === true)`;
    let timer;
    const expired = new Promise((resolve) => { timer = setTimeout(resolve, CLICK_TIMEOUT_MS, false); });
    const clicked = wc.executeJavaScript(code, true).then((value) => value === true, () => false);
    return Promise.race([clicked, expired]).finally(() => clearTimeout(timer));
  }

  /**
   * Trang khai báo favicon mới → tải qua session của tài khoản (đi proxy) thành data URL.
   * Lần đầu có favicon thì lưu vào store (lần mở sau hiện ngay); các lần đổi sau chỉ giữ trong bộ nhớ.
   */
  setFavicon(accountId, source) {
    const wc = this.getWebContents(accountId);
    if (!wc || this.faviconSources.get(accountId) === source) return;
    this.faviconSources.set(accountId, source);
    const stillWanted = () => this.views.has(accountId) && this.faviconSources.get(accountId) === source;
    fetchFaviconDataUrl(wc.session, source).then((dataUrl) => {
      if (!stillWanted()) return;
      if (!dataUrl) {
        this.faviconSources.delete(accountId); // lần khai báo sau thử lại
        return;
      }
      if (this.favicons.get(accountId) === dataUrl) return;
      this.favicons.set(accountId, dataUrl);
      const account = this.store.getAccount(accountId);
      if (account && !account.faviconUrl) this.store.updateAccount(accountId, { faviconUrl: dataUrl });
      else this.emit('indicators-changed');
    }).catch((err) => console.warn('[views] Không tải được favicon:', err.message));
  }

  faviconOf(accountId) {
    return this.favicons.get(accountId) || this.store.getAccount(accountId)?.faviconUrl || null;
  }
}

const pageActionMethods = Object.fromEntries(
  Object.getOwnPropertyNames(PageActions.prototype).filter((name) => name !== 'constructor').map((name) => [name, PageActions.prototype[name]])
);

module.exports = { pageActionMethods, effectiveUrl };
