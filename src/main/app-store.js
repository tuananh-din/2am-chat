'use strict';
/**
 * Lưu cấu hình app vào userData/multichat-store.json: tài khoản, cài đặt, workspace, mẫu tin, mật khẩu khoá app.
 * - Mọi thay đổi phát 'changed' (đồng bộ) và được ghi xuống đĩa sau một nhịp ngắn: ghi file tạm + fsync + rename.
 * - File hỏng/không đọc được: sao lưu thành .corrupt-<thời gian> và KHÔNG xoá dữ liệu tài khoản nào.
 * - Chỉ xoá thư mục dữ liệu của tài khoản đã được người dùng xoá (pendingDeletes), không đoán theo danh sách.
 * Workspace / mẫu tin / bảo mật: xem app-store-collections.js (gắn thêm vào prototype).
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { getService } = require('./services-catalog');
const schema = require('./store-schema');
const { installCollectionMethods } = require('./app-store-collections');
const { writeJsonAtomic } = require('./atomic-json-file');

const SAVE_DELAY_MS = 400;
const STORE_VERSION = 2;

const emptyData = () => ({
  version: STORE_VERSION, accounts: [], activeId: null, activeWorkspaceId: null, settings: { ...schema.DEFAULT_SETTINGS },
  pendingDeletes: [], workspaces: [], quickReplies: [], security: { passwordHash: '', passwordSalt: '' }
});

class AppStore extends EventEmitter {
  constructor(userDataDir) {
    super();
    this.file = path.join(userDataDir, 'multichat-store.json');
    this.data = emptyData();
    this.saveTimer = null;
    this.saveDisabled = false;
  }

  get accounts() { return this.data.accounts; }
  get settings() { return this.data.settings; }
  get activeId() { return this.data.activeId; }
  get pendingDeletes() { return [...this.data.pendingDeletes]; }
  get filePath() { return this.file; }

  /** @returns {'ok'|'missing'|'corrupt'} */
  load() {
    let status = 'ok';
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const data = emptyData();
      data.workspaces = schema.sanitizeList(raw.workspaces, schema.sanitizeWorkspace, schema.LIMITS.workspaces);
      const workspaceIds = new Set(data.workspaces.map((ws) => ws.id));
      data.accounts = schema.sanitizeList(raw.accounts, (item) => schema.sanitizeAccount(item, workspaceIds));
      data.quickReplies = schema.sanitizeList(raw.quickReplies, schema.sanitizeQuickReply, schema.LIMITS.quickReplies);
      data.activeId = typeof raw.activeId === 'string' ? raw.activeId : null;
      data.activeWorkspaceId = workspaceIds.has(raw.activeWorkspaceId) ? raw.activeWorkspaceId : null;
      data.settings = { ...schema.DEFAULT_SETTINGS, ...schema.pickSettings(raw.settings) };
      data.pendingDeletes = (Array.isArray(raw.pendingDeletes) ? raw.pendingDeletes : []).filter(schema.isId);
      const sec = raw.security || {};
      if (typeof sec.passwordHash === 'string' && typeof sec.passwordSalt === 'string') {
        data.security = { passwordHash: sec.passwordHash.slice(0, 256), passwordSalt: sec.passwordSalt.slice(0, 128) };
      }
      this.data = data;
    } catch (err) {
      status = err.code === 'ENOENT' ? 'missing' : 'corrupt';
      if (status === 'corrupt') this.backupCorruptFile(err);
    }
    if (!this.getAccount(this.data.activeId)) this.data.activeId = this.visibleAccounts()[0]?.id ?? null;
    return status;
  }

  /** Giữ lại file hỏng để không bị ghi đè; nếu không đổi tên được thì tắt ghi file trong phiên này. */
  backupCorruptFile(err) {
    const backup = `${this.file}.corrupt-${Date.now()}`;
    try {
      fs.renameSync(this.file, backup);
      console.error(`[store] Cấu hình hỏng (${err.message}), đã sao lưu sang ${backup}`);
    } catch (renameErr) {
      this.saveDisabled = true;
      console.error(`[store] Không đọc được cấu hình (${err.message}) và không sao lưu được (${renameErr.message}); tạm không ghi file.`);
    }
  }

  getAccount(id) {
    return this.data.accounts.find((account) => account.id === id) || null;
  }

  /** Tài khoản mới vào workspace đang mở (nếu có) để hiện ngay trên thanh bên. */
  addAccount({ serviceId, name, url }) {
    const service = getService(serviceId);
    let customUrl = null;
    let defaultName = service.name;
    if (service.id === 'custom') {
      customUrl = schema.cleanUrl(url);
      if (!customUrl) throw new Error('Địa chỉ không hợp lệ — cần bắt đầu bằng https:// hoặc http://');
      defaultName = new URL(customUrl).hostname.replace(/^www\./, '');
    } else {
      const sameService = this.data.accounts.filter((a) => a.serviceId === service.id).length;
      if (sameService) defaultName = `${service.name} ${sameService + 1}`;
    }
    return this.insertAccount({ serviceId: service.id, url: customUrl, name: schema.cleanText(name, schema.LIMITS.name, defaultName) });
  }

  /** Nhân bản: lấy cài đặt + proxy của tài khoản gốc, nhưng phiên đăng nhập mới (trống). */
  duplicateAccount(id) {
    const source = this.getAccount(id);
    if (!source) return null;
    const { id: _id, faviconUrl: _icon, color: _color, ...settings } = source;
    const name = schema.cleanText(`${source.name} (bản sao)`, schema.LIMITS.name);
    return this.insertAccount({ ...settings, proxy: { ...source.proxy }, name }, this.data.accounts.indexOf(source) + 1);
  }

  insertAccount(fields, index = this.data.accounts.length) {
    const workspaceIds = new Set(this.data.workspaces.map((ws) => ws.id));
    const account = schema.sanitizeAccount({
      workspaceId: this.data.activeWorkspaceId,
      ...fields,
      id: schema.newId(),
      color: schema.ACCOUNT_COLORS[this.data.accounts.length % schema.ACCOUNT_COLORS.length]
    }, workspaceIds);
    this.data.accounts.splice(index, 0, account);
    this.data.activeId = account.id;
    // Bản sao giữ workspace của tài khoản gốc → nếu khác workspace đang mở thì chuyển sang (như setActive).
    if (!this.isVisible(account)) this.data.activeWorkspaceId = account.workspaceId;
    this.changed();
    return account;
  }

  /** Chỉ cho sửa các trường an toàn; proxy đổi qua setAccountProxy. */
  updateAccount(id, patch) {
    const account = this.getAccount(id);
    if (!account || !patch || typeof patch !== 'object') return;
    const next = { ...account };
    if ('name' in patch) next.name = schema.cleanText(patch.name, schema.LIMITS.name, account.name);
    if ('label' in patch) next.label = schema.cleanText(patch.label, schema.LIMITS.label);
    if ('muted' in patch) next.muted = Boolean(patch.muted);
    if ('alwaysAwake' in patch) next.alwaysAwake = Boolean(patch.alwaysAwake);
    if ('hidePreview' in patch) next.hidePreview = Boolean(patch.hidePreview);
    if ('faviconUrl' in patch) next.faviconUrl = schema.faviconOrNull(patch.faviconUrl);
    if ('color' in patch && schema.HEX_COLOR_RE.test(patch.color)) next.color = patch.color.toLowerCase();
    if ('workspaceId' in patch) {
      next.workspaceId = this.data.workspaces.some((ws) => ws.id === patch.workspaceId) ? patch.workspaceId : null;
    }
    if (Object.keys(next).every((key) => next[key] === account[key])) return;
    Object.assign(account, next);
    // Chuyển tài khoản đang mở sang workspace khác → mở tài khoản đầu tiên còn hiện (không để màn hình trống lạc chỗ).
    if (id === this.data.activeId && !this.isVisible(account)) this.data.activeId = this.visibleAccounts()[0]?.id ?? null;
    this.changed();
  }

  /** proxy đã qua sanitizeProxy; keepPassword = giữ mật khẩu đã lưu (giao diện không bao giờ nhận mật khẩu cũ). */
  setAccountProxy(id, proxy, { keepPassword = false } = {}) {
    const account = this.getAccount(id);
    if (!account) return;
    const next = schema.sanitizeProxy({ ...proxy, passwordEnc: keepPassword ? account.proxy.passwordEnc : proxy.passwordEnc });
    if (!proxy.username && !next.username) next.passwordEnc = '';
    account.proxy = next;
    this.changed();
  }

  /** Xoá tài khoản khỏi danh sách và ghi id vào pendingDeletes cho tới khi thư mục dữ liệu được xoá xong. */
  removeAccount(id) {
    const index = this.data.accounts.findIndex((account) => account.id === id);
    if (index < 0) return false;
    this.data.accounts.splice(index, 1);
    if (!this.data.pendingDeletes.includes(id)) this.data.pendingDeletes.push(id);
    if (this.data.activeId === id) this.data.activeId = this.visibleAccounts()[0]?.id ?? null;
    this.changed();
    return true;
  }

  finishPendingDelete(id) {
    const before = this.data.pendingDeletes.length;
    this.data.pendingDeletes = this.data.pendingDeletes.filter((item) => item !== id);
    if (this.data.pendingDeletes.length !== before) this.scheduleSave();
  }

  /** Di chuyển trong danh sách đang hiện (theo workspace): đổi chỗ với tài khoản hiện kế bên. */
  moveAccount(id, delta) {
    const visible = this.visibleAccounts();
    const from = visible.findIndex((account) => account.id === id);
    const neighbor = visible[from + delta];
    if (from < 0 || !neighbor) return;
    const list = this.data.accounts;
    const a = list.indexOf(visible[from]);
    const b = list.indexOf(neighbor);
    [list[a], list[b]] = [list[b], list[a]];
    this.changed();
  }

  /** Chọn tài khoản; nếu nó không thuộc workspace đang mở thì chuyển sang workspace của nó (hoặc "Tất cả"). */
  setActive(id) {
    const account = this.getAccount(id);
    if (!account) return;
    let dirty = this.data.activeId !== id;
    if (!this.isVisible(account)) {
      this.data.activeWorkspaceId = account.workspaceId;
      dirty = true;
    }
    if (!dirty) return;
    this.data.activeId = id;
    this.changed();
  }

  updateSettings(patch) {
    const next = { ...this.data.settings, ...schema.pickSettings(patch) };
    if (Object.keys(next).every((key) => next[key] === this.data.settings[key])) return;
    this.data.settings = next;
    this.changed();
  }

  changed() {
    this.scheduleSave();
    this.emit('changed');
  }

  scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), SAVE_DELAY_MS);
  }

  /** Ghi nguyên tử (file tạm + fsync + rename) để file không bị rỗng/hỏng nếu máy tắt đột ngột. */
  saveNow() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.saveDisabled) return;
    try {
      writeJsonAtomic(this.file, this.data, { pretty: true });
    } catch (err) {
      console.error('[store] Ghi cấu hình thất bại:', err.message);
    }
  }
}

installCollectionMethods(AppStore);

module.exports = { AppStore, DEFAULT_SETTINGS: schema.DEFAULT_SETTINGS, ACCOUNT_ID_RE: schema.ACCOUNT_ID_RE };
