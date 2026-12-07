# Phase 01 — Đường trả lời ở tiến trình chính

**Ưu tiên:** cao · **Trạng thái:** completed (2026-12-07)

## Context
- `src/preload/service-preload.js` — shim Notification, `__mcNotificationClick(id)` (hiện không trả gì).
- `src/main/account-feature-actions.js` — `insertQuickReply` (setOverlay(false) → focus → insertText), `openInboxEntry`.
- `src/main/account-views-page-actions.js` — `dispatchNotificationClick`.
- Electron: `executeJavaScript` chờ main frame tải xong → phải bỏ qua trang đang tải (tránh treo IPC).

## Yêu cầu
- `__mcNotificationClick(id)` trả `true` khi còn thông báo trong registry và đã gọi click, ngược lại `false`.
- Module mới `src/main/inbox-reply-inserter.js` (không phụ thuộc Electron, test được bằng webContents giả):
  `insertReplyIntoConversation(wc, notificationId, text, { wait, timeoutMs, pollMs, settleMs })`
  → `'inserted' | 'not-opened' | 'no-composer'`.
  1. wc hỏng / chưa có URL / main frame đang tải / thiếu id → `not-opened`.
  2. Script 1: blur `document.activeElement`, gọi `__mcNotificationClick` (chỉ `=== true` mới tính).
  3. Poll script 2 (ô soạn đang focus: `isContentEditable` hoặc `TEXTAREA`, không disabled/readOnly).
  4. Thấy ô soạn → chờ settle → kiểm lại → `wc.focus()` → `await wc.insertText(text)` → `inserted`.
  5. Hết giờ → `no-composer`. Lỗi executeJavaScript = false. Id nhúng bằng `JSON.stringify`.
- `actions.replyFromInbox(entryId, text)`: kiểm tra mục/tài khoản/nội dung (trim, ≤ `LIMITS.replyText`), tiêu đề rỗng →
  lỗi; `showMainWindow` → `views.setOverlay(false)` → `baseActions.activate` → `scheduler.wake` → inserter;
  không chèn được → `clipboard.writeText(text)`; trả `{ status: 'inserted' | 'copied', reason }`.
- `NotificationInboxStore.markRead({ accountId, title })`: đánh dấu đọc một cuộc trò chuyện (title chỉ dùng kèm accountId).
- IPC mới: `inbox:reply(entryId, text)`, `inbox:mark-conversation-read(accountId, title)` (accountId sai → bỏ qua);
  thêm vào allowlist `ui-preload.js`. Khoá app vẫn chặn qua `handle()` sẵn có.

## Todo
- [x] service-preload: `__mcNotificationClick` trả boolean
- [x] inbox-reply-inserter.js
- [x] replyFromInbox trong account-feature-actions.js
- [x] markRead theo cuộc trò chuyện trong notification-inbox-store.js
- [x] IPC `inbox:reply`, `inbox:mark-conversation-read` + allowlist

## Thành công khi
- Test node với webContents giả: đủ 3 kết quả, `insertText` chỉ chạy khi có ô soạn đang focus, trang đang tải không treo.
- Không kênh IPC mới nào chạy được khi app khoá hoặc từ người gửi không tin cậy.

## Rủi ro
- Trang không mở đúng cuộc trò chuyện nhưng vẫn focus ô soạn cũ → chèn nhầm. Giảm: blur trước khi click
  (trang không điều hướng thì không có ô nào được focus → rơi về clipboard); người dùng luôn tự kiểm tra trước khi gửi.
- Clipboard bị ghi đè khi rơi về chép → báo rõ trong toast.

## Bảo mật
- Trang dịch vụ vẫn sandbox; giá trị trả từ trang chỉ quyết định có chèn chữ người dùng gõ vào chính trang đó.
