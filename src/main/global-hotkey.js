'use strict';
/** Phím tắt toàn cục gọi/ẩn 2AM Chat từ app khác (chọn trong Cài đặt > Bảo mật & phím tắt). */
const { app, globalShortcut } = require('electron');
const { HOTKEY_PRESETS } = require('./store-schema');

let current = '';
app.on('will-quit', () => globalShortcut.unregisterAll());

/**
 * @param {string} accelerator một trong HOTKEY_PRESETS hoặc '' (tắt)
 * @param {() => void} onTrigger
 * @returns {boolean} false nếu phím đã bị app khác giữ
 */
function applyGlobalHotkey(accelerator, onTrigger) {
  const next = HOTKEY_PRESETS.includes(accelerator) ? accelerator : '';
  if (next === current) return true;
  if (current) globalShortcut.unregister(current);
  current = '';
  if (!next) return true;
  const ok = globalShortcut.register(next, onTrigger);
  if (ok) current = next;
  else console.warn(`[hotkey] ${next} đang được app khác dùng`);
  return ok;
}

module.exports = { applyGlobalHotkey };
