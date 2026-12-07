# Bấm thông báo hệ thống chỉ đánh dấu đã đọc đúng cuộc trò chuyện (v0.3.2)

Status: completed · 2026-12-07 · Priority: medium · Yêu cầu: "Sửa luôn" (trả lời câu hỏi: bấm thông báo Windows có nên chỉ đánh dấu
đã đọc đúng cuộc trò chuyện đó, như khi mở từ Hộp tin gộp?)

## Vấn đề
- `main.js` onClick của `NotificationDispatcher` gọi `actions.activate(accountId)` → `inbox.markRead({ accountId })`:
  bấm 1 thông báo xoá số chưa đọc của MỌI cuộc trò chuyện cùng tài khoản trong Hộp tin gộp (khách khác bị mất dấu).
- Mở / trả lời từ Hộp tin gộp (v0.3.1) đã chỉ đánh dấu `{ accountId, title }` → hai đường lệch nhau.

## Cách làm
1. `notification-dispatcher.js`: tiêu đề cuộc trò chuyện tính một lần (`preview ? clip(title,120) : ''`, đúng như mục lưu
   vào Hộp tin gộp) → dùng cho `inbox.add` và truyền cho `onClick(accountId, id, title)`.
2. `account-feature-actions.js`: `openNotification(accountId, notificationId, title)` = `openFromInbox({accountId, title})`
   (markRead đúng cuộc trò chuyện, mở tài khoản không đánh dấu cả tài khoản, đánh thức) + `dispatchNotificationClick`.
3. `main.js` onClick: giữ `cancelInboxReply` + `showMainWindow` + chặn khi khoá, phần mở chuyển sang `openNotification`.
4. Test: nhóm 5 trong `scripts/test-inbox-page-view-gating.js`; e2e trong app thật (bấm thông báo giả lập).
5. Docs (README tải về, system-architecture, changelog 0.3.2), nâng 0.3.2, build, push main, release v0.3.2.

Không đổi: bấm tài khoản ở thanh bên / khay = mở tài khoản = đã xem mọi thông báo của nó.

## Todo
- [x] Sửa dispatcher + feature action + main.js
- [x] Test node + e2e bấm thông báo
- [x] Review 9.6/10, 0 critical (plans/reports/code-reviewer-261207-notification-click-read-fix.md); 3 điểm Low đã sửa
- [x] Docs, 0.3.2, build + release

## Kết quả
- Syntax sạch; 9 script node pass (`test-inbox-page-view-gating` 5 nhóm, `test-notification-click-conversation` 6 nhóm, `test-unified-inbox` thêm ca tiêu đề rỗng); e2e bấm thông báo thật 8/8 (chỉ cuộc đó đọc, cuộc khác cùng tài khoản còn 2 chưa đọc, tài khoản khác không đổi); e2e inbox cũ 18/18.
- Docs: README (dòng tải 0.3.2), system-architecture, changelog 0.3.2 (plans/reports/docs-manager-261207-notification-click-read-fix.md). Build 0.3.2 xong.
- Review 9.6/10, 0 critical; Low đã sửa: test dispatcher→onClick (electron giả), test tiêu đề rỗng, số nhóm test trong docs. Push main + release v0.3.2.

## Rủi ro
- Nội dung ẩn (title '') → chỉ nhóm "tin ẩn nội dung" của tài khoản đó được đánh dấu — đúng khoá gom của giao diện.
- Lưu tin tắt → không có mục nào để đánh dấu; vẫn mở tài khoản + cuộc trò chuyện như cũ.
