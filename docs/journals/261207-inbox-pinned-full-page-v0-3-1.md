# Hộp tin gộp toàn màn hình v0.3.1: ghim đầu thanh bên, review 8/10 rồi 9.5/10

**Date**: 2026-12-07
**Severity**: Medium
**Component**: `inbox-page` (renderer), `account-views-manager.js`, `app-store.js` (cờ `inboxOpen`), `account-actions.js`, `app-menu.js`, `command-palette.js`
**Status**: Resolved cho Windows 0.3.1 (đã release). Còn 1 follow-up về `visibilityState`

## What Happened

v0.3.0 để "Hộp tin gộp" là hộp thoại nhỏ ở đáy thanh bên. User phản hồi: nhỏ, bị giấu, muốn màn hình lớn và ghim làm mục đầu tiên. v0.3.1 làm trang toàn màn hình, mở từ mục ghim (có số chưa đọc), ⌘⇧U/Ctrl+Shift+U, menu hoặc ⌘K. Nút `#inbox-btn` cũ đã bỏ.

Thiết kế: cờ `store.inboxOpen` được lưu, main là nguồn sự thật duy nhất. `AccountViewsManager.visibleId()` trả `null` khi cờ bật, vì web view tài khoản nằm trên DOM và phải bị ẩn thì trang mới hiện. Renderer `#inbox-page` chỉ phản chiếu cờ. Trả lời vẫn chỉ CHÈN, không tự gửi. Guard `isStillTarget` tự huỷ chèn nếu user quay lại inbox giữa chừng.

## The Brutal Truth

Review đầu 8/10, không Critical nhưng có 2 Major, và cả hai đều là lỗi của chính mình. Thiết kế chạy đúng trên đường chính, còn các lệnh phụ vẫn đọc `store.activeId` thay vì "cái đang hiển thị". Tức là lúc đang ở inbox, Ctrl+R có thể reload tài khoản đang ẩn, và user đang gõ dở ở đó sẽ mất nháp. Không có `beforeunload` prompt vì app đang force-suppress `will-prevent-unload`. Chuyện này làm tôi khó chịu nhất: đã biết `activeId` và `visibleId` khác nhau, mà vẫn để các lệnh menu/palette dùng `activeId`.

## Technical Details

- **M1**: ⌘K "Chèn mẫu" gọi `quick-reply:insert` trực tiếp, main từ chối đúng (`visibleId()` null), lỗi bị `console.warn` nuốt. Kết quả: palette đóng, không có gì xảy ra, không toast.
- **M2**: `navigateActive` và `activeWc()` dùng `activeId`. Ảnh hưởng ⌘R, zoom, back/forward, DevTools.
- Sau fix: `shownAccountId()` trả `store.inboxOpen ? null : store.activeId`. Mẫu tin dùng chung `QuickRepliesPicker.insertTemplate`. Re-review 9.5/10, 0 Critical.
- Low đã sửa: trả focus về ô trả lời sau khi đóng hộp thoại; Ctrl+Shift+U gửi `inbox:show` trước `Overlay.close()` để không chớp tài khoản; `insert-uncertain` không restore draft nữa (tránh chèn trùng).
- **Surprise**: Electron 33 báo `document.visibilityState === 'hidden'` cho WebContentsView đang hiện (v0.3.0 cũng vậy). E2E chuyển sang `document.hasFocus()`. Chưa sửa.
- Test: `scripts/test-inbox-page-view-gating.js`, `scripts/test-app-store-inbox-open-flag.js`. E2E Electron 18/18. Palette ⌘K/⌘J 11/11 và 8/8 (lần chạy cuối, thêm kiểm tra trả focus khi Esc và ẩn lệnh "Tải lại" trên Hộp tin gộp). Smoke sạch, chỉ có lỗi capture cũ.
- Tooling Windows: hook chặn Bash có `node_modules`, nên dùng `npx --no-install electron`. `npm run check` cần Git Bash. Patch bằng script Python thay heredoc.

## What We Tried

- Probe node với `AppStore` + `AccountViewsManager` thật, window và view giả, cho các đường activate.
- Electron thật cho e2e. Lần đầu palette e2e fail 3 check do harness thiếu bước seed `Notification`. Lỗi của test, không phải app.
- Dùng `visibilityState` để kiểm tra trang hiện, nhưng Electron 33 báo sai nên bỏ.

## Root Cause Analysis

Một nguồn sự thật (`inboxOpen`) đã được thêm, nhưng không audit hết mọi chỗ còn đọc `activeId`. Mỗi lệnh gián tiếp là một bản sao của logic "tài khoản nào đang hiện", và bản sao đó đã lệch.

## Lessons Learned

- Khi thêm trạng thái "view đang hiện", grep toàn bộ `activeId` ngay. Đừng tin rằng guard ở một chỗ là đủ.
- Lệnh không được tự báo lỗi trong palette là lỗi UX, không phải lỗi nhỏ. Đừng `console.warn` rồi bỏ.
- Không suy luận trạng thái hiển thị từ DOM API trong Electron. Kiểm tra bằng sự kiện thật hoặc `hasFocus()`.

## Next Steps

- [ ] Follow-up: kiểm tra chat sites có coi trang là hidden (`visibilityState`) và đổi hành vi không. Owner: chưa gán, trước 0.3.2.
- [ ] Mac: build `.dmg` 0.3.x (cần máy Mac). Đến lúc đó `.dmg` vẫn là 0.2.0.
- [ ] Các Low còn mở đã được chấp nhận: workspace switch đánh thức tài khoản đang ẩn, lock teardown dựa vào debounce 30 ms,
  tin tới trong ~30 ms đầu khi mở trang có thể bị tính đã đọc (L4), lệnh "Hộp tin gộp" trong ⌘K vẫn đóng bảng trước `inbox:show` (như 0.3.0).
- [ ] Cần quyết định: bấm thông báo hệ thống vẫn đánh dấu đã đọc cả tài khoản (khác với mở từ Hộp tin gộp).

Ghi chú: asset release đổi tên `dist/2AM Chat Setup 0.3.1.exe` → `2AM-Chat-Setup-0.3.1.exe` (như 0.3.0).
