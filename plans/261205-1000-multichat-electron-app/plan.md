# Plan: MultiChat — app gom nhiều tài khoản chat (kiểu Singlebox/MChat)

Ngày: 2026-12-05 · Stack: Electron 33, JavaScript thuần (không bước build), UI tiếng Việt

## Mục tiêu
Một cửa sổ desktop chứa nhiều tài khoản Zalo, Messenger, Telegram, WhatsApp, Discord, Gmail…,
mỗi tài khoản chạy bản web chính chủ trong phiên (cookie/storage) tách biệt.
Không gộp tin nhắn vào hộp chung — tin nhắn "đồng bộ" vì chính là bản web của dịch vụ.

## Quyết định chính
- Electron thay vì Swift native: chạy macOS + Windows, partition `persist:acc-<id>` cho mỗi tài khoản, Chromium tương thích tốt nhất.
- `WebContentsView` (Electron ≥30) cho mỗi tài khoản; UI (sidebar/topbar) là renderer của BrowserWindow.
- Thông báo: preload thay `window.Notification` → IPC → main hiện `Notification` native → click mở đúng tài khoản.
- Badge: đọc từ tiêu đề trang ("(3) Messenger", "Inbox (5) - Gmail").
- UA giống Chrome (bỏ token Electron) để Google/WhatsApp không chặn.
- Hộp thoại trong renderer bị web view che → main ẩn view khi overlay mở.

## Phase
| # | Nội dung | Trạng thái |
|---|----------|-----------|
| 1 | Scaffold: package.json, cấu trúc src/main, src/preload, src/renderer | done |
| 2 | Main: store JSON, catalog dịch vụ, views manager, link policy, permissions | done |
| 3 | Thông báo + badge Dock + menu/phím tắt + menu chuột phải | done |
| 4 | Renderer: sidebar, topbar, hộp thoại thêm/đổi tên, empty state | done |
| 5 | Cửa sổ Cài đặt: Chung, Tài khoản, Dung lượng, Thông báo, Phím tắt, Giới thiệu | done |
| 6 | Cài đặt, kiểm tra cú pháp, chạy thử (`npm run check`, `npm run smoke`) | done |
| 7 | Code review độc lập + sửa lỗi (store an toàn, điều hướng chặt, quyền theo domain…) | done |
| 8 | Đóng gói thử `electron-builder --mac --dir` → `dist/mac-arm64/MultiChat.app` (233 MB), mở được | done |

## Chưa kiểm chứng
Đăng nhập + thông báo thật (nhất là Telegram, Google), bản Windows, file .dmg đầy đủ (mới thử `--dir`).

## Ngoài phạm vi v1 (để sau)
Khoá app (mật khẩu/Touch ID), ngủ đông tài khoản không dùng, badge taskbar Windows (overlay icon),
đổi nơi lưu dữ liệu, kéo-thả sắp xếp, workspace/nhóm tài khoản, tự cập nhật.

## Rủi ro
- Google có thể chặn đăng nhập trong trình duyệt nhúng dù đã đổi UA.
- Badge phụ thuộc định dạng tiêu đề từng trang; trang đổi định dạng → cần sửa regex.
