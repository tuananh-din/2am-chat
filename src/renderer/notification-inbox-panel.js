'use strict';
/**
 * Hộp tin gộp chia đôi màn hình (mục ghim đầu thanh bên, ⌘⇧U / Ctrl+Shift+U): tin của mọi tài khoản gom theo cuộc
 * trò chuyện (cột trái, mỗi dòng: inbox-conversation-row.js); chọn một cuộc trò chuyện → trang chat thật của tài khoản
 * mở ở cột phải (inbox-thread-view.js), đọc toàn bộ đoạn chat và gửi tin ngay trong trang. Tìm không dấu, lọc theo tài khoản.
 * - Main giữ cờ state.inboxOpen + tài khoản ở khung phải (account-views-manager inboxPaneId); trang chỉ hiện/ẩn theo cờ.
 * - Dựng một lần rồi giữ cuộc trò chuyện đang chọn khi chuyển qua lại tài khoản; app khoá thì gỡ hẳn khỏi DOM.
 * Danh sách lấy từ thông báo các trang đã bắn ra (lưu trên máy), nên chỉ có tin người khác gửi tới — đoạn chat đầy đủ
 * nằm trong trang ở cột phải.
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
    let conversations = [];
    let loaded = false;
    let selectedKey = '';
    let paneOpen = false; // đã nhờ main mở trang ở khung phải (để biết khi nào cần đóng lại)
    let accountsSignature = '';
    const search = el('input', { class: 'text-input', type: 'search', placeholder: 'Tìm người gửi, nội dung…', title: 'Gõ không dấu cũng được' });
    const filter = el('select', { class: 'select-input compact', 'aria-label': 'Lọc theo tài khoản' });
    const list = el('div', { class: 'inbox-list' });
    const error = el('div', { class: 'dialog-error inbox-error' });

    /** "Mở toàn màn hình": main mở tài khoản = tự rời Hộp tin gộp, trang mở cuộc trò chuyện của tin mới nhất. */
    const openFull = (conversation) => {
      api.invoke('inbox:open', conversation.latest.id).catch(() => {});
    };

    const thread = window.InboxThreadView.create({ onOpenFull: openFull });

    /** Khung phải: trang của tài khoản (còn tài khoản) hoặc tin đã lưu (tài khoản đã xoá → đóng trang). */
    const showInPane = (conversation, account) => {
      if (account) {
        paneOpen = true;
        thread.setOpenFailed(conversation.key, false);
        // Trang không chuyển cuộc trò chuyện (đã mất thông báo) → dải tiêu đề cảnh báo: có thể đang mở người khác.
        api.invoke('inbox:view', conversation.latest.id)
          .then((result) => { if (result && result.opened === false) thread.setOpenFailed(conversation.key, true); })
          .catch((err) => toast(errorMessage(err), 'error'));
      } else closePane();
    };
    function closePane() {
      if (!paneOpen) return;
      paneOpen = false;
      api.invoke('inbox:close-pane').catch(() => {});
    }

    /** Ô lọc theo tài khoản: dựng lại khi thêm/xoá/đổi tên tài khoản (giữ lựa chọn nếu tài khoản còn). */
    function syncAccounts(accounts) {
      // proxyError: chữ ở khung phải (khi trang không tải được) cũng phải vẽ lại.
      const signature = JSON.stringify(accounts.map((account) => [account.id, displayName(account), account.faviconUrl, account.proxyError]));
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
        selectedKey = ''; // vd vừa "Xoá hết" → không còn gì để hiện ở khung phải
        thread.clear();
        closePane();
      }
    };

    /**
     * Chọn cuộc trò chuyện = đã xem các tin của nó; trang chat mở ở khung phải (chọn lại cùng dòng = mở lại đúng
     * cuộc trò chuyện, vd sau khi bấm sang người khác trong trang).
     */
    function select(conversation) {
      selectedKey = conversation.key;
      const account = latestState.accounts.find((item) => item.id === conversation.accountId);
      if (conversation.unread && !account) api.invoke('inbox:mark-conversation-read', conversation.accountId, conversation.title).catch(() => {});
      showInPane(conversation, account); // main tự đánh dấu đã đọc khi mở trang
      render();
    }

    /**
     * Tin mới tới đúng cuộc trò chuyện đang mở trên màn hình → coi như đã đọc. Trang ở khung phải: main tự kiểm tra trang
     * đang hiện + cửa sổ đang focus (bàn phím nằm trong trang nên giao diện không biết). Không có trang (tài khoản đã xoá):
     * giao diện phải đang được dùng, không hộp thoại che. Tin tới lúc vắng mặt vẫn hiện số chưa đọc khi quay lại.
     */
    function markSelectedSeen() {
      const selected = conversations.find((conversation) => conversation.key === selectedKey);
      if (!selected || !selected.unread || !isShown() || window.Overlay.isOpen()) return;
      if (paneOpen) api.invoke('inbox:mark-pane-seen', selected.accountId, selected.title).catch(() => {});
      else if (document.hasFocus()) api.invoke('inbox:mark-conversation-read', selected.accountId, selected.title).catch(() => {});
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
      /** Vừa quay lại: chưa mở cuộc trò chuyện nào thì vào ô tìm (có trang ở khung phải thì main đưa bàn phím vào trang). */
      focusDefault: () => { if (!paneOpen) search.focus(); },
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

  return { update, isOpen, focusSearch };
})();
