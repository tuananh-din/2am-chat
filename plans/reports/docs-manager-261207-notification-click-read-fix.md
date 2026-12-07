# Docs v0.3.2: bấm thông báo hệ thống chỉ đánh dấu đã đọc cuộc trò chuyện

## Đã kiểm tra trong code
- `notification-dispatcher.js`: `title = preview ? clip(payload.title, 120) : ''`, `onClick(accountId, id, title)`.
- `main.js` (onClick): `cancelInboxReply()` → `showMainWindow()` → nếu không khoá: `actions.openNotification(accountId, notificationId, title)`.
- `account-feature-actions.js`: `openNotification` → `openFromInbox({accountId, title})` → `inbox.markRead({accountId, title})`, `activate(..., {markAccountRead: false})`, `scheduler.wake` → `views.dispatchNotificationClick`.
- `account-actions.js`: `activate(id, {markAccountRead = true})` vẫn đánh dấu cả tài khoản (thanh bên, khay, menu, Ctrl+Tab).
- `package.json` version 0.3.2. Tên file `2AM-Chat-Setup-0.3.2.exe` theo cấu hình NSIS.

## Thay đổi
- `README.md`: dòng Windows → v0.3.2 (link release v0.3.2). Dòng Mac giữ v0.2.0. Mục Thông báo: thêm "chỉ đánh dấu đã đọc cuộc trò chuyện của tin đó trong Hộp tin gộp".
- `docs/system-architecture.md`: tiêu đề v0.3.2; bước 5 luồng thông báo (onClick → openNotification, khoá thì không làm gì); mục Hộp tin gộp → Đã đọc (quy tắc bấm thông báo hệ thống và ngoại lệ cho việc mở tài khoản); bảng module thêm `openNotification`; mô tả test nhóm 5.
- `docs/project-changelog.md`: thêm mục 0.3.2 (Fixed + Notes NSIS 0.3.2, Mac .dmg vẫn 0.2.0).

## Chưa làm
- Không chạy `validate-docs` và không kiểm tra link bằng script: Bash tool hỏng trong phiên này. Đã kiểm tra thủ công: tên file, identifier, link release.
- Không chạy `npm run check` (test nhóm 5 nằm trong scripts/, ngoài phạm vi sửa; không xác minh lại số nhóm).
- `docs/codebase-summary.md`, `docs/code-standards.md`, `docs/development-roadmap.md` không được chạm (ngoài phạm vi được giao).

## Câu hỏi chưa giải quyết
- `title = ''` (nội dung bị ẩn): `markRead({accountId, title: ''})` chỉ đánh dấu nhóm tin ẩn của tài khoản đó, không phải toàn bộ tài khoản. Đúng với thiết kế gom nhóm hiện tại, nhưng docs chưa ghi chi tiết; cần xác nhận có muốn ghi rõ không.
- Trước 0.3.2, bấm thông báo đánh dấu cả tài khoản, nên người dùng cũ có thể kỳ vọng hành vi cũ. Changelog đã ghi rõ.
