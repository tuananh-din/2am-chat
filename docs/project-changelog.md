# Nhật ký thay đổi

## 0.3.3 — 2026-12-07

### Changed
- **Hộp tin gộp chia đôi màn hình**: chọn một cuộc trò chuyện → trang chat thật của tài khoản mở ở bên phải danh sách,
  đúng cuộc trò chuyện đó. Đọc toàn bộ đoạn chat (cả tin mình gửi, lịch sử, ảnh) và gửi tin trực tiếp trong trang.
  Nút "Mở toàn màn hình" ở dải tiêu đề để rời Hộp tin gộp. Tài khoản đã xoá: chỉ xem tin đã lưu.
- Tải lại / zoom / điều hướng / DevTools và mẫu tin (⌘J, ⌘K) khi ở Hộp tin gộp tác động lên trang ở khung phải.
- Tài khoản đang mở ở khung phải luôn thức (ngủ đông không tắt nó, "Ngủ ngay" bị bỏ qua).
- Trang không tự mở được cuộc trò chuyện (vừa tải lại / vừa thức nên mất thông báo) → dải tiêu đề cảnh báo
  "chọn đúng người trong trang trước khi gửi". Proxy lỗi → hiện lỗi ở dải tiêu đề.
- Tin mới tới cuộc trò chuyện đang mở ở khung phải được tính đã đọc khi bạn đang nhìn nó (cửa sổ đang focus).
- ⌘⇧U / Ctrl+Shift+U khi đang gõ trong trang ở khung phải: con trỏ về ô tìm của Hộp tin gộp.

### Removed
- Ô "Chèn vào ô chat" của Hộp tin gộp và đường chèn trả lời (`inbox:reply`, `inbox-reply-inserter.js`,
  `npm run test:electron`) — thay bằng gõ trực tiếp trong trang ở khung phải.
- IPC mới: `inbox:view` (trả `{opened}`), `inbox:close-pane`, `inbox:mark-pane-seen`.

## 0.3.2 — 2026-12-07

### Fixed
- Bấm thông báo hệ thống chỉ đánh dấu đã đọc đúng cuộc trò chuyện của tin đó trong Hộp tin gộp. Trước đây đánh dấu đã đọc
  cả tài khoản. Mở tài khoản theo cách khác (thanh bên, khay, menu, Ctrl+Tab) vẫn đánh dấu đã đọc toàn bộ thông báo của tài khoản đó.

### Notes
- Bản Windows 0.3.2 là bộ cài NSIS x64 (`2AM-Chat-Setup-0.3.2.exe`). **Bản Mac .dmg chưa build cho 0.3.x** (cần máy Mac); hai file .dmg vẫn là 0.2.0.

## 0.3.1 — 2026-12-07

### Added
- **Hộp tin gộp toàn màn hình**: trang lấp đầy vùng nội dung, mở từ mục ghim đầu thanh bên (có số chưa đọc), ⌘⇧U / Ctrl+Shift+U,
  menu ứng dụng hoặc ⌘K. Bấm lại ⌘⇧U khi đang ở trang thì đưa con trỏ vào ô tìm.
- Thanh tiêu đề của trang: số chưa đọc, nút "Đánh dấu đã đọc" và "Xoá hết" (hỏi xác nhận).
- Cờ `inboxOpen` được lưu: mở lại app vẫn ở Hộp tin gộp nếu lần trước đang ở đó (cần có ít nhất một tài khoản).
- Mẫu tin nhắn nhanh (⌘J, và mẫu trong ⌘K) khi đang ở Hộp tin gộp: chèn vào ô trả lời của cuộc trò chuyện đang chọn.
- IPC `inbox:show`; module `inbox-conversation-row.js` (một dòng cuộc trò chuyện).
- Kiểm thử (trong `npm run check`): `scripts/test-inbox-page-view-gating.js` (web view ẩn, bàn phím, lệnh menu, mở từ trang)
  và `scripts/test-app-store-inbox-open-flag.js` (cờ `inboxOpen`).
- Đóng hộp thoại (⌘K, ⌘J…) trên Hộp tin gộp thì con trỏ trở lại chỗ cũ (ô trả lời / ô tìm). Trang trống khi đang tắt
  "Lưu tin vào Hộp tin gộp" thì nhắc bật lại trong Cài đặt › Chung.

### Changed
- Hộp tin gộp không còn là hộp thoại nhỏ mở từ nút dưới đáy thanh bên (`#inbox-btn` đã bỏ).
- Khi đang ở Hộp tin gộp, mọi web view tài khoản bị ẩn và bàn phím về giao diện app. Bấm tài khoản (kể cả tài khoản đang mở),
  Ctrl+Tab / Ctrl+Shift+Tab, "Mở cuộc trò chuyện", trả lời hoặc thêm tài khoản thì rời trang.
- Trang giữ cuộc trò chuyện đang chọn và nháp trả lời khi chuyển tài khoản. Khoá app thì gỡ nội dung trang khỏi DOM.
- Trả lời từ trang không đóng gì: app rời trang, mở tài khoản, chèn chữ vào ô chat (không tự gửi). Không chèn được thì chép
  clipboard và trả chữ về ô trả lời của trang.
- Lệnh menu tải lại, zoom, DevTools trang và điều hướng không còn tác động tới trang tài khoản đang bị ẩn khi đang ở Hộp tin gộp.
  Chèn mẫu tin vào web view đang ẩn bị từ chối.
- `notification-inbox-panel.js` thành controller trang toàn màn hình; dòng cuộc trò chuyện tách sang `inbox-conversation-row.js`.

### Fixed
- Mở cuộc trò chuyện hoặc trả lời từ Hộp tin gộp chỉ đánh dấu đã đọc đúng cuộc trò chuyện đó, không đánh dấu đã đọc cả tài khoản
  (các cuộc trò chuyện khác của tài khoản vẫn giữ số chưa đọc).

### Notes
- Bản Windows 0.3.1 là bộ cài NSIS x64 (`2AM-Chat-Setup-0.3.1.exe`). **Bản Mac .dmg chưa build cho 0.3.x** (cần máy Mac); hai file .dmg vẫn là 0.2.0.
- Giới hạn Hộp tin gộp như 0.3.0 (chỉ tin khi app đang chạy, không đồng bộ lịch sử). Xem README, mục "Giới hạn hiện tại".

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
