'use strict';
/**
 * Mã hoá bí mật (mật khẩu proxy) bằng safeStorage của hệ điều hành: Keychain (macOS), DPAPI (Windows).
 * Chuỗi lưu dạng "v1:<base64>"; giao diện không bao giờ nhận lại mật khẩu đã lưu.
 */
const { safeStorage } = require('electron');

const PREFIX = 'v1:';

function canEncrypt() {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function encryptSecret(text) {
  if (!text) return '';
  if (!canEncrypt()) throw new Error('Máy này chưa hỗ trợ lưu mật khẩu an toàn (Keychain/DPAPI) nên không lưu được mật khẩu proxy.');
  return PREFIX + safeStorage.encryptString(String(text)).toString('base64');
}

function decryptSecret(blob) {
  if (typeof blob !== 'string' || !blob.startsWith(PREFIX)) return '';
  try {
    return safeStorage.decryptString(Buffer.from(blob.slice(PREFIX.length), 'base64'));
  } catch (err) {
    console.warn('[secret-box] Không giải mã được mật khẩu đã lưu:', err.message);
    return '';
  }
}

/**
 * Mật khẩu proxy của tài khoản. Có mật khẩu đã lưu mà không giải mã được (vd đổi tên app → khoá Keychain mới,
 * chuyển máy) thì báo lỗi rõ ràng thay vì âm thầm kết nối proxy không mật khẩu.
 */
function readProxyPassword(proxy) {
  if (!proxy || !proxy.passwordEnc) return '';
  const password = decryptSecret(proxy.passwordEnc);
  if (!password) throw new Error('không đọc được mật khẩu proxy đã lưu — hãy mở Sửa tài khoản và nhập lại mật khẩu');
  return password;
}

module.exports = { encryptSecret, decryptSecret, readProxyPassword, canEncrypt };
