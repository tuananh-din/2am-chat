'use strict';
/** Hộp thoại thêm tài khoản: tìm/chọn dịch vụ theo nhóm → (tuỳ chọn) đặt tên → nhập URL nếu là trang tuỳ chỉnh. */
window.Dialogs = (() => {
  const { el, avatar, errorMessage } = window.UI;

  function serviceCard(service, onSelect) {
    return el('button', { class: 'service-card', type: 'button', onclick: onSelect }, [
      avatar({ serviceName: service.name, serviceColor: service.color }, 40),
      el('span', { text: service.name })
    ]);
  }

  function actionsRow(submitButton) {
    return el('div', { class: 'dialog-actions' }, [
      el('button', { class: 'btn', type: 'button', text: 'Huỷ', onclick: () => window.Overlay.close() }),
      submitButton
    ]);
  }

  function openAdd(state, preselectId) {
    let selected = null;
    const search = el('input', { class: 'text-input', type: 'search', placeholder: 'Tìm dịch vụ… (Zalo, Shopee, Gmail…)' });
    const nameInput = el('input', { class: 'text-input', type: 'text', maxlength: '40', placeholder: 'Chọn dịch vụ trước' });
    const urlInput = el('input', { class: 'text-input', type: 'url', placeholder: 'https://…' });
    const urlField = el('div', { class: 'field', hidden: true }, [el('label', { text: 'Địa chỉ trang web' }), urlInput]);
    const error = el('div', { class: 'dialog-error' });
    const submit = el('button', { class: 'btn primary', type: 'submit', text: 'Thêm', disabled: true });

    const cards = new Map(state.services.map((service) => [service.id, serviceCard(service, () => select(service))]));
    const groups = state.categories.map((category) => {
      const services = state.services.filter((service) => service.category === category.id);
      const heading = el('div', { class: 'service-group-title' }, [
        el('span', { text: category.name }),
        services.some((service) => service.beta) ? el('span', { class: 'chip', text: 'Thử nghiệm' }) : null
      ]);
      return { services, node: el('div', { class: 'service-group' }, [heading, el('div', { class: 'service-grid' }, services.map((s) => cards.get(s.id)))]) };
    });

    search.addEventListener('input', () => {
      for (const group of groups) {
        let visible = 0;
        for (const service of group.services) {
          const match = window.TextSearch.matches(search.value, service.name, service.id);
          cards.get(service.id).hidden = !match;
          if (match) visible += 1;
        }
        group.node.hidden = visible === 0;
      }
    });

    function select(service) {
      selected = service;
      cards.forEach((card, id) => card.classList.toggle('selected', id === service.id));
      const sameCount = state.accounts.filter((account) => account.serviceId === service.id).length;
      nameInput.placeholder = sameCount ? `${service.name} ${sameCount + 1}` : `${service.name} (để trống = tên mặc định)`;
      urlField.hidden = service.id !== 'custom';
      submit.disabled = false;
      error.textContent = '';
      (service.id === 'custom' ? urlInput : nameInput).focus();
    }

    const form = el('form', {
      class: 'dialog',
      onsubmit: async (event) => {
        event.preventDefault();
        if (!selected) return;
        submit.disabled = true;
        error.textContent = '';
        try {
          await window.api.invoke('account:add', { serviceId: selected.id, name: nameInput.value, url: urlInput.value });
          window.Overlay.close();
        } catch (err) {
          error.textContent = errorMessage(err);
          submit.disabled = false;
        }
      }
    }, [
      el('h2', { text: 'Thêm tài khoản' }),
      search,
      el('div', { class: 'service-groups' }, groups.map((group) => group.node)),
      el('div', { class: 'field' }, [el('label', { text: 'Tên hiển thị' }), nameInput]),
      urlField,
      error,
      actionsRow(submit)
    ]);

    window.Overlay.open(form, { focus: preselectId ? null : search });
    const preselected = state.services.find((service) => service.id === preselectId);
    if (preselected) select(preselected);
  }

  return { openAdd, actionsRow };
})();
