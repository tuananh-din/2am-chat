# Docs report: Hộp tin gộp ghim + trang toàn màn hình (v0.3.1)

Date: 2026-12-07. Scope: README.md, docs/system-architecture.md, docs/project-changelog.md only.

## Changes per file

### README.md
- Bảng tải về: dòng Windows → v0.3.1, link `2AM-Chat-Setup-0.3.1.exe` (release v0.3.1). Dòng Mac giữ v0.2.0.
- Ghi chú dưới bảng: "Bản Mac cho 0.3.x sẽ có sau"; hai `.dmg` vẫn v0.2.0.
- Tính năng Hộp tin gộp: mục ghim đầu thanh bên có badge, trang toàn màn hình, nút "Đánh dấu đã đọc" / "Xoá hết", bấm tài khoản khác giữ cuộc trò chuyện + nháp. Bỏ "nút ở thanh bên".
- Phím tắt: "⌘⇧U Hộp tin gộp (bấm lại: ô tìm)".
- Mục Chạy: liệt kê thêm trang Hộp tin gộp trong `npm run check`. Danh sách test không có tên file nên không thêm tên script.
- Cây cấu trúc: thêm `inbox-conversation-row.js`; ghi chú `notification-inbox-panel.js` là trang Hộp tin gộp. Xoá một dòng trống thừa nằm trong khối mã.

### docs/system-architecture.md
- Tiêu đề v0.3.1. Sơ đồ tiến trình: trang Hộp tin gộp, không view nào hiện khi đang xem.
- Rule `visibleId()` (null khi `store.inboxOpen`) và `focusActive()` không có view hiện.
- Store v2: thêm `inboxOpen` (điều kiện có tài khoản, tự tắt khi `setActive` / `addAccount` / xoá tài khoản cuối, render-process-gone).
- Hộp tin gộp: trang `#inbox-page`, `window.InboxPanel`, `#inbox-nav`, bỏ `#inbox-btn`, topbar; đã đọc theo cuộc trò chuyện (`openFromInbox`); giữ trạng thái khi chuyển tài khoản.
- Bảng mới "Bàn phím và focus" (⌘⇧U, rời trang, Ctrl+Tab, menu qua `shownAccountId()`, ⌘J/⌘K, quick-reply:insert).
- Luồng trả lời: trang không đóng; `openFromInbox`; `isStillTarget` không còn "không bảng phủ" mà "không đang ở trang"; `restoreDraft` khi không chèn được.
- Bảng module: `notification-inbox-panel.js` là controller trang; thêm `inbox-conversation-row.js`; `account-feature-actions.js` thêm `openFromInbox`, `insertQuickReply`.
- Kênh IPC: thêm `inbox:show` (invoke, whitelist `ui-preload.js`).
- Test: thêm `test-inbox-page-view-gating` và `test-app-store` nhóm 7–8.

### docs/project-changelog.md
- Mục 0.3.1 — 2026-12-07 ở đầu file, theo layout 0.3.0 (Added / Changed / Fixed / Notes).
- Added: trang toàn màn hình, topbar, `inboxOpen` lưu, ⌘J/⌘K chèn vào ô trả lời, `inbox:show`, module row, test mới.
- Changed: bỏ nút dưới đáy, ẩn view khi đang xem, rời trang, trả lời không đóng gì, guard menu / quick-reply, tách module.
- Fixed: mở / trả lời chỉ đánh dấu đã đọc cuộc trò chuyện (0.3.0 đánh dấu cả tài khoản).
- Notes: Windows NSIS 0.3.1; Mac .dmg vẫn 0.2.0.
- Mục 0.3.0 giữ nguyên (lịch sử).

## Verification
- Mọi đường dẫn file được nhắc đều tồn tại (kiểm bằng `test -e`).
- Tên hàm / cờ / kênh đối chiếu với diff `git diff HEAD` và file mới: `inboxOpen`, `setInboxOpen`, `visibleId`, `focusActive`, `shownAccountId`, `showInbox`, `activateOffset`, `openFromInbox`, `markAccountRead`, `restoreDraft`, `window.InboxPanel` (update, isOpen, focusSearch, insertText), `inbox:show`, `#inbox-nav`, `#inbox-page`, `#inbox-mark-read-btn`, `#inbox-clear-btn`.
- Số phiên bản: `package.json` = 0.3.1; README, architecture, changelog đồng nhất.
- `validate-docs.cjs docs/`: 11 tham chiếu OK. Cảnh báo còn lại là false positive: `focusActive()` là method có thật trong `account-views-manager.js`; `MULTICHAT_USER_DATA`, `POPUP_OPTIONS`, `SERVICES` có trong code, không có trong `.env.example` (không có file này trong các chủ đề ghi).
- Không chạy `npm run check` (không thuộc nhiệm vụ docs).

## Unresolved questions
1. URL file `2AM-Chat-Setup-0.3.1.exe` và release tag v0.3.1 chưa kiểm tra tồn tại trên GitHub. Cần xác nhận sau khi release.
2. Tiêu đề README "Tính năng (v0.3)" giữ nguyên. Có đổi thành v0.3.1 không?
3. `inbox:show` có bị chặn khi app khoá không? Tài liệu không nêu vì chưa xác minh trong code.
4. Changelog 0.3.0 vẫn có "nút ở thanh bên" (lịch sử). Giữ nguyên, đúng với nguyên tắc không sửa lịch sử.
5. Mục "Giới hạn hiện tại" trong README không thêm mục mới cho trang toàn màn hình; có cần ghi giới hạn nào không?
