'use strict';
/**
 * Hộp tin gộp toàn màn hình (mục ghim đầu thanh bên, ⌘⇧U / Ctrl+Shift+U): tin của mọi tài khoản gom theo cuộc
 * trò chuyện (cột trái, mỗi dòng: inbox-conversation-row.js), luồng tin + trả lời nhanh (cột phải, inbox-thread-view.js).
 * Tìm không dấu, lọc theo tài khoản.
 * - Main giữ cờ state.inboxOpen (ẩn web view tài khoản); trang chỉ hiện/ẩn theo cờ đó (update mỗi lần state đổi).
 * - Dựng một lần rồi giữ cuộc trò chuyện đang chọn + nháp khi chuyển qua lại tài khoản; app khoá thì gỡ hẳn khỏi DOM.
 * Nguồn dữ liệu là thông báo các trang đã bắn ra (lưu trên máy), nên chỉ có tin người khác gửi tới.
 */
window.InboxPanel = (() => {
  const { el, displayName, errorMessage, toast } = window.UI;
  const { groupConversations, filterConversations } = window.InboxConversations;
  const conversationRow = window.InboxConversationRow.create;
  const MAX_ROWS = 200;
  const root = () => document.getElementById('inbox-page');
  const isShown = () => !root().hidden;
  let page = null; // trang đã dựng; null = chưa dựng hoặc vừa gỡ vì app khoá
  let latestState = null;

  function build() {
    const api = window.api;
    const pasteKeys = api.platform === 'darwin' ? '⌘V' : 'Ctrl+V';
    let conversations = [];
    let loaded = false;
    let selectedKey = '';
    let accountsSignature = '';
    const search = el('input', { class: 'text-input', type: 'search', placeholder: 'Tìm người gửi, nội dung…', title: 'Gõ không dấu cũng được' });
    const filter = el('select', { class: 'select-input compact', 'aria-label': 'Lọc theo tài khoản' });
    const list = el('div', { class: 'inbox-list' });
    const error = el('div', { class: 'dialog-error inbox-error' });

    /** Mở cuộc trò chuyện trong trang của tài khoản (không trả lời). Main mở tài khoản = tự rời Hộp tin gộp. */
    const openConversation = (conversation) => {
      api.invoke('inbox:open', conversation.latest.id).catch(() => {});
    };

    /**
     * Main mở tài khoản (rời Hộp tin gộp, web view hiện) → mở cuộc trò chuyện + chèn chữ → báo kết quả ở thanh tiêu đề.
     * Không khẳng định đã vào đúng người: trang tự quyết mở cuộc trò chuyện nào, nên luôn nhắc kiểm tra trước khi gửi.
     */
    const reply = async (conversation, text) => {
      const who = `“${conversation.title}”`;
      let result;
      try {
        result = await api.invoke('inbox:reply', conversation.latest.id, text);
      } catch (err) {
        thread.restoreDraft(conversation, text); // chưa tới được main (vd app vừa khoá) → không làm mất chữ
        toast(errorMessage(err), 'error');
        return;
      }
      if (result && result.status === 'inserted') {
        toast(`Đã chèn vào ô chat — kiểm tra đúng cuộc trò chuyện với ${who} rồi mới bấm gửi.`, 'success');
        return;
      }
      // Không chèn được: chữ đã được chép, và cũng trả lại ô trả lời (quay lại Hộp tin gộp vẫn còn để thử lại) — trừ khi
      // có thể chữ đã vào ô chat (insert-uncertain): trả lại thì dễ chèn trùng lần nữa.
      if (!result || result.reason !== 'insert-uncertain') thread.restoreDraft(conversation, text);
      if (result && result.reason === 'interrupted') toast(`Đã dừng chèn vì bạn chuyển sang việc khác — nội dung đã được chép, dán (${pasteKeys}) vào cuộc trò chuyện với ${who}.`, 'warn');
      else if (result && result.reason === 'insert-uncertain') toast(`Trang phản hồi chậm — có thể chữ đã vào ô chat. Kiểm tra trước khi dán (nội dung cũng đã được chép, ${pasteKeys}).`, 'warn');
      else toast(`Chưa tự chèn được — đã chép nội dung. Mở cuộc trò chuyện với ${who} rồi dán (${pasteKeys}).`, 'warn');
    };

    const thread = window.InboxThreadView.create({ onOpen: openConversation, onReply: reply });

    /** Ô lọc theo tài khoản: dựng lại khi thêm/xoá/đổi tên tài khoản (giữ lựa chọn nếu tài khoản còn). */
    function syncAccounts(accounts) {
      const signature = JSON.stringify(accounts.map((account) => [account.id, displayName(account), account.faviconUrl]));
      if (signature === accountsSignature) return false;
      accountsSignature = signature;
      const keep = accounts.some((account) => account.id === filter.value) ? filter.value : '';
      filter.replaceChildren(
        el('option', { value: '', text: 'Mọi tài khoản' }),
        ...accounts.map((account) => el('option', { value: account.id, text: displayName(account) }))
      );
      filter.value = keep;
      return true;
    }

    const render = () => {
      const accounts = new Map(latestState.accounts.map((account) => [account.id, account]));
      const accountName = (id) => (accounts.has(id) ? displayName(accounts.get(id)) : '');
      const shown = filterConversations(conversations, { query: search.value, accountId: filter.value, accountName });
      const emptyText = !loaded ? 'Đang tải…'
        : conversations.length ? 'Không có cuộc trò chuyện khớp.'
          : latestState.settings.saveInbox ? 'Chưa có tin nào. Tin mới của mọi tài khoản sẽ gom ở đây.'
            : 'Đang tắt "Lưu tin vào Hộp tin gộp" (Cài đặt › Chung) — bật lên để tin mới gom về đây.';
      // Vẽ lại khi có tin mới: dòng đang được focus bàn phím bị thay → focus lại đúng dòng đó.
      const focusedKey = list.contains(document.activeElement) ? document.activeElement.dataset.key : '';
      list.replaceChildren(...(shown.length
        ? shown.slice(0, MAX_ROWS).map((conversation) => conversationRow(conversation, accounts.get(conversation.accountId), conversation.key === selectedKey, select))
        : [el('p', { class: 'muted-text center', text: emptyText })]));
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

    /**
     * Tin mới tới đúng cuộc trò chuyện đang mở trên màn hình (cửa sổ đang được dùng, không hộp thoại che) → coi như
     * đã đọc. Chỉ với tin tới lúc đang xem: quay lại Hộp tin gộp thì tin tới lúc vắng mặt vẫn hiện số chưa đọc.
     */
    function markSelectedSeen() {
      const selected = conversations.find((conversation) => conversation.key === selectedKey);
      if (selected && selected.unread && isShown() && document.hasFocus() && !window.Overlay.isOpen()) {
        api.invoke('inbox:mark-conversation-read', selected.accountId, selected.title).catch(() => {});
      }
    }

    /** live = tin vừa đổi trong lúc trang đang hiện (khác với lần tải khi trang vừa hiện lại). */
    const load = ({ live = false } = {}) => api.invoke('inbox:list').then((entries) => {
      conversations = groupConversations(entries);
      loaded = true;
      error.textContent = '';
      render();
      if (live) markSelectedSeen();
    }).catch((err) => { error.textContent = errorMessage(err); });

    search.addEventListener('input', render);
    filter.addEventListener('change', render);
    // Trang đang ẩn thì bỏ qua: lần hiện tiếp theo luôn tải lại.
    const unsubscribe = api.on('inbox:changed', () => { if (isShown()) load({ live: true }); });

    const node = el('div', { class: 'inbox-columns' }, [
      el('aside', { class: 'inbox-side', 'aria-label': 'Cuộc trò chuyện' }, [el('div', { class: 'inbox-filters' }, [search, filter]), error, list]),
      thread.node
    ]);
    return {
      node,
      load,
      refreshAccounts: () => { if (syncAccounts(latestState.accounts)) render(); },
      focusSearch: () => search.focus(),
      /** Vừa quay lại: còn nháp ở cuộc trò chuyện đang chọn thì vào ô trả lời, không thì ô tìm. */
      focusDefault: () => { if (!thread.focusDraft()) search.focus(); },
      insertText: (text) => thread.insertText(text),
      destroy: unsubscribe
    };
  }

  /** Gọi mỗi lần state đổi: hiện/ẩn trang theo state.inboxOpen; app khoá thì gỡ hẳn nội dung (tin không nằm lại trong DOM). */
  function update(state) {
    latestState = state;
    const container = root();
    if (state.lock.locked || !state.inboxOpen) {
      container.hidden = true;
      if (state.lock.locked && page) {
        page.destroy();
        page = null;
        container.replaceChildren();
      }
      return;
    }
    if (!page) {
      page = build();
      container.replaceChildren(page.node);
    }
    page.refreshAccounts();
    if (container.hidden) {
      container.hidden = false;
      page.load();
      if (!window.Overlay.isOpen()) page.focusDefault(); // có hộp thoại phủ trên thì không giành focus của nó
    }
  }

  /** Trang Hộp tin gộp đang hiện (đã dựng, không ẩn). */
  function isOpen() {
    return Boolean(page && isShown());
  }

  /** ⌘⇧U khi đang ở Hộp tin gộp: đưa con trỏ vào ô tìm. */
  function focusSearch() {
    if (page && isShown()) page.focusSearch();
  }

  /** Mẫu tin (⌘J / ⌘K) lúc đang ở Hộp tin gộp → chèn vào ô trả lời. false = chưa chọn cuộc trò chuyện trả lời được. */
  function insertText(text) {
    return Boolean(isOpen() && page.insertText(text));
  }

  return { update, isOpen, focusSearch, insertText };
})();
