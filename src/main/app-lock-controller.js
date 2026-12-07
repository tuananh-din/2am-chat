'use strict';
/**
 * Khoá 2AM Chat bằng mật khẩu (scrypt + salt, so sánh hằng thời gian) và Touch ID (macOS).
 * Tự khoá: khi mở app, khi máy rảnh N phút, khi khoá màn hình/ngủ máy (tuỳ cài đặt).
 * Đây là khoá giao diện: dữ liệu trên đĩa không được mã hoá thêm bởi khoá này.
 * Phát 'changed' khi trạng thái khoá đổi.
 */
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { powerMonitor, systemPreferences } = require('electron');

const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 32;
const MIN_PASSWORD = 4;
const MAX_PASSWORD = 128;
const IDLE_CHECK_MS = 20 * 1000;
const FREE_ATTEMPTS = 5;

function derive(password, saltHex) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password).slice(0, MAX_PASSWORD), Buffer.from(saltHex, 'hex'), KEY_LENGTH, SCRYPT_OPTIONS, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

async function verifyPassword(password, security) {
  if (!security.passwordHash || typeof password !== 'string') return false;
  const actual = await derive(password, security.passwordSalt);
  const expected = Buffer.from(security.passwordHash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}

class AppLockController extends EventEmitter {
  constructor({ store }) {
    super();
    this.store = store;
    this.locked = false;
    this.failures = 0;
    this.blockedUntil = 0;
    this.verifying = false;
    this.timer = null;
  }

  get isLocked() { return this.locked; }

  canAutoLock() {
    return this.store.settings.lockEnabled && this.store.hasPassword;
  }

  start() {
    if (this.canAutoLock()) this.locked = true;
    const lockOnSystemEvent = () => { if (this.canAutoLock() && this.store.settings.lockOnSleep) this.lock(); };
    powerMonitor.on('lock-screen', lockOnSystemEvent);
    powerMonitor.on('suspend', lockOnSystemEvent);
    this.timer = setInterval(() => this.checkIdle(), IDLE_CHECK_MS);
  }

  checkIdle() {
    const minutes = this.store.settings.lockAfterMinutes;
    if (!this.locked && minutes && this.canAutoLock() && powerMonitor.getSystemIdleTime() >= minutes * 60) this.lock();
  }

  /** Khoá ngay (cần đã đặt mật khẩu). */
  lock() {
    if (!this.store.hasPassword || this.locked) return this.locked;
    this.locked = true;
    this.emit('changed');
    return true;
  }

  unlock() {
    this.failures = 0;
    if (!this.locked) return;
    this.locked = false;
    this.emit('changed');
  }

  /** Mỗi lúc chỉ kiểm tra một lần thử (gửi song song nhiều lần không lách được bộ đếm sai/khoá tạm). */
  async unlockWithPassword(password) {
    if (!this.locked) return;
    if (this.verifying) throw new Error('Đang kiểm tra mật khẩu — vui lòng đợi');
    const wait = Math.ceil((this.blockedUntil - Date.now()) / 1000);
    if (wait > 0) throw new Error(`Nhập sai nhiều lần — thử lại sau ${wait} giây`);
    this.verifying = true;
    let ok = false;
    try {
      ok = await verifyPassword(password, this.store.security);
    } finally {
      this.verifying = false;
    }
    if (ok) {
      this.unlock();
      return;
    }
    this.failures += 1;
    if (this.failures >= FREE_ATTEMPTS) this.blockedUntil = Date.now() + 30000 * 2 ** Math.min(this.failures - FREE_ATTEMPTS, 4);
    throw new Error('Mật khẩu không đúng');
  }

  /** Máy có Touch ID (hỏi hệ điều hành một lần rồi nhớ). */
  touchIdAvailable() {
    if (this.touchIdCache === undefined) {
      try {
        this.touchIdCache = process.platform === 'darwin' && systemPreferences.canPromptTouchID();
      } catch {
        this.touchIdCache = false;
      }
    }
    return this.touchIdCache;
  }

  async unlockWithTouchId() {
    if (!this.locked) return;
    if (!this.store.settings.lockTouchId || !this.touchIdAvailable()) throw new Error('Touch ID không dùng được trên máy này');
    try {
      await systemPreferences.promptTouchID('mở khoá 2AM Chat');
    } catch {
      throw new Error('Chưa xác thực được bằng Touch ID');
    }
    this.unlock();
  }

  async setPassword({ current, next }) {
    if (this.store.hasPassword && !(await verifyPassword(current, this.store.security))) throw new Error('Mật khẩu hiện tại không đúng');
    const password = String(next ?? '');
    if (password.length < MIN_PASSWORD) throw new Error(`Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự`);
    if (password.length > MAX_PASSWORD) throw new Error(`Mật khẩu tối đa ${MAX_PASSWORD} ký tự`);
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = (await derive(password, salt)).toString('hex');
    this.store.setPasswordHash({ hash, salt });
  }

  async removePassword({ current }) {
    if (!(await verifyPassword(current, this.store.security))) throw new Error('Mật khẩu hiện tại không đúng');
    this.store.setPasswordHash(null);
    this.unlock();
  }

  stop() {
    clearInterval(this.timer);
  }
}

module.exports = { AppLockController, verifyPassword };
