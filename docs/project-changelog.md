# Nhật ký thay đổi

## 0.3.0 — 2026-12-07

### Added
- **Hộp tin gộp**: tin thông báo của mọi tài khoản, gom theo cuộc trò chuyện (tài khoản + người gửi/nhóm), có số chưa đọc,
  xem luồng tin dạng bong bóng kèm giờ. Mở bằng ⌘⇧U / Ctrl+Shift+U, nút ở thanh bên, menu ứng dụng hoặc ⌘K.
- Tìm không dấu và lọc theo tài khoản trong Hộp tin gộp.
- **Trả lời từ Hộp tin gộp**: app mở đúng cuộc trò chuyện và chèn chữ vào ô chat. Không tự gửi; người dùng tự kiểm tra và bấm gửi.
  Chèn bằng nút "Chèn vào ô chat" hoặc Ctrl/⌘+Enter.
- Khi không chèn được (trang vừa tải lại, thông báo đã hết hạn, không thấy ô chat): chép nội dung vào clipboard và báo bằng toast.
- Chèn an toàn: dừng ngay (không focus trang bị ẩn) nếu giữa chừng bạn mở bảng khác, đổi tài khoản, khoá app hoặc chuyển app;
  trang không xử lý click của thông báo thì không đoán, chép clipboard; trang tự đóng thông báo vẫn mở lại được tin cũ.
- Đánh dấu đã đọc theo cuộc trò chuyện.
- IPC `inbox:reply`, `inbox:mark-conversation-read`; `window.__mcNotificationClick(id)` trong trang dịch vụ.
- Kiểm thử: `scripts/test-unified-inbox.js` (trong `npm run check`) và `npm run test:electron` (chèn trả lời trong cửa sổ Electron thật).

### Changed
- Đổi tên "Hộp thông báo chung" thành "Hộp tin gộp" trong giao diện, menu, bảng lệnh ⌘K và Cài đặt.
- Không đổi định dạng `notification-inbox.json` và tên kênh IPC cũ.

### Notes
- Bản Windows 0.3.0 là bộ cài NSIS x64. **Bản Mac .dmg chưa build lại cho 0.3.0** (cần máy Mac); hai file .dmg vẫn là 0.2.0.
- Giới hạn: Hộp tin gộp chỉ có tin bắn ra khi app đang chạy, nội dung là phần xem trước thông báo, không đồng bộ lịch sử.
  Việc mở đúng cuộc trò chuyện tuỳ từng web app. Chi tiết xem README, mục "Giới hạn hiện tại".
- Chưa kiểm thử với tài khoản Zalo, Messenger, Telegram thật.

## 0.2.0 — 2026-12-07
Ứng dụng desktop gom nhiều tài khoản chat vào một cửa sổ; bản GitHub Release đầu tiên.
