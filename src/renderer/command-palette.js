'use strict';
/**
 * Bảng lệnh ⌘K / Ctrl+K: tìm tài khoản, workspace, người gửi gần đây, mẫu tin và lệnh của app.
 * Tìm không dấu, mọi từ phải khớp (window.TextSearch). ↑↓ để chọn, Enter để chạy, Esc để đóng.
 */
window.CommandPalette = (() => {
  const { el, avatar, displayName, timeAgo } = window.UI;
  const MAX_RESULTS = 40;
  const MAX_SENDERS = 60;

  function commandItems(state, api, panels) {
    const s = state.settings;
    const items = [
      { title: 'Thêm tài khoản', keywords: 'them moi add', run: () => window.Dialogs.openAdd(state) },
      { title: 'Hộp tin gộp', keywords: 'inbox hop thu thong bao tra loi nhanh', run: () => panels.inbox() },
      { title: 'Mẫu tin nhắn nhanh', keywords: 'quick reply mau tin', run: () => panels.quickReplies() },
      { title: s.dnd ? 'Tắt Không làm phiền' : 'Bật Không làm phiền', keywords: 'dnd im lang', run: () => api.invoke('settings:update', { dnd: !s.dnd }) },
      // Đang ở Hộp tin gộp thì không có trang tài khoản nào đang xem (main cũng bỏ qua lệnh này).
      ...(state.inboxOpen ? [] : [{ title: 'Tải lại trang đang xem', keywords: 'reload refresh', run: () => api.invoke('account:navigate', 'reload') }]),
      { title: 'Cài đặt', keywords: 'settings preferences', run: () => api.invoke('settings:open') },
      { title: 'Quản lý workspace', keywords: 'workspace nhom', run: () => api.invoke('settings:open', 'workspaces') }
    ];
    if (state.lock.hasPassword) items.push({ title: 'Khoá 2AM Chat', keywords: 'lock khoa', run: () => api.invoke('lock:now') });
    return items.map((item) => ({ ...item, group: 'Lệnh' }));
  }

  function buildItems(state, senders, api, panels) {
    const accounts = new Map(state.accounts.map((account) => [account.id, account]));
    const workspaceName = (id) => state.workspaces.find((ws) => ws.id === id)?.name || '';
    return [
      ...state.accounts.map((account) => ({
        group: 'Tài khoản', title: displayName(account), subtitle: [account.label, workspaceName(account.workspaceId)].filter(Boolean).join(' · '),
        icon: avatar(account, 22), run: () => api.invoke('account:activate', account.id)
      })),
      ...[{ id: null, name: 'Tất cả tài khoản' }, ...state.workspaces].map((ws) => ({
        group: 'Workspace', title: ws.name, keywords: 'workspace', run: () => api.invoke('workspace:activate', ws.id)
      })),
      ...senders.filter((entry) => accounts.has(entry.accountId)).map((entry) => ({
        group: 'Người gửi gần đây', title: entry.title, subtitle: `${displayName(accounts.get(entry.accountId))} · ${timeAgo(entry.time)}`,
        keywords: entry.body, searchOnly: true, run: () => api.invoke('inbox:open', entry.id)
      })),
      ...state.quickReplies.map((reply) => ({
        group: 'Mẫu tin', title: `Chèn mẫu: ${reply.title}`, keywords: reply.text, searchOnly: true,
        run: () => window.QuickRepliesPicker.insertTemplate(reply)
      })),
      ...commandItems(state, api, panels)
    ];
  }

  /** Người gửi gần đây (mỗi người một dòng, lấy thông báo mới nhất). */
  function uniqueSenders(entries) {
    const seen = new Set();
    const out = [];
    for (const entry of entries) {
      const key = `${entry.accountId}|${entry.title}`;
      if (!entry.title || seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
      if (out.length >= MAX_SENDERS) break;
    }
    return out;
  }

  function open(state, panels) {
    const api = window.api;
    let items = buildItems(state, [], api, panels);
    let shown = [];
    let index = 0;
    const input = el('input', { class: 'text-input palette-input', type: 'search', placeholder: 'Tìm tài khoản, người gửi, lệnh…' });
    const list = el('div', { class: 'palette-list' });

    const run = (item) => {
      window.Overlay.close();
      Promise.resolve(item.run()).catch((err) => console.warn('[palette]', err));
    };
    const render = () => {
      const query = input.value.trim();
      shown = items.filter((item) => (query ? window.TextSearch.matches(query, item.title, item.subtitle, item.keywords, item.group) : !item.searchOnly)).slice(0, MAX_RESULTS);
      index = Math.min(index, Math.max(0, shown.length - 1));
      let lastGroup = '';
      const nodes = [];
      shown.forEach((item, i) => {
        if (item.group !== lastGroup) nodes.push(el('div', { class: 'palette-group', text: item.group }));
        lastGroup = item.group;
        nodes.push(el('button', { class: i === index ? 'palette-item active' : 'palette-item', type: 'button', onclick: () => run(item) }, [
          item.icon ? item.icon.cloneNode(true) : null,
          el('div', { class: 'palette-text' }, [
            el('div', { class: 'palette-title', text: item.title }),
            item.subtitle ? el('div', { class: 'palette-sub', text: item.subtitle }) : null
          ])
        ]));
      });
      list.replaceChildren(...(nodes.length ? nodes : [el('p', { class: 'muted-text center', text: 'Không tìm thấy.' })]));
      list.querySelector('.palette-item.active')?.scrollIntoView({ block: 'nearest' });
    };

    input.addEventListener('input', () => { index = 0; render(); });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        index = Math.max(0, Math.min(shown.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
        render();
      } else if (event.key === 'Enter' && shown[index]) {
        event.preventDefault();
        run(shown[index]);
      }
    });

    window.Overlay.open(el('div', { class: 'dialog palette' }, [input, list]), { focus: input, variant: 'top' });
    render();
    api.invoke('inbox:list').then((entries) => {
      items = buildItems(state, uniqueSenders(entries), api, panels);
      render();
    }).catch(() => {});
  }

  return { open };
})();
