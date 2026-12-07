'use strict';
/**
 * Chọn mẫu tin trả lời nhanh → chèn vào ô chat đang nhập của tài khoản đang mở
 * (đang xem Hộp tin gộp thì chèn vào ô trả lời của cuộc trò chuyện đang chọn).
 * App chỉ CHÈN chữ, người dùng tự bấm gửi (không tự động gửi tin để tránh bị khoá nick).
 */
window.QuickRepliesPicker = (() => {
  const { el, errorMessage, toast } = window.UI;

  /**
   * Chèn một mẫu (dùng chung cho ⌘J và ⌘K): đang ở Hộp tin gộp → ô trả lời của cuộc trò chuyện đang chọn;
   * không thì ô chat của tài khoản đang mở. Lỗi → toast ở thanh tiêu đề (web view có thể che phần còn lại).
   */
  async function insertTemplate(reply) {
    if (window.InboxPanel.isOpen()) {
      if (!window.InboxPanel.insertText(reply.text)) toast('Chọn một cuộc trò chuyện trả lời được trong Hộp tin gộp trước khi chèn mẫu.', 'warn');
      return;
    }
    try {
      await window.api.invoke('quick-reply:insert', reply.id);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  function open(state) {
    const api = window.api;
    let index = 0;
    let shown = [];
    const search = el('input', { class: 'text-input', type: 'search', placeholder: 'Tìm mẫu tin…' });
    const list = el('div', { class: 'palette-list' });
    const error = el('div', { class: 'dialog-error' });
    const manage = () => {
      window.Overlay.close();
      api.invoke('settings:open', 'quickReplies');
    };

    const intoInbox = window.InboxPanel.isOpen();
    const insert = (reply) => {
      window.Overlay.close();
      insertTemplate(reply);
    };

    const render = () => {
      shown = state.quickReplies.filter((reply) => window.TextSearch.matches(search.value, reply.title, reply.text));
      index = Math.min(index, Math.max(0, shown.length - 1));
      list.replaceChildren(...(shown.length
        ? shown.map((reply, i) => el('button', {
          class: i === index ? 'palette-item active' : 'palette-item', type: 'button', onclick: () => insert(reply)
        }, [el('div', { class: 'palette-title', text: reply.title }), el('div', { class: 'palette-sub clamp', text: reply.text })]))
        : [el('p', { class: 'muted-text center', text: state.quickReplies.length ? 'Không có mẫu khớp.' : 'Chưa có mẫu tin nào.' })]));
    };

    search.addEventListener('input', () => { index = 0; render(); });
    search.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        index = Math.max(0, Math.min(shown.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
        render();
      } else if (event.key === 'Enter' && shown[index]) {
        event.preventDefault();
        insert(shown[index]);
      }
    });

    const hasAccount = Boolean(state.accounts.find((account) => account.id === state.activeId));
    const panel = el('div', { class: 'dialog palette' }, [
      el('div', { class: 'panel-head' }, [
        el('h2', { text: 'Mẫu tin nhắn nhanh' }),
        el('button', { class: 'btn', type: 'button', text: 'Quản lý mẫu…', onclick: manage })
      ]),
      intoInbox ? el('div', { class: 'hint warn', text: 'Đang ở Hộp tin gộp: mẫu được chèn vào ô trả lời của cuộc trò chuyện đang chọn.' })
        : hasAccount ? null : el('div', { class: 'hint warn', text: 'Hãy mở một tài khoản và bấm vào ô chat trước khi chèn.' }),
      search,
      error,
      list,
      el('div', { class: 'hint', text: `Enter để chèn vào ${intoInbox ? 'ô trả lời' : 'ô chat'}. Bạn tự kiểm tra và bấm gửi.` })
    ]);
    window.Overlay.open(panel, { focus: search, variant: 'top' });
    render();
  }

  return { open, insertTemplate };
})();
