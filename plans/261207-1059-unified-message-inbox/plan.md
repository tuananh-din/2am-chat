# Plan: Hộp tin gộp (v0.3.0) — nâng cấp Hộp thông báo chung

Ngày: 2026-12-07 · Chế độ cook: auto (người dùng yêu cầu làm xong là push + release luôn)
Trạng thái tổng: **completed** (2026-12-07) — Phase 1–3 completed; release Windows v0.3.0, Mac .dmg chưa build.

## Mục tiêu
Một khung xem tin của mọi tài khoản, gom theo cuộc trò chuyện (tài khoản + người gửi/nhóm), xem luồng tin,
trả lời nhanh: app mở đúng cuộc trò chuyện trong trang web chính chủ rồi CHÈN chữ vào ô soạn tin — người dùng tự bấm gửi.

## Giới hạn đã biết (giữ nguyên kiến trúc)
- Nguồn dữ liệu duy nhất vẫn là thông báo trang bắn ra (service-preload) → không có tin tự gửi, tin trong
  cuộc trò chuyện đang mở, nhóm tắt thông báo, tài khoản đang ngủ.
- Không bao giờ tự bấm gửi (nguyên tắc dự án). Không chắc chèn đúng ô → chép clipboard + báo người dùng tự dán.

## Phase
| # | Nội dung | File chính | Trạng thái |
|---|----------|-----------|-----------|
| 1 | [Đường trả lời ở main](phase-01-main-process-reply-pipeline.md): preload trả kết quả click, bộ chèn trả lời, IPC, đánh dấu đã đọc theo cuộc trò chuyện | service-preload.js, inbox-reply-inserter.js, account-feature-actions.js, ipc-handlers-features.js, notification-inbox-store.js, ui-preload.js | completed (2026-12-07) |
| 2 | [Giao diện Hộp tin gộp](phase-02-renderer-unified-inbox-ui.md): gom cuộc trò chuyện, 2 cột, luồng tin, ô trả lời, toast, đổi nhãn | inbox-conversation-grouping.js, notification-inbox-panel.js, inbox-thread-view.js, unified-inbox-panel.css, ui-shared.js | completed (2026-12-07) |
| 3 | [Test, docs, version, release](phase-03-tests-docs-version.md): test node + Electron, smoke, review, docs, 0.3.0, push, release Windows | scripts/test-unified-inbox.js, package.json, README.md, docs/ | completed (2026-12-07) |

## Quyết định chính
- Khoá cuộc trò chuyện = `accountId|title` (title = tiêu đề thông báo: tên người gửi / nhóm). Tiêu đề rỗng (ẩn nội dung)
  gom một mục/tài khoản, KHÔNG cho trả lời (không biết người nhận).
- Chèn trả lời: bỏ focus ô đang gõ → gọi onclick thông báo mới nhất của cuộc trò chuyện → chờ trang focus ô soạn
  (contentEditable/TEXTAREA, bỏ qua INPUT vì hay là ô tìm kiếm) → chờ ổn định → `webContents.insertText`.
- Trang đang tải / đã tải lại (mất registry thông báo) / không focus ô soạn trong ~2,5 s → chép clipboard.
- Không đổi định dạng lưu trữ (`notification-inbox.json`), không đổi tên file/IPC cũ; chỉ đổi nhãn giao diện.

## Phụ thuộc
Electron 33 (`webContents.insertText`, `executeJavaScript`, `clipboard`). Không thêm thư viện.

## Follow-ups
- (a) Thử với tài khoản Zalo / Messenger / Telegram / WhatsApp thật: click thông báo mở đúng cuộc trò chuyện; ô chat được nhận diện và chèn chữ.
- (b) Build và publish `.dmg` Mac 0.3.0 trên máy Mac (không build được trên Windows); README giữ link 0.2.0 đến khi có.
- (c) Gom nhóm theo notification `tag` khi service cung cấp (gộp cùng tên; hiện ghi nhận là giới hạn).
- (d) Unit test cho replyFromInbox (inject copyText).
- (e) Làm script `check` chạy được trên Windows cmd (dùng vòng lặp node thay vì `for` kiểu POSIX).
