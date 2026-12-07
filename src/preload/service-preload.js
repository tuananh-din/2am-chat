'use strict';
/**
 * Preload cho trang dịch vụ (Zalo, Messenger, Telegram...). Chạy trong sandbox + context isolation.
 * Thay window.Notification của trang bằng bản giả lập để chuyển thông báo về tiến trình chính:
 * app biết thông báo thuộc tài khoản nào, tôn trọng Không làm phiền, bấm vào thì mở đúng tài khoản.
 */
const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('__mcBridge', {
  notify: (payload) => ipcRenderer.send('svc:notify', payload),
  close: (id) => ipcRenderer.send('svc:notify-close', String(id))
});

/**
 * Hàm này được chuyển thành chuỗi rồi chạy trong "main world" của trang,
 * nên KHÔNG được dùng biến nào bên ngoài thân hàm.
 */
function installNotificationShim() {
  if (window.__mcNotificationShim) return;
  const bridge = window.__mcBridge;
  if (!bridge) return;
  Object.defineProperty(window, '__mcNotificationShim', { value: true });

  const MAX_TRACKED = 200;
  const MAX_ICON_LENGTH = 300000;
  const BLOB_ICON_TIMEOUT_MS = 1500;
  const registry = new Map();
  let seq = 0;
  const toText = (value) => (value == null ? '' : String(value));

  /** Ảnh blob: (vd Telegram) chỉ đọc được trong trang → đổi sang data URL, có giới hạn thời gian/kích thước. */
  const blobToDataUrl = (src) => {
    const work = fetch(src)
      .then((response) => response.blob())
      .then((blob) => (blob.size > MAX_ICON_LENGTH * 0.7 ? '' : new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(blob);
      })));
    const timeout = new Promise((resolve) => setTimeout(() => resolve(''), BLOB_ICON_TIMEOUT_MS));
    return Promise.race([work, timeout]).catch(() => '');
  };

  /** Ảnh người gửi gửi về app: data URL (≤300KB), https URL (app tự tải qua phiên tài khoản) hoặc ''. */
  const iconForBridge = (icon) => {
    if (!icon) return Promise.resolve('');
    if (icon.startsWith('data:image/')) return Promise.resolve(icon.length <= MAX_ICON_LENGTH ? icon : '');
    if (icon.startsWith('blob:')) return blobToDataUrl(icon);
    try {
      const url = new URL(icon, location.href);
      return Promise.resolve(url.protocol === 'https:' && url.href.length <= 2048 ? url.href : '');
    } catch {
      return Promise.resolve('');
    }
  };

  class AppNotification extends EventTarget {
    constructor(title, options) {
      super();
      const opts = options || {};
      this.title = toText(title);
      this.body = toText(opts.body);
      this.icon = toText(opts.icon);
      this.tag = toText(opts.tag);
      this.data = opts.data === undefined ? null : opts.data;
      this.silent = Boolean(opts.silent);
      this.onclick = null;
      this.onshow = null;
      this.onclose = null;
      this.onerror = null;
      seq += 1;
      this._id = `n${Date.now().toString(36)}-${seq}`;
      registry.set(this._id, this);
      if (registry.size > MAX_TRACKED) registry.delete(registry.keys().next().value);
      const payload = { id: this._id, title: this.title, body: this.body, tag: this.tag, silent: this.silent };
      iconForBridge(this.icon).then((icon) => bridge.notify({ ...payload, icon }));
      setTimeout(() => this._fire('show'), 0);
    }

    /** Ghi nhận trang có nghe 'click' không (Hộp tin gộp chỉ tin là "đã mở cuộc trò chuyện" khi có người xử lý). */
    addEventListener(type, listener, options) {
      if (type === 'click' && listener) {
        this._clickListeners = this._clickListeners || new Map(); // listener -> chỉ chạy một lần ({ once: true })?
        this._clickListeners.set(listener, Boolean(options && typeof options === 'object' && options.once));
      }
      return super.addEventListener(type, listener, options);
    }

    removeEventListener(type, listener, options) {
      if (type === 'click' && this._clickListeners) this._clickListeners.delete(listener);
      return super.removeEventListener(type, listener, options);
    }

    get _clickable() {
      return typeof this.onclick === 'function' || Boolean(this._clickListeners && this._clickListeners.size);
    }

    _fire(type) {
      const event = new Event(type);
      const handler = this[`on${type}`];
      if (typeof handler === 'function') {
        try { handler.call(this, event); } catch (err) { console.error(err); }
      }
      this.dispatchEvent(event);
      // Listener { once: true } đã chạy thì EventTarget tự gỡ → gỡ luôn khỏi sổ ghi nhận.
      if (type === 'click' && this._clickListeners) {
        for (const [listener, once] of this._clickListeners) if (once) this._clickListeners.delete(listener);
      }
    }

    /**
     * Đóng thông báo (thông báo hệ thống cũng đóng) nhưng vẫn giữ trong registry (tối đa MAX_TRACKED, cũ nhất bị bỏ):
     * nhiều trang tự đóng thông báo sau vài giây hoặc ngay khi bấm, mà Hộp tin gộp vẫn cần gọi onclick để mở lại
     * đúng cuộc trò chuyện của tin cũ.
     */
    close() {
      if (this._closed || !registry.has(this._id)) return;
      this._closed = true;
      this.icon = ''; // ảnh (có thể là data URL lớn) đã gửi về app; không giữ trong bộ nhớ trang
      bridge.close(this._id);
      this._fire('close');
    }

    static get permission() { return 'granted'; }

    static get maxActions() { return 0; }

    static requestPermission(callback) {
      if (typeof callback === 'function') callback('granted');
      return Promise.resolve('granted');
    }
  }

  // Trả true khi trang còn giữ thông báo VÀ có xử lý click (onclick / addEventListener) — Hộp tin gộp dựa vào đó để biết
  // trang có mở cuộc trò chuyện hay không. Thông báo tạo qua showNotification (service worker) không có xử lý → false.
  Object.defineProperty(window, '__mcNotificationClick', {
    value: (id) => {
      const notification = registry.get(id);
      if (!notification || !notification._clickable) return false;
      notification._fire('click');
      return true;
    }
  });
  Object.defineProperty(window, 'Notification', { value: AppNotification, writable: true, configurable: true });

  // Electron không hỗ trợ push và thông báo hiện từ service worker (bị bỏ qua âm thầm).
  // Ẩn PushManager để trang (vd Telegram Web) quay về dùng new Notification() — đi qua bản giả lập ở trên.
  try {
    delete window.PushManager;
  } catch { /* không xoá được thì thôi */ }

  if (window.ServiceWorkerRegistration && window.ServiceWorkerRegistration.prototype.showNotification) {
    window.ServiceWorkerRegistration.prototype.showNotification = function showNotification(title, options) {
      new AppNotification(title, options); // eslint-disable-line no-new
      return Promise.resolve();
    };
  }
}

webFrame.executeJavaScript(`(${installNotificationShim.toString()})();`)
  .catch((err) => console.warn('[preload] Không cài được bộ chuyển thông báo:', err));
