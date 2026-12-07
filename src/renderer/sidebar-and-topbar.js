'use strict';
/**
 * Vẽ sidebar (chọn workspace, tài khoản: avatar, badge, chấm màu, trạng thái ngủ; hộp thông báo, Không làm phiền)
 * và thanh tiêu đề phía trên vùng nội dung (tên, nhãn, proxy, nút mẫu tin + điều hướng).
 */
window.Sidebar = (() => {
  const { el, avatar, badgeText, displayName, visibleAccounts } = window.UI;
  // Giữ lại nút đã vẽ theo id: chỉ dựng lại khi dữ liệu của nút đổi, tránh ảnh favicon tải lại và nháy trắng.
  const buttonCache = new Map(); // accountId -> { signature, node }
  let topbarSignature = '';

  function countByService(accounts) {
    const counts = {};
    for (const account of accounts) counts[account.serviceId] = (counts[account.serviceId] || 0) + 1;
    return counts;
  }

  function accountTitle(account) {
    const notes = [account.label, account.sleeping ? 'đang ngủ — bấm để đánh thức' : '', account.muted ? 'đã tắt thông báo' : ''].filter(Boolean);
    return notes.length ? `${displayName(account)} (${notes.join(', ')})` : displayName(account);
  }

  function accountButton(account, { active, showDot }) {
    const icon = avatar(account, 40);
    // Chấm màu chỉ hiện khi có nhiều tài khoản cùng dịch vụ, để phân biệt các nick.
    if (showDot) icon.append(el('span', { class: 'account-dot', style: { background: account.color } }));
    if (account.sleeping) icon.append(el('span', { class: 'sleep-mark', text: 'z' }));
    if (account.badge !== 0) {
      const isDot = account.badge < 0;
      icon.append(el('span', { class: isDot ? 'badge dot' : 'badge', text: isDot ? '' : badgeText(account.badge) }));
    }
    const classes = ['account-item', active ? 'active' : '', account.muted ? 'muted' : '', account.sleeping ? 'sleeping' : ''].filter(Boolean).join(' ');
    return el('button', {
      class: classes,
      title: accountTitle(account),
      onclick: () => window.api.invoke('account:activate', account.id),
      oncontextmenu: (event) => {
        event.preventDefault();
        window.api.send('account:context-menu', account.id);
      }
    }, [icon, el('span', { class: 'account-label', text: account.name })]);
  }

  function renderWorkspaceSwitcher(state) {
    const button = document.getElementById('workspace-btn');
    button.hidden = state.workspaces.length === 0;
    const current = state.workspaces.find((ws) => ws.id === state.activeWorkspaceId);
    document.getElementById('workspace-name').textContent = current ? current.name : 'Tất cả';
    button.title = `Workspace: ${current ? current.name : 'Tất cả tài khoản'} — bấm để đổi`;
  }

  function renderSidebar(state) {
    const accounts = visibleAccounts(state);
    const counts = countByService(state.accounts);
    const nodes = accounts.map((account) => {
      const options = { active: account.id === state.activeId, showDot: counts[account.serviceId] > 1 };
      const signature = JSON.stringify([account, options]);
      const cached = buttonCache.get(account.id);
      if (cached && cached.signature === signature) return cached.node;
      const node = accountButton(account, options);
      buttonCache.set(account.id, { signature, node });
      return node;
    });
    const liveIds = new Set(state.accounts.map((account) => account.id));
    for (const id of [...buttonCache.keys()]) if (!liveIds.has(id)) buttonCache.delete(id);
    document.getElementById('account-list').replaceChildren(...nodes);
    renderWorkspaceSwitcher(state);

    const dnd = document.getElementById('dnd-btn');
    dnd.classList.toggle('on', state.settings.dnd);
    dnd.title = state.settings.dnd ? 'Đang bật Không làm phiền — bấm để tắt' : 'Bật Không làm phiền';
    const inboxBadge = document.getElementById('inbox-badge');
    inboxBadge.hidden = !state.inboxUnread;
    inboxBadge.textContent = badgeText(state.inboxUnread);
  }

  function chip(text, className, title) {
    return el('span', { class: `chip ${className || ''}`, text, title: title || null });
  }

  function renderTopbar(state) {
    const title = document.getElementById('topbar-title');
    const account = state.accounts.find((item) => item.id === state.activeId && (!state.activeWorkspaceId || item.workspaceId === state.activeWorkspaceId));
    const signature = account
      ? JSON.stringify([account.id, account.name, account.label, account.faviconUrl, account.effectiveUrl, account.proxy, account.proxyError])
      : '';
    if (signature === topbarSignature && title.childElementCount) return;
    topbarSignature = signature;
    document.getElementById('topbar-actions').hidden = !account;
    if (!account) {
      title.replaceChildren(el('div', { class: 'topbar-brand' }, [
        el('img', { class: 'brand-logo', src: '../assets/brand-mark.svg', alt: '', width: '22', height: '22', draggable: 'false' }),
        el('span', { class: 'topbar-name', text: '2AM Chat' })
      ]));
      return;
    }
    let host = '';
    try {
      host = new URL(account.effectiveUrl).hostname.replace(/^www\./, '');
    } catch { /* URL lỗi: không hiện host */ }
    const proxyOn = account.proxy.type !== 'none';
    // replaceChildren(null) sẽ chèn chữ "null" → lọc bỏ phần tử rỗng trước.
    title.replaceChildren(...[
      avatar(account, 28),
      el('div', { class: 'topbar-text' }, [
        el('div', { class: 'topbar-name', text: displayName(account) }),
        el('div', { class: 'topbar-host', text: host })
      ]),
      account.label ? chip(account.label, 'label', 'Nhãn') : null,
      account.proxyError ? chip('Proxy lỗi', 'error', account.proxyError) : null,
      !account.proxyError && proxyOn ? chip(`Proxy ${account.proxy.type.toUpperCase()}`, 'proxy', `${account.proxy.host}:${account.proxy.port}`) : null
    ].filter(Boolean));
  }

  return { renderSidebar, renderTopbar };
})();
