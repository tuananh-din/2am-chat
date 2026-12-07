'use strict';
/**
 * Phần "Proxy" trong hộp thoại Sửa tài khoản: loại (không dùng / HTTP / SOCKS5), địa chỉ, cổng, tài khoản,
 * mật khẩu (không bao giờ hiện lại mật khẩu đã lưu), chặn WebRTC, nút Kiểm tra (hiện IP + quốc gia).
 */
window.AccountProxyFields = (() => {
  const { el, toggle, errorMessage } = window.UI;
  const TYPES = [['none', 'Không dùng proxy'], ['http', 'HTTP / HTTPS'], ['socks5', 'SOCKS5']];

  /**
   * @param {object} account tài khoản (state)
   * @param {boolean} secureStorage máy hỗ trợ lưu mật khẩu an toàn
   * @returns {{node: HTMLElement, value: () => object, isChanged: () => boolean}}
   */
  function create(account, secureStorage) {
    const saved = account.proxy;
    let blockWebRtc = saved.blockWebRtc;
    const type = el('select', { class: 'select-input', 'aria-label': 'Loại proxy' },
      TYPES.map(([value, label]) => el('option', { value, text: label, selected: value === saved.type })));
    const host = el('input', { class: 'text-input', type: 'text', placeholder: 'vd 103.12.34.56 hoặc proxy.example.com', value: saved.host });
    const port = el('input', { class: 'text-input port', type: 'number', min: '1', max: '65535', placeholder: 'Cổng', value: saved.port || '' });
    const username = el('input', { class: 'text-input', type: 'text', autocomplete: 'off', placeholder: 'Tài khoản (nếu có)', value: saved.username });
    const password = el('input', {
      class: 'text-input', type: 'password', autocomplete: 'new-password',
      placeholder: saved.hasPassword ? 'Đã lưu — để trống để giữ nguyên' : 'Mật khẩu (nếu có)'
    });
    const result = el('div', { class: 'proxy-result' });
    const testButton = el('button', { class: 'btn', type: 'button', text: 'Kiểm tra' });
    const details = el('div', { class: 'proxy-details' }, [
      el('div', { class: 'field-row' }, [host, port]),
      el('div', { class: 'field-row' }, [username, password]),
      secureStorage ? null : el('div', { class: 'hint warn', text: 'Máy này không lưu được mật khẩu an toàn — chỉ dùng được proxy không mật khẩu.' }),
      el('div', { class: 'field-row align' }, [
        toggle(blockWebRtc, (on) => { blockWebRtc = on; }, 'Chặn WebRTC'),
        el('span', { class: 'hint', text: 'Chặn WebRTC để trang không thấy IP thật (gọi video có thể kém hơn)' })
      ]),
      el('div', { class: 'field-row align' }, [testButton, result])
    ]);
    const syncVisibility = () => { details.hidden = type.value === 'none'; };
    type.addEventListener('change', syncVisibility);
    syncVisibility();

    const value = () => ({
      type: type.value,
      host: host.value.trim(),
      port: Number(port.value) || 0,
      username: username.value,
      password: password.value,
      keepPassword: !password.value && saved.hasPassword && Boolean(username.value),
      blockWebRtc
    });

    const isChanged = () => {
      const v = value();
      return v.type !== saved.type || (v.type !== 'none' && (v.host !== saved.host || v.port !== saved.port
        || v.username !== saved.username || Boolean(v.password) || v.blockWebRtc !== saved.blockWebRtc));
    };

    testButton.addEventListener('click', async () => {
      testButton.disabled = true;
      result.className = 'proxy-result';
      result.textContent = 'Đang kiểm tra…';
      try {
        const info = await window.api.invoke('account:test-proxy', account.id, value());
        result.classList.add('ok');
        result.textContent = `Kết nối được · IP ${info.ip}${info.country ? ` · ${info.country}` : ''}`;
      } catch (err) {
        result.classList.add('error');
        result.textContent = errorMessage(err);
      } finally {
        testButton.disabled = false;
      }
    });

    const node = el('div', { class: 'field' }, [el('label', { text: 'Proxy riêng cho tài khoản này' }), type, details]);
    return { node, value, isChanged };
  }

  return { create };
})();
