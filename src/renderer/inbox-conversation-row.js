'use strict';
/**
 * Hộp tin gộp — một dòng ở cột trái: ảnh người gửi (hoặc avatar tài khoản), tên, giờ, xem trước tin mới nhất,
 * số chưa đọc, tên tài khoản. data-key = khoá cuộc trò chuyện (để focus lại đúng dòng sau khi vẽ lại).
 */
window.InboxConversationRow = (() => {
  const { el, avatar, badgeText, displayName, timeAgo } = window.UI;

  /**
   * @param {object} conversation cuộc trò chuyện đã gom (inbox-conversation-grouping.js)
   * @param {object|undefined} account tài khoản của nó (undefined = đã xoá)
   * @param {boolean} selected đang mở ở cột phải
   * @param {(conversation: object) => void} onSelect
   */
  function create(conversation, account, selected, onSelect) {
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

  return { create };
})();
