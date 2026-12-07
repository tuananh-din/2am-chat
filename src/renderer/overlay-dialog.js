'use strict';
/**
 * Lớp phủ dùng chung cho mọi hộp thoại / bảng của cửa sổ chính (thêm, sửa tài khoản, ⌘K, Hộp tin gộp, mẫu tin).
 * Web view của tài khoản nằm đè lên giao diện, nên khi mở phải báo main ẩn web view ('ui:overlay').
 */
window.Overlay = (() => {
  let keyHandler = null;
  let onCloseCallback = null;

  const root = () => document.getElementById('overlay');
  const isOpen = () => !root().hidden;

  /**
   * @param {HTMLElement} node nội dung
   * @param {{focus?: HTMLElement, onClose?: Function, variant?: string}} options variant: 'top' = bảng lệnh sát phía trên
   */
  function open(node, { focus, onClose, variant } = {}) {
    if (!isOpen()) window.api.send('ui:overlay', true);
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
  }

  return { open, close, isOpen };
})();
