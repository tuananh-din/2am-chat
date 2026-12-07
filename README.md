# 2AM Chat

<img src="src/assets/brand-mark.svg" width="72" alt="Logo 2AM Chat">

*Mọi cuộc trò chuyện trong một cửa sổ — kể cả lúc 2 giờ sáng.*

App desktop gom nhiều tài khoản chat và kênh bán hàng vào một cửa sổ, kiểu Singlebox / MChat.
(Tên cũ: MultiChat — xem mục "Nâng cấp từ MultiChat".)
Mỗi tài khoản chạy **bản web chính chủ** (chat.zalo.me, facebook.com/messages, banhang.shopee.vn…) trong một
phiên đăng nhập riêng (và proxy riêng nếu muốn), nên dùng được nhiều nick Zalo, Messenger, Shopee… cùng lúc.
Tin nhắn đồng bộ đúng như khi dùng trên trình duyệt. App **không** tự gửi tin, không gửi hàng loạt.

## Tải về
Bản mới nhất: **[github.com/tuananh-din/2am-chat/releases/latest](https://github.com/tuananh-din/2am-chat/releases/latest)**

| Máy | File |
|---|---|
| Windows 10/11 (64-bit) — v0.3.2 | [2AM-Chat-Setup-0.3.2.exe](https://github.com/tuananh-din/2am-chat/releases/download/v0.3.2/2AM-Chat-Setup-0.3.2.exe) |
| Mac chip Apple (M1–M4) — v0.2.0 | [2AM-Chat-0.2.0-arm64.dmg](https://github.com/tuananh-din/2am-chat/releases/download/v0.2.0/2AM-Chat-0.2.0-arm64.dmg) |
| Mac chip Intel — v0.2.0 | [2AM-Chat-0.2.0-x64.dmg](https://github.com/tuananh-din/2am-chat/releases/download/v0.2.0/2AM-Chat-0.2.0-x64.dmg) |

Bản Mac cho 0.3.x sẽ có sau (cần máy Mac để build); hai file `.dmg` trên vẫn là v0.2.0.

Bản chưa ký số — lần đầu mở xem mục [Đóng gói](#đóng-gói) (SmartScreen / Open Anyway).

## Tính năng (v0.3)
**Tài khoản & dịch vụ**
- 25 dịch vụ chia nhóm: *Nhắn tin* (Zalo, Messenger, WhatsApp, Telegram, Discord, Instagram), *Bán hàng*
  (Shopee Kênh Người Bán, TikTok Shop, Lazada Seller Center, Zalo OA, Pancake, Meta Business Suite),
  *Công việc & MXH* (Gmail, Google Chat/Calendar, Outlook, Slack, Teams, Lark, Facebook, Threads, X, LinkedIn,
  YouTube, TikTok), trang tuỳ chỉnh (nhập URL). Nhóm Bán hàng/Công việc gắn nhãn "Thử nghiệm".
- Mỗi tài khoản cookie/đăng nhập tách biệt (`persist:acc-<id>`). Nhân bản tài khoản (cùng cài đặt + proxy, đăng nhập mới).
- Sửa tài khoản: tên, nhãn (vd "Khách sỉ"), màu, workspace, Luôn thức, ẩn nội dung thông báo, tắt thông báo.

**Proxy từng tài khoản**
- HTTP hoặc SOCKS5, có/không mật khẩu. Mật khẩu mã hoá bằng Keychain/DPAPI, không bao giờ gửi xuống giao diện.
- SOCKS5/HTTP có mật khẩu chạy qua relay cục bộ 127.0.0.1 (Chromium không tự đăng nhập SOCKS5).
- Chặn WebRTC lộ IP thật; proxy lỗi thì **không tải trang** (không rơi về mạng thật). Nút "Kiểm tra" hiện IP + quốc gia.

**Thông báo**
- Thông báo hệ thống ghi rõ tài khoản + ảnh người gửi (tải qua proxy của tài khoản); bấm vào mở đúng tài khoản
  và chỉ đánh dấu đã đọc cuộc trò chuyện của tin đó trong Hộp tin gộp.
  Mỗi tài khoản tối đa 10 thông báo / 10 giây (trang lỗi hoặc spam không làm ngập máy).
- **Hộp tin gộp** — mục ghim đầu thanh bên (có số chưa đọc), mở bằng ⌘⇧U / Ctrl+Shift+U, menu ứng dụng hoặc ⌘K.
  Trang toàn màn hình: tin thông báo của mọi tài khoản, gom theo cuộc trò chuyện (tài khoản + người gửi/nhóm),
  có số chưa đọc, tìm không dấu, lọc theo tài khoản. Nút trên thanh tiêu đề: "Đánh dấu đã đọc", "Xoá hết" (có xác nhận).
  Chọn một cuộc trò chuyện để xem luồng tin, rồi **trả lời**: app rời trang, mở đúng cuộc trò chuyện và chèn chữ vào ô chat —
  bạn tự kiểm tra và bấm gửi. Không chèn được thì chép vào clipboard và báo dán thủ công. Bấm tài khoản khác thì trang
  vẫn giữ cuộc trò chuyện đang chọn và nháp trả lời. Lưu trên máy (cài đặt "Lưu tin vào Hộp tin gộp"; 500 tin / 30 ngày).
  Giới hạn: xem mục [Giới hạn hiện tại](#giới-hạn-hiện-tại).
- Không làm phiền, tắt/ẩn nội dung theo tài khoản, lịch tập trung theo workspace (vd chỉ báo T2–T6 8:00–17:30).

**Tổ chức & tốc độ**
- Workspace (tách việc / nhà / từng shop), đổi nhanh ở đầu thanh bên.
- Bảng lệnh ⌘K: nhảy tới tài khoản, workspace, người gửi gần đây, mẫu tin, lệnh — tìm không dấu.
- Mẫu tin nhắn nhanh (⌘J): chèn vào ô chat đang mở, người dùng tự kiểm tra và bấm gửi.
- Ngủ đông (mặc định tắt): tài khoản lâu không mở tự nhả RAM, giới hạn số tài khoản thức, kiểm tra định kỳ,
  mở lại về đúng trang cũ. Xem RAM từng tài khoản trong Cài đặt → Ngủ đông & RAM.

**Bảo mật & hệ thống**
- Khoá app bằng mật khẩu / Touch ID: khi mở app, khi rảnh N phút, khi khoá màn hình. (Chỉ khoá giao diện.)
- Phím tắt toàn cục gọi/ẩn 2AM Chat từ app khác.
- macOS: badge Dock + số trên thanh menu. Windows: badge trên taskbar, đóng cửa sổ = ẩn xuống khay.

**Giao diện:** chủ đề "đêm muộn" — thanh bên xanh đêm, điểm nhấn vàng hổ phách, sáng/tối theo hệ thống;
icon từng mục Cài đặt, ô tìm kiếm ⌘K trên thanh tiêu đề, logo bong bóng chat có kim đồng hồ chỉ 2 giờ.

**Phím tắt trong app:** ⌘/Ctrl+1…9 chuyển tài khoản · Ctrl+Tab tài khoản kế · ⌘K bảng lệnh · ⌘J mẫu tin ·
⌘⇧U Hộp tin gộp (bấm lại: ô tìm) · ⌘⇧L khoá app · ⌘N thêm · ⌘R tải lại · ⌘, cài đặt (Windows thay ⌘ bằng Ctrl).

## So với MChat
Có tương đương: nhiều nick mỗi dịch vụ, proxy riêng, ngủ đông, khoá Touch ID, workspace, hộp tin gộp, ⌘K.
Thêm: chạy cả Windows, mẫu tin trả lời nhanh, lịch tập trung theo workspace, xem RAM theo tài khoản,
proxy lỗi thì chặn hẳn (không lộ IP), mã nguồn mở rộng được (thêm dịch vụ = thêm 1 dòng).

## Yêu cầu
- Node.js 18 trở lên (đã thử với Node 24).
- macOS 11+ hoặc Windows 10+.

## Chạy
```bash
npm install
```
```bash
npm start
```
Chế độ dev (thêm menu mở DevTools cho giao diện):
```bash
npm run dev
```
Kiểm tra cú pháp + test (badge, lưu cấu hình v2 + workspace + favicon, ngủ đông, lịch workspace, tìm không dấu,
relay proxy, chuyển thư mục dữ liệu khi đổi tên app, Hộp tin gộp, trang Hộp tin gộp: web view ẩn, bàn phím, mở/đánh dấu đã đọc):
```bash
npm run check
```
Kiểm thử đường trả lời của Hộp tin gộp trong cửa sổ Electron thật (không cần mạng, không mở dịch vụ thật):
```bash
npm run test:electron
```
Chạy thử tự động: mở app với thư mục dữ liệu riêng, mở lần lượt ⌘K / Hộp tin gộp / mẫu tin và từng mục
Cài đặt, chụp ra PNG rồi thoát (không đụng dữ liệu thật):
```bash
SMOKE_OUT=/tmp/2am-shots npm run smoke
```
Chạy app với thư mục dữ liệu riêng:
```bash
MULTICHAT_USER_DATA=/tmp/2am-thu npm start
```

## Đóng gói
```bash
npm run dist:mac
```
```bash
npm run dist:win
```
- macOS: 2 file `.dmg` (Apple Silicon `arm64` và Intel `x64`). Windows: bộ cài NSIS x64, cho chọn thư mục cài.
- Logo/icon sinh từ SVG (`build/icon.png`, `build/icon-win.png`, icon khay, `src/assets/brand-mark.svg`). Sửa logo xong chạy:
  ```bash
  ./node_modules/.bin/electron scripts/generate-brand-icons.js
  ```
- File nằm trong `dist/`. Bản build chưa ký số:
  - macOS 15+: mở app một lần (bị chặn) → System Settings → Privacy & Security → kéo xuống bấm **Open Anyway**.
    macOS 14 trở xuống: chuột phải vào app → Open.
  - Windows: SmartScreen hiện "Windows protected your PC" → **More info** → **Run anyway**.
- Chia sẻ miễn phí: gửi thẳng file, hoặc đăng lên GitHub Releases.

## Cấu trúc
```
src/
├── main/                                # Tiến trình chính (Node)
│   ├── main.js                          # Điểm vào: nối store, view, ngủ đông, khoá, khay, IPC
│   ├── app-store.js + app-store-collections.js + store-schema.js + atomic-json-file.js   # Store v2 (JSON, ghi nguyên tử)
│   ├── services-catalog.js              # Dịch vụ theo nhóm (URL, màu, domain popup)
│   ├── account-views-manager.js + account-views-page-actions.js + account-view-factory.js + account-view-events.js
│   ├── account-child-windows.js         # Popup của tài khoản (ẩn khi khoá, huỷ khi ngủ/xoá)
│   ├── default-session-network-guard.js # Chặn mạng ở session mặc định (giao diện không bao giờ lộ IP thật)
│   ├── legacy-user-data-migration.js    # Giữ dữ liệu khi đổi tên MultiChat → 2AM Chat
│   ├── account-sleep-policy.js + account-sleep-scheduler.js        # Ngủ đông
│   ├── account-proxy.js + socks5-auth-relay.js + socket-reader.js + secret-box.js   # Proxy
│   ├── notification-dispatcher.js + notification-inbox-store.js + notification-avatar-fetcher.js   # Thông báo + Hộp tin gộp
│   ├── inbox-reply-inserter.js          # Trả lời từ Hộp tin gộp: mở cuộc trò chuyện rồi chèn chữ (không tự gửi)
│   ├── app-lock-controller.js / global-hotkey.js / tray-indicator.js / unread-indicators.js
│   ├── workspace-schedule.js / process-memory-usage.js / storage-usage.js
│   ├── ipc-handlers.js + ipc-handlers-features.js + app-state-snapshot.js
│   └── account-actions.js + account-feature-actions.js / account-context-menu.js / app-menu.js / …
├── preload/
│   ├── ui-preload.js                    # window.api cho giao diện (danh sách kênh IPC cho phép)
│   └── service-preload.js               # Thay window.Notification của trang dịch vụ
├── renderer/                            # Giao diện HTML/CSS/JS thuần
│   ├── index.html + main-window-app.js + sidebar-and-topbar.js + overlay-dialog.js
│   ├── command-palette.js / notification-inbox-panel.js (trang Hộp tin gộp) / quick-replies-picker.js / lock-screen.js
│   ├── inbox-conversation-row.js + inbox-thread-view.js + inbox-conversation-grouping.js + text-search-normalize.js   # Hộp tin gộp
│   ├── account-dialogs.js / account-edit-dialog.js / account-proxy-fields.js / taskbar-badge-painter.js
│   └── settings.html + settings-app.js + settings-section-*.js
└── assets/                              # Logo (brand-mark.svg), icon app, icon khay / thanh menu
scripts/                                 # Test (node), smoke-capture.js, generate-brand-icons.js
build/                                   # Icon đóng gói (icon.png → .icns, icon-win.png → .ico)
```
Chi tiết kiến trúc: [docs/system-architecture.md](docs/system-architecture.md).

## Dữ liệu nằm ở đâu
- macOS: `~/Library/Application Support/2AM Chat/`
- Windows: `%APPDATA%\2AM Chat\`

`multichat-store.json`: tài khoản, cài đặt, workspace, mẫu tin, mã băm mật khẩu khoá (scrypt).
`notification-inbox.json`: Hộp tin gộp. `Partitions/acc-<id>/`: cookie, cache từng tài khoản.
Xoá tài khoản sẽ xoá luôn partition của nó (phần file Chromium còn giữ được dọn nốt ở lần mở app sau).
File cấu hình hỏng được sao lưu `.corrupt-<thời gian>`, không mất đăng nhập.

## Nâng cấp từ MultiChat
- Lần đầu mở 2AM Chat: thư mục `MultiChat` được đổi tên thành `2AM Chat` (giữ nguyên tài khoản, đăng nhập,
  Hộp tin gộp). Nếu không đổi tên được thì dùng tiếp thư mục cũ. Không bao giờ xoá dữ liệu.
- Mật khẩu proxy mã hoá bằng Keychain/DPAPI theo tên app → sau khi đổi tên có thể không đọc lại được. Khi đó
  tài khoản hiện "Proxy lỗi: không đọc được mật khẩu proxy đã lưu" và **không tải trang** (không lộ IP thật):
  mở *Sửa tài khoản* → nhập lại mật khẩu proxy.
- Favicon cũ (lưu dạng link) được tải lại qua proxy của tài khoản ở lần mở đầu tiên.

## An toàn
- Trang dịch vụ chạy sandbox, tách khỏi Node.js; chỉ nói chuyện với app qua kênh thông báo.
- Popup của tài khoản (đăng nhập, gọi video, kể cả ⌘/Ctrl/Shift + bấm link) luôn dùng đúng phiên + proxy của tài khoản đó;
  trang không tự đặt được kiểu cửa sổ nguy hiểm (kiosk, trong suốt, luôn trên cùng, không đóng được) qua `window.open`,
  và không mượn được popup cùng tên đang mở của tài khoản khác.
- Session của tài khoản bị chặn mạng cho tới khi áp proxy xong — proxy lỗi / không đọc được mật khẩu thì vẫn chặn.
- Giao diện app không tự tải gì từ mạng: session mặc định bị chặn mạng, CSP chỉ cho ảnh `data:`; favicon và ảnh
  người gửi được tải qua proxy của tài khoản rồi chuyển thành data URL (giới hạn dung lượng; tối đa 4 lượt tải cùng lúc,
  còn lại xếp hàng; lỗi mạng không bị nhớ nên lần sau tải lại).
- Mật khẩu proxy đã lưu chỉ dùng lại cho đúng proxy cũ: đổi địa chỉ/cổng/tài khoản proxy phải nhập lại mật khẩu.
- Dịch vụ chat không thể tự chuyển khung tài khoản sang domain lạ — link lạ mở bằng trình duyệt.
- Camera/micro/thông báo chỉ cấp cho đúng domain của tài khoản. App không cấp quyền vị trí: vị trí các
  dịch vụ hiển thị là họ đoán theo IP mạng (muốn đổi thì dùng proxy).
- Khi app khoá, mọi kênh IPC (trừ mở khoá), menu, khay và nội dung thông báo đều bị chặn; popup của tài khoản
  bị ẩn và bỏ khỏi menu Cửa sổ (mở khoá thì hiện lại, không cướp focus), bàn phím chuyển về màn hình khoá
  (tự khoá khi rảnh không kéo app ra trước màn hình). Mỗi lúc chỉ kiểm tra một lần nhập mật khẩu.

## Giới hạn hiện tại
- Khoá app chỉ che giao diện; dữ liệu trên đĩa không mã hoá thêm. Cookie chưa mã hoá bằng Keychain
  (cần fuse `EnableCookieEncryption` qua `@electron/fuses`, chưa làm).
- Tài khoản đang ngủ không nhận tin/thông báo (vì vậy ngủ đông mặc định tắt).
- Hộp tin gộp chỉ có tin bắn ra **khi app đang chạy**; không đồng bộ lịch sử. Nội dung là phần xem trước của thông báo
  (có thể bị cắt). Tin ẩn nội dung (không có tên người gửi) chỉ xem và mở cuộc trò chuyện, không trả lời được.
- Trả lời: app chỉ chèn chữ khi trang còn giữ thông báo và focus được ô soạn tin. Trang vừa tải lại, thông báo đã hết hạn
  hoặc không tìm thấy ô chat → chép vào clipboard, bạn tự mở cuộc trò chuyện và dán. Việc mở đúng cuộc trò chuyện tuỳ từng web app.
- Hộp tin gộp gom theo tên người gửi/nhóm: hai người trùng tên (hoặc dịch vụ dùng tiêu đề thông báo chung chung) bị gom chung
  một cuộc trò chuyện, và trả lời luôn mở cuộc trò chuyện của tin **mới nhất** — luôn kiểm tra đúng người rồi mới bấm gửi.
- Badge đọc từ tiêu đề trang; dịch vụ không đưa số tin vào tiêu đề thì không có badge.
- Nhóm Bán hàng/Công việc chưa thử hết với tài khoản thật (nhãn "Thử nghiệm").
- Google đôi khi chặn đăng nhập trong trình duyệt nhúng.
- Relay proxy mở cổng trên 127.0.0.1 không mật khẩu: process khác trên cùng máy có thể dùng ké proxy.
- Chưa hỗ trợ chia sẻ màn hình trong cuộc gọi; chưa có tự cập nhật; chưa có bản điện thoại.

## Dự định
Kéo-thả sắp xếp, mã hoá cookie, tự cập nhật, đổi nơi lưu dữ liệu, ký số bản build.
