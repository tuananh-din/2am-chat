'use strict';
/**
 * Thao tác cho các tính năng mở rộng: sửa tài khoản, nhân bản, proxy, ngủ/đánh thức, workspace,
 * mẫu tin trả lời nhanh, xem / mở cuộc trò chuyện từ Hộp tin gộp. Dùng chung cho IPC, menu chuột phải, khay hệ thống.
 */
const { sanitizeProxy } = require('./store-schema');
const { encryptSecret, readProxyPassword } = require('./secret-box');
const { testProxy } = require('./account-proxy');

const MAX_PROXY_PASSWORD = 255;
const KEEP_PASSWORD_ERROR = 'Đã đổi địa chỉ, cổng hoặc tài khoản proxy — hãy nhập lại mật khẩu.';

/** Mật khẩu đã lưu chỉ được dùng lại cho đúng proxy cũ (không gửi nó tới một máy chủ khác vừa nhập). */
const sameEndpoint = (next, saved) => next.host === saved.host && next.port === saved.port && next.username === saved.username;

function createFeatureActions({ store, views, inbox, scheduler, baseActions, showMainWindow }) {
  /**
   * Mở toàn màn hình từ Hộp tin gộp, bấm thông báo hệ thống: chỉ cuộc trò chuyện của tin đó là đã đọc (khoá gom
   * accountId|title như giao diện) — các khách khác cùng tài khoản vẫn giữ số chưa đọc. Rời Hộp tin gộp, mở tài khoản.
   */
  const openFromInbox = (entry) => {
    inbox.markRead({ accountId: entry.accountId, title: String(entry.title || '') });
    showMainWindow();
    baseActions.activate(entry.accountId, { markAccountRead: false });
    scheduler.wake(entry.accountId);
  };
  const proxyFromInput = (input) => {
    const data = input && typeof input === 'object' ? input : {};
    const proxy = sanitizeProxy({ ...data, passwordEnc: '' });
    if (data.type && data.type !== 'none' && proxy.type === 'none') throw new Error('Địa chỉ hoặc cổng proxy không hợp lệ');
    return { proxy, password: String(data.password ?? '').slice(0, MAX_PROXY_PASSWORD), keepPassword: data.keepPassword === true };
  };

  const actions = {
    update(id, patch) {
      store.updateAccount(id, patch);
    },

    duplicate(id) {
      return store.duplicateAccount(id);
    },

    /** Lưu proxy (mật khẩu mã hoá bằng Keychain/DPAPI) rồi tạo lại web view để áp dụng. */
    setProxy(id, input) {
      if (!store.getAccount(id)) return;
      const { proxy, password, keepPassword } = proxyFromInput(input);
      if (keepPassword && !sameEndpoint(proxy, store.getAccount(id).proxy)) throw new Error(KEEP_PASSWORD_ERROR);
      if (!keepPassword) proxy.passwordEnc = password ? encryptSecret(password) : '';
      store.setAccountProxy(id, proxy, { keepPassword });
      views.restartView(id);
    },

    /** Kiểm tra proxy đang nhập (chưa cần lưu); keepPassword = dùng mật khẩu đã lưu của tài khoản. */
    testProxy(id, input) {
      const { proxy, password, keepPassword } = proxyFromInput(input);
      if (!keepPassword) return testProxy(proxy, password);
      const account = store.getAccount(id);
      if (!account || !sameEndpoint(proxy, account.proxy)) throw new Error(KEEP_PASSWORD_ERROR);
      return testProxy(proxy, readProxyPassword(account.proxy));
    },

    sleep(id) {
      scheduler.sleep(id);
    },

    wake(id) {
      scheduler.wake(id);
    },

    toggleAlwaysAwake(id) {
      const account = store.getAccount(id);
      if (account) store.updateAccount(id, { alwaysAwake: !account.alwaysAwake });
    },

    moveToWorkspace(id, workspaceId) {
      store.updateAccount(id, { workspaceId: workspaceId || null });
    },

    /**
     * Chèn mẫu tin vào ô đang nhập của trang đang hiện (tài khoản đang mở, hoặc khung phải Hộp tin gộp).
     * Người dùng tự bấm gửi (không tự động gửi).
     */
    async insertQuickReply(replyId) {
      const reply = store.quickReplies.find((item) => item.id === replyId);
      const id = baseActions.shownAccountId();
      const wc = views.getWebContents(id);
      if (!reply) throw new Error('Mẫu tin không còn tồn tại');
      views.setOverlay(false);
      // Không chèn vào trang đang bị ẩn (vd Hộp tin gộp chưa mở cuộc trò chuyện nào): người dùng không thấy chữ đi đâu.
      if (!id || !wc || views.visibleId() !== id) {
        throw new Error(store.inboxOpen ? 'Hãy chọn một cuộc trò chuyện trước' : 'Hãy mở một tài khoản trước');
      }
      wc.focus();
      await wc.insertText(reply.text);
    },

    /**
     * Chọn một cuộc trò chuyện trong Hộp tin gộp: trang chat của tài khoản hiện ở khung phải (đánh thức nếu đang ngủ),
     * trang được báo mở cuộc trò chuyện của tin. Người dùng đọc toàn bộ đoạn chat và gửi tin ngay trong trang.
     * Không còn ở Hộp tin gộp (vd vừa bấm tài khoản khác) thì bỏ qua: không kéo người dùng quay lại.
     * @returns {Promise<{opened: boolean}>} opened false = trang không chuyển cuộc trò chuyện (đã mất thông báo) →
     *   giao diện cảnh báo người dùng tự chọn đúng người trong trang trước khi gửi.
     */
    async viewInboxEntry(entryId) {
      const entry = inbox.get(entryId);
      if (!store.inboxOpen || !entry || !store.getAccount(entry.accountId)) return { opened: false };
      inbox.markRead({ accountId: entry.accountId, title: String(entry.title || '') });
      // Đặt khung trước rồi mới đánh thức: tài khoản ở khung phải luôn được thức (scheduler getPaneId), nên sync()
      // của wake tạo view ngay cả khi giới hạn số tài khoản thức đã đầy, rồi hiện + focus nó.
      views.setInboxPane(entry.accountId);
      scheduler.wake(entry.accountId);
      return { opened: await views.dispatchNotificationClick(entry.accountId, entry.notificationId) };
    },

    /**
     * Tin mới tới đúng cuộc trò chuyện đang mở ở khung phải → coi như đã đọc, chỉ khi người dùng đang nhìn nó
     * (trang đó đang hiện, cửa sổ đang focus — bàn phím thường nằm trong trang nên giao diện không tự biết được).
     */
    markPaneConversationSeen(accountId, title) {
      const win = views.getWindow();
      if (views.visibleId() !== accountId || !store.inboxOpen || !win || win.isDestroyed() || !win.isFocused()) return;
      inbox.markRead({ accountId, title });
    },

    /** Hộp tin gộp không còn cuộc trò chuyện nào được chọn (vd vừa xoá hết) → đóng khung phải. */
    closeInboxPane() {
      views.setInboxPane(null);
    },

    /** Nút "Mở toàn màn hình" ở Hộp tin gộp: mở đúng tài khoản (đánh thức nếu đang ngủ) và báo trang mở cuộc trò chuyện. */
    openInboxEntry(entryId) {
      const entry = inbox.get(entryId);
      if (!entry || !store.getAccount(entry.accountId)) return;
      openFromInbox(entry);
      views.dispatchNotificationClick(entry.accountId, entry.notificationId);
    },

    /** Bấm thông báo hệ thống (main.js đã chặn khi app khoá). title: khoá cuộc trò chuyện do notification-dispatcher tính. */
    openNotification(accountId, notificationId, title) {
      if (!store.getAccount(accountId)) return;
      openFromInbox({ accountId, title });
      views.dispatchNotificationClick(accountId, notificationId);
    }
  };
  return actions;
}

module.exports = { createFeatureActions };
