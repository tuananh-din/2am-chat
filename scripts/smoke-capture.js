'use strict';
/**
 * Chạy thử app rồi tự chụp từng cửa sổ/web view ra PNG (không cần quyền ghi màn hình của macOS).
 * Cách dùng:
 *   MULTICHAT_USER_DATA=/tmp/thu SMOKE_OUT=/tmp/thu-shots ./node_modules/.bin/electron scripts/smoke-capture.js
 * In ra mọi lỗi console của giao diện để phát hiện lỗi JavaScript.
 * Lần lượt: mở từng bảng của cửa sổ chính (⌘K, Hộp tin gộp + cuộc trò chuyện đầu tiên mở ở khung phải, mẫu tin — mở trên
 * Hộp tin gộp nên chèn vào trang ở khung phải) → mở Cài đặt và đi qua từng mục → chụp tất cả.
 */
const fs = require('fs');
const path = require('path');
const { app, webContents, BrowserWindow, nativeTheme } = require('electron');

// SMOKE_THEME=dark|light: chụp giao diện ở chế độ tối/sáng bất kể cài đặt máy.
if (process.env.SMOKE_THEME) nativeTheme.themeSource = process.env.SMOKE_THEME;

const OUT_DIR = process.env.SMOKE_OUT || path.join(process.cwd(), 'smoke-shots');
const START_AT_MS = 7000;
const STEP_MS = 900;
const PANELS = ['ui:open-palette', 'ui:open-inbox', 'ui:open-quick-replies'];
const SECTIONS = ['general', 'accounts', 'workspaces', 'notifications', 'quickReplies', 'performance', 'storage', 'security', 'shortcuts', 'about'];

fs.mkdirSync(OUT_DIR, { recursive: true });

app.on('web-contents-created', (_event, wc) => {
  wc.on('console-message', (_e, level, message, line, sourceId) => {
    const isUi = String(sourceId).startsWith('file://');
    if (isUi || level >= 3) console.log(`[console:${isUi ? 'ui' : 'page'}:${level}] ${message} (${sourceId}:${line})`);
  });
  wc.on('preload-error', (_e, preloadPath, error) => console.log(`[preload-error] ${preloadPath}: ${error}`));
  wc.on('render-process-gone', (_e, details) => console.log(`[render-gone] ${wc.id}: ${details.reason}`));
});

require('../src/main/main');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function capture(wc, label) {
  try {
    const url = wc.getURL();
    // stayAwake: cửa sổ bị che (app chạy nền) vẫn được vẽ lại trước khi chụp.
    wc.invalidate();
    const image = await wc.capturePage(undefined, { stayHidden: true, stayAwake: true });
    const base = url.startsWith('file://') ? path.basename(new URL(url).pathname, '.html') : new URL(url).hostname;
    const name = `${label || wc.id}-${base}.png`;
    fs.writeFileSync(path.join(OUT_DIR, name), image.toPNG());
    console.log(`[shot] ${name} ${image.getSize().width}x${image.getSize().height} title="${wc.getTitle()}"`);
  } catch (err) {
    console.log(`[shot-failed] ${wc.id}: ${err.message}`);
  }
}

/** Cửa sổ chính = BrowserWindow đang tải index.html. */
function mainUi() {
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().endsWith('/index.html'));
  return win ? win.webContents : null;
}

async function run() {
  await wait(START_AT_MS);
  const ui = mainUi();
  if (ui) {
    for (const channel of PANELS) {
      ui.send(channel);
      await wait(STEP_MS);
      await capture(ui, `main-${channel.replace('ui:open-', '')}`);
      if (channel === 'ui:open-inbox') {
        // Hộp tin gộp: mở cuộc trò chuyện đầu tiên (nếu có tin) → trang chat hiện ở khung phải.
        const opened = await ui.executeJavaScript("(() => { const row = document.querySelector('.inbox-row'); if (row) row.click(); return Boolean(row); })()")
          .catch(() => false);
        if (opened) {
          await wait(STEP_MS);
          await capture(ui, 'main-inbox-thread');
        }
      }
      await ui.executeJavaScript('window.Overlay && window.Overlay.close()').catch((err) => console.log(`[overlay-close] ${err.message}`));
      await wait(200);
    }
    // Hộp tin gộp vẫn đang mở → quay lại tài khoản đầu tiên để cuối bài chụp được trang của nó ở vùng nội dung bình thường.
    await ui.executeJavaScript("document.querySelector('#account-list .account-item')?.click()").catch(() => {});
    await wait(STEP_MS);
    // Màn hình khoá: vẽ thử bằng state giả (không khoá thật), chụp rồi gỡ.
    await ui.executeJavaScript("window.LockScreen.render({ lock: { locked: true, hasPassword: true, touchId: false }, settings: { lockTouchId: false } })");
    await wait(STEP_MS);
    await capture(ui, 'main-lock');
    await ui.executeJavaScript("window.LockScreen.render({ lock: { locked: false } })");
  } else {
    console.log('[smoke] Không tìm thấy cửa sổ chính');
  }

  const settings = require('../src/main/settings-window').openSettingsWindow({ section: 'general' });
  await wait(2500);
  for (const section of SECTIONS) {
    settings.webContents.send('settings:goto', section);
    await wait(STEP_MS);
    const heading = await settings.webContents.executeJavaScript(
      "(document.querySelector('#settings-section h1') || {}).textContent + ' · ' + document.getElementById('settings-section').innerText.length + ' ký tự'"
    ).catch((err) => `lỗi: ${err.message}`);
    console.log(`[dom] ${section}: ${heading}`);
    await capture(settings.webContents, `settings-${section}`);
  }

  for (const wc of webContents.getAllWebContents()) {
    if (!wc.getURL().startsWith('file://')) await capture(wc);
  }
  app.quit();
}

app.whenReady().then(() => run().catch((err) => {
  console.log(`[smoke-error] ${err.stack || err}`);
  app.quit();
}));
