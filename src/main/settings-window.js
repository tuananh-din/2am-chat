'use strict';
/** Cửa sổ Cài đặt riêng (giống app macOS), chỉ mở một bản duy nhất. */
const path = require('path');
const { BrowserWindow } = require('electron');
const { uiWebPreferences, hardenUiWindow, windowBackground } = require('./main-window');

let settingsWindow = null;

function getSettingsWindow() {
  return settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : null;
}

function openSettingsWindow({ section } = {}) {
  const existing = getSettingsWindow();
  if (existing) {
    if (section) existing.webContents.send('settings:goto', section);
    existing.show();
    existing.focus();
    return existing;
  }

  const isMac = process.platform === 'darwin';
  const win = new BrowserWindow({
    width: 900,
    height: 640,
    minWidth: 720,
    minHeight: 460,
    title: 'Cài đặt',
    show: false,
    backgroundColor: windowBackground(),
    autoHideMenuBar: true,
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 16 } } : {}),
    webPreferences: uiWebPreferences()
  });
  settingsWindow = win;
  hardenUiWindow(win);
  win.once('ready-to-show', () => { if (!win.isDestroyed()) win.show(); });
  win.on('closed', () => { if (settingsWindow === win) settingsWindow = null; });

  const options = section ? { query: { section } } : {};
  win.loadFile(path.join(__dirname, '..', 'renderer', 'settings.html'), options)
    .catch((err) => console.error('[settings] Không tải được giao diện:', err.message));
  return win;
}

module.exports = { openSettingsWindow, getSettingsWindow };
