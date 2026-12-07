'use strict';
/**
 * Quản lý web view của các tài khoản: tạo cho tài khoản đang "thức", huỷ khi ngủ/xoá, đặt vào vùng nội dung,
 * chỉ hiện tài khoản đang chọn (ẩn hết khi có hộp thoại hoặc app đang khoá). Đang xem Hộp tin gộp thì chỉ hiện trang của
 * cuộc trò chuyện đang chọn (inboxPaneId), đặt ở khung phải cạnh danh sách (getInboxPaneBounds).
 * Badge, favicon, URL cuối cùng được giữ cả khi tài khoản ngủ. Phát 'indicators-changed' khi chúng đổi.
 * Chỉ báo (badge, favicon, lỗi proxy) + thao tác trên trang nằm ở account-views-page-actions.js; popup ở account-child-windows.js.
 */
const { EventEmitter } = require('events');
const { buildAccountView } = require('./account-view-factory');
const { AccountChildWindows } = require('./account-child-windows');
const { applyProxy, failClosed, stopRelay } = require('./account-proxy');
const { pageActionMethods, effectiveUrl } = require('./account-views-page-actions');

class AccountViewsManager extends EventEmitter {
  /**
   * @param {object} deps
   * @param {() => Set<string>} deps.getAwakeSet id các tài khoản được thức (account-sleep-scheduler)
   * @param {(account: object) => string} deps.getProxyPassword mật khẩu proxy đã giải mã (ném lỗi nếu không đọc được)
   */
  constructor({ store, getWindow, getBounds, getInboxPaneBounds, getFullBounds, getAwakeSet, getProxyPassword }) {
    super();
    Object.assign(this, { store, getWindow, getBounds, getFullBounds, getAwakeSet, getProxyPassword });
    this.getInboxPaneBounds = getInboxPaneBounds || getBounds;
    this.views = new Map(); // accountId -> WebContentsView
    this.wcToAccount = new Map(); // webContents.id (view + popup) -> accountId
    this.popups = new AccountChildWindows({
      onAttach: (wcId, accountId) => this.wcToAccount.set(wcId, accountId),
      onDetach: (wcId) => this.wcToAccount.delete(wcId)
    });
    this.badges = new Map(); // accountId -> số tin chưa đọc (-1 = chỉ có chấm)
    this.favicons = new Map(); // accountId -> favicon hiện tại (data URL)
    this.faviconSources = new Map(); // accountId -> URL favicon trang khai báo gần nhất
    this.lastUrls = new Map(); // accountId -> trang đang xem lúc ngủ (mở lại về đúng chỗ)
    this.proxyErrors = new Map(); // accountId -> lỗi proxy (không tải trang để khỏi lộ IP thật)
    this.proxyReady = new Set(); // accountId đã áp proxy xong cho view hiện tại → mới được tải trang
    this.knownIds = new Set();
    this.overlayVisible = false;
    this.locked = false;
    this.focusedId = null;
    this.fullscreenId = null;
    this.inboxPaneId = null; // tài khoản của cuộc trò chuyện đang mở ở khung phải Hộp tin gộp (không lưu xuống đĩa)
  }

  /** Đồng bộ với danh sách tài khoản + chính sách ngủ: tạo/huỷ view, rồi cập nhật hiển thị. */
  sync() {
    const ids = new Set(this.store.accounts.map((account) => account.id));
    for (const id of this.knownIds) if (!ids.has(id)) this.forget(id);
    this.knownIds = ids;
    const awake = this.getAwakeSet();
    for (const id of [...this.views.keys()]) if (!awake.has(id)) this.sleepView(id);
    for (const account of this.store.accounts) if (awake.has(account.id) && !this.views.has(account.id)) this.createView(account);
    this.showActive();
  }

  /** Tài khoản đã bị xoá: huỷ view, quên badge/favicon, dừng relay proxy. */
  forget(id) {
    this.destroyView(id);
    for (const map of [this.badges, this.favicons, this.faviconSources, this.lastUrls, this.proxyErrors]) map.delete(id);
    stopRelay(id);
    this.emit('indicators-changed');
  }

  createView(account) {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    const id = account.id;
    const { view, ses } = buildAccountView(account, {
      onBadge: (value) => this.setBadge(id, value),
      onFavicon: (url) => this.setFavicon(id, url),
      onHtmlFullscreen: (on) => this.setHtmlFullscreen(id, on),
      onChildWindow: (child, frameName) => this.popups.track(id, child, frameName),
      isForeignFrameName: (frameName) => this.popups.isForeignFrameName(id, frameName),
      isLocked: () => this.locked
    });
    view.setBounds(this.getBounds());
    win.contentView.addChildView(view);
    const wc = view.webContents;
    this.views.set(id, view);
    this.wcToAccount.set(wc.id, id);
    const url = this.restoreUrl(account);
    const isCurrent = () => this.views.get(id) === view && !wc.isDestroyed();
    // Chặn mạng của session trước, rồi mới áp proxy thật. Lỗi đọc mật khẩu cũng đi vào nhánh lỗi
    // (không tải trang, session vẫn bị chặn = không lộ IP thật).
    failClosed(ses).catch((err) => console.warn('[views] Không chặn tạm được mạng của session:', err.message));
    Promise.resolve()
      .then(() => applyProxy(ses, id, account.proxy, this.getProxyPassword(account)))
      .then(() => {
        if (!isCurrent()) return;
        this.proxyReady.add(id);
        this.setProxyError(id, null);
        wc.loadURL(url).catch((err) => console.warn(`[views] ${account.name}: tải trang lỗi —`, err.message));
      }, (err) => {
        if (err.stale || !isCurrent()) return; // view đã bị thay bằng view mới (vd vừa đổi proxy)
        console.warn(`[views] ${account.name}: proxy lỗi —`, err.message);
        this.setProxyError(id, `Proxy lỗi: ${err.message}`);
      });
    this.emit('indicators-changed');
  }

  /** Ngủ: nhớ trang đang xem, huỷ web view (nhả RAM). Badge/favicon giữ nguyên. */
  sleepView(accountId) {
    const wc = this.getWebContents(accountId);
    const url = wc ? wc.getURL() : '';
    if (/^https?:/.test(url)) this.lastUrls.set(accountId, url);
    this.destroyView(accountId);
  }

  /** Tạo lại web view (vd sau khi đổi proxy) — giữ trang đang xem. */
  restartView(accountId) {
    if (!this.views.has(accountId)) return;
    this.sleepView(accountId);
    this.sync();
  }

  destroyView(accountId) {
    const view = this.views.get(accountId);
    if (!view) return;
    this.popups.destroyAll(accountId);
    this.views.delete(accountId);
    this.proxyReady.delete(accountId);
    this.faviconSources.delete(accountId); // thức lại thì nhận favicon lại từ đầu (kết quả tải vẫn nằm trong cache)
    if (this.focusedId === accountId) this.focusedId = null;
    if (this.fullscreenId === accountId) this.fullscreenId = null;
    const win = this.getWindow();
    if (win && !win.isDestroyed()) win.contentView.removeChildView(view);
    const wc = view.webContents;
    this.wcToAccount.delete(wc.id);
    if (!wc.isDestroyed()) wc.close();
    this.emit('indicators-changed');
  }

  /** Video toàn màn hình: view đó phủ cả cửa sổ (bỏ sidebar/topbar) cho tới khi thoát. */
  setHtmlFullscreen(accountId, on) {
    if (on) this.fullscreenId = accountId;
    else if (this.fullscreenId === accountId) this.fullscreenId = null;
    this.layout();
  }

  /** Đặt vị trí mọi view: video toàn màn hình > khung phải Hộp tin gộp > vùng nội dung bình thường. */
  layout() {
    const bounds = this.getBounds();
    const paneId = this.inboxPaneAccountId();
    for (const [id, view] of this.views) {
      if (id === this.fullscreenId) view.setBounds(this.getFullBounds());
      else view.setBounds(id === paneId ? this.getInboxPaneBounds() : bounds);
    }
  }

  /**
   * Tài khoản đang mở ở khung phải Hộp tin gộp (null: không ở Hộp tin gộp, chưa chọn, hoặc tài khoản đã xoá).
   * Trang ngủ / được tạo lại (đổi proxy) vẫn giữ khung: lịch ngủ luôn đánh thức tài khoản này khi đang ở Hộp tin gộp.
   */
  inboxPaneAccountId() {
    if (!this.store.inboxOpen || !this.inboxPaneId) return null;
    return this.store.getAccount(this.inboxPaneId) ? this.inboxPaneId : null;
  }

  /** Hộp tin gộp: hiện trang của tài khoản này ở khung phải (null = đóng khung, chỉ còn danh sách). */
  setInboxPane(accountId) {
    this.inboxPaneId = accountId || null;
    this.showActive();
  }

  /** Tài khoản đang hiện web view (null: có hộp thoại, đang khoá, hoặc ở Hộp tin gộp mà chưa mở cuộc trò chuyện nào). */
  visibleId() {
    if (this.overlayVisible || this.locked) return null;
    return this.store.inboxOpen ? this.inboxPaneAccountId() : this.store.activeId;
  }

  /** Chỉ hiện view của tài khoản đang chọn (đặt lại vị trí trước: cùng một view đổi giữa khung phải và vùng nội dung). */
  showActive() {
    this.layout();
    const visibleId = this.visibleId();
    for (const [id, view] of this.views) view.setVisible(id === visibleId);
    if (visibleId !== this.focusedId) {
      this.focusedId = null;
      this.focusActive();
    }
  }

  /** Bàn phím vào trang đang hiện (cửa sổ phải đang focus); không view nào hiện → về giao diện app (view ẩn vẫn nhận phím). */
  focusActive() {
    const visibleId = this.visibleId();
    const win = this.getWindow();
    if (!win || win.isDestroyed() || !win.isFocused()) return;
    if (!visibleId) return win.webContents.focus();
    const wc = this.getWebContents(visibleId);
    if (!wc) return;
    wc.focus();
    this.focusedId = visibleId;
  }

  /** Hộp thoại của giao diện bị web view che → ẩn view trong lúc hộp thoại mở. */
  setOverlay(visible) {
    this.overlayVisible = Boolean(visible);
    this.showActive();
    const win = this.getWindow();
    if (this.overlayVisible && win && !win.isDestroyed()) win.webContents.focus();
  }

  /**
   * Khoá: ẩn view + popup; chuyển bàn phím về giao diện (view bị ẩn vẫn có thể giữ focus và nhận phím gõ).
   * Chỉ chuyển khi cửa sổ đang được focus — webContents.focus() trên macOS kéo app ra trước (tự khoá khi rảnh
   * không được cướp màn hình); lúc cửa sổ được focus lại, focusActive() làm nốt.
   */
  setLocked(locked) {
    this.locked = Boolean(locked);
    if (this.locked) this.inboxPaneId = null; // khoá gỡ trang Hộp tin gộp (mất cuộc trò chuyện đang chọn) → đóng khung
    this.popups.setLocked(this.locked);
    this.showActive();
    this.focusLockScreen();
  }

  focusLockScreen() {
    const win = this.getWindow();
    if (this.locked && win && !win.isDestroyed() && win.isFocused()) win.webContents.focus();
  }
}

// Chỉ báo + thao tác trên trang (badge, favicon, điều hướng, tìm webContents...) tách sang file riêng cho gọn.
Object.assign(AccountViewsManager.prototype, pageActionMethods);

module.exports = { AccountViewsManager, effectiveUrl };
