'use strict';
/**
 * Hộp tin gộp (⌘⇧U / Ctrl+Shift+U): tin của mọi tài khoản gom theo cuộc trò chuyện (cột trái), luồng tin + trả lời
 * nhanh (cột phải, inbox-thread-view.js). Tìm không dấu, lọc theo tài khoản.
 * Nguồn dữ liệu là thông báo các trang đã bắn ra (lưu trên máy), nên chỉ có tin người khác gửi tới.
 */
window.InboxPanel = (() => {
  const { el, avatar, badgeText, displayName, timeAgo, errorMessage, toast } = window.UI;
  const { groupConversations, filterConversations } = window.InboxConversations;
  const MAX_ROWS = 200;

  function conversationRow(conversation, account, selected, onSelect) {
    const classes = ['inbox-row', conversation.unread ? 'unread' : '', selected ? 'selected' : ''].filter(Boolean).join(' ');
    const preview = conversation.latest.body || (conversation.title ? '' : 'Nội dung bị ẩn');
    const attrs = { class: classes, type: 'button', 'data-key': conversation.key, 'aria-current': selected ? 'true' : null };
    return el('button', { ...attrs, onclick: () => onSelect(conversation) }, [
      conversation.icon ? el('img', { class: 'inbox-icon', src: conversation.icon, alt: '' }) : avatar(account || { serviceName: '?' }, 36),
      el('div', { class: 'inbox-text' }, [
        el('div', { class: 'inbox-title' }, [
          el('span', { class: 'inbox-sender', text: conversation.title || 'Tin nhắn mới' }),
          el('span', { class: 'inbox-time', text: timeAgo(conversation.latest.time) })
        ]),
        el('div', { class: 'inbox-preview' }, [
          el('span', { class: 'inbox-body', text: preview }),
          conversation.unread ? el('span', { class: 'inbox-unread', text: badgeText(conversation.unread) }) : null
        ]),
        el('div', { class: 'inbox-account', text: account ? displayName(account) : 'Tài khoản đã xoá' })
      ])
    ]);
  }

  function open(getState) {
    const api = window.api;
    const pasteKeys = api.platform === 'darwin' ? '⌘V' : 'Ctrl+V';
    let conversations = [];
    let selectedKey = '';
    let accountFilter = '';
    const search = el('input', { class: 'text-input', type: 'search', placeholder: 'Tìm người gửi, nội dung…', title: 'Gõ không dấu cũng được' });
    const filter = el('select', { class: 'select-input compact', 'aria-label': 'Lọc theo tài khoản' }, [
      el('option', { value: '', text: 'Mọi tài khoản' }),
      ...getState().accounts.map((account) => el('option', { value: account.id, text: displayName(account) }))
    ]);
    const list = el('div', { class: 'inbox-list' });
    const error = el('div', { class: 'dialog-error' });

    /** Mở cuộc trò chuyện trong trang của tài khoản (không trả lời). */
    const openConversation = (conversation) => {
      window.Overlay.close();
      api.invoke('inbox:open', conversation.latest.id).catch(() => {});
    };

    /**
     * Đóng bảng (web view của tài khoản phải hiện) → main mở cuộc trò chuyện + chèn chữ → báo kết quả ở thanh tiêu đề.
     * Không khẳng định đã vào đúng người: trang tự quyết mở cuộc trò chuyện nào, nên luôn nhắc kiểm tra trước khi gửi.
     */
    const reply = async (conversation, text) => {
      window.Overlay.close();
      const who = `“${conversation.title}”`;
      try {
        const result = await api.invoke('inbox:reply', conversation.latest.id, text);
        if (result && result.status === 'inserted') toast(`Đã chèn vào ô chat — kiểm tra đúng cuộc trò chuyện với ${who} rồi mới bấm gửi.`, 'success');
        else if (result && result.reason === 'interrupted') toast(`Đã dừng chèn vì bạn chuyển sang việc khác — nội dung đã được chép, dán (${pasteKeys}) vào cuộc trò chuyện với ${who}.`, 'warn');
        else if (result && result.reason === 'insert-uncertain') toast(`Trang phản hồi chậm — có thể chữ đã vào ô chat. Kiểm tra trước khi dán (nội dung cũng đã được chép, ${pasteKeys}).`, 'warn');
        else toast(`Chưa tự chèn được — đã chép nội dung. Mở cuộc trò chuyện với ${who} rồi dán (${pasteKeys}).`, 'warn');
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    };

    const thread = window.InboxThreadView.create({ onOpen: openConversation, onReply: reply });

    const render = () => {
      const accounts = new Map(getState().accounts.map((account) => [account.id, account]));
      const accountName = (id) => (accounts.has(id) ? displayName(accounts.get(id)) : '');
      const shown = filterConversations(conversations, { query: search.value, accountId: accountFilter, accountName });
      // Vẽ lại khi có tin mới: dòng đang được focus bàn phím bị thay → focus lại đúng dòng đó.
      const focusedKey = list.contains(document.activeElement) ? document.activeElement.dataset.key : '';
      list.replaceChildren(...(shown.length
        ? shown.slice(0, MAX_ROWS).map((conversation) => conversationRow(conversation, accounts.get(conversation.accountId), conversation.key === selectedKey, select))
        : [el('p', { class: 'muted-text center', text: conversations.length ? 'Không có cuộc trò chuyện khớp.' : 'Chưa có tin nào. Tin mới của mọi tài khoản sẽ gom ở đây.' })]));
      if (focusedKey) [...list.children].find((row) => row.dataset.key === focusedKey)?.focus();
      const selected = conversations.find((conversation) => conversation.key === selectedKey);
      if (selected) thread.show(selected, accounts.get(selected.accountId));
      else {
        selectedKey = '';
        thread.clear();
      }
    };

    /** Chọn cuộc trò chuyện = đã xem các tin của nó. */
    function select(conversation) {
      selectedKey = conversation.key;
      if (conversation.unread) api.invoke('inbox:mark-conversation-read', conversation.accountId, conversation.title).catch(() => {});
      render();
    }

    const load = () => api.invoke('inbox:list').then((entries) => {
      conversations = groupConversations(entries);
      error.textContent = '';
      render();
    }).catch((err) => { error.textContent = errorMessage(err); });

    search.addEventListener('input', render);
    filter.addEventListener('change', () => { accountFilter = filter.value; render(); });
    const unsubscribe = api.on('inbox:changed', load);

    const panel = el('div', { class: 'dialog inbox-panel' }, [
      el('div', { class: 'panel-head' }, [
        el('h2', { text: 'Hộp tin gộp' }),
        el('div', { class: 'panel-actions' }, [
          el('button', { class: 'btn', type: 'button', text: 'Đánh dấu đã đọc', onclick: () => api.invoke('inbox:mark-read') }),
          el('button', {
            class: 'btn danger', type: 'button', text: 'Xoá hết',
            onclick: () => { if (window.confirm('Xoá toàn bộ tin trong Hộp tin gộp trên máy này?')) api.invoke('inbox:clear'); }
          })
        ])
      ]),
      error,
      el('div', { class: 'inbox-columns' }, [
        el('aside', { class: 'inbox-side' }, [el('div', { class: 'inbox-filters' }, [search, filter]), list]),
        thread.node
      ])
    ]);
    window.Overlay.open(panel, { focus: search, onClose: unsubscribe });
    load();
  }

  return { open };
})();
