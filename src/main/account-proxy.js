'use strict';
/**
 * Proxy riêng cho từng tài khoản (áp lên session/partition của tài khoản, kể cả popup của nó).
 * - Không mật khẩu: Chromium nói chuyện thẳng với proxy (http:// hoặc socks5://, DNS phân giải phía proxy).
 * - Có mật khẩu: chạy relay SOCKS5 cục bộ (socks5-auth-relay.js) vì Chromium không đăng nhập SOCKS5 được.
 * - Kiểm tra proxy: tải trang trace của Cloudflare qua proxy trong một session tạm, trả IP + quốc gia.
 * - Mỗi lần áp proxy có "thế hệ" riêng theo key: lần áp cũ còn đang chạy (vd vừa đổi proxy 2 lần liên tiếp) bị
 *   huỷ (lỗi .stale), không ghi đè cấu hình mới và không để relay cũ chạy mồ côi.
 */
const { session } = require('electron');
const { startRelay } = require('./socks5-auth-relay');

const TEST_PARTITION = 'multichat-proxy-test'; // không có "persist:" → chỉ trong bộ nhớ
const TEST_URL = 'https://www.cloudflare.com/cdn-cgi/trace';
const TEST_TIMEOUT_MS = 12000;
// Chặn mạng tạm thời: mọi request đi vào cổng "discard" của chính máy, không ra Internet bằng IP thật.
const FAIL_CLOSED_RULES = 'http://127.0.0.1:9';
const relays = new Map(); // key (accountId | 'test') -> { signature, relay }
let testQueue = Promise.resolve(); // kiểm tra proxy lần lượt (dùng chung partition + relay 'test')
const generations = new Map(); // key -> số lần áp proxy (lần mới nhất mới được ghi)

const hostForRule = (host) => (host.includes(':') ? `[${host}]` : host);
const isActive = (proxy) => Boolean(proxy) && proxy.type !== 'none' && proxy.host && proxy.port;

function staleError() {
  const err = new Error('cấu hình proxy đã được thay bằng cấu hình mới hơn');
  err.stale = true;
  return err;
}

function closeRelay(key) {
  const entry = relays.get(key);
  if (!entry) return;
  relays.delete(key);
  entry.relay.close();
}

/** Dừng relay và huỷ lần áp proxy đang chạy dở của key (tài khoản bị xoá, kiểm tra xong). */
function stopRelay(key) {
  generations.set(key, (generations.get(key) || 0) + 1);
  closeRelay(key);
}

async function ensureRelay(key, proxy, password, isCurrent) {
  const signature = JSON.stringify([proxy.type, proxy.host, proxy.port, proxy.username, password]);
  const existing = relays.get(key);
  if (existing && existing.signature === signature) return existing.relay;
  closeRelay(key);
  const relay = await startRelay({ type: proxy.type, host: proxy.host, port: proxy.port, username: proxy.username, password });
  if (!isCurrent()) {
    relay.close();
    throw staleError();
  }
  relays.set(key, { signature, relay });
  return relay;
}

/**
 * @param {Electron.Session} ses
 * @param {string} key id tài khoản (để quản lý relay)
 * @param {object} proxy bản ghi proxy đã làm sạch
 * @param {string} password mật khẩu đã giải mã ('' nếu không có)
 */
async function applyProxy(ses, key, proxy, password) {
  const generation = (generations.get(key) || 0) + 1;
  generations.set(key, generation);
  const isCurrent = () => generations.get(key) === generation;
  if (!isActive(proxy)) {
    closeRelay(key);
    await ses.setProxy({ mode: 'system' });
  } else if (proxy.username) {
    const relay = await ensureRelay(key, proxy, password, isCurrent);
    await ses.setProxy({ mode: 'fixed_servers', proxyRules: `socks5://127.0.0.1:${relay.port}` });
  } else {
    closeRelay(key);
    const scheme = proxy.type === 'socks5' ? 'socks5' : 'http';
    await ses.setProxy({ mode: 'fixed_servers', proxyRules: `${scheme}://${hostForRule(proxy.host)}:${proxy.port}` });
  }
  if (!isCurrent()) throw staleError(); // đừng cắt kết nối của lần áp mới hơn đang tải trang
  await ses.closeAllConnections();
  if (!isCurrent()) throw staleError();
}

/**
 * Session tài khoản vừa tạo/tạo lại: chặn mạng cho tới khi applyProxy thành công. Áp proxy lỗi hoặc không đọc được
 * mật khẩu → session vẫn bị chặn (favicon, ảnh thông báo... cũng không đi thẳng bằng IP thật).
 */
function failClosed(ses) {
  return ses.setProxy({ mode: 'fixed_servers', proxyRules: FAIL_CLOSED_RULES });
}

/** Chặn WebRTC đi đường không qua proxy (trang không thấy IP thật). */
function applyWebRtcPolicy(wc, proxy) {
  const policy = isActive(proxy) && proxy.blockWebRtc ? 'disable_non_proxied_udp' : 'default';
  try {
    wc.setWebRTCIPHandlingPolicy(policy);
  } catch (err) {
    console.warn('[proxy] Không đặt được chính sách WebRTC:', err.message);
  }
}

/** @returns {Promise<{ip: string, country: string}>} */
function testProxy(proxy, password) {
  const run = testQueue.then(() => runProxyTest(proxy, password));
  testQueue = run.catch(() => {});
  return run;
}

async function runProxyTest(proxy, password) {
  if (!isActive(proxy)) throw new Error('Chưa nhập đủ địa chỉ và cổng proxy');
  const ses = session.fromPartition(TEST_PARTITION);
  try {
    await applyProxy(ses, 'test', proxy, password);
    const response = await ses.fetch(TEST_URL, { cache: 'no-store', signal: AbortSignal.timeout(TEST_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Trang kiểm tra trả lỗi ${response.status}`);
    const fields = Object.fromEntries((await response.text()).split('\n').map((line) => line.split('=')));
    return { ip: fields.ip || '?', country: fields.loc || '' };
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? 'quá thời gian chờ' : err.message.replace(/^net::/, '');
    throw new Error(`Không kết nối được qua proxy: ${reason}`);
  } finally {
    stopRelay('test');
  }
}

function stopAllRelays() {
  for (const key of [...relays.keys()]) closeRelay(key);
}

module.exports = { applyProxy, failClosed, applyWebRtcPolicy, testProxy, stopRelay, stopAllRelays, isProxyActive: isActive };
