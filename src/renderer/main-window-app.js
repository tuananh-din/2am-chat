'use strict';
/** Khởi động giao diện cửa sổ chính: nhận state từ main, vẽ lại khi thay đổi, nối nút bấm và phím tắt. */
(() => {
  const api = window.api;
  const { el, avatar, visibleAccounts } = window.UI;
  let state = null;
  document.body.classList.add(`platform-${api.platform}`);

  const panels = {
    // Hộp tin gộp chia đôi: main giữ cờ inboxOpen (+ trang ở khung phải) rồi gửi state mới → InboxPanel.update vẽ trang.
    // Mở thay cho hộp thoại đang mở (như bảng cũ); đang mở rồi thì chỉ đưa con trỏ vào ô tìm.
    inbox: () => {
      if (!state) return;
      if (!state.accounts.length) {
        window.UI.toast('Chưa có tài khoản nào — thêm tài khoản để tin mới gom về Hộp tin gộp.', 'info');
        return;
      }
      // inbox:show đi trước lệnh đóng hộp thoại (main nhận IPC theo thứ tự) → web view tài khoản không chớp hiện lại.
      if (!state.inboxOpen) api.invoke('inbox:show').catch((err) => window.UI.toast(window.UI.errorMessage(err), 'error'));
      window.Overlay.close();
      if (state.inboxOpen) window.InboxPanel.focusSearch();
    },
    quickReplies: () => state && window.QuickRepliesPicker.open(state),
    palette: () => state && window.CommandPalette.open(state, panels)
  };
  const isLocked = () => Boolean(state && state.lock.locked);

  function serviceCard(service) {
    return el('button', { class: 'service-card', type: 'button', onclick: () => window.Dialogs.openAdd(state, service.id) },
      [avatar({ serviceName: service.name, serviceColor: service.color }, 40), el('span', { text: service.name })]);
  }

  function renderEmptyStates() {
    const welcome = document.getElementById('empty-state');
    const emptyWorkspace = document.getElementById('empty-workspace');
    welcome.hidden = state.inboxOpen || state.accounts.length > 0;
    emptyWorkspace.hidden = state.inboxOpen || !state.accounts.length || visibleAccounts(state).length > 0;
    const grid = welcome.querySelector('.service-grid');
    if (!welcome.hidden && !grid.childElementCount) {
      grid.replaceChildren(...state.services.filter((service) => service.category === 'chat').map(serviceCard));
    }
  }

  function render() {
    if (!state) return;
    document.body.classList.toggle('inbox-open', Boolean(state.inboxOpen));
    window.LockScreen.render(state);
    window.Sidebar.renderSidebar(state);
    window.Sidebar.renderTopbar(state);
    window.TaskbarBadge.update(state);
    renderEmptyStates();
    window.InboxPanel.update(state);
  }

  const onClick = (id, handler) => document.getElementById(id).addEventListener('click', () => { if (state && !isLocked()) handler(); });
  onClick('add-account-btn', () => window.Dialogs.openAdd(state));
  onClick('all-services-btn', () => window.Dialogs.openAdd(state));
  onClick('workspace-add-btn', () => window.Dialogs.openAdd(state));
  onClick('settings-btn', () => api.invoke('settings:open'));
  onClick('dnd-btn', () => api.invoke('settings:update', { dnd: !state.settings.dnd }));
  onClick('inbox-nav', panels.inbox);
  onClick('inbox-mark-read-btn', () => api.invoke('inbox:mark-read').catch(() => {}));
  onClick('inbox-clear-btn', () => {
    if (window.confirm('Xoá toàn bộ tin trong Hộp tin gộp trên máy này?')) api.invoke('inbox:clear').catch(() => {});
  });
  onClick('quick-replies-btn', panels.quickReplies);
  onClick('palette-btn', panels.palette);
  onClick('workspace-btn', () => api.send('workspace:menu'));
  document.querySelectorAll('[data-nav]').forEach((button) => {
    button.addEventListener('click', () => api.invoke('account:navigate', button.dataset.nav));
  });

  api.on('state:changed', (next) => {
    state = next;
    render();
  });
  const whenUnlocked = (fn) => (...args) => { if (state && !isLocked()) fn(...args); };
  api.on('ui:request-add', whenUnlocked(() => window.Dialogs.openAdd(state)));
  api.on('ui:request-edit', whenUnlocked((id) => {
    const account = state.accounts.find((item) => item.id === id);
    if (account) window.AccountEditDialog.open(state, account);
  }));
  api.on('ui:open-palette', whenUnlocked(panels.palette));
  api.on('ui:open-inbox', whenUnlocked(panels.inbox));
  api.on('ui:open-quick-replies', whenUnlocked(panels.quickReplies));

  api.invoke('state:get')
    .then((initial) => {
      if (!state) state = initial;
      render();
    })
    .catch((err) => console.error('[ui] Không lấy được trạng thái:', err));
})();
