'use strict';
/**
 * Ảnh chụp trạng thái gửi xuống giao diện (cửa sổ chính + Cài đặt).
 * Không bao giờ chứa mật khẩu proxy (chỉ hasPassword) hay mã băm mật khẩu khoá app.
 */
const { app } = require('electron');
const { SERVICES, CATEGORIES, getService } = require('./services-catalog');
const { HOTKEY_PRESETS } = require('./store-schema');
const { effectiveUrl } = require('./account-views-manager');
const { canEncrypt } = require('./secret-box');

function publicAccount(account, views) {
  const { proxy, ...rest } = account;
  const service = getService(account.serviceId);
  return {
    ...rest,
    proxy: {
      type: proxy.type,
      host: proxy.host,
      port: proxy.port,
      username: proxy.username,
      blockWebRtc: proxy.blockWebRtc,
      hasPassword: Boolean(proxy.passwordEnc)
    },
    faviconUrl: views.faviconOf(account.id),
    serviceName: service.name,
    serviceColor: service.color,
    effectiveUrl: effectiveUrl(account),
    badge: views.badgeOf(account.id),
    sleeping: views.isSleeping(account.id),
    proxyError: views.proxyErrors.get(account.id) || null
  };
}

function buildState({ store, views, inbox, lock }) {
  return {
    platform: process.platform,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    dataLocation: app.getPath('userData'),
    services: SERVICES.map(({ id, name, color, url, category, beta }) => ({ id, name, color, url, category, beta })),
    categories: CATEGORIES,
    hotkeyPresets: HOTKEY_PRESETS,
    accounts: store.accounts.map((account) => publicAccount(account, views)),
    activeId: store.activeId,
    activeWorkspaceId: store.activeWorkspaceId,
    inboxOpen: store.inboxOpen,
    workspaces: store.workspaces.map((ws) => ({ ...ws, schedule: { ...ws.schedule, days: [...ws.schedule.days] } })),
    quickReplies: store.quickReplies.map((item) => ({ ...item })),
    settings: { ...store.settings },
    inboxUnread: inbox.unreadCount(),
    lock: { locked: lock.isLocked, hasPassword: store.hasPassword, touchId: lock.touchIdAvailable() },
    secureStorage: canEncrypt()
  };
}

module.exports = { buildState };
