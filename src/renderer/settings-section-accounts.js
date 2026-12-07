'use strict';
/** Mục Cài đặt > Tài khoản: đổi tên, sửa chi tiết (nhãn, màu, proxy…), nhân bản, sắp xếp, xoá. */
window.SettingsSections = window.SettingsSections || {};
window.SettingsSections.accounts = {
  title: 'Tài khoản',
  keepWhileEditing: true,
  render(container, { state, api }) {
    const { el, avatar, card, errorMessage } = window.UI;
    const workspaceName = (id) => state.workspaces.find((ws) => ws.id === id)?.name;
    const fail = (err) => window.alert(errorMessage(err));

    const rows = state.accounts.map((account, index) => {
      const nameInput = el('input', { class: 'text-input compact', type: 'text', maxlength: '40', value: account.name, 'aria-label': 'Tên tài khoản' });
      nameInput.addEventListener('change', () => {
        if (nameInput.value.trim() && nameInput.value !== account.name) api.invoke('account:rename', account.id, nameInput.value);
      });
      nameInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') nameInput.blur(); });
      const details = [
        account.serviceName,
        account.label,
        workspaceName(account.workspaceId),
        account.proxy.type !== 'none' ? `proxy ${account.proxy.host}:${account.proxy.port}` : '',
        account.alwaysAwake ? 'luôn thức' : ''
      ].filter(Boolean).join(' · ');

      return el('div', { class: 'settings-row' }, [
        avatar(account, 32),
        el('div', { class: 'settings-row-text' }, [nameInput, el('div', { class: 'settings-row-desc ellipsis', text: details })]),
        el('div', { class: 'settings-row-control' }, [
          el('button', { class: 'btn', text: 'Sửa…', onclick: () => api.invoke('account:edit', account.id).catch(fail) }),
          el('button', { class: 'btn', title: 'Nhân bản: cùng cài đặt + proxy, đăng nhập mới', text: 'Nhân bản', onclick: () => api.invoke('account:duplicate', account.id).catch(fail) }),
          el('button', { class: 'btn icon-btn', title: 'Di chuyển lên', text: '↑', disabled: index === 0, onclick: () => api.invoke('account:move', account.id, -1) }),
          el('button', { class: 'btn icon-btn', title: 'Di chuyển xuống', text: '↓', disabled: index === state.accounts.length - 1, onclick: () => api.invoke('account:move', account.id, 1) }),
          el('button', { class: 'btn danger', text: 'Xoá', onclick: () => api.invoke('account:remove-confirm', account.id).catch(fail) })
        ])
      ]);
    });

    container.replaceChildren(
      el('h1', { text: 'Tài khoản & dịch vụ' }),
      el('p', { class: 'muted-text', text: 'Mỗi tài khoản có cookie và phiên đăng nhập riêng, nên có thể đăng nhập nhiều nick của cùng một dịch vụ. "Sửa…" để đặt nhãn, màu, workspace, proxy.' }),
      rows.length
        ? card(rows)
        : el('p', { class: 'muted-text', text: 'Chưa có tài khoản. Bấm dấu + ở thanh bên trái cửa sổ chính để thêm.' })
    );
  }
};
