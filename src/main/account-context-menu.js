'use strict';
/** Menu chuột phải trên một tài khoản ở sidebar. */
const { Menu } = require('electron');

function logFailure(label) {
  return (err) => console.warn(`[account-menu] ${label}:`, err && err.message);
}

function showAccountContextMenu({ win, account, actions, store, views, index, count }) {
  const sleeping = views.isSleeping(account.id);
  const workspaceItems = [
    { label: 'Không thuộc workspace nào', type: 'radio', checked: !account.workspaceId, click: () => actions.moveToWorkspace(account.id, null) },
    ...store.workspaces.map((ws) => ({
      label: ws.name, type: 'radio', checked: account.workspaceId === ws.id, click: () => actions.moveToWorkspace(account.id, ws.id)
    }))
  ];
  const template = [
    { label: account.name, enabled: false },
    { type: 'separator' },
    { label: 'Sửa tài khoản…', click: () => actions.requestEdit(account.id) },
    { label: 'Tải lại', enabled: !sleeping, click: () => actions.reload(account.id) },
    { label: account.muted ? 'Bật thông báo' : 'Tắt thông báo', click: () => actions.toggleMute(account.id) },
    { type: 'separator' },
    { label: 'Luôn thức', type: 'checkbox', checked: account.alwaysAwake, click: () => actions.toggleAlwaysAwake(account.id) },
    sleeping
      ? { label: 'Đánh thức', click: () => actions.wake(account.id) }
      : { label: 'Ngủ ngay (nhả RAM)', enabled: account.id !== store.activeId && !account.alwaysAwake, click: () => actions.sleep(account.id) },
    { label: 'Chuyển tới workspace', submenu: workspaceItems },
    { type: 'separator' },
    { label: 'Di chuyển lên', enabled: index > 0, click: () => actions.move(account.id, -1) },
    { label: 'Di chuyển xuống', enabled: index >= 0 && index < count - 1, click: () => actions.move(account.id, 1) },
    { label: 'Nhân bản (cùng cài đặt, đăng nhập mới)', click: () => actions.duplicate(account.id) },
    { type: 'separator' },
    { label: 'Xoá cache', click: () => actions.clearCache(account.id).catch(logFailure('xoá cache')) },
    { label: 'Xoá tài khoản…', click: () => actions.confirmRemove(account.id, win).catch(logFailure('xoá tài khoản')) }
  ];
  Menu.buildFromTemplate(template).popup({ window: win });
}

module.exports = { showAccountContextMenu };
