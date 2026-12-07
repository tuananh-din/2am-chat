# Báo cáo sửa lỗi review — 2AM Chat v0.2 (2026-12-07)

## Đã làm
- Đổi tên MultiChat → 2AM Chat, logo + icon mới, giao diện "đêm muộn" (sáng/tối), chuyển thư mục dữ liệu cũ (không xoá gì).
- Sửa toàn bộ review vòng 1 (C1, H1–H3, M1–M5, L1–L8) + review vòng 2 (H-1, H-2, M-1…M-4, các mục Low).
- Build lại: `dist/2AM Chat-0.2.0-arm64.dmg`, `dist/2AM Chat-0.2.0.dmg` (Intel), `dist/2AM Chat Setup 0.2.0.exe`.

## Sửa chính (theo mức độ)
| Mục | Vấn đề | Cách sửa | File |
|---|---|---|---|
| C1 | Popup ⌘/Ctrl+bấm rơi vào session mặc định (IP thật, cookie chung) | popup nhận partition+preload của tài khoản; session mặc định bị chặn mạng | web-contents-link-policy, account-view-factory, default-session-network-guard |
| H-1 | Popup trùng tên dùng chung giữa 2 tài khoản (Electron giữ tên popup toàn app) | ghi chủ sở hữu tên popup, tài khoản khác bị từ chối | account-child-windows, web-contents-link-policy |
| H-2 | `window.open(..., 'kiosk=yes,alwaysOnTop=yes')` đặt được tuỳ chọn cửa sổ | ghi đè cứng mọi tuỳ chọn nguy hiểm | web-contents-link-policy |
| H1 | Giao diện tự tải favicon bằng IP thật | favicon tải qua session tài khoản → data URL; CSP `img-src 'self' data:` | notification-avatar-fetcher, account-views-page-actions, store-schema, ui-shared |
| H2/H3 | Popup vẫn hiện khi khoá; bàn phím còn ở trang bị ẩn | ẩn/khôi phục popup, focus về màn hình khoá (chỉ khi cửa sổ đang focus — không kéo app ra trước) | account-child-windows, account-views-manager |
| M1 | Trang spam thông báo/ảnh | 10 thông báo/10s/tài khoản, giới hạn icon, tải ảnh có hàng chờ + giới hạn byte | ipc-handlers, notification-avatar-fetcher, main |
| M2 + fail-closed | Tải trang/request trước khi áp proxy | session bị chặn (`127.0.0.1:9`) tới khi áp proxy xong; Trang chủ chờ `proxyReady` | account-proxy, account-views-manager |
| M3 | Xoá tài khoản khi trang chưa huỷ hẳn | popup `destroy()`, chờ `destroyed` rồi mới xoá dữ liệu; dọn nốt lúc mở app | account-actions, account-child-windows |
| M4/M5 | Thông báo của tài khoản vừa xoá; tài khoản đang mở lạc workspace | đọc lại tài khoản sau khi chờ ảnh; giữ tài khoản đang mở trong workspace | notification-dispatcher, app-store |
| L1 | Áp proxy chồng nhau ghi đè/relay mồ côi | số thế hệ theo tài khoản, lần cũ bị huỷ | account-proxy |
| L4/M-3 | Relay rò socket khi trình duyệt bỏ kết nối / proxy im lặng | đóng upstream theo client, timeout handshake | socks5-auth-relay |
| L7/L8 | Mật khẩu proxy không giải mã được sau đổi tên; dùng lại mật khẩu cho host mới | báo lỗi rõ + không tải trang; chỉ dùng lại khi host/cổng/tài khoản không đổi | secret-box, account-feature-actions |
| Khác | L2 (nháp mẫu tin, thông báo bảo mật, bỏ vẽ lại vì badge hộp thư), L3, L5, L6, ghi JSON nguyên tử dùng chung, login item | | settings-*, app-lock-controller, account-sleep-scheduler, atomic-json-file, main |

## Kiểm chứng
- `npm run check`: badge 11 ca, app-store 6 nhóm (thêm workspace + favicon), ngủ/lịch/tìm, relay (thêm proxy im lặng), chuyển thư mục 4 ca — OK.
- Electron thật (script tạm): popup noopener đúng session; kiosk/alwaysOnTop bị ghi đè; tên popup tài khoản khác bị từ chối;
  popup mở khi khoá tạo ẩn, mở khoá hiện lại; session mặc định bị chặn; session tài khoản bị chặn tới khi áp proxy.
- Smoke sáng/tối: không lỗi console giao diện, favicon Zalo (PNG) + Telegram (ICO) hiện đúng, trang Zalo tải bình thường.
- Bản mac đóng gói chạy được (thư mục dữ liệu tạm).

## Chưa kiểm chứng
- Chưa chạy trên máy Windows thật (chỉ build từ Mac).
- Chưa thử với tài khoản thật (đăng nhập Zalo/Messenger/Shopee, gọi video, popup OAuth thật).
- Focus khi khoá: đã sửa theo review, chưa thử tay trên macOS Sonoma+.

## Câu hỏi còn mở
- Tài khoản B mở popup trùng tên với A đang mở → hiện bị từ chối (không mở gì). Có cần báo cho người dùng không?
- `app-store.js` 232 dòng (>200): tách tiếp khi có thay đổi lớn tiếp theo?
