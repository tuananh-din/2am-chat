# Plan: MultiChat v0.2 — bắt kịp MChat + lợi thế riêng

Ngày: 2026-12-06 · Giao diện/logo: xong 2026-12-07 (đổi tên 2AM Chat, chủ đề đêm muộn, logo mới)

## Mục tiêu
Có đủ các tính năng chính của MChat (mchat.vn) và thêm lợi thế: chạy Windows, mẫu tin trả lời nhanh, xem RAM theo tài khoản.

## Phase
| # | Nội dung | File chính | Trạng thái |
|---|----------|-----------|-----------|
| 1 | Danh mục dịch vụ theo nhóm: Nhắn tin / Bán hàng / Công việc & MXH | services-catalog.js, account-dialogs.js | done |
| 2 | Schema store v2: nhãn, màu, workspace, luôn thức, ẩn nội dung, proxy, mẫu tin, bảo mật | store-schema.js, app-store.js | done |
| 3 | Ngủ đông tài khoản: sau N phút, giới hạn số thức, Luôn thức, kiểm tra định kỳ, nhớ URL | account-sleep-policy.js, account-views-manager.js | done |
| 4 | Proxy từng tài khoản (HTTP/SOCKS5, có mật khẩu qua relay cục bộ), chặn WebRTC, nút Kiểm tra | account-proxy.js, socks5-auth-relay.js, secret-box.js | done |
| 5 | Hộp thông báo chung (lưu máy, tìm không dấu), ảnh người gửi thu nhỏ | notification-inbox-store.js, notification-avatar-fetcher.js | done |
| 6 | Bảng lệnh ⌘K, workspace + lịch tập trung | command-palette.js, workspace-schedule.js | done |
| 7 | Khoá app (mật khẩu + Touch ID), phím tắt toàn cục, số trên thanh menu/khay | app-lock-controller.js, global-hotkey.js, tray-indicator.js | done |
| 8 | Windows: badge taskbar, đóng = ẩn xuống khay, build NSIS + mac x64/arm64 | taskbar-badge-painter.js, package.json | done (fuse mã hoá cookie: hoãn, cần @electron/fuses) |
| 9 | Lợi thế: mẫu tin trả lời nhanh (chèn vào ô chat, người dùng tự gửi), RAM theo tài khoản | quick-replies-picker.js, process-memory-usage.js | done |
| 10 | Test (schema, relay, lịch, ngủ, tìm không dấu), smoke, code review, docs | scripts/test-*.js | done (đã sửa C1, H1–H3, M1–M5, L1–L8 theo review, 2026-12-07) |

## Nguyên tắc
- Không tự động gửi tin / gửi hàng loạt (vi phạm điều khoản, khoá nick).
- Mật khẩu proxy mã hoá bằng safeStorage (Keychain/DPAPI), không gửi xuống giao diện.
- Khoá app chỉ là khoá giao diện; nói rõ trong UI.
- Mặc định ngủ đông TẮT (tránh lỡ tin khách); người dùng tự bật.

## Rủi ro
- Chromium không hỗ trợ SOCKS5 có mật khẩu → relay cục bộ 127.0.0.1 (process khác trên máy dùng được relay).
- Build Windows từ macOS có thể cần Wine → nếu lỗi, build trên Windows/GitHub Actions.
- Bật fuse mã hoá cookie trên bản chưa ký: macOS có thể hỏi quyền Keychain sau mỗi lần build lại.
