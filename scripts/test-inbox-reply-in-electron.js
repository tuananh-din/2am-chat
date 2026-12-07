'use strict';
/**
 * Kiểm thử thật trong Electron (Chromium) cho đường trả lời của Hộp tin gộp — không cần mạng, không mở dịch vụ thật:
 *   npx electron scripts/test-inbox-reply-in-electron.js
 * Cửa sổ ẩn chạy service-preload.js (sandbox + context isolation như tài khoản thật) với trang data: giả lập app chat.
 * Trang bắn Notification (đi qua shim của preload) → lấy id → insertReplyIntoConversation:
 *  1. onclick mở cuộc trò chuyện B + focus ô soạn (contenteditable) → chữ vào đúng ô B, ô của A không bị đụng.
 *  2. id lạ (trang đã tải lại / không còn thông báo) → not-opened.
 *  3. onclick không mở gì → no-composer, không chèn vào ô cũ.
 *  4. ô soạn là textarea → chèn được.  5. onclick focus ô tìm kiếm (<input>) → no-composer.
 *  6. chèn nhiều dòng vào contenteditable → đủ hai dòng, KHÔNG có sự kiện Enter/submit nào (không tự gửi).
 *  7. thông báo không có xử lý click → not-opened.  8. xử lý click bằng addEventListener → chèn được.
 *  9. trang tự đóng thông báo ngay → vẫn mở lại được cuộc trò chuyện từ Hộp tin gộp.
 * 10. listener { once: true } đã chạy / listener đã gỡ → not-opened (không còn ai xử lý click).
 */
const assert = require('assert');
const path = require('path');
const { app, BrowserWindow, ipcMain } = require('electron');
const { insertReplyIntoConversation } = require('../src/main/inbox-reply-inserter');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PAGE = `<!doctype html><meta charset="utf-8"><title>chat giả</title><body>
<div id="a" contenteditable="true"></div>
<div id="b" contenteditable="true" hidden></div>
<textarea id="t"></textarea>
<input id="search" type="search">
<script>
  window.fireNotification = (title, behaviour) => {
    const notification = new Notification(title, { body: 'tin mới' });
    if (behaviour === 'no-handler') return; // như thông báo tạo qua service worker: không ai xử lý click
    const onClick = () => {
      if (behaviour === 'open-b') {
        document.getElementById('a').hidden = true;
        document.getElementById('b').hidden = false;
        document.getElementById('b').focus();
      } else if (['open-textarea', 'listen-textarea', 'closed-textarea', 'listen-once'].includes(behaviour)) document.getElementById('t').focus();
      else if (behaviour === 'focus-search') document.getElementById('search').focus();
    };
    if (behaviour === 'listen-textarea') notification.addEventListener('click', onClick);
    else if (behaviour === 'listen-once') notification.addEventListener('click', onClick, { once: true });
    else if (behaviour === 'listen-removed') {
      notification.addEventListener('click', onClick);
      notification.removeEventListener('click', onClick);
    } else notification.onclick = onClick;
    if (behaviour === 'closed-textarea') notification.close(); // trang tự đóng thông báo ngay
  };
  document.getElementById('a').focus();
</script>`;

/** Trang đếm sự kiện Enter (keydown/keypress) và submit form: chèn trả lời không được kích hoạt cái nào. */
const PAGE_ENTER_COUNTER = `<!doctype html><meta charset="utf-8"><title>chat đếm Enter</title><body>
<form id="f"><div id="c" contenteditable="true"></div></form>
<script>
  window.counts = { enter: 0, submit: 0 };
  const countEnter = (e) => { if (e.key === 'Enter') window.counts.enter++; };
  document.addEventListener('keydown', countEnter, true);
  document.addEventListener('keypress', countEnter, true);
  document.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); window.counts.submit++; });
  window.fireNotification = (title) => {
    const notification = new Notification(title, { body: 'tin mới' });
    notification.onclick = () => document.getElementById('c').focus();
  };
  document.getElementById('c').focus();
</script>`;

async function run() {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'src', 'preload', 'service-preload.js'),
      sandbox: true, contextIsolation: true, nodeIntegration: false
    }
  });
  const wc = win.webContents;
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`);

  /** Bắn thông báo trong trang, chờ preload chuyển về main → trả id thông báo (như svc:notify của app). */
  const fire = (title, behaviour) => new Promise((resolve) => {
    const onNotify = (event, payload) => {
      if (event.sender !== wc || !payload || payload.title !== title) return;
      ipcMain.removeListener('svc:notify', onNotify);
      resolve(payload.id);
    };
    ipcMain.on('svc:notify', onNotify);
    wc.executeJavaScript(`window.fireNotification(${JSON.stringify(title)}, ${JSON.stringify(behaviour)})`);
  });
  const valueOf = (selector) => wc.executeJavaScript(
    `(() => { const node = document.querySelector(${JSON.stringify(selector)}); return node.isContentEditable ? node.textContent : node.value; })()`
  );
  // Cửa sổ ẩn không bao giờ có focus → chờ "trang đã hiện" ngắn thôi.
  const options = { timeoutMs: 1500, pollMs: 100, settleMs: 100, readyMs: 100 };

  const idB = await fire('Bình', 'open-b');
  assert.strictEqual(await insertReplyIntoConversation(wc, idB, 'Dạ còn ạ 🌹', options), 'inserted');
  assert.strictEqual(await valueOf('#b'), 'Dạ còn ạ 🌹', 'chữ vào ô soạn của cuộc trò chuyện vừa mở');
  assert.strictEqual(await valueOf('#a'), '', 'ô của cuộc trò chuyện cũ không bị đụng');

  assert.strictEqual(await insertReplyIntoConversation(wc, 'n-khong-ton-tai', 'x', options), 'not-opened');

  const idNoop = await fire('Chi', 'noop');
  assert.strictEqual(await insertReplyIntoConversation(wc, idNoop, 'không được chèn', options), 'no-composer');
  assert.strictEqual(await valueOf('#b'), 'Dạ còn ạ 🌹', 'trang không mở cuộc trò chuyện → không chèn vào ô đang mở');

  const idTextarea = await fire('Dung', 'open-textarea');
  assert.strictEqual(await insertReplyIntoConversation(wc, idTextarea, 'trả lời trong textarea', options), 'inserted');
  assert.strictEqual(await valueOf('#t'), 'trả lời trong textarea');

  const idSearch = await fire('Em', 'focus-search');
  assert.strictEqual(await insertReplyIntoConversation(wc, idSearch, 'x', options), 'no-composer');
  assert.strictEqual(await valueOf('#search'), '', 'ô tìm kiếm không phải ô soạn tin');

  const idNoHandler = await fire('Giang', 'no-handler');
  assert.strictEqual(await insertReplyIntoConversation(wc, idNoHandler, 'x', options), 'not-opened', 'không ai xử lý click → không đoán');

  for (const behaviour of ['listen-textarea', 'closed-textarea']) {
    await wc.executeJavaScript(`document.getElementById('t').value = ''; document.activeElement.blur();`);
    const id = await fire(`Khánh ${behaviour}`, behaviour);
    assert.strictEqual(await insertReplyIntoConversation(wc, id, behaviour, options), 'inserted', `${behaviour}: vẫn mở được cuộc trò chuyện`);
    assert.strictEqual(await valueOf('#t'), behaviour);
  }
  const idOnce = await fire('Lan', 'listen-once');
  assert.strictEqual(await insertReplyIntoConversation(wc, idOnce, '!', options), 'inserted');
  assert.strictEqual(await insertReplyIntoConversation(wc, idOnce, 'x', options), 'not-opened', 'listener { once } đã chạy → hết xử lý click');
  const idRemoved = await fire('Minh', 'listen-removed');
  assert.strictEqual(await insertReplyIntoConversation(wc, idRemoved, 'x', options), 'not-opened', 'listener đã gỡ → không còn xử lý click');

  // Quy tắc cốt lõi: không bao giờ tự gửi. Chèn nhiều dòng phải đủ chữ mà không phát Enter/submit nào.
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE_ENTER_COUNTER)}`);
  const idMulti = await fire('Hà', 'open-composer');
  assert.strictEqual(await insertReplyIntoConversation(wc, idMulti, 'dòng 1\ndòng 2', options), 'inserted');
  await delay(200);
  const multi = await wc.executeJavaScript(
    `(() => ({ text: document.getElementById('c').innerText, counts: window.counts }))()`
  );
  assert.ok(multi.text.includes('dòng 1') && multi.text.includes('dòng 2'), `đủ hai dòng: ${JSON.stringify(multi.text)}`);
  assert.ok(/dòng 1\s*\n\s*dòng 2/.test(multi.text), `hai dòng cách nhau bằng xuống dòng: ${JSON.stringify(multi.text)}`);
  assert.deepStrictEqual(multi.counts, { enter: 0, submit: 0 }, 'không phát Enter/submit nào → không tự gửi');

  console.log('inbox-reply-in-electron: chèn đúng ô, id lạ, onclick không mở gì, textarea, bỏ qua ô tìm kiếm, '
    + 'không có xử lý click, addEventListener, thông báo đã đóng, nhiều dòng không tự gửi OK');
}

app.whenReady()
  .then(run)
  .then(() => app.exit(0), (err) => {
    console.error(err);
    app.exit(1);
  });
