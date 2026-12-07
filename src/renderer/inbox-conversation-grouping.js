'use strict';
/**
 * Hộp tin gộp: gom các tin đã lưu thành cuộc trò chuyện = cùng tài khoản + cùng tiêu đề thông báo
 * (tên người gửi hoặc tên nhóm). Tin bị ẩn nội dung (tiêu đề rỗng) gom chung một mục mỗi tài khoản.
 * Hàm thuần, dùng được trong renderer (window.InboxConversations) lẫn node (module.exports) để test.
 */
(function install(root) {
  const isNode = typeof module === 'object' && module.exports;
  const TextSearch = isNode ? require('./text-search-normalize') : root.TextSearch;

  const conversationKey = (entry) => `${entry.accountId}|${entry.title || ''}`;

  /**
   * @param {Array<{id, accountId, title, body, icon, time, read}>} entries tin đã lưu (thứ tự bất kỳ)
   * @returns {Array<{key, accountId, title, messages, latest, icon, unread}>} cuộc trò chuyện mới nhất trước;
   *   messages xếp cũ → mới, latest = tin mới nhất, icon = ảnh người gửi mới nhất có ảnh.
   */
  function groupConversations(entries) {
    const byKey = new Map();
    for (const entry of entries) {
      const key = conversationKey(entry);
      if (!byKey.has(key)) byKey.set(key, { key, accountId: entry.accountId, title: entry.title || '', messages: [] });
      byKey.get(key).messages.push(entry);
    }
    const conversations = [...byKey.values()].map((conversation) => {
      const messages = conversation.messages.sort((a, b) => a.time - b.time);
      const withIcon = messages.filter((message) => message.icon);
      return {
        ...conversation,
        latest: messages[messages.length - 1],
        icon: withIcon.length ? withIcon[withIcon.length - 1].icon : '',
        unread: messages.reduce((count, message) => count + (message.read ? 0 : 1), 0)
      };
    });
    return conversations.sort((a, b) => b.latest.time - a.latest.time);
  }

  /**
   * Lọc theo tài khoản và câu tìm (không dấu, mọi từ phải khớp) trên tên, nội dung các tin, tên tài khoản.
   * @param {{query?: string, accountId?: string, accountName?: (id: string) => string}} [filter]
   */
  function filterConversations(conversations, { query = '', accountId = '', accountName = () => '' } = {}) {
    return conversations.filter((conversation) => (!accountId || conversation.accountId === accountId)
      && TextSearch.matches(query, conversation.title, accountName(conversation.accountId),
        ...conversation.messages.map((message) => message.body)));
  }

  const api = { conversationKey, groupConversations, filterConversations };
  if (isNode) module.exports = api;
  else root.InboxConversations = api;
})(typeof window !== 'undefined' ? window : globalThis);
