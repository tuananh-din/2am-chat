'use strict';
/**
 * Windows: vẽ chấm đỏ có số tin chưa đọc (canvas) rồi gửi cho main đặt làm icon chồng trên taskbar.
 * macOS dùng badge của Dock nên không cần.
 */
window.TaskbarBadge = (() => {
  let lastKey = null;

  function paint(label) {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ef3b3b';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, label ? size / 2 - 1 : size / 4, 0, Math.PI * 2);
    ctx.fill();
    if (label) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${label.length > 2 ? 13 : 18}px "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, size / 2, size / 2 + 1);
    }
    return canvas.toDataURL('image/png');
  }

  function update(state) {
    if (state.platform !== 'win32') return;
    let total = 0;
    let hasDot = false;
    for (const account of state.accounts) {
      if (account.muted) continue;
      if (account.badge > 0) total += account.badge;
      else if (account.badge < 0) hasDot = true;
    }
    const label = total > 0 ? (total > 99 ? '99+' : String(total)) : '';
    const key = total > 0 ? label : (hasDot ? '•' : '');
    if (key === lastKey) return;
    lastKey = key;
    if (!key) window.api.send('ui:taskbar-badge', '', '');
    else window.api.send('ui:taskbar-badge', paint(label), total > 0 ? `${total} tin chưa đọc` : 'Có tin mới');
  }

  return { update };
})();
