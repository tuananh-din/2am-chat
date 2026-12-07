'use strict';
/** Cửa sổ Cài đặt: điều hướng giữa các mục, nhận state từ main và vẽ lại mục đang mở. */
(() => {
  const api = window.api;
  const sections = window.SettingsSections;
  const ORDER = ['general', 'accounts', 'workspaces', 'notifications', 'quickReplies', 'performance', 'storage', 'security', 'shortcuts', 'about'];
  const EDITABLE_INPUTS = new Set(['text', 'password', 'search', 'time']);
  // Icon từng mục (nét kiểu Lucide, lưới 24×24).
  const NAV_ICONS = {
    general: ['M21 4h-7', 'M10 4H3', 'M21 12h-9', 'M8 12H3', 'M21 20h-5', 'M12 20H3', 'M14 2v4', 'M8 10v4', 'M16 18v4'],
    accounts: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
    workspaces: ['M12 2 2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
    notifications: ['M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9', 'M13.73 21a2 2 0 0 1-3.46 0'],
    quickReplies: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M8 9h8', 'M8 13h5'],
    performance: ['M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z'],
    storage: ['M22 12H2', 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z', 'M6 16h.01', 'M10 16h.01'],
    security: ['M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', 'M7 11V7a5 5 0 0 1 10 0v4'],
    shortcuts: ['M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z'],
    about: ['M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0', 'M12 16v-4', 'M12 8h.01']
  };
  let state = null;
  let lastSignature = '';
  let current = new URLSearchParams(location.search).get('section') || 'general';
  if (!sections[current]) current = 'general';
  document.body.classList.add(`platform-${api.platform}`);

  function renderNav() {
    const { el, svgIcon } = window.UI;
    document.getElementById('settings-nav-list').replaceChildren(...ORDER.filter((key) => sections[key]).map((key) => el('button', {
      class: key === current ? 'nav-item active' : 'nav-item',
      onclick: () => go(key)
    }, [svgIcon(NAV_ICONS[key] || NAV_ICONS.general), el('span', { text: sections[key].title })])));
    if (state) document.getElementById('settings-brand-version').textContent = `Phiên bản ${state.appVersion}`;
  }

  /** Người dùng đang gõ trong ô nhập của mục này → tạm không vẽ lại để khỏi mất chữ. */
  function isEditing(container) {
    const active = document.activeElement;
    if (!active || !container.contains(active)) return false;
    return active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && EDITABLE_INPUTS.has(active.type));
  }

  /** entered = vừa chuyển sang mục này (hoặc mở cửa sổ), dùng cho mục cần tải dữ liệu khi mở (Dung lượng). */
  function renderSection(entered) {
    if (!state) return;
    const container = document.getElementById('settings-section');
    const section = sections[current];
    if (!entered && section.keepWhileEditing && isEditing(container)) return;
    container.dataset.section = current;
    section.render(container, { state, api, entered });
  }

  function go(key) {
    current = key;
    renderNav();
    renderSection(true);
  }

  /**
   * Cài đặt không hiển thị số tin chưa đọc hay cửa sổ chính đang xem gì → bỏ qua thay đổi chỉ về badge / Hộp tin gộp
   * (tránh vẽ lại liên tục, mất cú bấm).
   */
  function signatureWithoutBadges(value) {
    const { inboxUnread: _inbox, inboxOpen: _inboxOpen, ...rest } = value;
    return JSON.stringify({ ...rest, accounts: value.accounts.map(({ badge: _badge, ...account }) => account) });
  }

  api.on('state:changed', (next) => {
    state = next;
    const signature = signatureWithoutBadges(next);
    if (signature === lastSignature) return;
    lastSignature = signature;
    renderSection(false);
  });
  api.on('settings:goto', (key) => {
    if (sections[key]) go(key);
  });
  api.invoke('state:get')
    .then((initial) => {
      if (!state) state = initial;
      lastSignature = signatureWithoutBadges(state);
      renderNav();
      renderSection(true);
    })
    .catch((err) => console.error('[settings] Không lấy được trạng thái:', err));
})();
