'use strict';
/**
 * Màn hình khoá phủ toàn cửa sổ khi app đang khoá (web view đã được main ẩn).
 * Mở bằng mật khẩu hoặc Touch ID (macOS, nếu bật).
 */
window.LockScreen = (() => {
  const { el, errorMessage } = window.UI;
  let shown = false;
  let touchIdTried = false;

  function render(state) {
    const root = document.getElementById('lock-screen');
    const locked = state.lock.locked;
    if (!locked) {
      root.hidden = true;
      root.replaceChildren();
      shown = false;
      touchIdTried = false;
      return;
    }
    if (shown) return;
    shown = true;
    window.Overlay.close();

    const input = el('input', { class: 'text-input', type: 'password', placeholder: 'Mật khẩu 2AM Chat', autocomplete: 'current-password' });
    const error = el('div', { class: 'dialog-error' });
    const submit = el('button', { class: 'btn primary', type: 'submit', text: 'Mở khoá' });
    const useTouchId = state.lock.touchId && state.settings.lockTouchId;
    const touchId = async () => {
      error.textContent = '';
      try {
        await window.api.invoke('lock:touch-id');
      } catch (err) {
        error.textContent = errorMessage(err);
      }
    };

    const form = el('form', {
      class: 'lock-card',
      onsubmit: async (event) => {
        event.preventDefault();
        submit.disabled = true;
        error.textContent = '';
        try {
          await window.api.invoke('lock:unlock', input.value);
        } catch (err) {
          error.textContent = errorMessage(err);
          input.select();
        } finally {
          submit.disabled = false;
        }
      }
    }, [
      el('img', { class: 'brand-logo lock-logo', src: '../assets/brand-mark.svg', alt: '', draggable: 'false' }),
      el('h2', { text: '2AM Chat đang khoá' }),
      el('p', { class: 'muted-text', text: 'Tin nhắn vẫn được nhận; thông báo tạm ẩn nội dung.' }),
      input,
      error,
      el('div', { class: 'dialog-actions center' }, [
        useTouchId ? el('button', { class: 'btn', type: 'button', text: 'Dùng Touch ID', onclick: touchId }) : null,
        submit
      ])
    ]);
    root.replaceChildren(form);
    root.hidden = false;
    setTimeout(() => input.focus(), 0);
    if (useTouchId && !touchIdTried && document.hasFocus()) {
      touchIdTried = true;
      touchId();
    }
  }

  return { render };
})();
