'use strict';
/**
 * Hộp thông báo chung: thông báo gần đây của mọi tài khoản, tìm không dấu, lọc theo tài khoản.
 * Bấm một mục → mở đúng tài khoản (và cuộc trò chuyện nếu trang còn nhớ thông báo đó).
 */
window.InboxPanel = (() => {
  const { el, avatar, displayName, timeAgo, errorMessage } = window.UI;
  const MAX_ROWS = 200;

  function entryRow(entry, account, onOpen) {
    const icon = entry.icon
      ? el('img', { class: 'inbox-icon', src: entry.icon, alt: '' })
      : avatar(account || { serviceName: '?' }, 36);
    return el('button', { class: entry.read ? 'inbox-row' : 'inbox-row unread', type: 'button', onclick: () => onOpen(entry) }, [
      icon,
      el('div', { class: 'inbox-text' }, [
        el('div', { class: 'inbox-title' }, [
          el('span', { class: 'inbox-sender', text: entry.title || 'Tin nhắn mới' }),
          el('span', { class: 'inbox-time', text: timeAgo(entry.time) })
        ]),
        entry.body ? el('div', { class: 'inbox-body', text: entry.body }) : null,
        el('div', { class: 'inbox-account', text: account ? displayName(account) : 'Tài khoản đã xoá' })
      ])
    ]);
  }

  function open(getState) {
    const api = window.api;
    let entries = [];
    let accountFilter = '';
    const state = getState();
    const search = el('input', { class: 'text-input', type: 'search', placeholder: 'Tìm người gửi, nội dung (gõ không dấu cũng được)…' });
    const filter = el('select', { class: 'select-input compact', 'aria-label': 'Lọc theo tài khoản' }, [
      el('option', { value: '', text: 'Mọi tài khoản' }),
      ...state.accounts.map((account) => el('option', { value: account.id, text: displayName(account) }))
    ]);
    const list = el('div', { class: 'inbox-list' });
    const error = el('div', { class: 'dialog-error' });

    const render = () => {
      const accounts = new Map(getState().accounts.map((account) => [account.id, account]));
      const shown = entries.filter((entry) => (!accountFilter || entry.accountId === accountFilter)
        && window.TextSearch.matches(search.value, entry.title, entry.body, accounts.get(entry.accountId)?.name));
      list.replaceChildren(...(shown.length
        ? shown.slice(0, MAX_ROWS).map((entry) => entryRow(entry, accounts.get(entry.accountId), openEntry))
        : [el('p', { class: 'muted-text center', text: entries.length ? 'Không có thông báo khớp.' : 'Chưa có thông báo nào. Thông báo mới của mọi tài khoản sẽ hiện ở đây.' })]));
    };
    const load = () => api.invoke('inbox:list').then((list) => { entries = list; render(); }).catch((err) => { error.textContent = errorMessage(err); });
    const openEntry = (entry) => {
      window.Overlay.close();
      api.invoke('inbox:open', entry.id).catch(() => {});
    };

    search.addEventListener('input', render);
    filter.addEventListener('change', () => { accountFilter = filter.value; render(); });
    const unsubscribe = api.on('inbox:changed', load);

    const panel = el('div', { class: 'dialog wide panel' }, [
      el('div', { class: 'panel-head' }, [
        el('h2', { text: 'Hộp thông báo' }),
        el('div', { class: 'panel-actions' }, [
          el('button', { class: 'btn', type: 'button', text: 'Đánh dấu đã đọc', onclick: () => api.invoke('inbox:mark-read') }),
          el('button', {
            class: 'btn danger', type: 'button', text: 'Xoá hết',
            onclick: () => { if (window.confirm('Xoá toàn bộ hộp thông báo trên máy này?')) api.invoke('inbox:clear'); }
          })
        ])
      ]),
      el('div', { class: 'field-row' }, [search, filter]),
      error,
      list
    ]);
    window.Overlay.open(panel, { focus: search, onClose: unsubscribe });
    load();
  }

  return { open };
})();
