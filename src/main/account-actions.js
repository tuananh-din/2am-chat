'use strict';
/** Các thao tác trên tài khoản, dùng chung cho IPC, menu ứng dụng và menu chuột phải ở sidebar. */
const { dialog } = require('electron');
const { clearAccountCache, deleteAccountData } = require('./storage-usage');
const { effectiveUrl } = require('./account-views-manager');
const { safeOpenExternal } = require('./safe-open-external');

const DESTROY_WAIT_MS = 3000;

/** Chờ trang/popup huỷ hẳn (tiến trình trang nhả file) trước khi xoá dữ liệu; tối đa DESTROY_WAIT_MS. */
function waitDestroyed(wc) {
  if (wc.isDestroyed()) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, DESTROY_WAIT_MS);
    wc.once('destroyed', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function createAccountActions({ store, views, notifier, inbox, getWindow, showMainWindow }) {
  const sendToMainWindow = (channel, ...args) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
  };

  const actions = {
    sendToMainWindow,

    /**
     * Mở tài khoản (rời Hộp tin gộp nếu đang xem). Bấm lại tài khoản đang mở thì đưa bàn phím trở lại trang của nó.
     * Mở tài khoản = đã xem thông báo của nó; mở từ Hộp tin gộp (markAccountRead: false) thì nơi gọi tự đánh dấu
     * đúng cuộc trò chuyện — các cuộc trò chuyện khác của tài khoản vẫn giữ số chưa đọc.
     */
    activate(id, { markAccountRead = true } = {}) {
      if (!store.getAccount(id)) return;
      if (markAccountRead) inbox.markRead({ accountId: id });
      if (id === store.activeId && !store.inboxOpen) views.focusActive();
      else store.setActive(id);
    },

    /**
     * Tài khoản có trang đang hiện để thao tác (tải lại, điều hướng, phóng to, chèn mẫu tin…). Ở Hộp tin gộp: trang
     * của cuộc trò chuyện đang mở ở khung phải; chưa chọn cuộc trò chuyện nào thì null (không đụng trang bị ẩn).
     */
    shownAccountId() {
      return store.inboxOpen ? views.inboxPaneAccountId() : store.activeId;
    },

    /** Hộp tin gộp (mục ghim đầu thanh bên, ⌘⇧U): danh sách + trang chat của cuộc trò chuyện đang chọn ở khung phải. */
    showInbox() {
      store.setInboxOpen(true);
    },

    /** Chuyển sang tài khoản kế tiếp / trước đó trong workspace đang mở (vòng tròn); từ Hộp tin gộp: đầu / cuối danh sách. */
    activateOffset(delta) {
      const list = store.visibleAccounts();
      if (!list.length) return;
      if (store.inboxOpen) return actions.activate(list[delta > 0 ? 0 : list.length - 1].id);
      const current = list.findIndex((account) => account.id === store.activeId);
      const next = (Math.max(current, 0) + delta + list.length) % list.length;
      actions.activate(list[next].id);
    },

    add(input) {
      return store.addAccount(input || {});
    },

    rename(id, name) {
      store.updateAccount(id, { name });
    },

    setMuted(id, muted) {
      if (!store.getAccount(id)) return;
      store.updateAccount(id, { muted });
      if (muted) notifier.clearAccount(id);
    },

    toggleMute(id) {
      const account = store.getAccount(id);
      if (account) actions.setMuted(id, !account.muted);
    },

    move(id, delta) {
      store.moveAccount(id, delta);
    },

    reload(id) {
      views.reload(id);
    },

    /** Chỉ thao tác trên trang đang hiện: không tải lại / điều hướng trang bị ẩn (mất chữ đang gõ mà không thấy). */
    navigateActive(action) {
      const account = store.getAccount(actions.shownAccountId());
      if (!account) return;
      if (action === 'external') {
        const wc = views.getWebContents(account.id);
        safeOpenExternal((wc && wc.getURL()) || effectiveUrl(account));
      } else {
        views.navigate(account.id, action);
      }
    },

    async clearCache(id) {
      if (!store.getAccount(id)) return;
      await clearAccountCache(id);
      views.reload(id);
    },

    async remove(id) {
      if (!store.getAccount(id)) return;
      notifier.clearAccount(id);
      inbox.removeAccount(id);
      const pages = views.allWebContents(id);
      store.removeAccount(id); // phát 'changed' → views.sync() huỷ web view + popup; id vào pendingDeletes
      await Promise.all(pages.map(waitDestroyed));
      // Xoá ngay phiên đăng nhập + thư mục. id vẫn nằm trong pendingDeletes: session còn sống trong tiến trình này
      // có thể ghi lại vài file, lần mở app sau (chưa session nào chạm vào thư mục) sẽ dọn nốt rồi mới xoá khỏi danh sách.
      await deleteAccountData(id);
    },

    async confirmRemove(id, parentWindow) {
      const account = store.getAccount(id);
      if (!account) return false;
      const options = {
        type: 'warning',
        buttons: ['Xoá tài khoản', 'Huỷ'],
        defaultId: 1,
        cancelId: 1,
        message: `Xoá "${account.name}"?`,
        detail: 'Phiên đăng nhập, cookie và dữ liệu đã lưu của tài khoản này sẽ bị xoá khỏi máy. Không thể hoàn tác.'
      };
      const parent = parentWindow || getWindow();
      const { response } = parent && !parent.isDestroyed()
        ? await dialog.showMessageBox(parent, options)
        : await dialog.showMessageBox(options);
      if (response !== 0) return false;
      await actions.remove(id);
      return true;
    },

    requestAdd() {
      showMainWindow();
      sendToMainWindow('ui:request-add');
    },

    /** Mở hộp thoại "Sửa tài khoản" (tên, nhãn, màu, workspace, proxy…) ở cửa sổ chính. */
    requestEdit(id) {
      if (!store.getAccount(id)) return;
      showMainWindow();
      sendToMainWindow('ui:request-edit', id);
    }
  };
  return actions;
}

module.exports = { createAccountActions };
