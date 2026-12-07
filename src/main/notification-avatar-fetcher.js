'use strict';
/**
 * Tải ảnh cho tài khoản bằng CHÍNH session của tài khoản (đi qua proxy của nó, không lộ IP thật):
 * - Ảnh người gửi trong thông báo: data URL hoặc https URL → thu nhỏ còn 96px PNG, giữ trong bộ nhớ (LRU).
 * - Favicon của trang: tải về thành data URL nhỏ để giao diện hiện mà không phải tự tải từ mạng
 *   (cửa sổ giao diện dùng session mặc định = IP thật, và session đó bị chặn mạng).
 * Giới hạn dung lượng đọc theo luồng (không tin content-length) và số lượt tải đồng thời (tối đa 4, còn lại xếp hàng).
 * Cache theo session (mỗi tài khoản/proxy một kết quả); lỗi mạng / hết giờ không cache để lần sau thử lại.
 */
const { nativeImage } = require('electron');
const { faviconOrNull } = require('./store-schema');

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_FAVICON_BYTES = 256 * 1024; // tải tối đa (ICO nhiều kích thước khá nặng)
const FAVICON_SIZE = 64;
const MAX_DATA_URL_CHARS = 400 * 1024;
const AVATAR_TIMEOUT_MS = 2500; // thông báo không nên chờ ảnh quá lâu
const FAVICON_TIMEOUT_MS = 8000; // proxy chậm vẫn kịp lấy favicon
const MAX_IN_FLIGHT = 4;
const MAX_QUEUE = 32;
const MAX_CACHE = 200;
const DEFAULT_SIZE = 96;
const FAVICON_TYPES = /^image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon|ico)$/;
const cache = new Map(); // `${session}|${loại}|${url}` -> data URL | null
const waiting = []; // lượt tải đang chờ chỗ
let inFlight = 0;

function toSmallDataUrl(image, size = DEFAULT_SIZE) {
  if (!image || image.isEmpty()) return null;
  const { width, height } = image.getSize();
  const scale = size / Math.max(width, height);
  const resized = scale < 1 ? image.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'good' }) : image;
  return resized.toDataURL();
}

/** Thu nhỏ một data URL ảnh (vd lưu vào hộp thông báo cho gọn). */
function shrinkDataUrl(dataUrl, size) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return null;
  try {
    return toSmallDataUrl(nativeImage.createFromDataURL(dataUrl), size);
  } catch {
    return null;
  }
}

function remember(key, value) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
}

/** Đọc body theo luồng, dừng ngay khi vượt maxBytes. */
async function readCapped(response, maxBytes) {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > maxBytes || !response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

/** Giữ chỗ tải: tối đa MAX_IN_FLIGHT lượt cùng lúc, còn lại xếp hàng (hàng quá dài thì bỏ → false). */
function acquireSlot() {
  if (inFlight < MAX_IN_FLIGHT) {
    inFlight += 1;
    return Promise.resolve(true);
  }
  if (waiting.length >= MAX_QUEUE) return Promise.resolve(false);
  return new Promise((resolve) => waiting.push(resolve));
}

function releaseSlot() {
  const next = waiting.shift();
  if (next) next(true); // nhường chỗ cho lượt đang chờ (inFlight giữ nguyên)
  else inFlight -= 1;
}

/**
 * @returns {Promise<{buffer: Buffer|null, type?: string} | {transient: true}>}
 *   transient = lỗi tạm thời (mạng, hết giờ, máy chủ lỗi 5xx/429, hàng chờ đầy) → không cache.
 */
async function limitedFetch(ses, url, { maxBytes, timeoutMs, acceptType }) {
  if (!(await acquireSlot())) return { transient: true };
  try {
    const response = await ses.fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (response.status >= 500 || response.status === 429) return { transient: true };
    const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!response.ok || !acceptType(type)) return { buffer: null };
    return { buffer: await readCapped(response, maxBytes), type };
  } catch {
    return { transient: true }; // mạng lỗi / hết giờ / session đang bị chặn mạng (chưa áp xong proxy)
  } finally {
    releaseSlot();
  }
}

const cacheKey = (ses, kind, url) => `${ses.storagePath || ''}|${kind}|${url}`;

const isHttpsUrl = (value) => typeof value === 'string' && value.startsWith('https://') && value.length <= 2048;

/**
 * @param {Electron.Session} ses session của tài khoản
 * @param {string} icon data:image/... hoặc https://...
 * @returns {Promise<string|null>} data URL nhỏ (PNG) hoặc null
 */
async function resolveAvatar(ses, icon, size = DEFAULT_SIZE) {
  if (typeof icon !== 'string' || !icon) return null;
  if (icon.startsWith('data:image/')) return icon.length <= MAX_DATA_URL_CHARS ? shrinkDataUrl(icon, size) : null;
  if (!isHttpsUrl(icon)) return null;
  const key = cacheKey(ses, size, icon);
  if (cache.has(key)) {
    const value = cache.get(key);
    remember(key, value);
    return value;
  }
  const result = await limitedFetch(ses, icon, { maxBytes: MAX_BYTES, timeoutMs: AVATAR_TIMEOUT_MS, acceptType: (type) => type.startsWith('image/') });
  if (result.transient) return null;
  const value = result.buffer ? toSmallDataUrl(nativeImage.createFromBuffer(result.buffer), size) : null;
  remember(key, value);
  return value;
}

/**
 * Favicon (https URL hoặc data URL do trang khai báo) → data URL nhỏ để lưu và hiện ở sidebar.
 * Ảnh Electron giải mã được → PNG 64px (vài KB). ICO/SVG trên macOS không giải mã được → giữ nguyên nếu đủ nhỏ.
 * @returns {Promise<string|null>}
 */
async function fetchFaviconDataUrl(ses, source) {
  // Ảnh không giải mã được (ICO/SVG trên macOS) chỉ giữ nguyên khi đúng dạng store chấp nhận (base64, đủ nhỏ).
  if (typeof source === 'string' && source.startsWith('data:image/')) {
    return source.length <= MAX_DATA_URL_CHARS ? (shrinkDataUrl(source, FAVICON_SIZE) || faviconOrNull(source)) : null;
  }
  if (!isHttpsUrl(source)) return null;
  const key = cacheKey(ses, 'favicon', source);
  if (cache.has(key)) return cache.get(key);
  const result = await limitedFetch(ses, source, { maxBytes: MAX_FAVICON_BYTES, timeoutMs: FAVICON_TIMEOUT_MS, acceptType: (type) => FAVICON_TYPES.test(type) });
  if (result.transient) return null;
  let value = null;
  if (result.buffer && result.buffer.length) {
    value = toSmallDataUrl(nativeImage.createFromBuffer(result.buffer), FAVICON_SIZE)
      || faviconOrNull(`data:${result.type};base64,${result.buffer.toString('base64')}`);
  }
  remember(key, value);
  return value;
}

module.exports = { resolveAvatar, shrinkDataUrl, fetchFaviconDataUrl };
