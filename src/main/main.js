'use strict';
/**
 * Điểm vào tiến trình chính (Electron main process).
 * Nối các module: store ↔ web view tài khoản (ngủ đông, proxy) ↔ thông báo + hộp thông báo ↔ khoá app ↔
 * menu / khay / phím tắt toàn cục ↔ IPC với giao diện.
 */
const path = require('path');
const { app } = require('electron');
const { AppStore } = require('./app-store');
const { getService } = require('./services-catalog');
const { createMainWindow, contentAreaBounds, inboxPaneBounds, fullContentBounds } = require('./main-window');
const { openSettingsWindow, getSettingsWindow } = require('./settings-window');
const { AccountViewsManager } = require('./account-views-manager');
const { AccountSleepScheduler } = require('./account-sleep-scheduler');
const { NotificationDispatcher } = require('./notification-dispatcher');
const { NotificationInboxStore } = require('./notification-inbox-store');
const { AppLockController } = require('./app-lock-controller');
const { TrayIndicator } = require('./tray-indicator');
const { createAccountActions } = require('./account-actions');
const { createFeatureActions } = require('./account-feature-actions');
const { registerIpcHandlers } = require('./ipc-handlers');
const { buildAppMenu } = require('./app-menu');
const { updateUnreadIndicators } = require('./unread-indicators');
const { applyGlobalHotkey } = require('./global-hotkey');
const { buildState } = require('./app-state-snapshot');
const { readProxyPassword } = require('./secret-box');
const { blockDefaultSessionNetwork } = require('./default-session-network-guard');
const { stopAllRelays } = require('./account-proxy');
const { deletePartitionDirs } = require('./storage-usage');
const { adoptLegacyUserData } = require('./legacy-user-data-migration');

const isDev = process.argv.includes('--dev');
const BROADCAST_DELAY_MS = 30;

// Cho phép chạy thử với thư mục dữ liệu riêng: MULTICHAT_USER_DATA=/tmp/thu npm start
// Không thì giữ dữ liệu của bản cũ tên "MultiChat" (đổi tên app không làm mất tài khoản đã đăng nhập).
if (process.env.MULTICHAT_USER_DATA) app.setPath('userData', process.env.MULTICHAT_USER_DATA);
else adoptLegacyUserData(app);
// Windows: cần AppUserModelId khớp appId của bản cài để thông báo hiện và bấm được.
if (process.platform === 'win32') app.setAppUserModelId('com.local.twoamchat');

const ctx = { store: null, views: null, inbox: null, lock: null, tray: null, scheduler: null, actions: null, mainWindow: null };
let menuSignature = '';
let broadcastTimer = null;
let inboxDirty = false;

/** UA giống Chrome thật (bỏ "Electron/x.y" và tên app) — Google, WhatsApp... chặn UA của Electron. */
function useChromeLikeUserAgent() {
  const escapedName = app.getName().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  app.userAgentFallback = app.userAgentFallback
    .replace(new RegExp(`\\s${escapedName}\\/\\S+`, 'i'), '')
    .replace(/\sElectron\/\S+/, '');
}

const getState = () => buildState(ctx);

/** Gộp nhiều thay đổi liên tiếp (badge, favicon, hộp thông báo...) thành một lần gửi xuống giao diện. */
function scheduleBroadcast() {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    const state = getState();
    for (const win of [ctx.mainWindow, getSettingsWindow()]) {
      if (win && !win.isDestroyed()) win.webContents.send('state:changed', state);
    }
    if (inboxDirty && ctx.mainWindow && !ctx.mainWindow.isDestroyed()) ctx.mainWindow.webContents.send('inbox:changed');
    inboxDirty = false;
  }, BROADCAST_DELAY_MS);
}

function showMainWindow() {
  const win = ctx.mainWindow;
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** Phím tắt toàn cục: đang xem 2AM Chat thì ẩn, không thì gọi lên. */
function toggleMainWindow() {
  const win = ctx.mainWindow;
  if (win && !win.isDestroyed() && win.isVisible() && win.isFocused()) {
    if (process.platform === 'darwin') app.hide();
    else win.hide();
  } else {
    showMainWindow();
  }
}

function openSettings(section) {
  if (!ctx.lock.isLocked) openSettingsWindow({ section });
}

/** Áp các cài đặt có tác dụng ngoài giao diện. Trả về cảnh báo (vd phím tắt bị app khác giữ) cho giao diện. */
function applySettingsSideEffects() {
  const { settings } = ctx.store;
  // Bản dev sẽ đăng ký nhầm binary Electron, nên chỉ áp dụng cho bản đã đóng gói.
  // Chỉ gọi khi khác trạng thái hiện tại (bản chưa ký trên macOS báo lỗi "Operation not permitted" mỗi lần gọi).
  if (app.isPackaged && (process.platform === 'darwin' || process.platform === 'win32')
    && app.getLoginItemSettings().openAtLogin !== settings.launchAtLogin) {
    app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin });
  }
  const hotkeyOk = applyGlobalHotkey(settings.globalHotkey, toggleMainWindow);
  ctx.tray.update();
  return hotkeyOk ? null : 'Phím tắt này đang được app khác dùng — hãy chọn phím khác.';
}

/** Menu chứa tên tài khoản (Cmd+1..9) → dựng lại khi danh sách/tên/workspace/mật khẩu đổi. */
function rebuildMenuIfNeeded() {
  const { store } = ctx;
  const signature = JSON.stringify([store.visibleAccounts().map((account) => [account.id, account.name]), store.hasPassword]);
  if (signature === menuSignature) return;
  menuSignature = signature;
  buildAppMenu({ store, actions: ctx.actions, views: ctx.views, lock: ctx.lock, openSettings, isDev, getWindow: () => ctx.mainWindow });
}

function isTrustedSender(sender) {
  return [ctx.mainWindow, getSettingsWindow()].some((win) => win && !win.isDestroyed() && win.webContents.id === sender.id);
}

function refreshIndicators() {
  updateUnreadIndicators({ store: ctx.store, views: ctx.views, mainWindow: ctx.mainWindow });
  ctx.tray.update();
  scheduleBroadcast();
}

function onLockChanged() {
  const locked = ctx.lock.isLocked;
  ctx.views.setLocked(locked);
  if (locked) getSettingsWindow()?.close();
  refreshIndicators();
}

function createCoreObjects() {
  const store = new AppStore(app.getPath('userData'));
  if (store.load() === 'corrupt') console.error('[main] Cấu hình hỏng — bắt đầu với danh sách trống, dữ liệu tài khoản cũ vẫn được giữ.');
  // Dọn thư mục của tài khoản đã xoá mà lần trước chưa xoá xong (chạy nền, không chặn mở cửa sổ).
  deletePartitionDirs(store.pendingDeletes)
    .then((done) => done.forEach((id) => store.finishPendingDelete(id)))
    .catch((err) => console.warn('[main] Dọn dữ liệu tài khoản cũ lỗi:', err.message));
  const inbox = new NotificationInboxStore(app.getPath('userData'));
  inbox.load();
  Object.assign(ctx, { store, inbox, lock: new AppLockController({ store }) });
}

async function bootstrap() {
  useChromeLikeUserAgent();
  blockDefaultSessionNetwork();
  // Chạy dev (npm start) thì Dock hiện icon Electron → đặt logo 2AM Chat; bản đóng gói đã có icon riêng.
  if (process.platform === 'darwin' && !app.isPackaged) app.dock.setIcon(path.join(__dirname, '..', 'assets', 'app-icon.png'));
  createCoreObjects();
  const { store, inbox, lock } = ctx;

  ctx.mainWindow = createMainWindow({
    onLayout: () => ctx.views && ctx.views.layout(),
    hideOnCloseOnWindows: () => store.settings.closeToTray,
    onHiddenToTray: () => ctx.tray.notifyHiddenToTray()
  });
  ctx.scheduler = new AccountSleepScheduler({
    store,
    isSleeping: (id) => ctx.views.isSleeping(id),
    getPaneId: () => ctx.views?.inboxPaneAccountId() ?? null,
    onChange: () => ctx.views.sync()
  });
  ctx.views = new AccountViewsManager({
    store,
    getWindow: () => ctx.mainWindow,
    getBounds: () => contentAreaBounds(ctx.mainWindow),
    getInboxPaneBounds: () => inboxPaneBounds(ctx.mainWindow),
    getFullBounds: () => fullContentBounds(ctx.mainWindow),
    getAwakeSet: () => ctx.scheduler.awakeSet(),
    getProxyPassword: (account) => readProxyPassword(account.proxy)
  });
  const { views } = ctx;
  // Giao diện tải lại/crash khi đang mở hộp thoại → đừng để web view bị ẩn mãi. Crash khi đang ở Hộp tin gộp → hiện
  // lại trang tài khoản (tải lại thì giữ: giao diện mới vẽ lại Hộp tin gộp theo state).
  // Giao diện tải lại cũng mất cuộc trò chuyện đang chọn ở Hộp tin gộp → đóng khung phải (không để trang cũ hiện lơ lửng).
  ctx.mainWindow.webContents.on('did-start-loading', () => {
    views.setInboxPane(null);
    views.setOverlay(false);
  });
  ctx.mainWindow.webContents.on('render-process-gone', () => {
    views.setOverlay(false);
    views.setInboxPane(null);
    store.setInboxOpen(false);
  });
  ctx.mainWindow.on('focus', () => views.focusActive());

  const notifier = new NotificationDispatcher({
    store,
    inbox,
    getServiceName: (serviceId) => getService(serviceId).name,
    isLocked: () => lock.isLocked,
    onClick: (accountId, notificationId, title) => {
      showMainWindow();
      if (!lock.isLocked) ctx.actions.openNotification(accountId, notificationId, title);
    }
  });
  const baseActions = createAccountActions({ store, views, notifier, inbox, getWindow: () => ctx.mainWindow, showMainWindow });
  ctx.actions = Object.assign(baseActions, createFeatureActions({ store, views, inbox, scheduler: ctx.scheduler, baseActions, showMainWindow }));
  ctx.tray = new TrayIndicator({ store, views, lock, actions: ctx.actions, showMainWindow });
  registerIpcHandlers({
    store, views, notifier, inbox, lock, actions: ctx.actions, getState, isTrustedSender, openSettings,
    applySettingsSideEffects, getWindow: () => ctx.mainWindow
  });

  store.on('changed', () => {
    ctx.scheduler.noteActive(store.activeId);
    views.sync();
    rebuildMenuIfNeeded();
    refreshIndicators();
  });
  views.on('indicators-changed', refreshIndicators);
  inbox.on('changed', () => {
    inboxDirty = true;
    scheduleBroadcast();
  });
  lock.on('changed', onLockChanged);

  lock.start();
  ctx.scheduler.start();
  views.setLocked(lock.isLocked);
  views.sync();
  rebuildMenuIfNeeded();
  applySettingsSideEffects();
  refreshIndicators();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showMainWindow);
  app.on('activate', showMainWindow); // macOS: bấm icon trên Dock khi cửa sổ đang ẩn
  app.on('before-quit', () => {
    ctx.store?.saveNow();
    ctx.inbox?.saveNow();
    stopAllRelays();
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.whenReady().then(bootstrap).catch((err) => {
    console.error('[main] Khởi động thất bại:', err);
    app.quit();
  });
}
