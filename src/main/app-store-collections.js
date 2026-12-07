'use strict';
/**
 * Phần mở rộng của AppStore: đang xem gì (tài khoản, workspace, Hộp tin gộp toàn màn hình), workspace (nhóm tài khoản
 * + lịch tập trung), mẫu tin trả lời nhanh, mật khẩu khoá app (chỉ lưu mã băm scrypt + salt).
 * Gắn vào AppStore.prototype bằng installCollectionMethods().
 */
const schema = require('./store-schema');

const getters = {
  workspaces() { return this.data.workspaces; },
  activeWorkspaceId() { return this.data.activeWorkspaceId; },
  /** Đang xem Hộp tin gộp toàn màn hình (mục ghim đầu thanh bên) thay vì trang của tài khoản. */
  inboxOpen() { return this.data.inboxOpen; },
  quickReplies() { return this.data.quickReplies; },
  security() { return this.data.security; },
  hasPassword() { return Boolean(this.data.security.passwordHash); }
};

const methods = {
  /** Tài khoản thuộc workspace đang mở ("Tất cả" = mọi tài khoản). */
  isVisible(account) {
    return !this.data.activeWorkspaceId || account.workspaceId === this.data.activeWorkspaceId;
  },

  visibleAccounts() {
    return this.data.accounts.filter((account) => this.isVisible(account));
  },

  getWorkspace(id) {
    return this.data.workspaces.find((ws) => ws.id === id) || null;
  },

  addWorkspace(name) {
    if (this.data.workspaces.length >= schema.LIMITS.workspaces) throw new Error(`Tối đa ${schema.LIMITS.workspaces} workspace`);
    const workspace = schema.sanitizeWorkspace({ id: schema.newId(), name });
    this.data.workspaces.push(workspace);
    this.changed();
    return workspace;
  },

  updateWorkspace(id, patch) {
    const workspace = this.getWorkspace(id);
    if (!workspace || !patch || typeof patch !== 'object') return;
    const next = schema.sanitizeWorkspace({ ...workspace, ...patch, id });
    if (JSON.stringify(next) === JSON.stringify(workspace)) return;
    Object.assign(workspace, next);
    this.changed();
  },

  /** Xoá workspace: tài khoản của nó chuyển về "không thuộc workspace nào" (không xoá tài khoản). */
  removeWorkspace(id) {
    const before = this.data.workspaces.length;
    this.data.workspaces = this.data.workspaces.filter((ws) => ws.id !== id);
    if (this.data.workspaces.length === before) return;
    for (const account of this.data.accounts) if (account.workspaceId === id) account.workspaceId = null;
    if (this.data.activeWorkspaceId === id) this.data.activeWorkspaceId = null;
    this.changed();
  },

  /**
   * Chọn tài khoản (rời Hộp tin gộp nếu đang xem); nếu nó không thuộc workspace đang mở thì chuyển sang
   * workspace của nó (hoặc "Tất cả").
   */
  setActive(id) {
    const account = this.getAccount(id);
    if (!account) return;
    let dirty = this.data.activeId !== id || this.data.inboxOpen;
    if (!this.isVisible(account)) {
      this.data.activeWorkspaceId = account.workspaceId;
      dirty = true;
    }
    if (!dirty) return;
    this.data.activeId = id;
    this.data.inboxOpen = false;
    this.changed();
  },

  /**
   * Mở/đóng Hộp tin gộp (chỉ trang của cuộc trò chuyện đang chọn hiện ở khung phải: account-views-manager.visibleId).
   * Chưa có tài khoản nào thì không mở: không có gì để gom, màn hình chào giúp thêm tài khoản.
   */
  setInboxOpen(open) {
    const next = Boolean(open) && this.data.accounts.length > 0;
    if (this.data.inboxOpen === next) return;
    this.data.inboxOpen = next;
    this.changed();
  },

  /** Đổi workspace đang xem; tài khoản đang mở không thuộc workspace mới → chọn tài khoản đầu tiên của nó. */
  setActiveWorkspace(id) {
    const next = id && this.getWorkspace(id) ? id : null;
    if (next === this.data.activeWorkspaceId) return;
    this.data.activeWorkspaceId = next;
    const active = this.getAccount(this.data.activeId);
    if (!active || !this.isVisible(active)) this.data.activeId = this.visibleAccounts()[0]?.id ?? null;
    this.changed();
  },

  /** Tạo mới (không có id) hoặc sửa mẫu tin. */
  saveQuickReply(input) {
    const data = input && typeof input === 'object' ? input : {};
    const existing = this.data.quickReplies.find((item) => item.id === data.id);
    if (!existing && this.data.quickReplies.length >= schema.LIMITS.quickReplies) {
      throw new Error(`Tối đa ${schema.LIMITS.quickReplies} mẫu tin`);
    }
    const item = schema.sanitizeQuickReply({ id: existing ? existing.id : schema.newId(), title: data.title, text: data.text });
    if (!item) throw new Error('Nội dung mẫu tin đang trống');
    if (existing) Object.assign(existing, item);
    else this.data.quickReplies.push(item);
    this.changed();
    return item;
  },

  removeQuickReply(id) {
    const before = this.data.quickReplies.length;
    this.data.quickReplies = this.data.quickReplies.filter((item) => item.id !== id);
    if (this.data.quickReplies.length !== before) this.changed();
  },

  /** hash/salt dạng hex do app-lock-controller tạo; null = bỏ mật khẩu. */
  setPasswordHash(value) {
    this.data.security = value ? { passwordHash: value.hash, passwordSalt: value.salt } : { passwordHash: '', passwordSalt: '' };
    if (!value) this.data.settings.lockEnabled = false;
    this.changed();
  }
};

function installCollectionMethods(Store) {
  for (const [name, get] of Object.entries(getters)) Object.defineProperty(Store.prototype, name, { get, configurable: true });
  Object.assign(Store.prototype, methods);
}

module.exports = { installCollectionMethods };
