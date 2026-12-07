'use strict';
/**
 * Kênh IPC của tính năng mở rộng: proxy, ngủ đông, workspace, mẫu tin, Hộp tin gộp, khoá app, RAM,
 * badge taskbar Windows. Dùng chung bộ kiểm tra người gửi + khoá app của ipc-handlers.js (handle/listen).
 */
const { BrowserWindow, Menu } = require('electron');
const { isId } = require('./store-schema');
const { measureMemory } = require('./process-memory-usage');
const { setTaskbarOverlay } = require('./unread-indicators');

/** Menu chọn workspace (menu hệ thống nên hiện được đè lên web view). */
function showWorkspaceMenu({ win, store, views, openSettings }) {
  const unreadOf = (workspaceId) => store.accounts
    .filter((account) => !account.muted && (!workspaceId || account.workspaceId === workspaceId))
    .reduce((sum, account) => sum + Math.max(0, views.badgeOf(account.id)), 0);
  const label = (name, count) => (count > 0 ? `${name}  (${count > 99 ? '99+' : count})` : name);
  const template = [
    { label: label('Tất cả tài khoản', unreadOf(null)), type: 'radio', checked: !store.activeWorkspaceId, click: () => store.setActiveWorkspace(null) },
    ...store.workspaces.map((ws) => ({
      label: label(ws.name, unreadOf(ws.id)), type: 'radio', checked: store.activeWorkspaceId === ws.id, click: () => store.setActiveWorkspace(ws.id)
    })),
    { type: 'separator' },
    { label: 'Quản lý workspace…', click: () => openSettings('workspaces') }
  ];
  Menu.buildFromTemplate(template).popup({ window: win });
}

function registerFeatureIpcHandlers({ store, views, inbox, lock, actions, handle, listen, asId, openSettings, getWindow }) {
  const obj = (value) => (value && typeof value === 'object' ? value : {});

  handle('account:set-proxy', (_event, id, input) => actions.setProxy(asId(id), obj(input)));
  handle('account:test-proxy', (_event, id, input) => actions.testProxy(asId(id), obj(input)));
  handle('account:sleep', (_event, id) => actions.sleep(asId(id)));
  handle('account:wake', (_event, id) => actions.wake(asId(id)));
  handle('performance:measure', () => measureMemory({ store, views }));

  handle('workspace:add', (_event, name) => store.addWorkspace(String(name ?? '')).id);
  handle('workspace:update', (_event, id, patch) => store.updateWorkspace(asId(id), obj(patch)));
  handle('workspace:remove', (_event, id) => store.removeWorkspace(asId(id)));
  handle('workspace:activate', (_event, id) => store.setActiveWorkspace(isId(id) ? id : null));

  handle('quick-reply:save', (_event, input) => store.saveQuickReply(obj(input)).id);
  handle('quick-reply:remove', (_event, id) => store.removeQuickReply(asId(id)));
  handle('quick-reply:insert', (_event, id) => actions.insertQuickReply(asId(id)));

  handle('inbox:list', () => inbox.list());
  handle('inbox:show', () => actions.showInbox());
  handle('inbox:open', (_event, entryId) => actions.openInboxEntry(asId(entryId)));
  handle('inbox:view', (_event, entryId) => actions.viewInboxEntry(asId(entryId)));
  handle('inbox:close-pane', () => actions.closeInboxPane());
  handle('inbox:mark-pane-seen', (_event, accountId, title) => {
    if (isId(accountId) && typeof title === 'string') actions.markPaneConversationSeen(accountId, title);
  });
  handle('inbox:mark-read', (_event, entryId) => inbox.markRead(isId(entryId) ? { id: entryId } : {}));
  handle('inbox:mark-conversation-read', (_event, accountId, title) => {
    // So khớp đúng tiêu đề đã lưu; accountId sai thì bỏ qua (không được rơi về "đánh dấu tất cả").
    if (isId(accountId) && typeof title === 'string') inbox.markRead({ accountId, title });
  });
  handle('inbox:clear', () => inbox.clear());

  handle('lock:unlock', (_event, password) => lock.unlockWithPassword(String(password ?? '')));
  handle('lock:touch-id', () => lock.unlockWithTouchId());
  handle('lock:now', () => {
    if (!lock.lock()) throw new Error('Hãy đặt mật khẩu trong Cài đặt > Bảo mật trước');
  });
  handle('lock:set-password', (_event, input) => lock.setPassword(obj(input)));
  handle('lock:remove-password', (_event, input) => lock.removePassword(obj(input)));

  listen('workspace:menu', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !lock.isLocked) showWorkspaceMenu({ win, store, views, openSettings });
  });
  listen('ui:taskbar-badge', (_event, dataUrl, description) => setTaskbarOverlay(getWindow(), dataUrl, description));
}

module.exports = { registerFeatureIpcHandlers };
