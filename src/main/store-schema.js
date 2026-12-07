'use strict';
/**
 * Kiểu dữ liệu và hàm làm sạch cho multichat-store.json.
 * Không phụ thuộc Electron để test bằng node. Mọi dữ liệu đọc từ đĩa hoặc gửi từ giao diện đều đi qua đây.
 */
const crypto = require('crypto');

const ACCOUNT_ID_RE = /^[a-f0-9]{6,32}$/;
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const HOSTNAME_RE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;
const IPV6_RE = /^[0-9a-f:.]{2,45}$/;
const ACCOUNT_COLORS = ['#3b82f6', '#a855f7', '#ec4899', '#f97316', '#10b981', '#eab308', '#06b6d4', '#ef4444'];
const HOTKEY_PRESETS = ['CommandOrControl+Shift+Space', 'CommandOrControl+Alt+M', 'CommandOrControl+Shift+M', 'Alt+Shift+M'];
const PROXY_TYPES = ['none', 'http', 'socks5'];
const LIMITS = { name: 40, label: 24, workspaces: 12, quickReplies: 200, replyTitle: 60, replyText: 2000, proxyField: 255 };

const bool = (def) => ({ def, ok: (value) => typeof value === 'boolean' });
const oneOf = (values, def) => ({ def, ok: (value) => values.includes(value) });

/** Cài đặt chung: chỉ nhận khoá đã biết, đúng kiểu/giá trị cho phép. */
const SETTINGS_SCHEMA = {
  dnd: bool(false),
  notificationPreview: bool(true),
  notificationSound: bool(true),
  launchAtLogin: bool(false),
  sleepEnabled: bool(false),
  sleepAfterMinutes: oneOf([5, 15, 30, 60, 120, 240], 30),
  maxAwake: oneOf([0, 3, 5, 8, 12, 20], 0),
  sleepCheckMinutes: oneOf([0, 15, 30, 60], 0),
  menuBarBadge: bool(true),
  closeToTray: bool(true),
  globalHotkey: oneOf(['', ...HOTKEY_PRESETS], ''),
  lockEnabled: bool(false),
  lockAfterMinutes: oneOf([0, 1, 5, 15, 30, 60], 15),
  lockOnSleep: bool(true),
  lockTouchId: bool(true),
  saveInbox: bool(true)
};
const DEFAULT_SETTINGS = Object.freeze(Object.fromEntries(Object.entries(SETTINGS_SCHEMA).map(([key, spec]) => [key, spec.def])));

function pickSettings(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const [key, spec] of Object.entries(SETTINGS_SCHEMA)) if (spec.ok(input[key])) out[key] = input[key];
  return out;
}

const newId = () => crypto.randomBytes(6).toString('hex');
const cleanText = (value, max, fallback = '') => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || fallback;
const isId = (value) => typeof value === 'string' && ACCOUNT_ID_RE.test(value);

/** Chỉ nhận URL http(s) hợp lệ. */
function cleanUrl(url) {
  try {
    const parsed = new URL(String(url ?? '').trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** Host proxy: tên miền, IPv4 hoặc IPv6 (bỏ ngoặc vuông). Trả về '' nếu không hợp lệ. */
function cleanProxyHost(value) {
  const host = String(value ?? '').trim().toLowerCase().replace(/^\[(.*)\]$/, '$1');
  if (HOSTNAME_RE.test(host)) return host;
  if (host.includes(':') && IPV6_RE.test(host)) return host;
  return '';
}

/**
 * @param {object} input dữ liệu proxy (từ đĩa hoặc giao diện)
 * @returns {{type: string, host: string, port: number, username: string, passwordEnc: string, blockWebRtc: boolean}}
 */
function sanitizeProxy(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const port = Number(raw.port);
  const proxy = {
    type: PROXY_TYPES.includes(raw.type) ? raw.type : 'none',
    host: cleanProxyHost(raw.host),
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 0,
    username: String(raw.username ?? '').slice(0, LIMITS.proxyField),
    passwordEnc: typeof raw.passwordEnc === 'string' && raw.passwordEnc.length < 4096 ? raw.passwordEnc : '',
    blockWebRtc: raw.blockWebRtc !== false
  };
  if (proxy.type !== 'none' && (!proxy.host || !proxy.port)) proxy.type = 'none';
  return proxy;
}

/** Lịch tập trung của workspace: chỉ báo thông báo trong các ngày/giờ đã chọn. */
function sanitizeSchedule(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const days = Array.isArray(raw.days) ? [...new Set(raw.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [1, 2, 3, 4, 5];
  return {
    enabled: raw.enabled === true,
    days,
    start: TIME_RE.test(raw.start) ? raw.start : '08:00',
    end: TIME_RE.test(raw.end) ? raw.end : '17:30'
  };
}

function sanitizeWorkspace(input) {
  if (!input || !isId(input.id)) return null;
  return { id: input.id, name: cleanText(input.name, LIMITS.name, 'Workspace'), schedule: sanitizeSchedule(input.schedule) };
}

function sanitizeQuickReply(input) {
  if (!input || !isId(input.id)) return null;
  const text = String(input.text ?? '').slice(0, LIMITS.replyText);
  if (!text.trim()) return null;
  return { id: input.id, title: cleanText(input.title, LIMITS.replyTitle, cleanText(text, LIMITS.replyTitle)), text };
}

// Favicon lưu dạng data URL (tải qua session của tài khoản) — giao diện không bao giờ tự tải ảnh từ mạng.
// Bản cũ lưu https URL → bị bỏ, lần mở sau tải lại thành data URL.
const FAVICON_DATA_URL_RE = /^data:image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon|ico);base64,[A-Za-z0-9+/]+=*$/;
const MAX_FAVICON_CHARS = 60000;
const faviconOrNull = (value) => (typeof value === 'string' && value.length <= MAX_FAVICON_CHARS && FAVICON_DATA_URL_RE.test(value) ? value : null);

/** Bản ghi tài khoản đầy đủ (điền giá trị mặc định cho dữ liệu cũ v1). */
function sanitizeAccount(input, workspaceIds = new Set()) {
  if (!input || !isId(input.id) || typeof input.serviceId !== 'string') return null;
  return {
    id: input.id,
    serviceId: input.serviceId.slice(0, 40),
    name: cleanText(input.name, LIMITS.name, 'Tài khoản'),
    url: cleanUrl(input.url),
    color: HEX_COLOR_RE.test(input.color) ? input.color.toLowerCase() : ACCOUNT_COLORS[0],
    muted: input.muted === true,
    faviconUrl: faviconOrNull(input.faviconUrl),
    label: cleanText(input.label, LIMITS.label),
    workspaceId: workspaceIds.has(input.workspaceId) ? input.workspaceId : null,
    alwaysAwake: input.alwaysAwake === true,
    hidePreview: input.hidePreview === true,
    proxy: sanitizeProxy(input.proxy)
  };
}

/** Lọc danh sách: bỏ phần tử hỏng và id trùng. */
function sanitizeList(list, sanitize, max = Infinity) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const clean = sanitize(item);
    if (!clean || seen.has(clean.id) || out.length >= max) continue;
    seen.add(clean.id);
    out.push(clean);
  }
  return out;
}

module.exports = {
  ACCOUNT_ID_RE, ACCOUNT_COLORS, HEX_COLOR_RE, HOTKEY_PRESETS, PROXY_TYPES, LIMITS, DEFAULT_SETTINGS,
  pickSettings, newId, cleanText, cleanUrl, isId, cleanProxyHost, sanitizeProxy, sanitizeSchedule,
  sanitizeWorkspace, sanitizeQuickReply, sanitizeAccount, sanitizeList, faviconOrNull
};
