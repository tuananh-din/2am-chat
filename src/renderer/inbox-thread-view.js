'use strict';
/**
 * Hộp tin gộp — cột phải (chia đôi màn hình): dải tiêu đề cuộc trò chuyện + khung trang chat thật.
 * Main đặt web view của tài khoản đè lên khung .inbox-pane-slot (main-window.js inboxPaneBounds — chiều cao dải
 * tiêu đề phải khớp INBOX_PANE_HEADER), nên người dùng đọc toàn bộ đoạn chat và gửi tin ngay trong trang.
 * Chữ trong khung chỉ hiện khi trang chưa phủ lên; proxy lỗi / trang không tự mở được cuộc trò chuyện → cảnh báo ở dải tiêu đề.
 * Tài khoản đã xoá thì không còn trang: hiện các tin đã lưu từ thông báo (chỉ xem).
 */
window.InboxThreadView = (() => {
  const { el, avatar, displayName } = window.UI;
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
   * Dòng phụ dưới tên: tên tài khoản, hoặc cảnh báo (đè lên vì trang trắng / sai người là điều cần thấy trước khi gửi).
   * @returns {{text: string, warn: boolean}}
   */
  function subline(conversation, account, openFailed) {
    if (!account) return { text: 'Tài khoản đã xoá — chỉ còn tin đã lưu', warn: false };
    if (account.proxyError) return { text: `${account.proxyError} — sửa proxy trong "Sửa tài khoản"`, warn: true };
    if (openFailed) {
      const who = conversation.title ? `“${conversation.title}”` : 'đúng người';
      return { text: `Trang chưa tự mở được cuộc trò chuyện — chọn ${who} trong trang trước khi gửi`, warn: true };
    }
    return { text: displayName(account), warn: false };
  }

  /**
   * @param {{onOpenFull: (conversation: object) => void}} handlers onOpenFull: rời Hộp tin gộp, mở tài khoản toàn màn hình
   * @returns {{node: HTMLElement, show: Function, clear: Function, setOpenFailed: (key: string, failed: boolean) => void}}
   */
  function create({ onOpenFull }) {
    let currentKey = '';
    let failedKey = ''; // cuộc trò chuyện mà trang không tự mở được (main báo opened: false)
    let last = null; // {conversation, account} lần vẽ gần nhất (vẽ lại dải tiêu đề khi đổi cảnh báo)
    const head = el('div', { class: 'thread-head inbox-pane-head' });
    const slot = el('div', { class: 'inbox-pane-slot' });
    const messages = el('div', { class: 'thread-messages' });
    const empty = el('div', { class: 'thread-empty', text: 'Chọn một cuộc trò chuyện — trang chat của tài khoản sẽ mở ở đây để bạn đọc và trả lời trực tiếp.' });
    const node = el('section', { class: 'inbox-thread' }, [empty]);

    /** Hiện (hoặc vẽ lại khi có tin mới / state đổi) một cuộc trò chuyện. account undefined = tài khoản đã xoá. */
    function show(conversation, account) {
      const switched = currentKey !== conversation.key;
      currentKey = conversation.key;
      last = { conversation, account };
      const sub = subline(conversation, account, failedKey === conversation.key);
      head.replaceChildren(
        conversation.icon ? el('img', { class: 'inbox-icon', src: conversation.icon, alt: '' }) : avatar(account || { serviceName: '?' }, 34),
        el('div', { class: 'thread-title' }, [
          el('div', { class: 'thread-name', text: conversation.title || HIDDEN_TITLE }),
          el('div', { class: sub.warn ? 'thread-account warn' : 'thread-account', text: sub.text, title: sub.text })
        ]),
        account ? el('button', {
          class: 'btn', type: 'button', text: 'Mở toàn màn hình', title: 'Rời Hộp tin gộp, mở tài khoản này', onclick: () => onOpenFull(conversation)
        }) : null
      );
      if (account) {
        slot.textContent = `Đang mở trang của ${displayName(account)}…`; // chỉ thấy khi trang chưa phủ lên
        if (node.lastChild !== slot) node.replaceChildren(head, slot);
        return;
      }
      // Có tin mới khi đang đọc tin cũ (đã cuộn lên) thì giữ nguyên chỗ đang đọc; chỉ tự cuộn xuống khi đang ở cuối.
      const atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40;
      messages.replaceChildren(...conversation.messages.map(bubble));
      if (node.lastChild !== messages) node.replaceChildren(head, messages);
      if (switched || atBottom) messages.scrollTop = messages.scrollHeight;
    }

    function clear() {
      currentKey = '';
      last = null;
      node.replaceChildren(empty);
    }

    /** Main báo trang có / không tự mở được cuộc trò chuyện `key` → vẽ lại dải tiêu đề nếu nó đang hiện. */
    function setOpenFailed(key, failed) {
      if (failed) failedKey = key;
      else if (failedKey === key) failedKey = '';
      if (last && last.conversation.key === key) show(last.conversation, last.account);
    }

    return { node, show, clear, setOpenFailed };
  }

  return { create };
})();
