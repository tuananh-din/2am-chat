# Kiến trúc 2AM Chat (v0.3.2)

(Tên cũ MultiChat. Tên nội bộ giữ nguyên: `multichat-store.json`, `MULTICHAT_USER_DATA`, partition `persist:acc-<id>`.)

## Mô hình tiến trình
```
BrowserWindow (cửa sổ chính)
├── webContents riêng của cửa sổ  → renderer/index.html (sidebar 76px + topbar 48px, lớp phủ, trang Hộp tin gộp, màn hình khoá)
└── contentView
    ├── WebContentsView acc-1  (partition persist:acc-1, preload service-preload.js, proxy riêng)
    ├── WebContentsView acc-2  …   (tài khoản đang ngủ: không có view)
    └── chỉ view của tài khoản đang chọn được setVisible(true); đang xem Hộp tin gộp thì không view nào hiện
BrowserWindow popup của tài khoản (đăng nhập, gọi video) → cùng partition + preload với tài khoản

BrowserWindow (Cài đặt) → renderer/settings.html
Tray (khay Windows / số trên thanh menu macOS)
Relay SOCKS5 cục bộ 127.0.0.1:<port ngẫu nhiên>  ← một relay cho mỗi tài khoản có proxy cần mật khẩu
```
- View đặt ở `contentAreaBounds()`; hằng số trong `main-window.js` khớp biến CSS `--sidebar-w`, `--topbar-h`.
- Renderer mở hộp thoại/bảng → gửi `ui:overlay true` → main ẩn view. App khoá → `views.setLocked(true)` ẩn mọi view
  + popup (`account-child-windows.js`, mở khoá hiện lại bằng `showInactive`) và chuyển focus bàn phím về giao diện.
- Hộp tin gộp đang mở (`store.inboxOpen`) → `visibleId()` trả `null` → mọi view ẩn, bàn phím về giao diện app
  (`focusActive()` không có view hiện thì `win.webContents.focus()`). Rời trang → `visibleId()` = tài khoản đang chọn.
- Giao diện (index.html, settings.html) chạy trong **session mặc định**, bị chặn mạng hoàn toàn
  (`default-session-network-guard.js`: huỷ mọi request http/https/ws/wss) + CSP `img-src 'self' data:`.
- `backgroundThrottling: false` để tài khoản đang ẩn (nhưng còn thức) vẫn nhận tin kịp thời.

## Luồng dữ liệu
```
AppStore (JSON) ──'changed'──► scheduler.noteActive · views.sync() · menu · badge Dock/taskbar/khay · state xuống UI (gộp)
views ──'indicators-changed'──► badge + state xuống UI  (badge, favicon, lastUrls giữ trong bộ nhớ, kể cả khi ngủ)
inbox ──'changed'──► state (inboxUnread) + 'inbox:changed' (gộp chung lần gửi state, trễ 30 ms)
UI ──invoke──► ipc-handlers(-features) ──► account-actions / account-feature-actions ──► AppStore / views / inbox / lock
```
`getState()` = `buildState()` trong `app-state-snapshot.js`: ảnh chụp đầy đủ; proxy chỉ có `hasPassword`, không có mật khẩu.

## Store v2 (`multichat-store.json`)
`{ version: 2, accounts, activeId, activeWorkspaceId, inboxOpen, settings, pendingDeletes, workspaces, quickReplies, security }`
- `inboxOpen` (boolean, mặc định `false`): đang xem Hộp tin gộp toàn màn hình. Chỉ nhận `true` thật và khi có ≥ 1 tài khoản
  (`app-store.js`). `setInboxOpen(true)` không làm gì khi chưa có tài khoản. `setActive(id)` và `addAccount` tự tắt cờ;
  xoá tài khoản cuối thì tắt. Lưu xuống đĩa → mở lại app vẫn ở Hộp tin gộp. Renderer crash (`render-process-gone`
  của cửa sổ chính, `main.js`) cũng tắt cờ. `buildState()` gửi `inboxOpen` xuống giao diện.
- Mọi trường qua `store-schema.js` (lọc id `^[a-f0-9]{6,32}$`, màu hex, URL https, giờ HH:MM, giới hạn độ dài).
- `faviconUrl`: chỉ data URL ảnh base64 ≤ 60 000 ký tự (bản cũ lưu https URL → bị bỏ, tải lại qua proxy).
- Tài khoản đang mở luôn thuộc workspace đang xem: nhân bản sang workspace khác thì chuyển workspace; chuyển/xoá
  tài khoản đang mở thì chọn tài khoản đầu tiên còn hiện (hoặc không chọn gì).
- Account: `id, serviceId, name, url, color, muted, faviconUrl, label, workspaceId, alwaysAwake, hidePreview, proxy`.
- Proxy: `{ type: none|http|socks5, host, port, username, passwordEnc ('v1:'+base64 safeStorage), blockWebRtc }`.
- Ghi: file tạm → fsync → rename (0600). Đọc lỗi → sao lưu `.corrupt-<ts>`, không ghi đè.

## Ngủ đông
- `account-sleep-policy.js` (hàm thuần) → tập tài khoản thức: đang mở + Luôn thức + đang kiểm tra định kỳ luôn thức;
  còn lại thức nếu dùng trong `sleepAfterMinutes`, ưu tiên gần nhất, tổng ≤ `maxAwake`. Tắt ngủ đông = tất cả thức
  (trừ tài khoản bấm "Ngủ ngay").
- `account-sleep-scheduler.js`: tick 30 giây; kiểm tra định kỳ đánh thức lần lượt từng tài khoản ~2 phút
  (bỏ qua tài khoản người dùng bấm "Ngủ ngay").
- `views.sync()` tạo/huỷ view theo tập thức; ngủ thì nhớ URL (`lastUrls`), thức lại mở đúng trang đó.

## Proxy
1. `account-view-factory` dựng view (chưa tải trang) → `failClosed(ses)` (proxy `http://127.0.0.1:9`: mọi request
   ra Internet đều lỗi) → `applyProxy(ses, …)` → rồi mới `loadURL`. Chỉ sau bước này tài khoản mới vào `proxyReady`;
   nút Trang chủ (`navigate('home')`) bị từ chối khi chưa sẵn sàng. Áp lỗi → session vẫn bị chặn.
2. Không mật khẩu: `ses.setProxy({ proxyRules: 'http://host:port' | 'socks5://host:port' })`.
3. Có mật khẩu: `socks5-auth-relay` mở cổng 127.0.0.1, đăng nhập proxy thật (SOCKS5 RFC1929 hoặc HTTP CONNECT +
   Basic) → view dùng `socks5://127.0.0.1:<port>`.
4. Lỗi áp proxy / giải mã mật khẩu (`readProxyPassword` ném lỗi khi có mật khẩu mà không giải mã được, vd sau khi
   đổi tên app) → `proxyError`, **không tải trang**. WebRTC: `disable_non_proxied_udp` (cả popup).
5. Đổi proxy → `restartView` (dừng relay cũ, `closeAllConnections`). Nút Kiểm tra dùng partition tạm trong bộ nhớ.
6. Mỗi lần `applyProxy` có số thế hệ theo key: lần áp cũ chạy dở bị huỷ (`err.stale`), relay vừa mở cho nó bị đóng,
   không ghi đè cấu hình mới.
7. Mật khẩu đã lưu chỉ được dùng lại (Lưu / Kiểm tra) khi host + cổng + tài khoản proxy không đổi.
8. Relay: trình duyệt bỏ kết nối trong lúc chờ upstream → đóng luôn upstream; upstream nhận kết nối rồi im lặng →
   hết 15 giây thì đóng. Nút Kiểm tra proxy chạy lần lượt (dùng chung partition + relay `test`).

## Thông báo
1. `service-preload.js` thay `window.Notification` / `showNotification` của trang; icon chuyển thành data URL
   (blob) hoặc https URL.
2. `svc:notify` → main xác định tài khoản theo `event.sender` (không tin id trang gửi); tối đa 10 thông báo /
   10 giây / tài khoản, icon > 400 KB bị bỏ.
3. `notification-avatar-fetcher` tải ảnh qua session của tài khoản (đi qua proxy): đọc body theo luồng có giới hạn
   (2 MB ảnh, 256 KB favicon), tối đa 4 lượt tải cùng lúc (còn lại xếp hàng, tối đa 32), hết giờ 2,5 giây (ảnh thông báo)
   / 8 giây (favicon); thu 96px (Hộp tin gộp lưu 48px). Cache LRU 200 theo session; lỗi mạng/hết giờ/5xx không cache.
   Favicon cũng đi đường này, ưu tiên ứng viên PNG → PNG 64px (ICO/SVG không giải mã được thì giữ nguyên nếu nhỏ).
4. `NotificationDispatcher`: đọc lại tài khoản sau khi tải ảnh (có thể vừa bị xoá/tắt xem trước) → lưu vào Hộp tin gộp
   (nếu `saveInbox`; tắt xem trước thì tiêu đề/nội dung để rỗng; lưu trước bước tắt tiếng nên tài khoản tắt tiếng vẫn có tin) →
   kiểm tra tắt tiếng / Không làm phiền / lịch workspace → hiện thông báo hệ thống (ẩn nội dung khi cấm xem trước hoặc app đang khoá).
5. Click (`onClick(accountId, id, title)` trong main.js) → `cancelInboxReply`, hiện cửa sổ; nếu app không khoá →
   `actions.openNotification` (`account-feature-actions.js`): chỉ cuộc trò chuyện của tin được đánh dấu đã đọc
   (`title` = đúng giá trị lưu trong Hộp tin gộp; `''` khi ẩn nội dung), rồi mở tài khoản không đánh dấu cả tài khoản,
   và gọi `onclick` của trang. Khoá app thì không làm gì thêm.
6. `service-preload` cũng đặt `window.__mcNotificationClick(id)`: gọi xử lý click (`onclick` hoặc `addEventListener('click')`)
   của thông báo trong registry (tối đa 200; thông báo trang đã `close()` vẫn được giữ để mở lại tin cũ), trả `true` chỉ khi
   có xử lý để gọi (thông báo tạo qua `showNotification` không có → `false`). Hộp tin gộp dùng hàm này để mở đúng cuộc trò chuyện.

## Hộp tin gộp (trước: Hộp thông báo chung)
Trang toàn màn hình (`#inbox-page`, `window.InboxPanel = { update, isOpen, focusSearch, insertText }`) thay cho hộp thoại cũ.
Mở bằng mục ghim `#inbox-nav` đầu thanh bên (có badge chưa đọc), ⌘⇧U / Ctrl+Shift+U, menu ứng dụng hoặc ⌘K.
Nút nhỏ ở đáy thanh bên (`#inbox-btn`) đã bỏ. Topbar ở chế độ này: tiêu đề + số chưa đọc, "Đánh dấu đã đọc", "Xoá hết"
(hỏi xác nhận); các nút điều hướng tài khoản (`.account-only`) bị ẩn.
- **Lưu**: `NotificationInboxStore` → `notification-inbox.json` (`{version: 1, entries}`); mục `{id, accountId, notificationId, title, body, icon, time, read}`.
  Tối đa 500 mục / 30 ngày; ghi trễ 1,5 giây sau mỗi thay đổi. Chỉ tin đã bắn thông báo khi app đang chạy; không đồng bộ lịch sử.
- **Gom**: `inbox-conversation-grouping.js` (hàm thuần) — khoá cuộc trò chuyện `accountId|title`. Tiêu đề rỗng (ẩn nội dung)
  gom một mục cho mỗi tài khoản và không trả lời được. Lọc theo tài khoản + tìm không dấu (tiêu đề, nội dung, tên tài khoản).
- **Đã đọc**: chỉ cuộc trò chuyện được mở/trả lời mới đánh dấu đã đọc (không phải cả tài khoản). Chọn cuộc trò chuyện
  chưa đọc → `inbox:mark-conversation-read`; "Mở cuộc trò chuyện" → `inbox:open` → `openFromInbox` (`account-feature-actions.js`):
  `inbox.markRead({accountId, title})` → `activate(tài khoản, {markAccountRead: false})` (rời trang, mở, đánh thức)
  → gọi `__mcNotificationClick`.
  Bấm thông báo hệ thống → `openNotification` cũng chỉ đánh dấu đã đọc cuộc trò chuyện của tin đó (cùng `openFromInbox`).
  Mở tài khoản theo cách khác (thanh bên, khay, menu, Ctrl+Tab → `activate`, mặc định `markAccountRead = true`) vẫn
  đánh dấu đã đọc **toàn bộ** thông báo của tài khoản đó.
- **Trang giữ trạng thái**: cuộc trò chuyện đang chọn và nháp trả lời giữ khi chuyển tài khoản. Quay lại trang: focus
  nháp nếu có, không thì ô tìm. Khoá app → gỡ hẳn nội dung trang khỏi DOM.

### Bàn phím và focus
| Thao tác | Kết quả |
|---|---|
| ⌘⇧U / Ctrl+Shift+U (hoặc menu, ⌘K) | Chưa mở: đóng hộp thoại đang mở rồi `inbox:show`. Đang mở: đưa con trỏ vào ô tìm. Chưa có tài khoản: toast, không mở |
| Bấm tài khoản (kể cả tài khoản đang mở), "Mở cuộc trò chuyện", trả lời, thêm tài khoản | Rời trang (`setActive` / `addAccount` tắt `inboxOpen`) |
| Ctrl+Tab / Ctrl+Shift+Tab khi đang ở trang | `activateOffset(±1)` → tài khoản đầu / cuối danh sách, rời trang |
| Tải lại, zoom, DevTools trang, điều hướng (menu) | Không làm gì: `actions.shownAccountId()` = `null` khi đang ở trang (Ctrl+R không đụng trang ẩn) |
| ⌘J / ⌘K chèn mẫu tin khi đang ở trang | `InboxPanel.insertText` → ô trả lời của cuộc trò chuyện đang chọn; chưa chọn → toast cảnh báo |
| Mẫu tin khi không ở trang | `quick-reply:insert` → `insertQuickReply` từ chối nếu view đang ẩn (không chèn vào trang ẩn) |

### Luồng trả lời
```
Trang: "Chèn vào ô chat" hoặc Ctrl/⌘+Enter → invoke inbox:reply(entryId, text)   (entryId = tin mới nhất; ô trả lời xoá chữ, main mở tài khoản = rời trang)
 → main replyFromInbox (account-feature-actions.js)
     text rỗng → lỗi; mục/tài khoản không còn hoặc tiêu đề rỗng → chép clipboard (copied, not-opened)
     replySeq++ · views.setOverlay(false) · openFromInbox(entry) (rời trang, chỉ đánh dấu đã đọc cuộc trò chuyện đó,
                   showMainWindow, activate(tài khoản, {markAccountRead: false}), scheduler.wake)
     isStillTarget = đúng lần trả lời mới nhất (bấm thông báo hệ thống → cancelInboxReply) && views.visibleId() === tài khoản
                     (không hộp thoại phủ, không khoá, không đang ở trang) && cửa sổ còn focus && chưa bấm/gõ trong trang (input-event)
     → insertReplyIntoConversation(wc, notificationId, text, {isStillTarget})   (inbox-reply-inserter.js)
         1. trang sẵn sàng? (chưa destroy, có URL, main frame không đang tải) — không → not-opened
         2. chờ ≤ 500 ms tới khi trang hiện + có focus (trang tự focus ô cũ xong trước khi blur)
         3. !isStillTarget → interrupted · blur ô đang gõ → window.__mcNotificationClick(id) (userGesture) — false → not-opened
         4. poll 150 ms, hạn 2 500 ms theo đồng hồ (gồm cả lúc chờ ổn định); mỗi vòng !isStillTarget → interrupted;
            đợi activeElement là contentEditable hoặc TEXTAREA (bỏ INPUT, bỏ disabled/readOnly)
         5. thấy → chờ 250 ms, kiểm tra lại → isStillTarget lần cuối → wc.focus() + wc.insertText(text) → inserted
         6. hết hạn → no-composer · mỗi script quá 1,5 s (trang treo) = false · insertText lỗi → insert-failed,
            quá 1,5 s → insert-uncertain (lệnh đã tới trang, chữ có thể vào sau)
     inserted → {status:'inserted'}
     khác     → clipboard.writeText(text) → {status:'copied', reason: not-opened|no-composer|interrupted|insert-failed|insert-uncertain}
 → renderer: không chèn được (hoặc lỗi IPC) thì `restoreDraft` trả chữ về ô trả lời của cuộc trò chuyện đó (không mất chữ)
   → toast: đã chèn (nhắc kiểm tra đúng cuộc trò chuyện rồi mới gửi) · đã dừng vì bạn chuyển việc khác (đã chép)
   · trang chậm, có thể đã chèn (kiểm tra trước khi dán) · chưa chèn được (đã chép, mở cuộc trò chuyện rồi Ctrl+V)
```
Không bao giờ gửi: không có bước bấm Enter/submit nào (`insertText` nhiều dòng không phát keydown Enter — có test).
Không focus view bị ẩn: view ẩn vẫn nhận phím gõ, nên người dùng rời đi giữa chừng thì dừng hẳn (interrupted), không chèn.

| Module | Vai trò |
|---|---|
| `src/main/inbox-reply-inserter.js` | Đường chèn trả lời (bước 1–5). Không require Electron → test bằng node |
| `src/main/notification-inbox-store.js` | Lưu / đọc / đánh dấu đã đọc theo mục, tài khoản, cuộc trò chuyện |
| `src/main/account-feature-actions.js` | `openInboxEntry`, `openNotification` (bấm thông báo hệ thống), `replyFromInbox`, `openFromInbox`, `insertQuickReply` |
| `src/main/ipc-handlers-features.js` | Kênh `inbox:*` (gồm `inbox:show`) |
| `src/preload/service-preload.js` | `window.__mcNotificationClick(id)` |
| `src/renderer/notification-inbox-panel.js` | Controller trang toàn màn hình: cột trái (danh sách, tìm, lọc), toast kết quả, `window.InboxPanel` (topbar của trang: `sidebar-and-topbar.js`, nút: `main-window-app.js`) |
| `src/renderer/inbox-conversation-row.js` | Một dòng cuộc trò chuyện ở cột trái: ảnh người gửi / avatar, tên, giờ, xem trước, số chưa đọc, tên tài khoản |
| `src/renderer/inbox-thread-view.js` | Cột phải: bong bóng tin, ô trả lời, nháp giữ theo cuộc trò chuyện |
| `src/renderer/inbox-conversation-grouping.js` | Gom và lọc cuộc trò chuyện |
| `src/renderer/text-search-normalize.js` | Tìm không dấu |
| `src/renderer/unified-inbox-panel.css` | Giao diện bảng |

## Khoá app
- Mật khẩu: scrypt (N=16384, 32 byte) + salt, so sánh `timingSafeEqual`; sai 5 lần → chờ tăng dần;
  mỗi lúc chỉ kiểm tra một lần thử (gửi song song không lách được bộ đếm).
- Touch ID: `systemPreferences.promptTouchID`. Tự khoá: khi mở app, rảnh N phút (`powerMonitor.getSystemIdleTime`),
  khoá màn hình / ngủ máy.
- Khi khoá: IPC chỉ cho `state:get`, `lock:unlock`, `lock:touch-id`; menu, khay, click thông báo đều không làm gì;
  cửa sổ Cài đặt bị đóng; popup tài khoản bị ẩn + bỏ khỏi menu Cửa sổ (kể cả popup mở ra hoặc gọi show() trong lúc
  khoá; mở khoá hiện lại bằng `showInactive`, popup đang thu nhỏ thì thu nhỏ lại).
- Focus: khoá chỉ chuyển bàn phím về giao diện khi cửa sổ đang được focus (`webContents.focus()` trên macOS kéo app
  ra trước); cửa sổ được focus lại thì `focusActive()` làm nốt.

## Kênh IPC
| Kênh | Chiều | Ghi chú |
|------|-------|---------|
| `state:get` | UI → main | ảnh chụp state |
| `account:activate/add/rename/update/set-muted/move/duplicate/edit/remove-confirm/clear-cache/navigate` | UI → main | id kiểm tra regex |
| `account:set-proxy/test-proxy/sleep/wake`, `performance:measure` | UI → main | |
| `workspace:add/update/remove/activate`, `quick-reply:save/remove/insert` | UI → main | |
| `inbox:list/open/mark-read/clear`, `lock:unlock/touch-id/now/set-password/remove-password` | UI → main | |
| `inbox:show` | UI → main (invoke) | Mở Hộp tin gộp toàn màn hình (`actions.showInbox()` → `setInboxOpen(true)`); không có tài khoản thì không mở. Whitelist trong `ui-preload.js` |
| `inbox:reply` | UI → main (invoke) | `(entryId, text)` → `{status:'inserted'}` \| `{status:'copied', reason}` (not-opened, no-composer, interrupted, insert-failed, insert-uncertain; luôn chép clipboard). Text rỗng → lỗi |
| `inbox:mark-conversation-read` | UI → main (invoke) | `(accountId, title)` khớp đúng tiêu đề đã lưu; accountId không hợp lệ thì bỏ qua (không đánh dấu tất cả) |
| `settings:update/open`, `storage:measure/open-folder` | UI → main | `settings:update` trả cảnh báo (vd phím tắt bị chiếm) |
| `ui:overlay`, `account:context-menu`, `workspace:menu`, `ui:taskbar-badge` | UI → main (send) | |
| `state:changed`, `ui:request-add/edit`, `ui:open-palette/inbox/quick-replies`, `inbox:changed`, `settings:goto` | main → UI | |
| `svc:notify`, `svc:notify-close` | trang dịch vụ → main | tài khoản xác định theo webContents gửi |

Kênh UI chỉ nhận từ webContents cửa sổ chính / Cài đặt (`isTrustedSender`) và qua cổng khoá.

## Windows
- Đóng cửa sổ = ẩn xuống khay (tắt được), bóng thông báo lần đầu. Thoát hẳn từ khay/menu.
- Badge taskbar: renderer vẽ số lên canvas (`taskbar-badge-painter.js`) → `ui:taskbar-badge` → `setOverlayIcon`
  (main kiểm tra data URL PNG ≤ 20 KB).

## Vòng đời web view (`account-view-events.js`)
- Badge về 0 trễ 3 giây. Lỗi tải/crash: tự tải lại tối đa 6 lần, trễ gấp đôi (tối đa 5 phút).
- Video toàn màn hình: view phủ toàn cửa sổ. `beforeunload` bị bỏ qua để Tải lại luôn chạy.
- Ngủ/xoá: view `close()`, popup `destroy()` (không chờ beforeunload; cả popup bị đóng vì chuyển hướng ra ngoài). Xoá tài khoản: chờ mọi webContents huỷ hẳn
  (tối đa 3 giây) → xoá dữ liệu phiên + thư mục; id nằm trong `pendingDeletes` tới lần mở app sau dọn nốt.
- Favicon: `page-favicon-updated` (https hoặc data:image) → tải qua session tài khoản → data URL; lưu store lần đầu.

## Bảo mật
- Mọi webContents: `contextIsolation`, `sandbox`, không `nodeIntegration`. Giao diện dựng DOM bằng textContent.
- Cửa sổ giao diện chặn `will-navigate` và popup; CSP chỉ cho script nội bộ, ảnh chỉ `data:`/nội bộ.
- Popup của trang dịch vụ (kể cả noopener khi ⌘/Ctrl/Shift/chuột giữa + bấm) nhận `webPreferences` của tài khoản
  (partition, preload, sandbox) qua `overrideBrowserWindowOptions` → không bao giờ rơi vào session mặc định.
- `POPUP_OPTIONS` ghi đè cứng mọi tuỳ chọn BrowserWindow mà chuỗi features của `window.open` có thể đặt (kiosk,
  alwaysOnTop, transparent, opacity, frame, closable, focusable, x/y…); khi app khoá popup được tạo với `show: false`.
- Electron giữ danh sách tên popup chung cho cả app (popup trùng tên được nạp vào cửa sổ cũ) → `account-child-windows`
  ghi tên popup thuộc tài khoản nào; tài khoản khác mở trùng tên bị từ chối.
- `safeOpenExternal` chỉ mở http/https/mailto/tel, tối đa 5 link / 10 giây.
- Quyền trang dịch vụ: notifications, media, ghi clipboard, fullscreen — chỉ cho origin thuộc `accountHosts(account)`.
- `strictNavigation`: khung chính chỉ điều hướng trong domain dịch vụ + trang đăng nhập chung; tắt cho
  dịch vụ hay chuyển domain/SSO: Shopee, TikTok Shop, Lazada, Pancake, Outlook, Slack, Teams, Lark, trang tuỳ chỉnh.

## Thêm dịch vụ mới
Thêm một dòng `svc(...)` vào `SERVICES` trong `src/main/services-catalog.js` (id, tên, URL, màu, nhóm,
strictNavigation, popupHosts). Badge lạ → regex trong `badge-title-parser.js` + ca test.

## Test
`npm run check`: cú pháp mọi file + `test-badge-title-parser`, `test-app-store` (v2, workspace của tài khoản đang mở,
favicon), `test-pure-policies` (ngủ đông, lịch, tìm không dấu), `test-socks5-auth-relay` (proxy giả SOCKS5/HTTP,
đúng/sai mật khẩu), `test-legacy-user-data-migration` (đổi thư mục MultiChat → 2AM Chat, không xoá dữ liệu),
`test-unified-inbox` (gom/lọc cuộc trò chuyện, đánh dấu đã đọc theo cuộc trò chuyện, bộ chèn với webContents giả),
`test-inbox-page-view-gating` (trang Hộp tin gộp: mọi view ẩn + bàn phím về giao diện; rời trang bằng bấm tài khoản / Ctrl+Tab;
menu tải lại và mẫu tin không đụng trang ẩn; mở từ trang chỉ đánh dấu đã đọc cuộc trò chuyện đó; bấm thông báo hệ thống
chỉ đánh dấu cuộc trò chuyện của tin — nhóm 5; bấm tài khoản đánh dấu cả tài khoản — nhóm 2),
`test-notification-click-conversation` (NotificationDispatcher với electron giả: onClick nhận đúng tiêu đề đã lưu vào hộp —
tắt hiện nội dung giữa chừng, app khoá lúc hiện, tin ẩn nội dung '', nhiều thông báo cùng lúc / cùng tag, tắt lưu tin),
`test-app-store-inbox-open-flag` (cờ `inboxOpen`: chỉ có tài khoản mới
mở được, chọn/thêm tài khoản thì rời, xoá tài khoản cuối thì tắt, lưu và đọc lại).
`npm run test:electron`: `test-inbox-reply-in-electron` trong cửa sổ Electron thật (service-preload + trang data: có ô soạn):
chèn đúng ô, id lạ → not-opened, onclick không mở gì → no-composer, input tìm kiếm không nhận chữ, không có sự kiện gửi.
`npm run smoke`: chạy app thật, mở từng bảng và mục Cài đặt, in lỗi console, chụp PNG.

## Thương hiệu & icon
- `scripts/generate-brand-icons.js` (chạy bằng Electron): vẽ logo từ SVG → `build/icon.png` (1024, lưới macOS),
  `build/icon-win.png` (512, tràn viền → .ico), `src/assets/app-icon.png` (Dock khi chạy dev), icon khay
  (template đen-trong suốt cho thanh menu macOS, bản màu cho Windows), `src/assets/brand-mark.svg` (logo trong giao diện).
- Đổi tên app: `legacy-user-data-migration.js` đổi tên thư mục `MultiChat` → `2AM Chat` lúc khởi động (không xoá gì;
  không đổi được thì dùng tiếp thư mục cũ). appId mới `com.local.twoamchat`.
