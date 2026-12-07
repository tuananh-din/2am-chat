# Hộp tin gộp toàn màn hình, ghim đầu thanh bên (v0.3.1)

Status: completed · 2026-12-07 · Priority: high · Yêu cầu: "Sao không làm màn hình lớn thành cái đầu tiên gim lên luôn"

## Vấn đề
v0.3.0 mở Hộp tin gộp bằng hộp thoại nhỏ (nút nhỏ dưới đáy thanh bên). Người dùng muốn nó là một màn hình lớn,
mục đầu tiên ghim trên cùng thanh bên — như một "tài khoản" đặc biệt gom tin của mọi tài khoản.

## Thiết kế
- **Cờ `inboxOpen` trong AppStore** (lưu xuống đĩa → mở lại app vẫn ở Hộp tin gộp nếu lần trước đóng ở đó).
  - `setInboxOpen(open)`; `setActive(id)` và thêm tài khoản mới tự tắt cờ (chọn tài khoản nào = rời Hộp tin gộp).
  - `actions.activate(id)` với tài khoản đang mở + cờ bật → vẫn gọi `setActive` để tắt cờ.
  - Mọi đường mở tài khoản (bấm thanh bên, ⌘1..9, Ctrl+Tab, thông báo hệ thống, "Mở cuộc trò chuyện", trả lời nhanh) đi qua `activate` → tự rời trang.
- **AccountViewsManager.visibleId()** trả null khi `store.inboxOpen` → web view ẩn; bộ chèn trả lời (`isStillTarget`) tự dừng nếu người dùng quay lại Hộp tin gộp.
  `focusActive()` không có view nào hiện → đưa bàn phím về giao diện app (cửa sổ đang focus).
- **IPC mới `inbox:show`** (invoke, bị chặn khi khoá). State gửi xuống thêm `inboxOpen`.
- **Giao diện**
  - Mục ghim `#inbox-nav` đầu thanh bên (icon + badge chưa đọc + nhãn), gạch ngăn; bỏ nút nhỏ ở đáy.
  - `#inbox-page` trong `#content`: 2 cột full chiều cao (danh sách | luồng tin + ô trả lời). Dựng 1 lần, giữ lựa chọn + nháp khi chuyển qua lại; khoá app thì gỡ hẳn nội dung.
  - Thanh tiêu đề ở chế độ Hộp tin gộp: tên + nút "Đánh dấu đã đọc", "Xoá hết", ô tìm ⌘K; ẩn nút điều hướng/mẫu tin của tài khoản.
  - ⌘⇧U / menu / bảng lệnh → mở trang (đang mở thì focus ô tìm).
  - Mẫu tin (⌘J) khi đang ở Hộp tin gộp → chèn vào ô trả lời của trang; main chặn chèn vào web view đang ẩn.
  - Đang xem cuộc trò chuyện mà có tin mới (cửa sổ đang focus) → tự đánh dấu đã đọc.

## Files
- Sửa: src/main/{app-store,app-state-snapshot,account-actions,account-views-manager,account-feature-actions,ipc-handlers-features}.js,
  src/preload/ui-preload.js, src/renderer/{index.html,main-window.css,unified-inbox-panel.css,sidebar-and-topbar.js,
  main-window-app.js,notification-inbox-panel.js,inbox-thread-view.js,quick-replies-picker.js}, scripts/{test-app-store,smoke-capture}.js
- Mới: scripts/test-inbox-page-view-gating.js, scripts/test-app-store-inbox-open-flag.js
- Docs (đã cập nhật qua docs-manager): README, docs/system-architecture.md, docs/project-changelog.md, package.json 0.3.1

## Todo
- [x] Store + views + IPC (main)
- [x] Trang + mục ghim + thanh tiêu đề (renderer)
- [x] Test store, smoke, e2e trong app thật
- [x] Review, docs, bump 0.3.1, build + release

## Kết quả
- Syntax: `node --check` toàn bộ src/**/*.js, 0 lỗi. Node: 8 script pass (gồm 2 script mới). Electron reply test: pass.
- Smoke: 16 ảnh, chỉ lỗi cũ có sẵn `[shot-failed] 2` (Shop view, có trên HEAD).
- E2E app thật: 18/18. E2E ⌘K/⌘J (script tạm): 11/11 và 8/8.
- Review: 8/10 (2 Major, đã sửa hết) → re-review 9.5/10, 0 Critical.
- Báo cáo: plans/reports/tester-261207-inbox-pinned-page.md, plans/reports/tester-261207-inbox-pinned-page-rerun.md,
  plans/reports/docs-manager-261207-inbox-pinned-page.md, plans/reports/code-reviewer-261207-inbox-pinned-page.md,
  plans/reports/code-reviewer-261207-inbox-pinned-page-rereview.md

## Thay đổi so với kế hoạch
- Thêm sau re-review (không đổi thiết kế/IPC): L1 gửi inbox:show trước khi đóng dialog (không chớp tài khoản); L2 đóng dialog trả focus về chỗ cũ; L3 không khôi phục nháp sau insert-uncertain; L5 bảng lệnh ẩn "Tải lại trang đang xem" ở Hộp tin gộp; L6 test inboxOpen tách file riêng; L7 trang trống nói rõ khi tắt "Lưu tin vào Hộp tin gộp"; sửa chữ cảnh báo picker.
- Mac: giữ v0.2.0 .dmg, không đổi.

## Rủi ro
- Chèn chữ vào web view đang ẩn → đã chặn ở main, có test. Đóng.
- Trạng thái lệch main/renderer → renderer chỉ vẽ theo `state.inboxOpen`. Đóng.
- Mới: race mark-read ~30 ms sau khi mở trang (L4). Rủi ro thấp, để follow-up.

## Việc sau
Owner: chưa gán. Không chặn release.
- [ ] L4: mark-read race ~30 ms đầu khi mở trang. DoD: test không đánh dấu nhầm.
- [ ] ⌘K "Hộp tin gộp" đóng palette trước inbox:show (một nhịp, như v0.3.0). DoD: gửi inbox:show trước khi đóng.
- [x] Mở thông báo OS đánh dấu đã đọc cả tài khoản (như v0.3.0). DoD: quyết định giữ hoặc chỉ đánh dấu một cuộc. → đã sửa ở v0.3.2: chỉ đánh dấu đúng cuộc trò chuyện (plans/261207-1318-notification-click-marks-conversation-read/).
- [ ] Electron 33: trang tài khoản báo visibilityState 'hidden' khi đang hiện (có sẵn). DoD: workaround hoặc ghi nhận.

## Câu hỏi mở
- Mở thông báo OS: chỉ đánh dấu một cuộc trò chuyện hay cả tài khoản? → Đã trả lời: chỉ một cuộc (v0.3.2).
- Smoke `[shot-failed] 2`: sửa, hay chấp nhận làm release gate?
