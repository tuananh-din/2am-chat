'use strict';
/**
 * Hộp thoại "Sửa tài khoản": tên, nhãn, màu, workspace, Luôn thức, Ẩn nội dung thông báo, Tắt thông báo, proxy.
 * Mở từ menu chuột phải, ⌘K hoặc Cài đặt > Tài khoản.
 */
window.AccountEditDialog = (() => {
  const { el, toggle, errorMessage } = window.UI;
  const COLORS = ['#3b82f6', '#a855f7', '#ec4899', '#f97316', '#10b981', '#eab308', '#06b6d4', '#ef4444'];

  function colorPicker(initial, onPick) {
    let current = initial;
    const swatches = COLORS.map((color) => el('button', {
      type: 'button', class: color === current ? 'swatch selected' : 'swatch', style: { background: color }, title: color,
      onclick: () => {
        current = color;
        swatches.forEach((node) => node.classList.toggle('selected', node.title === color));
        onPick(color);
      }
    }));
    return el('div', { class: 'swatches' }, swatches);
  }

  function workspaceSelect(state, account) {
    const node = el('select', { class: 'select-input', 'aria-label': 'Workspace' }, [
      el('option', { value: '', text: 'Không thuộc workspace nào', selected: !account.workspaceId }),
      ...state.workspaces.map((ws) => el('option', { value: ws.id, text: ws.name, selected: ws.id === account.workspaceId }))
    ]);
    return node;
  }

  function switchRow(title, hint, checked, onChange) {
    return el('div', { class: 'switch-row' }, [
      el('div', {}, [el('div', { class: 'switch-title', text: title }), el('div', { class: 'hint', text: hint })]),
      toggle(checked, onChange, title)
    ]);
  }

  function open(state, account) {
    const draft = { color: account.color, alwaysAwake: account.alwaysAwake, hidePreview: account.hidePreview, muted: account.muted };
    const name = el('input', { class: 'text-input', type: 'text', maxlength: '40', value: account.name });
    const label = el('input', { class: 'text-input', type: 'text', maxlength: '24', value: account.label || '', placeholder: 'vd Khách sỉ, Shop 2, Cá nhân' });
    const workspace = workspaceSelect(state, account);
    const proxy = window.AccountProxyFields.create(account, state.secureStorage);
    const error = el('div', { class: 'dialog-error' });
    const submit = el('button', { class: 'btn primary', type: 'submit', text: 'Lưu' });

    const form = el('form', {
      class: 'dialog',
      onsubmit: async (event) => {
        event.preventDefault();
        submit.disabled = true;
        error.textContent = '';
        try {
          await window.api.invoke('account:update', account.id, {
            name: name.value, label: label.value, color: draft.color, workspaceId: workspace.value || null,
            alwaysAwake: draft.alwaysAwake, hidePreview: draft.hidePreview
          });
          if (draft.muted !== account.muted) await window.api.invoke('account:set-muted', account.id, draft.muted);
          if (proxy.isChanged()) await window.api.invoke('account:set-proxy', account.id, proxy.value());
          window.Overlay.close();
        } catch (err) {
          error.textContent = errorMessage(err);
          submit.disabled = false;
        }
      }
    }, [
      el('h2', { text: `Sửa ${account.serviceName} · ${account.name}` }),
      el('div', { class: 'field-row' }, [
        el('div', { class: 'field grow' }, [el('label', { text: 'Tên hiển thị' }), name]),
        el('div', { class: 'field grow' }, [el('label', { text: 'Nhãn' }), label])
      ]),
      el('div', { class: 'field' }, [el('label', { text: 'Màu phân biệt' }), colorPicker(draft.color, (color) => { draft.color = color; })]),
      el('div', { class: 'field' }, [el('label', { text: 'Workspace' }), workspace]),
      el('div', { class: 'field' }, [
        switchRow('Luôn thức', 'Không bao giờ ngủ đông — luôn nhận tin ngay', draft.alwaysAwake, (on) => { draft.alwaysAwake = on; }),
        switchRow('Ẩn nội dung thông báo', 'Chỉ báo "Bạn có tin nhắn mới", không lộ người gửi/nội dung', draft.hidePreview, (on) => { draft.hidePreview = on; }),
        switchRow('Tắt thông báo', 'Vẫn nhận tin và đếm số chưa đọc, chỉ không bật thông báo', draft.muted, (on) => { draft.muted = on; })
      ]),
      proxy.node,
      error,
      window.Dialogs.actionsRow(submit)
    ]);
    window.Overlay.open(form, { focus: name });
  }

  return { open };
})();
