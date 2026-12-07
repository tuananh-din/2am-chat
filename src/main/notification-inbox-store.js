'use strict';
/**
 * Hộp tin gộp (trước là "Hộp thông báo chung"): lưu các thông báo gần đây của mọi tài khoản vào
 * userData/notification-inbox.json (chỉ trên máy này). Giữ tối đa 500 mục / 30 ngày. Phát 'changed' khi đổi.
 * Giao diện gom các mục thành cuộc trò chuyện theo tài khoản + tiêu đề (inbox-conversation-grouping.js).
 * Tài khoản ẩn nội dung → chỉ lưu "có tin mới", không lưu người gửi/nội dung.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { newId, isId } = require('./store-schema');
const { writeJsonAtomic } = require('./atomic-json-file');

const MAX_ENTRIES = 500;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ICON_LENGTH = 24000;
const SAVE_DELAY_MS = 1500;
const clip = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

function sanitizeEntry(raw) {
  if (!raw || !isId(raw.id) || !isId(raw.accountId) || !Number.isFinite(raw.time)) return null;
  return {
    id: raw.id,
    accountId: raw.accountId,
    notificationId: clip(raw.notificationId, 64),
    title: clip(raw.title, 120),
    body: clip(raw.body, 400),
    icon: typeof raw.icon === 'string' && raw.icon.startsWith('data:image/') && raw.icon.length <= MAX_ICON_LENGTH ? raw.icon : '',
    time: raw.time,
    read: raw.read === true
  };
}

class NotificationInboxStore extends EventEmitter {
  constructor(userDataDir) {
    super();
    this.file = path.join(userDataDir, 'notification-inbox.json');
    this.entries = [];
    this.saveTimer = null;
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const cutoff = Date.now() - MAX_AGE_MS;
      this.entries = (Array.isArray(raw.entries) ? raw.entries : [])
        .map(sanitizeEntry).filter((entry) => entry && entry.time >= cutoff).slice(0, MAX_ENTRIES);
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn('[inbox] Không đọc được hộp thông báo, bắt đầu trống:', err.message);
      this.entries = [];
    }
  }

  add({ accountId, notificationId, title, body, icon }) {
    const entry = sanitizeEntry({ id: newId(), accountId, notificationId, title, body, icon, time: Date.now(), read: false });
    if (!entry) return null;
    this.entries.unshift(entry);
    if (this.entries.length > MAX_ENTRIES) this.entries.length = MAX_ENTRIES;
    this.changed();
    return entry;
  }

  list() {
    return this.entries;
  }

  get(id) {
    return this.entries.find((entry) => entry.id === id) || null;
  }

  unreadCount() {
    return this.entries.reduce((count, entry) => count + (entry.read ? 0 : 1), 0);
  }

  /**
   * Đánh dấu đã đọc: một mục, mọi mục của một tài khoản, một cuộc trò chuyện (tài khoản + tiêu đề),
   * hoặc tất cả (không truyền gì). title chỉ có tác dụng khi đi kèm accountId.
   */
  markRead({ id, accountId, title } = {}) {
    const byTitle = Boolean(accountId) && typeof title === 'string';
    let dirty = false;
    for (const entry of this.entries) {
      if (entry.read || (id && entry.id !== id) || (accountId && entry.accountId !== accountId)) continue;
      if (byTitle && entry.title !== title) continue;
      entry.read = true;
      dirty = true;
    }
    if (dirty) this.changed();
  }

  removeAccount(accountId) {
    const before = this.entries.length;
    this.entries = this.entries.filter((entry) => entry.accountId !== accountId);
    if (this.entries.length !== before) this.changed();
  }

  clear() {
    if (!this.entries.length) return;
    this.entries = [];
    this.changed();
  }

  changed() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), SAVE_DELAY_MS);
    this.emit('changed');
  }

  saveNow() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    try {
      writeJsonAtomic(this.file, { version: 1, entries: this.entries });
    } catch (err) {
      console.warn('[inbox] Ghi hộp thông báo thất bại:', err.message);
    }
  }
}

module.exports = { NotificationInboxStore };
