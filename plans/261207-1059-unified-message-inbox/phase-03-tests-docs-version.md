# Phase 03 — Test, docs, version, release

**Ưu tiên:** cao · **Trạng thái:** completed (2026-12-07) · **Phụ thuộc:** phase 01, 02

## Yêu cầu
1. `scripts/test-unified-inbox.js` (node + assert): gom/lọc cuộc trò chuyện (không dấu, theo tài khoản, nhóm ẩn nội dung),
   `markRead` theo cuộc trò chuyện (thư mục tạm), bộ chèn với webContents giả (inserted / not-opened / no-composer /
   trang đang tải). Thêm vào script `check` trong package.json.
2. Kiểm thử thật trong Electron (không cần mạng): cửa sổ ẩn + service-preload + trang data: có ô soạn, bắn Notification,
   chạy `insertReplyIntoConversation` → chữ vào đúng ô; id lạ → not-opened; onclick không làm gì → no-composer.
3. Smoke (`scripts/smoke-capture.js`) với dữ liệu mẫu: thêm bước bấm cuộc trò chuyện đầu tiên rồi chụp.
4. tester → code-reviewer (tự duyệt nếu ≥ 9.5 và 0 lỗi nghiêm trọng) → sửa.
5. Version 0.2.0 → 0.3.0 (`npm version --no-git-tag-version`), README (tính năng, phím tắt, link tải Windows v0.3.0,
   Mac giữ v0.2.0), docs/system-architecture.md (IPC, luồng trả lời), changelog.
6. Build `npm run dist:win` → commit → push main → `gh release create v0.3.0` kèm `2AM-Chat-Setup-0.3.0.exe` (Latest).

## Todo
- [x] test-unified-inbox.js + check script
- [x] kiểm thử Electron thật cho bộ chèn
- [x] smoke + ảnh chụp
- [x] tester, code-reviewer (reports: plans/reports/tester-261207-unified-inbox.md, plans/reports/code-reviewer-261207-unified-inbox.md; 6.5 → 8.5, 0 Critical/Major)
- [x] version, README, docs, changelog (0.3.0; docs/project-changelog.md; docs/journals/261207-unified-inbox-v0-3-0.md)
- [x] build Windows, commit, push, release (Windows .exe only; Mac .dmg not built)

## Thành công khi
- `check` + test mới pass 100%; smoke không lỗi console; build NSIS thành công; release v0.3.0 là Latest.

## Rủi ro
- Chưa thử với tài khoản Zalo/Messenger/Telegram thật (không có tài khoản trong môi trường này) → ghi rõ trong báo cáo.
- Mạng chập chờn khi build (electron-builder tải công cụ NSIS) → thử lại.
