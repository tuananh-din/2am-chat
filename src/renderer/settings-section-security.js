'use strict';
/**
 * Mục Cài đặt > Bảo mật & phím tắt: mật khẩu khoá app, tự khoá (khi mở app / rảnh N phút / khoá màn hình),
 * Touch ID, phím tắt toàn cục gọi 2AM Chat từ app khác.
 */
window.SettingsSections = window.SettingsSections || {};
(() => {
// Thông báo kết quả gần nhất ("Đã lưu mật khẩu"…): đặt mật khẩu xong state đổi → mục vẽ lại, vẫn phải hiện.
let lastMessage = null; // { text, ok }

function paintMessage(node) {
  node.textContent = lastMessage ? lastMessage.text : '';
  node.className = !lastMessage ? 'form-message' : lastMessage.ok ? 'form-message ok' : 'form-message error';
}

window.SettingsSections.security = {
  title: 'Bảo mật & phím tắt',
  keepWhileEditing: true,
  render(container, { state, api, entered }) {
    if (entered) lastMessage = null;
    const { el, card, row, toggle, select, errorMessage } = window.UI;
    const s = state.settings;
    const set = (patch) => api.invoke('settings:update', patch).then((warning) => { if (warning) window.alert(warning); });
    const hasPassword = state.lock.hasPassword;
    const message = el('div', { class: 'form-message', id: 'security-form-message' });
    paintMessage(message);
    const say = (text, ok) => {
      lastMessage = { text, ok: Boolean(ok) };
      paintMessage(document.getElementById('security-form-message') || message);
    };

    const current = el('input', { class: 'text-input compact', type: 'password', placeholder: 'Mật khẩu hiện tại', autocomplete: 'current-password' });
    const next = el('input', { class: 'text-input compact', type: 'password', placeholder: 'Mật khẩu mới (ít nhất 4 ký tự)', autocomplete: 'new-password' });
    const confirm = el('input', { class: 'text-input compact', type: 'password', placeholder: 'Nhập lại mật khẩu mới', autocomplete: 'new-password' });
    const savePassword = async () => {
      if (next.value !== confirm.value) return say('Hai lần nhập mật khẩu mới không khớp');
      try {
        await api.invoke('lock:set-password', { current: current.value, next: next.value });
        [current, next, confirm].forEach((input) => { input.value = ''; });
        return say('Đã lưu mật khẩu', true);
      } catch (err) {
        return say(errorMessage(err));
      }
    };
    const removePassword = async () => {
      try {
        await api.invoke('lock:remove-password', { current: current.value });
        current.value = '';
        say('Đã bỏ mật khẩu', true);
      } catch (err) {
        say(errorMessage(err));
      }
    };

    const passwordCard = card([
      el('div', { class: 'settings-row column' }, [
        el('div', { class: 'settings-row-title', text: hasPassword ? 'Đổi mật khẩu khoá app' : 'Đặt mật khẩu khoá app' }),
        hasPassword ? current : null,
        next,
        confirm,
        el('div', { class: 'settings-row-control' }, [
          el('button', { class: 'btn primary', text: hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu', onclick: savePassword }),
          hasPassword ? el('button', { class: 'btn danger', text: 'Bỏ mật khẩu', onclick: removePassword }) : null,
          hasPassword ? el('button', { class: 'btn', text: 'Khoá ngay', onclick: () => api.invoke('lock:now').catch((err) => say(errorMessage(err))) }) : null
        ]),
        message
      ])
    ]);

    const lockCard = card([
      row('Tự khoá', hasPassword ? 'Khoá khi mở app và theo các điều kiện dưới đây.' : 'Cần đặt mật khẩu trước.',
        toggle(s.lockEnabled && hasPassword, (on) => set({ lockEnabled: on }), 'Tự khoá')),
      row('Khoá khi máy rảnh', 'Không chạm chuột/bàn phím trong khoảng thời gian này.',
        select([[0, 'Không'], [1, '1 phút'], [5, '5 phút'], [15, '15 phút'], [30, '30 phút'], [60, '1 giờ']], s.lockAfterMinutes, (v) => set({ lockAfterMinutes: v }), 'Khoá khi rảnh')),
      row('Khoá khi khoá màn hình / ngủ máy', null, toggle(s.lockOnSleep, (on) => set({ lockOnSleep: on }), 'Khoá khi ngủ máy')),
      state.lock.touchId ? row('Mở khoá bằng Touch ID', null, toggle(s.lockTouchId, (on) => set({ lockTouchId: on }), 'Touch ID')) : null
    ]);

    const hotkeyLabel = (accelerator) => accelerator
      .replace('CommandOrControl', state.platform === 'darwin' ? '⌘' : 'Ctrl').replace('Alt', state.platform === 'darwin' ? '⌥' : 'Alt')
      .replace('Shift', state.platform === 'darwin' ? '⇧' : 'Shift').replace(/\+/g, state.platform === 'darwin' ? '' : '+');
    const hotkeyCard = card([
      row('Phím tắt gọi 2AM Chat', 'Bấm ở bất kỳ app nào để mở/ẩn 2AM Chat.',
        select([['', 'Tắt'], ...state.hotkeyPresets.map((key) => [key, hotkeyLabel(key)])], s.globalHotkey, (v) => set({ globalHotkey: v }), 'Phím tắt toàn cục'))
    ]);

    container.replaceChildren(
      el('h1', { text: 'Bảo mật & phím tắt' }),
      passwordCard,
      lockCard,
      el('p', { class: 'muted-text', text: 'Khoá app che giao diện và ẩn nội dung thông báo; dữ liệu trên đĩa không được mã hoá thêm. Hãy đặt mật khẩu đăng nhập cho máy tính.' }),
      el('h2', { text: 'Phím tắt toàn cục' }),
      hotkeyCard
    );
  }
};
})();
