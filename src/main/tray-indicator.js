'use strict';
/**
 * Icon trên thanh menu (macOS, kèm số tin chưa đọc, tắt được) / khay hệ thống (Windows/Linux, luôn có
 * để mở lại cửa sổ khi "đóng = ẩn xuống khay"). Menu: mở app, tài khoản có tin, Không làm phiền, khoá, thoát.
 */
const path = require('path');
const { app, Tray, Menu, nativeImage } = require('electron');
const { computeUnread } = require('./unread-indicators');

const ASSETS = path.join(__dirname, '..', 'assets');
const MAX_MENU_ACCOUNTS = 12;

class TrayIndicator {
  constructor({ store, views, lock, actions, showMainWindow }) {
    Object.assign(this, { store, views, lock, actions, showMainWindow });
    this.tray = null;
    this.menuSignature = '';
    this.balloonShown = false;
  }

  wanted() {
    return process.platform === 'darwin' ? this.store.settings.menuBarBadge : true;
  }

  create() {
    const isMac = process.platform === 'darwin';
    const image = nativeImage.createFromPath(path.join(ASSETS, isMac ? 'trayTemplate.png' : 'tray-color.png'));
    if (isMac) image.setTemplateImage(true);
    this.tray = new Tray(image);
    this.menuSignature = '';
    if (!isMac) this.tray.on('click', () => this.showMainWindow());
  }

  destroy() {
    if (this.tray) this.tray.destroy();
    this.tray = null;
  }

  update() {
    if (!this.wanted()) {
      this.destroy();
      return;
    }
    if (!this.tray) this.create();
    const { total, hasDot } = computeUnread(this.store, this.views);
    const label = total > 0 ? (total > 99 ? '99+' : String(total)) : (hasDot ? '•' : '');
    if (process.platform === 'darwin') this.tray.setTitle(label ? ` ${label}` : '', { fontType: 'monospacedDigit' });
    this.tray.setToolTip(total > 0 ? `2AM Chat — ${total} tin chưa đọc` : '2AM Chat');
    this.updateMenu();
  }

  updateMenu() {
    const { store, views, lock } = this;
    const locked = lock.isLocked;
    const accounts = store.accounts.slice(0, MAX_MENU_ACCOUNTS).map((account) => ({ account, badge: views.badgeOf(account.id) }));
    const signature = JSON.stringify([locked, store.hasPassword, store.settings.dnd, accounts.map(({ account, badge }) => [account.id, account.name, badge])]);
    if (signature === this.menuSignature) return;
    this.menuSignature = signature;
    const template = [
      { label: 'Mở 2AM Chat', click: () => this.showMainWindow() },
      { type: 'separator' },
      ...accounts.map(({ account, badge }) => ({
        label: badge > 0 ? `${account.name} (${badge > 99 ? '99+' : badge})` : account.name,
        enabled: !locked,
        click: () => {
          this.showMainWindow();
          this.actions.activate(account.id);
        }
      })),
      ...(accounts.length ? [{ type: 'separator' }] : []),
      { label: 'Không làm phiền', type: 'checkbox', checked: store.settings.dnd, click: (item) => store.updateSettings({ dnd: item.checked }) },
      { label: 'Khoá 2AM Chat', enabled: store.hasPassword && !locked, click: () => lock.lock() },
      { type: 'separator' },
      { label: 'Thoát 2AM Chat', click: () => app.quit() }
    ];
    this.tray.setContextMenu(Menu.buildFromTemplate(template));
  }

  /** Windows: lần đầu đóng cửa sổ → nhắc app vẫn chạy dưới khay. */
  notifyHiddenToTray() {
    if (this.balloonShown || !this.tray || process.platform !== 'win32') return;
    this.balloonShown = true;
    this.tray.displayBalloon({
      title: '2AM Chat vẫn đang chạy',
      content: 'App chạy dưới khay hệ thống để tiếp tục nhận tin. Bấm chuột phải vào icon để thoát hẳn.'
    });
  }
}

module.exports = { TrayIndicator };
