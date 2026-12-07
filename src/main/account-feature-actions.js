'use strict';
/**
 * Thao tác cho các tính năng mở rộng: sửa tài khoản, nhân bản, proxy, ngủ/đánh thức, workspace,
 * mẫu tin trả lời nhanh, mở mục / trả lời từ Hộp tin gộp. Dùng chung cho IPC, menu chuột phải, khay hệ thống.
 */
const { clipboard } = require('electron');
const { sanitizeProxy, LIMITS } = require('./store-schema');
const { encryptSecret, readProxyPassword } = require('./secret-box');
const { testProxy } = require('./account-proxy');
const { insertReplyIntoConversation } = require('./inbox-reply-inserter');

const MAX_PROXY_PASSWORD = 255;
/** Thao tác của người dùng trong trang (sự kiện 'input-event' của webContents) làm dừng việc chèn trả lời đang chờ. */
const USER_INPUT_TYPES = new Set(['mouseDown', 'rawKeyDown', 'keyDown', 'touchStart']);
const KEEP_PASSWORD_ERROR = 'Đã đổi địa chỉ, cổng hoặc tài khoản proxy — hãy nhập lại mật khẩu.';

/** Mật khẩu đã lưu chỉ được dùng lại cho đúng proxy cũ (không gửi nó tới một máy chủ khác vừa nhập). */
const sameEndpoint = (next, saved) => next.host === saved.host && next.port === saved.port && next.username === saved.username;

function createFeatureActions({ store, views, inbox, scheduler, baseActions, showMainWindow }) {
  let replySeq = 0; // số thứ tự lần trả lời từ Hộp tin gộp; lần mới hơn làm lần cũ đang chờ dừng lại
  /**
   * Mở / trả lời từ Hộp tin gộp, bấm thông báo hệ thống: chỉ cuộc trò chuyện của tin đó là đã đọc (khoá gom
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

    /** Chèn mẫu tin vào ô đang nhập của tài khoản đang mở. Người dùng tự bấm gửi (không tự động gửi). */
    async insertQuickReply(replyId) {
      const reply = store.quickReplies.find((item) => item.id === replyId);
      const wc = views.getWebContents(store.activeId);
      if (!reply) throw new Error('Mẫu tin không còn tồn tại');
      views.setOverlay(false);
      // Không chèn vào trang đang bị ẩn (vd đang xem Hộp tin gộp): người dùng không thấy chữ đi đâu.
      if (!wc || views.visibleId() !== store.activeId) throw new Error('Hãy mở một tài khoản trước');
      wc.focus();
      await wc.insertText(reply.text);
    },

    /** Bấm một mục trong Hộp tin gộp: mở đúng tài khoản (đánh thức nếu đang ngủ) và báo trang mở cuộc trò chuyện. */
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
    },

    /**
     * Trả lời từ Hộp tin gộp: mở tài khoản + cuộc trò chuyện của tin mới nhất rồi CHÈN chữ vào ô soạn tin.
     * Người dùng tự bấm gửi. Không chắc chèn đúng chỗ → chép vào clipboard để người dùng tự dán
     * (đã rời Hộp tin gộp nên chữ vừa gõ không được mất, kể cả khi tin vừa bị xoá khỏi hộp).
     * @returns {Promise<{status: 'inserted'|'copied', reason?: string}>}
     */
    async replyFromInbox(entryId, input) {
      const text = String(input ?? '').trim().slice(0, LIMITS.replyText);
      if (!text) throw new Error('Hãy nhập nội dung trả lời');
      const copied = (reason) => {
        clipboard.writeText(text);
        return { status: 'copied', reason };
      };
      const entry = inbox.get(entryId);
      // Tiêu đề rỗng = trang ẩn nội dung → không biết người nhận (giao diện đã chặn, đây là chốt chặn cuối).
      if (!entry || !store.getAccount(entry.accountId) || !entry.title) return copied('not-opened');

      const seq = ++replySeq;
      views.setOverlay(false); // web view phải hiện thì trang mới focus được ô soạn tin
      openFromInbox(entry); // rời Hộp tin gộp, mở tài khoản (đánh thức nếu đang ngủ)
      const win = views.getWindow();
      const wc = views.getWebContents(entry.accountId);
      // Người dùng tự bấm/gõ trong trang lúc đang chờ → trang có thể đã sang cuộc trò chuyện khác → dừng.
      let touched = false;
      const onInput = (_event, inputEvent) => { if (USER_INPUT_TYPES.has(inputEvent.type)) touched = true; };
      if (wc) wc.on('input-event', onInput);
      // Chỉ chèn khi người dùng vẫn đang nhìn đúng tài khoản này (không mở bảng khác, không khoá app, cửa sổ còn focus)
      // và chưa bấm trả lời lần nữa — lần mới hơn huỷ lần cũ (không chèn chữ của tin X vào cuộc trò chuyện Y).
      const isStillTarget = () => !touched && seq === replySeq && views.visibleId() === entry.accountId
        && Boolean(win) && !win.isDestroyed() && win.isFocused();
      let result;
      try {
        result = await insertReplyIntoConversation(wc, entry.notificationId, text, { isStillTarget });
      } catch {
        result = 'insert-failed'; // trang vừa điều hướng / bị huỷ giữa chừng
      } finally {
        if (wc && !wc.isDestroyed()) wc.removeListener('input-event', onInput);
      }
      return result === 'inserted' ? { status: 'inserted' } : copied(result);
    },

    /** Người dùng tự mở cuộc trò chuyện khác (bấm thông báo hệ thống…) → lần trả lời đang chờ dừng lại. */
    cancelInboxReply() {
      replySeq += 1;
    }
  };
  return actions;
}

module.exports = { createFeatureActions };
