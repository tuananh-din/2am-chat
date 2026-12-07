'use strict';
/**
 * App đổi tên MultiChat → 2AM Chat nên thư mục dữ liệu mặc định của Electron cũng đổi theo tên app
 * (macOS: ~/Library/Application Support/<tên>, Windows: %APPDATA%\<tên>). Để không mất tài khoản đã đăng nhập:
 * - Chưa có thư mục mới, còn thư mục cũ có dữ liệu → đổi tên thư mục cũ thành thư mục mới.
 * - Thư mục mới đã tồn tại nhưng chưa có dữ liệu app (vd hệ thống tạo sẵn) → dùng tiếp thư mục cũ.
 * Không bao giờ xoá gì. Phải gọi trước mọi thứ dùng userData (khoá một phiên bản, session, store).
 */
const fs = require('fs');
const path = require('path');

const LEGACY_DIR_NAME = 'MultiChat';
const STORE_FILE = 'multichat-store.json';

/** @returns {'none'|'moved'|'legacy'} */
function adoptLegacyUserData(app) {
  const current = app.getPath('userData');
  const legacy = path.join(app.getPath('appData'), LEGACY_DIR_NAME);
  if (path.resolve(current) === path.resolve(legacy)) return 'none';
  if (!fs.existsSync(path.join(legacy, STORE_FILE)) || fs.existsSync(path.join(current, STORE_FILE))) return 'none';
  if (!fs.existsSync(current)) {
    try {
      fs.renameSync(legacy, current);
      return 'moved';
    } catch (err) {
      console.warn('[data] Không đổi tên được thư mục dữ liệu cũ, dùng tiếp tại chỗ:', err.message);
    }
  }
  app.setPath('userData', legacy);
  return 'legacy';
}

module.exports = { adoptLegacyUserData };
