# Hộp tin gộp v0.3.0: review chặn release và bẫy đóng gói Windows

**Date**: 2026-12-07
**Severity**: High
**Component**: Notification inbox, `src/main/inbox-reply-inserter.js`, `account-feature-actions.js`
**Status**: Ongoing (C1 và M1 phải sửa xong mới release)

## What Happened

Ship "Hộp tin gộp" (đổi tên từ "Hộp thông báo chung"). Gom thông báo của mọi tài khoản theo cuộc trò chuyện (key = `accountId|title`), có thread view và trả lời nhanh. Trả lời = mở đúng cuộc trò chuyện qua `onclick` của Notification trong trang, rồi CHÈN text vào composer bằng `webContents.insertText`. App không bao giờ tự gửi. Không chèn được thì copy clipboard và toast bảo người dùng tự dán.

Quyết định chính: notification-shim là kênh dữ liệu duy nhất (không scrape DOM); chèn, không gửi; bỏ qua `<input>` (ô tìm kiếm); trình tự blur → click → poll focus `contentEditable`/TEXTAREA → settle → kiểm tra lại; title rỗng = preview ẩn nên không cho trả lời.

## The Brutal Truth

Review đầu chấm 6.5/10. Lỗi do tôi: viết luồng async kéo dài 2.5 giây mà không nghĩ người dùng sẽ làm gì trong 2.5 giây đó. Mở ⌘K, đổi account, khoá app đều là thao tác bình thường. Điều tệ nhất: trên Windows view bị ẩn vẫn giữ focus bàn phím, nên Enter tiếp theo có thể gửi tin đi mà không ai chủ ý. Với app có quy tắc "không tự gửi", đây là lỗi phá nguyên tắc sản phẩm, không chỉ là bug.

## Technical Details

- **C1**: inserter gọi `wc.focus()` + `insertText` sau khi `setOverlay(false)`/`activate()` và sau khi chờ tới 2.5 s. `handle()` chỉ check lock lúc bắt đầu call.
- **M1**: hai reply đồng thời, reply #1 có thể chèn text của X vào composer của Y.
- **M2**: `__mcNotificationClick` trả `true` khi id còn trong registry, kể cả khi không có `onclick` (notification từ shim `registration.showNotification`).
- **M4**: deadline chỉ cộng `waited += pollMs`; `executeJavaScript` không timeout. Worst case ~17 × 400 ms cộng latency, và promise có thể treo mãi.
- Probe: `wc.insertText('a\nb')` chỉ phát `beforeinput`/`textInput`/`input`, không có `keydown` Enter. Multi-line an toàn.
- Test: `node scripts/test-unified-inbox.js` OK. Electron test OK, case mới `PAGE_ENTER_COUNTER` assert `{enter:0, submit:0}`. Đã kiểm tra không vô nghĩa: `sendInputEvent` Enter thật cho `{enter:2}`.
- `npm run check`: POSIX `for` loop, fail trên cmd.exe với `f was unexpected at this time.`. Chạy đúng bằng bash.

Fix đã áp dụng: `isStillTarget` guard (replySeq mới nhất + `views.visibleId()` + `win.isFocused()`), kiểm tra trước click, mỗi poll, và ngay trước focus/insert. Trả `'interrupted'` → clipboard + toast. Thêm deadline wall-clock, timeout 1.5 s cho mỗi `executeJavaScript`/`insertText`, `__mcNotificationClick` chỉ true khi có handler, giữ notification đã đóng trong registry, chờ page visible+focused trước blur, đổi toast không khẳng định người nhận.

## What We Tried

- Test node + Electron thật, smoke, và e2e (scratchpad). Thread screenshot chỉ có khi seed data. E2E chỉ log, chưa assert composer text.
- Build Windows: electron-builder 25 fail khi extract `winCodeSign-2.6.0.7z`: `Cannot create symbolic link: A required privilege is not held by the client` (2 link `.dylib` darwin). Nguyên nhân: không chạy admin và chưa bật Developer Mode. Workaround: đổi tên thư mục extract dở thành `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0`. Build sau đó pass.

## Root Cause Analysis

- Thiết kế async nhiều bước chạm UI, nhưng không có generation counter hay guard. Giả định sai: "đã focus thì nó vẫn ở đó".
- Không có deadline/timeout cho IPC vào renderer có thể đang bận.
- Packaging: electron-builder trên Windows cần quyền tạo symlink. Không kiểm tra môi trường trước khi build.

## Lessons Learned

- Mọi side effect (focus, insert, send) sau một await phải re-check trạng thái. Đừng tin trạng thái đã đo lúc bắt đầu.
- Ẩn view không đồng nghĩa mất focus trên Windows.
- Mỗi `executeJavaScript`/IPC cần timeout. Deadline dùng `Date.now()`, không đếm tick.
- Test "không gửi" phải có sensitivity check. Lần này làm được, nên giữ nguyên cách làm.
- Đừng hứa "mở đúng cuộc trò chuyện" trước khi test với app thật.

## Next Steps

- [x] Guard C1/M1/M4 đã có test: fake-page (interrupted trước khi bấm / giữa lúc chờ / ngay trước khi chèn, script và insertText treo → hết giờ) + Electron thật (không có xử lý click, addEventListener, thông báo đã đóng).
- [ ] Manual repro: trả lời, nhấn Ctrl+K ngay, gõ. Ký tự không được vào trang chat. Owner: chưa gán.
- [ ] Test với Zalo, Messenger, Telegram, WhatsApp, Lark, Shopee/TikTok Shop. Xác nhận `onclick` có chuyển đúng cuộc trò chuyện không.
- [ ] M3: gom theo `tag` của thông báo khi có (hint "tin lúc HH:MM" đã thêm ở 0.3.0). Sau 0.3.0.
- [ ] Đổi `2AM Chat Setup 0.3.0.exe` thành `2AM-Chat-Setup-0.3.0.exe` trước khi upload asset.
- [ ] Build Mac 0.3.0 `.dmg`. Cần máy Mac.
- [ ] Sửa script `check` trong `package.json` sang loop bằng node.
