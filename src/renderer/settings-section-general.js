'use strict';
/** Các mục Cài đặt đơn giản: Chung, Thông báo, Phím tắt, Giới thiệu. */
window.SettingsSections = window.SettingsSections || {};
(() => {
  const { el, row, card, toggle, avatar } = window.UI;
  const sections = window.SettingsSections;
  const update = (api, patch) => api.invoke('settings:update', patch);

  sections.general = {
    title: 'Chung',
    render(container, { state, api }) {
      const isMac = state.platform === 'darwin';
      container.replaceChildren(
        el('h1', { text: 'Chung' }),
        card([
          row('Khởi động cùng hệ thống', 'Tự mở 2AM Chat khi đăng nhập máy (chỉ áp dụng cho bản đã đóng gói).',
            toggle(state.settings.launchAtLogin, (on) => update(api, { launchAtLogin: on }), 'Khởi động cùng hệ thống')),
          isMac
            ? row('Số tin chưa đọc trên thanh menu', 'Hiện icon 2AM Chat kèm số tin chưa đọc ở thanh menu phía trên màn hình.',
              toggle(state.settings.menuBarBadge, (on) => update(api, { menuBarBadge: on }), 'Thanh menu'))
            : row('Đóng cửa sổ = chạy dưới khay', 'Bấm X chỉ ẩn cửa sổ, app vẫn nhận tin. Thoát hẳn bằng chuột phải vào icon dưới khay.',
              toggle(state.settings.closeToTray, (on) => update(api, { closeToTray: on }), 'Chạy dưới khay')),
          row('Nơi lưu dữ liệu', state.dataLocation,
            el('button', { class: 'btn', text: 'Mở thư mục', onclick: () => api.invoke('storage:open-folder') }))
        ])
      );
    }
  };

  sections.notifications = {
    title: 'Thông báo',
    render(container, { state, api }) {
      const perAccount = state.accounts.map((account) => row(
        account.name,
        account.serviceName,
        [
          el('span', { class: 'hint', text: 'Ẩn nội dung' }),
          toggle(account.hidePreview, (on) => api.invoke('account:update', account.id, { hidePreview: on }), `Ẩn nội dung ${account.name}`),
          el('span', { class: 'hint', text: 'Thông báo' }),
          toggle(!account.muted, (on) => api.invoke('account:set-muted', account.id, !on), `Thông báo ${account.name}`)
        ],
        avatar(account, 28)
      ));
      container.replaceChildren(
        el('h1', { text: 'Thông báo' }),
        card([
          row('Không làm phiền', 'Tạm tắt toàn bộ thông báo. Số tin chưa đọc vẫn được cập nhật.',
            toggle(state.settings.dnd, (on) => update(api, { dnd: on }), 'Không làm phiền')),
          row('Hiện nội dung tin nhắn', 'Tắt để thông báo chỉ ghi "Bạn có tin nhắn mới", không lộ người gửi và nội dung.',
            toggle(state.settings.notificationPreview, (on) => update(api, { notificationPreview: on }), 'Hiện nội dung')),
          row('Âm thanh', 'Phát âm thanh khi có thông báo.',
            toggle(state.settings.notificationSound, (on) => update(api, { notificationSound: on }), 'Âm thanh'))
        ]),
        el('h2', { text: 'Hộp tin gộp' }),
        card([
          row('Lưu tin vào Hộp tin gộp', 'Giữ 500 tin gần nhất (tối đa 30 ngày) trên máy này để xem theo cuộc trò chuyện, tìm kiếm và trả lời nhanh.',
            toggle(state.settings.saveInbox, (on) => update(api, { saveInbox: on }), 'Lưu Hộp tin gộp')),
          row('Xoá Hộp tin gộp', 'Xoá toàn bộ tin đã lưu trên máy (tin trong các app không bị ảnh hưởng).',
            el('button', { class: 'btn danger', text: 'Xoá', onclick: () => { if (window.confirm('Xoá toàn bộ tin trong Hộp tin gộp?')) api.invoke('inbox:clear'); } }))
        ]),
        el('h2', { text: 'Theo tài khoản' }),
        perAccount.length ? card(perAccount) : el('p', { class: 'muted-text', text: 'Chưa có tài khoản nào.' })
      );
    }
  };

  sections.shortcuts = {
    title: 'Phím tắt',
    render(container, { state }) {
      const mod = state.platform === 'darwin' ? '⌘' : 'Ctrl+';
      const shift = state.platform === 'darwin' ? '⇧' : 'Shift+';
      const items = [
        [`${mod}K`, 'Tìm tài khoản, người gửi, lệnh'],
        [`${mod}1 … ${mod}9`, 'Chuyển tới tài khoản 1–9 (trong workspace đang mở)'],
        ['Ctrl+Tab / Ctrl+Shift+Tab', 'Tài khoản tiếp theo / trước'],
        [`${mod}${shift}U`, 'Hộp tin gộp (tin mọi tài khoản, trả lời nhanh)'],
        [`${mod}J`, 'Mẫu tin nhắn nhanh'],
        [`${mod}${shift}L`, 'Khoá 2AM Chat'],
        [`${mod}N`, 'Thêm tài khoản'],
        [`${mod}R`, 'Tải lại trang đang xem'],
        [`${mod}[ / ${mod}]`, 'Quay lại / Tiến tới'],
        [`${mod}= / ${mod}- / ${mod}0`, 'Phóng to / Thu nhỏ / Kích thước thật'],
        [`${mod},`, 'Mở Cài đặt']
      ];
      container.replaceChildren(
        el('h1', { text: 'Phím tắt' }),
        card(items.map(([keys, description]) => row(description, null, el('kbd', { text: keys })))),
        el('p', { class: 'muted-text', text: 'Phím tắt gọi 2AM Chat từ app khác: Cài đặt > Bảo mật & phím tắt.' })
      );
    }
  };

  sections.about = {
    title: 'Giới thiệu',
    render(container, { state }) {
      container.replaceChildren(
        el('h1', { text: 'Giới thiệu' }),
        card([
          row('2AM Chat', `Phiên bản ${state.appVersion} · Electron ${state.electronVersion}`),
          row('Cách hoạt động', 'Mỗi tài khoản chạy bản web chính thức của dịch vụ trong một phiên tách biệt. Tin nhắn đồng bộ như khi dùng trên trình duyệt.'),
          row('Quyền riêng tư', 'Tin nhắn, phiên đăng nhập, hộp thông báo chỉ nằm trên máy này. 2AM Chat không có máy chủ và không gửi tin nhắn hay thông tin tài khoản đi đâu.'),
          row('Không tự động gửi tin', '2AM Chat không có tính năng tự trả lời hay gửi hàng loạt — tránh vi phạm điều khoản và bị khoá nick.')
        ])
      );
    }
  };
})();
