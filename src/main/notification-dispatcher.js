'use strict';
/**
 * Nhận thông báo từ trang dịch vụ (preload chuyển về): ghi vào Hộp tin gộp, rồi hiện thông báo hệ thống
 * nếu không bị chặn bởi: Không làm phiền, tài khoản tắt tiếng, lịch tập trung của workspace.
 * Ẩn nội dung khi: tắt "Hiện nội dung" (chung hoặc theo tài khoản) hoặc app đang khoá.
 * Thông báo cùng "tag" (trang cập nhật một thông báo) thay thế thông báo cũ thay vì chồng lên.
 */
const { Notification, nativeImage, session } = require('electron');
const { partitionName } = require('./storage-usage');
const { resolveAvatar, shrinkDataUrl } = require('./notification-avatar-fetcher');
const { isAccountQuietNow } = require('./workspace-schedule');

const MAX_TRACKED = 100;
const INBOX_ICON_SIZE = 48; // ảnh trong hộp thông báo: nhỏ cho file lưu gọn (giới hạn 24000 ký tự)
const clip = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

/** Giữ kích thước Map không vượt giới hạn (xoá mục cũ nhất). */
function trimMap(map) {
  while (map.size > MAX_TRACKED) map.delete(map.keys().next().value);
}

class NotificationDispatcher {
  constructor({ store, inbox, getServiceName, isLocked, onClick }) {
    Object.assign(this, { store, inbox, getServiceName, isLocked, onClick });
    // Giữ tham chiếu để Notification không bị GC (mất sự kiện click). Key: "<accountId>:<notificationId>".
    this.active = new Map();
    this.byTag = new Map(); // "<accountId>:<tag>" -> notificationId
    this.closedEarly = new Set(); // trang đóng thông báo trong lúc đang tải ảnh
  }

  previewAllowed(account) {
    return this.store.settings.notificationPreview && !account.hidePreview;
  }

  shouldPopup(account) {
    return !account.muted && !this.store.settings.dnd && !isAccountQuietNow(this.store, account) && Notification.isSupported();
  }

  async show(accountId, payload) {
    const id = clip(payload && payload.id, 64);
    if (!this.store.getAccount(accountId) || !id) return;
    const key = `${accountId}:${id}`;
    const wantsIcon = this.previewAllowed(this.store.getAccount(accountId));
    const icon = wantsIcon ? await resolveAvatar(session.fromPartition(partitionName(accountId)), payload.icon) : null;
    if (this.closedEarly.delete(key)) return;
    // Đọc lại sau khi chờ tải ảnh: tài khoản có thể vừa bị xoá / tắt tiếng / tắt hiện nội dung.
    const account = this.store.getAccount(accountId);
    if (!account) return;
    const preview = this.previewAllowed(account);
    // Khoá cuộc trò chuyện trong Hộp tin gộp (accountId + tiêu đề; '' = nội dung bị ẩn), dùng lại khi bấm thông báo.
    const title = preview ? clip(payload.title, 120) : '';

    if (this.store.settings.saveInbox) {
      this.inbox.add({
        accountId,
        notificationId: id,
        title,
        body: preview ? clip(payload.body, 400) : '',
        icon: preview && icon ? shrinkDataUrl(icon, INBOX_ICON_SIZE) : null
      });
    }
    if (!this.shouldPopup(account)) return;

    const tag = clip(payload.tag, 128);
    if (tag) {
      const tagKey = `${accountId}:${tag}`;
      const previousId = this.byTag.get(tagKey);
      if (previousId) this.dismiss(`${accountId}:${previousId}`);
      this.byTag.set(tagKey, id);
      trimMap(this.byTag);
    }
    this.dismiss(key);
    const notification = new Notification(this.buildOptions(account, payload, preview && !this.isLocked(), preview ? icon : null));
    notification.on('click', () => {
      this.active.delete(key);
      this.onClick(accountId, id, title);
    });
    notification.on('close', () => {
      if (this.active.get(key) === notification) this.active.delete(key);
    });
    this.active.set(key, notification);
    trimMap(this.active);
    notification.show();
  }

  buildOptions(account, payload, showContent, icon) {
    const isMac = process.platform === 'darwin';
    const sender = showContent ? clip(payload.title, 120) : '';
    const options = {
      title: isMac || !sender ? (sender || account.name) : `${account.name} · ${sender}`,
      body: showContent ? clip(payload.body, 400) : 'Bạn có tin nhắn mới',
      silent: !this.store.settings.notificationSound || payload.silent === true
    };
    if (isMac) options.subtitle = `${this.getServiceName(account.serviceId)} · ${account.name}`;
    if (showContent && icon) {
      const image = nativeImage.createFromDataURL(icon);
      if (!image.isEmpty()) options.icon = image;
    }
    return options;
  }

  /** Trang gọi notification.close(): đóng thông báo đang hiện, hoặc huỷ thông báo còn đang chờ tải ảnh. */
  close(accountId, id) {
    const key = `${accountId}:${id}`;
    if (this.dismiss(key)) return;
    this.closedEarly.add(key);
    trimMap(this.closedEarly);
  }

  dismiss(key) {
    const notification = this.active.get(key);
    if (!notification) return false;
    this.active.delete(key);
    notification.close();
    return true;
  }

  clearAccount(accountId) {
    for (const [key, notification] of this.active) {
      if (key.startsWith(`${accountId}:`)) {
        this.active.delete(key);
        notification.close();
      }
    }
    for (const key of [...this.byTag.keys()]) if (key.startsWith(`${accountId}:`)) this.byTag.delete(key);
  }
}

module.exports = { NotificationDispatcher };
