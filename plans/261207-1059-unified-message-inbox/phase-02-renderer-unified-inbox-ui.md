# Phase 02 — Giao diện Hộp tin gộp

**Ưu tiên:** cao · **Trạng thái:** completed (2026-12-07) · **Phụ thuộc:** phase 01 (IPC)

## Context
- `src/renderer/notification-inbox-panel.js` (danh sách phẳng), `quick-replies-picker.js`, `command-palette.js`,
  `overlay-dialog.js`, `ui-shared.js`, `text-search-normalize.js` (mẫu module dùng cả renderer lẫn node).
- Web view của tài khoản đè lên giao diện, chỉ thanh tiêu đề 48px luôn nhìn thấy → toast đặt trong dải đó.

## Yêu cầu
1. Module thuần `src/renderer/inbox-conversation-grouping.js` (window.InboxConversations / module.exports):
   `groupConversations(entries)` → `[{ key, accountId, title, messages (cũ→mới), latest, icon, unread }]` mới nhất trước;
   `filterConversations(list, { query, accountId, accountName })` — tìm không dấu trên tên, nội dung, tên tài khoản.
2. Viết lại `notification-inbox-panel.js` (giữ API `InboxPanel.open`): hộp thoại rộng 2 cột.
   Trái: ô tìm + lọc tài khoản + danh sách cuộc trò chuyện (ảnh, tên, giờ, tin cuối, tài khoản, số chưa đọc).
   Phải: `src/renderer/inbox-thread-view.js` — đầu (tên, tài khoản, nút "Mở cuộc trò chuyện"), bong bóng tin cũ→mới
   kèm giờ, ô trả lời (textarea ≤2000, Ctrl/⌘+Enter hoặc nút "Chèn vào ô chat", gợi ý "bạn tự kiểm tra và bấm gửi").
   Chọn cuộc trò chuyện chưa đọc → `inbox:mark-conversation-read`. `inbox:changed` → tải lại, giữ lựa chọn + nháp.
   Esc trong ô trả lời đang có chữ → chỉ bỏ focus (không đóng mất nháp).
3. Trả lời: đóng bảng (web view phải hiện) → `inbox:reply` → `UI.toast` báo "Đã chèn…" hoặc "Đã chép… dán (Ctrl+V)".
4. Đổi nhãn "Hộp thông báo" → "Hộp tin gộp": tiêu đề bảng, menu, tooltip thanh bên, ⌘K (+ từ khoá), Cài đặt, phím tắt.
5. CSS: chuyển phần hộp thông báo từ `main-window-panels.css` sang `unified-inbox-panel.css` (+ `<link>`); toast.

## Todo
- [x] inbox-conversation-grouping.js + nạp trong index.html
- [x] inbox-thread-view.js
- [x] viết lại notification-inbox-panel.js
- [x] UI.toast + CSS
- [x] unified-inbox-panel.css, gỡ CSS cũ
- [x] đổi nhãn (app-menu, index.html, command-palette, settings-section-general)

## Thành công khi
- Smoke chụp được bảng với dữ liệu mẫu: danh sách cuộc trò chuyện, luồng tin, ô trả lời; không lỗi console.
- Mọi file code < 200 dòng; DOM chỉ dựng bằng `UI.el`/textContent (không innerHTML).

## Rủi ro
- Cửa sổ hẹp → cột trái co lại (media query).
- Nhiều tin (500) → render lại toàn bộ danh sách mỗi lần tìm: chấp nhận được (giới hạn hiển thị 200 cuộc).
