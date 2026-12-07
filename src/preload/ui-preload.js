'use strict';
/**
 * Preload cho cửa sổ giao diện của app (cửa sổ chính, Cài đặt).
 * Chỉ mở đúng các kênh IPC trong danh sách cho phép qua window.api.
 */
const { contextBridge, ipcRenderer } = require('electron');

const INVOKE_CHANNELS = new Set([
  'state:get',
  'account:activate', 'account:add', 'account:rename', 'account:update', 'account:set-muted', 'account:move',
  'account:duplicate', 'account:edit', 'account:remove-confirm', 'account:clear-cache', 'account:navigate',
  'account:set-proxy', 'account:test-proxy', 'account:sleep', 'account:wake',
  'settings:update', 'settings:open',
  'storage:measure', 'storage:open-folder', 'performance:measure',
  'workspace:add', 'workspace:update', 'workspace:remove', 'workspace:activate',
  'quick-reply:save', 'quick-reply:remove', 'quick-reply:insert',
  'inbox:list', 'inbox:show', 'inbox:open', 'inbox:view', 'inbox:close-pane', 'inbox:mark-pane-seen', 'inbox:mark-read', 'inbox:mark-conversation-read', 'inbox:clear',
  'lock:unlock', 'lock:touch-id', 'lock:now', 'lock:set-password', 'lock:remove-password'
]);
const SEND_CHANNELS = new Set(['ui:overlay', 'account:context-menu', 'workspace:menu', 'ui:taskbar-badge']);
const EVENT_CHANNELS = new Set([
  'state:changed', 'ui:request-add', 'ui:request-edit', 'settings:goto',
  'ui:open-palette', 'ui:open-inbox', 'ui:open-quick-replies', 'inbox:changed'
]);

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,

  invoke(channel, ...args) {
    if (!INVOKE_CHANNELS.has(channel)) return Promise.reject(new Error(`Kênh không được phép: ${channel}`));
    return ipcRenderer.invoke(channel, ...args);
  },

  send(channel, ...args) {
    if (SEND_CHANNELS.has(channel)) ipcRenderer.send(channel, ...args);
  },

  /** Đăng ký nghe sự kiện từ main; trả về hàm huỷ đăng ký. */
  on(channel, listener) {
    if (!EVENT_CHANNELS.has(channel) || typeof listener !== 'function') return () => {};
    const wrapped = (_event, ...args) => listener(...args);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  }
});
