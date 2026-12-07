'use strict';
/**
 * Thao tác cho các tính năng mở rộng: sửa tài khoản, nhân bản, proxy, ngủ/đánh thức, workspace,
 * mẫu tin trả lời nhanh, mở mục trong hộp thông báo. Dùng chung cho IPC, menu chuột phải, khay hệ thống.
 */
const { sanitizeProxy } = require('./store-schema');
const { encryptSecret, readProxyPassword } = require('./secret-box');
const { testProxy } = require('./account-proxy');

const MAX_PROXY_PASSWORD = 255;
const KEEP_PASSWORD_ERROR = 'Đã đổi địa chỉ, cổng hoặc tài khoản proxy — hãy nhập lại mật khẩu.';

/** Mật khẩu đã lưu chỉ được dùng lại cho đúng proxy cũ (không gửi nó tới một máy chủ khác vừa nhập). */
const sameEndpoint = (next, saved) => next.host === saved.host && next.port === saved.port && next.username === saved.username;

function createFeatureActions({ store, views, inbox, scheduler, baseActions, showMainWindow }) {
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

    /** Chèn mẫu tin vào ô đang nhập của tài khoản đang mở. Người dùng tự bấm gửi (không tự động gửi). */
    async insertQuickReply(replyId) {
      const reply = store.quickReplies.find((item) => item.id === replyId);
      const wc = views.getWebContents(store.activeId);
      if (!reply) throw new Error('Mẫu tin không còn tồn tại');
      if (!wc) throw new Error('Hãy mở một tài khoản trước');
      views.setOverlay(false);
      wc.focus();
      await wc.insertText(reply.text);
    },

    /** Bấm một mục trong hộp thông báo: mở đúng tài khoản (đánh thức nếu đang ngủ) và báo trang mở cuộc trò chuyện. */
    openInboxEntry(entryId) {
      const entry = inbox.get(entryId);
      if (!entry || !store.getAccount(entry.accountId)) return;
      inbox.markRead({ id: entry.id });
      showMainWindow();
      baseActions.activate(entry.accountId);
      scheduler.wake(entry.accountId);
      views.dispatchNotificationClick(entry.accountId, entry.notificationId);
    }
  };
  return actions;
}

module.exports = { createFeatureActions };
