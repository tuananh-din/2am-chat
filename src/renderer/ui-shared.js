'use strict';
/**
 * Tiện ích giao diện dùng chung cho cửa sổ chính và cửa sổ Cài đặt.
 * Luôn dựng DOM bằng textContent/setAttribute (không dùng innerHTML) để tên tài khoản hay URL không chèn được mã.
 */
window.UI = (() => {
  /** Tạo phần tử: el('button', { class, text, style, onclick, ...attrs }, children) */
  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'style') Object.assign(node.style, value);
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of [].concat(children)) {
      if (child != null && child !== false) node.append(child);
    }
    return node;
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 KB';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit += 1;
    }
    const rounded = value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1);
    return `${rounded} ${units[unit]}`;
  }

  const badgeText = (badge) => (badge > 99 ? '99+' : String(badge));

  /** "Zalo · Zalo Chính"; nếu tên tài khoản trùng tên dịch vụ thì chỉ hiện một lần. */
  const displayName = (account) => (account.name === account.serviceName ? account.name : `${account.serviceName} · ${account.name}`);

  /** Avatar tài khoản: favicon của trang nếu có, không thì chữ cái đầu trên nền màu dịch vụ. */
  function avatar(account, size = 40) {
    const letter = el('span', { class: 'avatar-letter', text: (account.serviceName || '?').charAt(0).toUpperCase() });
    const node = el('span', {
      class: 'avatar',
      style: {
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${Math.round(size / 4)}px`,
        background: account.serviceColor || '#6b7280',
        fontSize: `${Math.round(size * 0.42)}px`
      }
    }, letter);
    // Favicon là data URL do tiến trình chính tải qua proxy của tài khoản (CSP chặn ảnh từ mạng).
    const icon = account.faviconUrl;
    if (typeof icon === 'string' && icon.startsWith('data:image/')) {
      const img = el('img', { src: icon, alt: '', draggable: 'false' });
      img.addEventListener('error', () => {
        img.remove();
        node.classList.remove('has-icon');
      });
      node.classList.add('has-icon');
      node.append(img);
    }
    return node;
  }

  /** Công tắc bật/tắt. */
  function toggle(checked, onChange, label) {
    const input = el('input', { type: 'checkbox', 'aria-label': label || null });
    input.checked = Boolean(checked);
    input.addEventListener('change', () => onChange(input.checked));
    return el('label', { class: 'switch' }, [input, el('span')]);
  }

  /** Một dòng trong trang Cài đặt: [leading] tiêu đề + mô tả ... [control] */
  function row(title, description, control, leading) {
    return el('div', { class: 'settings-row' }, [
      leading || null,
      el('div', { class: 'settings-row-text' }, [
        el('div', { class: 'settings-row-title', text: title }),
        description ? el('div', { class: 'settings-row-desc', text: description }) : null
      ]),
      control ? el('div', { class: 'settings-row-control' }, control) : null
    ]);
  }

  const card = (children) => el('div', { class: 'settings-card' }, children);

  /** Bỏ tiền tố "Error invoking remote method ..." của lỗi IPC cho dễ đọc. */
  function errorMessage(err) {
    return String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
  }

  /** Ô chọn: options = [[value, label], ...]; value giữ nguyên kiểu (số/chuỗi) khi gọi onChange. */
  function select(options, value, onChange, label) {
    const node = el('select', { class: 'select-input', 'aria-label': label || null });
    options.forEach(([optionValue, text], index) => {
      const option = el('option', { value: String(index), text });
      if (optionValue === value) option.selected = true;
      node.append(option);
    });
    node.addEventListener('change', () => onChange(options[Number(node.value)][0]));
    return node;
  }

  /** "vừa xong", "5 phút", "3 giờ", "hôm qua", "12/11". */
  function timeAgo(time) {
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1) return 'vừa xong';
    if (minutes < 60) return `${minutes} phút`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} giờ`;
    if (hours < 48) return 'hôm qua';
    const date = new Date(time);
    return `${date.getDate()}/${date.getMonth() + 1}`;
  }

  /** Tài khoản đang hiện theo workspace đang mở ("Tất cả" = mọi tài khoản). */
  const visibleAccounts = (state) => state.accounts.filter((account) => !state.activeWorkspaceId || account.workspaceId === state.activeWorkspaceId);

  /** Icon nét (lưới 24×24) từ danh sách chuỗi path "d" — dựng bằng createElementNS, không dùng innerHTML. */
  function svgIcon(paths) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  /**
   * Thông báo ngắn nằm trong dải thanh tiêu đề — phần còn lại của cửa sổ có thể đang bị web view tài khoản che.
   * kind: 'success' | 'warn' | 'error' | 'info'. Tự ẩn sau 7 giây, bấm vào để ẩn ngay.
   */
  let toastTimer = null;
  function toast(text, kind = 'info') {
    document.querySelector('.app-toast')?.remove();
    clearTimeout(toastTimer);
    const node = el('div', { class: `app-toast ${kind}`, role: 'status', title: text, text });
    node.addEventListener('click', () => node.remove());
    document.body.append(node);
    toastTimer = setTimeout(() => node.remove(), 7000);
  }

  return { el, formatBytes, badgeText, displayName, avatar, toggle, row, card, errorMessage, select, timeAgo, visibleAccounts, svgIcon, toast };
})();
