'use strict';
/**
 * Hộp tin gộp — cột phải: luồng tin của một cuộc trò chuyện (bong bóng cũ → mới) + ô trả lời nhanh.
 * Trả lời = app mở đúng cuộc trò chuyện trong trang rồi CHÈN chữ; người dùng tự kiểm tra và bấm gửi.
 * Nháp được giữ theo từng cuộc trò chuyện (tới khi khoá app); chữ đã giao đi trả lời thì xoá khỏi ô.
 */
window.InboxThreadView = (() => {
  const { el, avatar, displayName } = window.UI;
  const MAX_REPLY = 2000; // khớp LIMITS.replyText (src/main/store-schema.js)
  const HIDDEN_TITLE = 'Tin nhắn mới (nội dung bị ẩn)';

  /** "14:05" nếu trong hôm nay, không thì "12/11 14:05". */
  function messageTime(time) {
    const date = new Date(time);
    const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    return date.toDateString() === new Date().toDateString() ? hhmm : `${date.getDate()}/${date.getMonth() + 1} ${hhmm}`;
  }

  function bubble(message) {
    const text = message.body || (message.title ? 'Tin nhắn mới (không có nội dung xem trước)' : HIDDEN_TITLE);
    return el('div', { class: message.body ? 'thread-bubble' : 'thread-bubble muted' }, [
      el('div', { class: 'thread-text', text }),
      el('div', { class: 'thread-time', text: messageTime(message.time) })
    ]);
  }

  /**
   * @param {{onOpen: (conversation: object) => void, onReply: (conversation: object, text: string) => void}} handlers
   * @returns {{node: HTMLElement, show: Function, clear: Function, insertText: (text: string) => boolean,
   *   restoreDraft: (conversation: object, text: string) => void, focusDraft: () => boolean}}
   */
  function create({ onOpen, onReply }) {
    const drafts = new Map(); // khoá cuộc trò chuyện -> nháp đang gõ
    let current = null;
    let canReply = false;
    const shortcut = window.api.platform === 'darwin' ? '⌘↩' : 'Ctrl+Enter';
    const head = el('div', { class: 'thread-head' });
    const messages = el('div', { class: 'thread-messages' });
    const input = el('textarea', {
      class: 'text-input', rows: '3', maxlength: String(MAX_REPLY), 'aria-label': 'Nội dung trả lời', placeholder: `Nhập trả lời… (${shortcut} để chèn)`
    });
    const send = el('button', { class: 'btn primary', type: 'button', text: 'Chèn vào ô chat' });
    const hint = el('div', { class: 'hint' });
    const composer = el('div', { class: 'thread-composer' }, [input, el('div', { class: 'thread-composer-actions' }, [hint, send])]);
    const empty = el('div', { class: 'thread-empty', text: 'Chọn một cuộc trò chuyện để xem tin và trả lời nhanh.' });
    const node = el('section', { class: 'inbox-thread' }, [empty]);

    const syncSendButton = () => { send.disabled = !canReply || !input.value.trim(); };
    const submit = () => {
      const text = input.value.trim();
      if (!current || !canReply || !text) return;
      // Chữ đã giao cho main (chèn vào ô chat, hoặc chép clipboard nếu không chèn được) → quay lại không thấy chữ cũ.
      drafts.delete(current.key);
      input.value = '';
      syncSendButton();
      onReply(current, text);
    };

    input.addEventListener('input', () => {
      if (current) drafts.set(current.key, input.value);
      syncSendButton();
    });
    input.addEventListener('keydown', (event) => {
      if (event.isComposing) return; // đang gõ bộ gõ (IME): phím thuộc về bộ gõ
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        submit();
      } else if (event.key === 'Escape') {
        input.blur(); // rời ô trả lời, nháp vẫn giữ
      }
    });
    send.addEventListener('click', submit);

    /** Hiện (hoặc vẽ lại khi có tin mới) một cuộc trò chuyện; cùng cuộc trò chuyện thì giữ nguyên chữ đang gõ. */
    function show(conversation, account) {
      const switched = !current || current.key !== conversation.key;
      current = conversation;
      canReply = Boolean(conversation.title && account);
      head.replaceChildren(
        conversation.icon ? el('img', { class: 'inbox-icon', src: conversation.icon, alt: '' }) : avatar(account || { serviceName: '?' }, 34),
        el('div', { class: 'thread-title' }, [
          el('div', { class: 'thread-name', text: conversation.title || HIDDEN_TITLE }),
          el('div', { class: 'thread-account', text: account ? displayName(account) : 'Tài khoản đã xoá' })
        ]),
        el('button', { class: 'btn', type: 'button', text: 'Mở cuộc trò chuyện', disabled: !account, onclick: () => onOpen(conversation) })
      );
      // Có tin mới khi đang đọc tin cũ (đã cuộn lên) thì giữ nguyên chỗ đang đọc; chỉ tự cuộn xuống khi đang ở cuối.
      const atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40;
      messages.replaceChildren(...conversation.messages.map(bubble));
      if (switched) input.value = drafts.get(conversation.key) || '';
      input.disabled = !canReply;
      // Cùng tên có thể là nhiều cuộc trò chuyện: nói rõ app mở cuộc trò chuyện của tin MỚI NHẤT.
      hint.textContent = conversation.title
        ? `App mở cuộc trò chuyện của tin lúc ${messageTime(conversation.latest.time)} rồi chèn chữ vào ô chat — bạn tự kiểm tra và bấm gửi.`
        : 'Nội dung bị ẩn nên không biết người nhận — bấm "Mở cuộc trò chuyện" rồi trả lời trong trang.';
      syncSendButton();
      if (node.firstChild === empty) node.replaceChildren(head, messages, composer);
      if (switched || atBottom) messages.scrollTop = messages.scrollHeight;
      if (switched && canReply) input.focus();
    }

    function clear() {
      current = null;
      canReply = false;
      node.replaceChildren(empty);
    }

    /** Chèn chữ (mẫu tin ⌘J) vào ô trả lời tại con trỏ. false = chưa chọn cuộc trò chuyện trả lời được. */
    function insertText(text) {
      if (!current || !canReply) return false;
      input.focus();
      input.setRangeText(String(text), input.selectionStart, input.selectionEnd, 'end');
      if (input.value.length > MAX_REPLY) input.value = input.value.slice(0, MAX_REPLY);
      drafts.set(current.key, input.value);
      syncSendButton();
      return true;
    }

    /** Trả lời không chèn được (lỗi IPC, hoặc main báo chưa chèn) → trả chữ về nháp của cuộc trò chuyện đó, không làm mất. */
    function restoreDraft(conversation, text) {
      if (current && current.key === conversation.key && !input.value) {
        input.value = text;
        syncSendButton();
      }
      if (!drafts.get(conversation.key)) drafts.set(conversation.key, text);
    }

    /** Còn nháp ở cuộc trò chuyện đang chọn → đưa con trỏ vào ô trả lời (true). */
    function focusDraft() {
      if (!current || !canReply || !input.value) return false;
      input.focus();
      return true;
    }

    return { node, show, clear, insertText, restoreDraft, focusDraft };
  }

  return { create };
})();
