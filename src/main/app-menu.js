'use strict';
/**
 * Menu ứng dụng + phím tắt: Cmd/Ctrl+1..9 chuyển tài khoản (trong workspace đang mở), Ctrl+Tab tài khoản kế,
 * Cmd/Ctrl+N thêm, Cmd/Ctrl+K bảng lệnh, Cmd/Ctrl+Shift+U Hộp tin gộp, Cmd/Ctrl+J mẫu tin,
 * Cmd/Ctrl+Shift+L khoá app, Cmd/Ctrl+, cài đặt, Cmd/Ctrl+R tải lại, phóng to/thu nhỏ trang đang xem.
 * Menu "Sửa" chỉ có trên macOS (cần để Cmd+C/V hoạt động); Windows/Linux để Chromium tự xử lý Ctrl+C/V.
 */
const { app, Menu } = require('electron');

function zoom(wc, delta) {
  if (!wc) return;
  wc.setZoomLevel(delta === 0 ? 0 : wc.getZoomLevel() + delta);
}

function macAppMenu(openSettings) {
  return {
    label: app.name,
    submenu: [
      { role: 'about', label: `Giới thiệu ${app.name}` },
      { type: 'separator' },
      { label: 'Cài đặt…', accelerator: 'Cmd+,', click: () => openSettings() },
      { type: 'separator' },
      { role: 'services', label: 'Dịch vụ' },
      { type: 'separator' },
      { role: 'hide', label: `Ẩn ${app.name}` },
      { role: 'hideOthers', label: 'Ẩn ứng dụng khác' },
      { role: 'unhide', label: 'Hiện tất cả' },
      { type: 'separator' },
      { role: 'quit', label: `Thoát ${app.name}` }
    ]
  };
}

const MAC_EDIT_MENU = {
  label: 'Sửa',
  submenu: [
    { role: 'undo', label: 'Hoàn tác' },
    { role: 'redo', label: 'Làm lại' },
    { type: 'separator' },
    { role: 'cut', label: 'Cắt' },
    { role: 'copy', label: 'Sao chép' },
    { role: 'paste', label: 'Dán' },
    { role: 'pasteAndMatchStyle', label: 'Dán và khớp kiểu' },
    { role: 'selectAll', label: 'Chọn tất cả' }
  ]
};

function buildAppMenu({ store, actions, views, lock, openSettings, isDev, getWindow }) {
  const isMac = process.platform === 'darwin';
  // Hộp tin gộp đang mở → trang ở khung phải (chưa chọn cuộc trò chuyện: null, không đụng trang ẩn)
  const activeWc = () => views.getWebContents(actions.shownAccountId());
  // Đang khoá: mọi lệnh của menu bị bỏ qua (trừ Thoát / vai trò hệ thống).
  const guard = (fn) => () => { if (!lock.isLocked) fn(); };
  const openPanel = (channel) => guard(() => {
    // Đang ở Hộp tin gộp, bàn phím có thể nằm trong trang ở khung phải → trả về giao diện (vd ⌘⇧U = gõ vào ô tìm).
    const win = getWindow();
    if (store.inboxOpen && win && !win.isDestroyed() && win.isFocused()) win.webContents.focus();
    actions.sendToMainWindow(channel);
    getWindow()?.show();
  });
  const accountItems = store.visibleAccounts().slice(0, 9).map((account, index) => ({
    label: account.name,
    accelerator: `CmdOrCtrl+${index + 1}`,
    click: guard(() => actions.activate(account.id))
  }));

  const template = [];
  if (isMac) template.push(macAppMenu(guard(() => openSettings())));
  template.push({
    label: 'Tệp',
    submenu: [
      { label: 'Thêm tài khoản…', accelerator: 'CmdOrCtrl+N', click: guard(() => actions.requestAdd()) },
      { label: 'Tìm tài khoản, người gửi, lệnh…', accelerator: 'CmdOrCtrl+K', click: openPanel('ui:open-palette') },
      { label: 'Hộp tin gộp', accelerator: 'CmdOrCtrl+Shift+U', click: openPanel('ui:open-inbox') },
      { label: 'Mẫu tin nhắn nhanh…', accelerator: 'CmdOrCtrl+J', click: openPanel('ui:open-quick-replies') },
      { label: 'Khoá 2AM Chat', accelerator: 'CmdOrCtrl+Shift+L', enabled: store.hasPassword, click: () => lock.lock() },
      ...(isMac ? [] : [{ label: 'Cài đặt…', accelerator: 'Ctrl+,', click: guard(() => openSettings()) }]),
      { type: 'separator' },
      isMac ? { role: 'close', label: 'Đóng cửa sổ' } : { role: 'quit', label: 'Thoát' }
    ]
  });
  if (isMac) template.push(MAC_EDIT_MENU);
  template.push({
    label: 'Xem',
    submenu: [
      { label: 'Tải lại trang', accelerator: 'CmdOrCtrl+R', click: guard(() => actions.navigateActive('reload')) },
      { label: 'Về trang chủ dịch vụ', click: guard(() => actions.navigateActive('home')) },
      { label: 'Quay lại', accelerator: 'CmdOrCtrl+[', click: guard(() => actions.navigateActive('back')) },
      { label: 'Tiến tới', accelerator: 'CmdOrCtrl+]', click: guard(() => actions.navigateActive('forward')) },
      { type: 'separator' },
      { label: 'Phóng to', accelerator: 'CmdOrCtrl+=', click: guard(() => zoom(activeWc(), 0.5)) },
      { label: 'Thu nhỏ', accelerator: 'CmdOrCtrl+-', click: guard(() => zoom(activeWc(), -0.5)) },
      { label: 'Kích thước thật', accelerator: 'CmdOrCtrl+0', click: guard(() => zoom(activeWc(), 0)) },
      { type: 'separator' },
      { label: 'Công cụ nhà phát triển (trang)', accelerator: isMac ? 'Alt+Cmd+I' : 'Ctrl+Shift+I', click: guard(() => activeWc()?.toggleDevTools()) },
      ...(isDev ? [{ label: 'Công cụ nhà phát triển (giao diện)', click: () => getWindow()?.webContents.toggleDevTools() }] : []),
      ...(isMac ? [{ type: 'separator' }, { role: 'togglefullscreen', label: 'Toàn màn hình' }] : [])
    ]
  });
  template.push({
    label: 'Tài khoản',
    submenu: [
      ...accountItems,
      ...(accountItems.length ? [{ type: 'separator' }] : []),
      { label: 'Tài khoản tiếp theo', accelerator: 'Ctrl+Tab', click: guard(() => actions.activateOffset(1)) },
      { label: 'Tài khoản trước', accelerator: 'Ctrl+Shift+Tab', click: guard(() => actions.activateOffset(-1)) }
    ]
  });
  if (isMac) template.push({ role: 'windowMenu', label: 'Cửa sổ' });

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

module.exports = { buildAppMenu };
