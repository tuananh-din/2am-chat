'use strict';
/**
 * Lớp phủ dùng chung cho mọi hộp thoại / bảng của cửa sổ chính (thêm, sửa tài khoản, ⌘K, mẫu tin).
 * Web view của tài khoản nằm đè lên giao diện, nên khi mở phải báo main ẩn web view ('ui:overlay').
 * Hộp tin gộp là trang toàn màn hình riêng (cờ inboxOpen ở main, notification-inbox-panel.js), không dùng lớp phủ.
 */
window.Overlay = (() => {
  let keyHandler = null;
  let onCloseCallback = null;
  let returnFocus = null; // phần tử có focus lúc mở hộp thoại → đóng thì trả focus về đó (vd ô trả lời của Hộp tin gộp)

  const root = () => document.getElementById('overlay');
  const isOpen = () => !root().hidden;

  /**
   * @param {HTMLElement} node nội dung
   * @param {{focus?: HTMLElement, onClose?: Function, variant?: string}} options variant: 'top' = bảng lệnh sát phía trên
   */
  function open(node, { focus, onClose, variant } = {}) {
    if (!isOpen()) {
      returnFocus = document.activeElement;
      window.api.send('ui:overlay', true);
    }
    const previous = onCloseCallback;
    onCloseCallback = onClose || null;
    if (previous) previous();
    const container = root();
    container.className = variant ? `overlay ${variant}` : 'overlay';
    container.replaceChildren(node);
    container.hidden = false;
    // Chỉ đóng khi cả nhấn lẫn thả chuột đều ở nền mờ (bôi đen chữ rồi kéo ra ngoài không làm mất hộp thoại).
    let pressedOnBackdrop = false;
    container.onmousedown = (event) => { pressedOnBackdrop = event.target === container; };
    container.onclick = (event) => { if (event.target === container && pressedOnBackdrop) close(); };
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = (event) => {
      if (event.isComposing) return; // Esc lúc đang gõ bộ gõ (IME) chỉ huỷ phần đang gõ, không đóng hộp thoại
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', keyHandler);
    if (focus) setTimeout(() => focus.focus(), 0);
  }

  function close() {
    const container = root();
    if (container.hidden) return;
    container.hidden = true;
    container.replaceChildren();
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
    const callback = onCloseCallback;
    onCloseCallback = null;
    if (callback) callback();
    window.api.send('ui:overlay', false);
    // Web view tài khoản hiện lại thì main tự đưa bàn phím vào trang; còn lại (Hộp tin gộp…) trả focus về chỗ cũ.
    const target = returnFocus;
    returnFocus = null;
    if (target && target !== document.body && target.isConnected) target.focus({ preventScroll: true });
  }

  return { open, close, isOpen };
})();
