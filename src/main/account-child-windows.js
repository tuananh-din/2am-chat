'use strict';
/**
 * Popup (cửa sổ con: đăng nhập, gọi video...) của từng tài khoản.
 * - Gắn với tài khoản: nhận thông báo như tài khoản, tính vào RAM của tài khoản.
 * - Tên popup (window.open(url, "ten")) là danh sách CHUNG của cả app trong Electron: tài khoản B mở popup trùng tên
 *   với popup đang mở của tài khoản A sẽ bị nạp vào cửa sổ của A (cookie/proxy của A). → ghi nhớ tên thuộc tài khoản
 *   nào để chính sách link từ chối (isForeignFrameName).
 * - App khoá → ẩn mọi popup (không lộ nội dung, bỏ khỏi menu Cửa sổ của macOS), kể cả popup mở ra (tạo ẩn sẵn)
 *   hoặc được trang gọi hiện lên trong lúc khoá; mở khoá → hiện lại đúng những popup đó, không cướp focus,
 *   popup đang thu nhỏ thì thu nhỏ lại.
 * - Tài khoản ngủ/xoá → huỷ hẳn bằng destroy() (close() có thể bị beforeunload của trang chặn lại).
 */
const isMac = process.platform === 'darwin';
const isNamed = (frameName) => typeof frameName === 'string' && frameName !== '' && frameName !== '_blank';

class AccountChildWindows {
  /**
   * @param {{ onAttach: (wcId: number, accountId: string) => void, onDetach: (wcId: number) => void }} hooks
   */
  constructor({ onAttach, onDetach }) {
    Object.assign(this, { onAttach, onDetach });
    this.byAccount = new Map(); // accountId -> Set<BrowserWindow>
    this.frameOwners = new Map(); // tên popup -> accountId
    this.hiddenByLock = new Map(); // BrowserWindow -> đang thu nhỏ lúc bị ẩn?
    this.locked = false;
  }

  /** Popup tên này đang thuộc tài khoản khác → không được mở (sẽ bị nạp vào cửa sổ của tài khoản kia). */
  isForeignFrameName(accountId, frameName) {
    return isNamed(frameName) && this.frameOwners.has(frameName) && this.frameOwners.get(frameName) !== accountId;
  }

  track(accountId, child, frameName) {
    const wcId = child.webContents.id;
    if (!this.byAccount.has(accountId)) this.byAccount.set(accountId, new Set());
    this.byAccount.get(accountId).add(child);
    if (isNamed(frameName)) this.frameOwners.set(frameName, accountId);
    this.onAttach(wcId, accountId);
    child.on('show', () => this.hideIfLocked(child));
    child.on('closed', () => {
      this.byAccount.get(accountId)?.delete(child);
      this.hiddenByLock.delete(child);
      if (isNamed(frameName) && this.frameOwners.get(frameName) === accountId) this.frameOwners.delete(frameName);
      this.onDetach(wcId);
    });
    // Mở trong lúc khoá: cửa sổ được tạo ẩn (show: false) → nhớ để hiện khi mở khoá.
    if (this.locked && !child.isVisible()) this.rememberHidden(child, false);
    this.hideIfLocked(child);
  }

  rememberHidden(child, minimized) {
    this.hiddenByLock.set(child, minimized);
    if (isMac) child.excludedFromShownWindowsMenu = true;
  }

  hideIfLocked(child) {
    if (!this.locked || child.isDestroyed() || !(child.isVisible() || child.isMinimized())) return;
    this.rememberHidden(child, child.isMinimized());
    child.hide();
  }

  setLocked(locked) {
    this.locked = Boolean(locked);
    if (this.locked) {
      for (const set of this.byAccount.values()) for (const child of set) this.hideIfLocked(child);
      return;
    }
    for (const [child, minimized] of this.hiddenByLock) {
      if (child.isDestroyed()) continue;
      if (isMac) child.excludedFromShownWindowsMenu = false;
      child.showInactive();
      if (minimized) child.minimize();
    }
    this.hiddenByLock.clear();
  }

  destroyAll(accountId) {
    for (const child of this.byAccount.get(accountId) || []) if (!child.isDestroyed()) child.destroy();
    this.byAccount.delete(accountId);
  }

  /** webContents còn sống của các popup (đo RAM, chờ huỷ hẳn trước khi xoá dữ liệu). */
  webContentsOf(accountId) {
    return [...(this.byAccount.get(accountId) || [])].filter((child) => !child.isDestroyed()).map((child) => child.webContents);
  }
}

module.exports = { AccountChildWindows };
