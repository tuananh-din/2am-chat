'use strict';
/**
 * Đăng ký các kênh IPC.
 * - Kênh giao diện chỉ nhận từ cửa sổ chính / cửa sổ Cài đặt (isTrustedSender).
 * - Khi app đang khoá, chỉ các kênh mở khoá + lấy trạng thái được chạy.
 * - Kênh "svc:*" đến từ preload của trang dịch vụ; tài khoản được xác định theo webContents gửi,
 *   không tin bất kỳ id tài khoản nào do trang gửi lên.
 * Kênh của tính năng mở rộng: ipc-handlers-features.js.
 */
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { isId } = require('./store-schema');
const { measureAll } = require('./storage-usage');
const { showAccountContextMenu } = require('./account-context-menu');
const { registerFeatureIpcHandlers } = require('./ipc-handlers-features');

const NOTIFICATION_ID_RE = /^[\w-]{1,64}$/;
const NAV_ACTIONS = new Set(['back', 'forward', 'reload', 'home', 'external']);
const SETTINGS_SECTIONS = new Set(['general', 'accounts', 'workspaces', 'notifications', 'quickReplies', 'performance', 'storage', 'security', 'shortcuts', 'about']);
const ALLOWED_WHILE_LOCKED = new Set(['state:get', 'lock:unlock', 'lock:touch-id']);
const NOTIFY_LIMIT = 10; // tối đa 10 thông báo / 10 giây / tài khoản — trang không thể spam thông báo, hộp thư, tải ảnh
const NOTIFY_WINDOW_MS = 10000;
const MAX_NOTIFY_ICON_CHARS = 400 * 1024;
const asId = (value) => (isId(value) ? value : null);
const notifyTimes = new Map(); // accountId -> mốc thời gian các thông báo gần đây

function allowNotify(accountId) {
  const now = Date.now();
  const recent = (notifyTimes.get(accountId) || []).filter((time) => now - time < NOTIFY_WINDOW_MS);
  const allowed = recent.length < NOTIFY_LIMIT;
  if (allowed) recent.push(now);
  notifyTimes.set(accountId, recent);
  return allowed;
}

function registerIpcHandlers(deps) {
  const { store, views, notifier, actions, lock, getState, isTrustedSender, openSettings, applySettingsSideEffects } = deps;
  const handle = (channel, fn) => ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event.sender)) throw new Error(`Từ chối kênh ${channel}`);
    if (lock.isLocked && !ALLOWED_WHILE_LOCKED.has(channel)) throw new Error('2AM Chat đang khoá');
    return fn(event, ...args);
  });
  const listen = (channel, fn) => ipcMain.on(channel, (event, ...args) => {
    if (isTrustedSender(event.sender)) fn(event, ...args);
  });

  handle('state:get', () => getState());
  handle('account:activate', (_event, id) => actions.activate(asId(id)));
  handle('account:add', (_event, input) => {
    const data = input && typeof input === 'object' ? input : {};
    return actions.add({ serviceId: String(data.serviceId || ''), name: String(data.name || ''), url: String(data.url || '') }).id;
  });
  handle('account:rename', (_event, id, name) => actions.rename(asId(id), String(name ?? '')));
  handle('account:update', (_event, id, patch) => actions.update(asId(id), patch && typeof patch === 'object' ? patch : {}));
  handle('account:set-muted', (_event, id, muted) => actions.setMuted(asId(id), Boolean(muted)));
  handle('account:move', (_event, id, delta) => actions.move(asId(id), Number(delta) > 0 ? 1 : -1));
  handle('account:duplicate', (_event, id) => actions.duplicate(asId(id))?.id ?? null);
  handle('account:edit', (_event, id) => actions.requestEdit(asId(id)));
  handle('account:remove-confirm', (event, id) => actions.confirmRemove(asId(id), BrowserWindow.fromWebContents(event.sender)));
  handle('account:clear-cache', (_event, id) => actions.clearCache(asId(id)));
  handle('account:navigate', (_event, action) => {
    if (NAV_ACTIONS.has(action)) actions.navigateActive(action);
  });
  handle('settings:update', (_event, patch) => {
    store.updateSettings(patch);
    return applySettingsSideEffects();
  });
  handle('settings:open', (_event, section) => {
    openSettings(SETTINGS_SECTIONS.has(section) ? section : undefined);
  });
  handle('storage:measure', () => measureAll(store.accounts.map((account) => account.id), store.filePath));
  handle('storage:open-folder', () => shell.openPath(app.getPath('userData')));

  listen('ui:overlay', (_event, visible) => views.setOverlay(Boolean(visible)));
  listen('account:context-menu', (event, id) => {
    const account = store.getAccount(asId(id));
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!account || !win || lock.isLocked) return;
    const visible = store.visibleAccounts();
    showAccountContextMenu({ win, account, actions, store, views, index: visible.indexOf(account), count: visible.length });
  });

  ipcMain.on('svc:notify', (event, payload) => {
    const accountId = views.accountIdFor(event.sender);
    if (!accountId || !payload || typeof payload !== 'object') return;
    if (!NOTIFICATION_ID_RE.test(String(payload.id)) || !allowNotify(accountId)) return;
    const iconOk = typeof payload.icon === 'string' && payload.icon.length <= MAX_NOTIFY_ICON_CHARS;
    notifier.show(accountId, { ...payload, icon: iconOk ? payload.icon : null })
      .catch((err) => console.warn('[notify] Lỗi hiện thông báo:', err.message));
  });
  ipcMain.on('svc:notify-close', (event, id) => {
    const accountId = views.accountIdFor(event.sender);
    if (accountId && NOTIFICATION_ID_RE.test(String(id))) notifier.close(accountId, String(id));
  });

  registerFeatureIpcHandlers({ ...deps, handle, listen, asId });
}

module.exports = { registerIpcHandlers };
