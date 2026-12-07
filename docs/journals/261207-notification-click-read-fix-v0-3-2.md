# Bấm thông báo OS đánh dấu đã đọc cả tài khoản: sửa ở v0.3.2

**Date**: 2026-12-07
**Severity**: Medium
**Component**: `notification-dispatcher.js`, `main.js` (onClick), `account-feature-actions.js` (`openNotification`)
**Status**: Resolved cho Windows 0.3.2 (đã release). Mac vẫn 0.2.0

## What Happened

Review 0.3.1 hỏi: bấm thông báo OS vẫn đánh dấu đã đọc cả tài khoản, còn mở hoặc trả lời từ Hộp tin gộp chỉ đánh dấu đúng một hội thoại. Với shop nhiều khách, một cú bấm xoá sạch số chưa đọc của mọi khách khác. User chọn sửa.

Fix: `NotificationDispatcher` tính tiêu đề hội thoại một lần (cùng giá trị lưu trong mục inbox, `''` khi ẩn nội dung) rồi truyền vào `onClick`. `main.js` gọi `actions.openNotification` mới, dùng lại `openFromInbox({accountId, title})` và `dispatchNotificationClick`. Mở tài khoản từ sidebar/tray vẫn đánh dấu đã đọc tất cả, cố ý.

## The Brutal Truth

Lỗi này do chính tôi viết ở 0.3.0. Quy tắc "đọc theo hội thoại" đã có ở mọi đường mở từ inbox, nhưng đường bấm thông báo, thứ user dùng nhiều nhất, đi theo logic cũ. Phải có reviewer hỏi mới lộ ra. Bực nhất là đây đúng là lỗi đã cảnh báo ở 0.3.1: một quy tắc, nhiều đường vào, chỉ sửa một chỗ.

## Technical Details

- Gating test group 5 trong `scripts/test-inbox-page-view-gating.js`.
- E2E Electron thật: stub `Notification.prototype.show`, phát sự kiện `'click'`. 8/8.
- E2E hiện có: 18/18.
- Bash tool hỏng giữa phiên (`line 162: syntax error: unexpected end of file`), chuyển sang PowerShell với `npx --no-install electron`.

## What We Tried

Không cần phương án thứ hai. Truyền title qua `onClick` là đường ít code nhất, tái sử dụng luồng mở từ inbox đã có test.

## Root Cause Analysis

Một quy tắc (đã đọc theo hội thoại) được cài ở nhiều entry point, và tôi không grep các chỗ gọi hành động tương tự trong cùng thay đổi. Kết quả: đúng ở đường chính, sai ở đường thông báo.

## Lessons Learned

- Khi một entry point có quy tắc chính xác, grep mọi entry point cùng thực hiện hành động đó trong cùng change, đừng để đến review.
- Thông báo là đường vào quan trọng nhất với user. Đừng coi nó là đường phụ.

## Next Steps

- [ ] Mac: build `.dmg` 0.3.2 (cần máy Mac). Owner: chưa gán.
- [ ] Follow-up `visibilityState` từ 0.3.1 vẫn mở.
