'use strict';
/**
 * Relay SOCKS5 cục bộ (127.0.0.1, không mật khẩu) → proxy thật có mật khẩu (SOCKS5 hoặc HTTP CONNECT).
 * Lý do: Chromium không hỗ trợ đăng nhập SOCKS5 bằng tài khoản/mật khẩu. Web view của tài khoản dùng
 * socks5://127.0.0.1:<port>, relay tự đăng nhập proxy thật. Chỉ hỗ trợ lệnh CONNECT (đủ cho web/WebSocket).
 * Không phụ thuộc Electron (test bằng node).
 */
const net = require('net');
const { createSocketReader } = require('./socket-reader');

const HANDSHAKE_TIMEOUT_MS = 15000;
const REPLY_OK = Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
const replyError = (code) => Buffer.from([5, code, 0, 1, 0, 0, 0, 0, 0, 0]);

/** Đọc địa chỉ đích theo ATYP; trả về bytes nguyên gốc (để chuyển tiếp) + chuỗi host (cho HTTP CONNECT). */
async function readAddress(reader, atyp) {
  if (atyp === 1) {
    const bytes = await reader.bytes(4);
    return { bytes, host: [...bytes].join('.') };
  }
  if (atyp === 3) {
    const [len] = await reader.bytes(1);
    const name = await reader.bytes(len);
    return { bytes: Buffer.concat([Buffer.from([len]), name]), host: name.toString('latin1') };
  }
  if (atyp === 4) {
    const bytes = await reader.bytes(16);
    const parts = [];
    for (let i = 0; i < 16; i += 2) parts.push(bytes.readUInt16BE(i).toString(16));
    return { bytes, host: parts.join(':') };
  }
  throw Object.assign(new Error('ATYP không hỗ trợ'), { socksCode: 8 });
}

function openSocket(host, port) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    const timer = setTimeout(() => socket.destroy(new Error('Hết thời gian kết nối proxy')), HANDSHAKE_TIMEOUT_MS);
    socket.once('connect', () => { clearTimeout(timer); socket.setNoDelay(true); resolve(socket); });
    socket.once('error', (err) => { clearTimeout(timer); reject(err); });
  });
}

/** Bỏ qua địa chỉ "bound" trong trả lời của proxy SOCKS5. */
async function skipBoundAddress(reader, atyp) {
  if (atyp === 1) await reader.bytes(6);
  else if (atyp === 4) await reader.bytes(18);
  else if (atyp === 3) { const [len] = await reader.bytes(1); await reader.bytes(len + 2); } else throw new Error('Proxy trả lời sai định dạng');
}

/**
 * Mở socket tới proxy thật rồi chạy handshake; lỗi handshake (sai mật khẩu…) thì đóng socket, không để rò.
 * Proxy nhận kết nối rồi im lặng → hết HANDSHAKE_TIMEOUT_MS thì đóng. onSocket: báo socket cho người gọi
 * (đóng theo khi trình duyệt bỏ kết nối / relay dừng).
 */
async function withUpstream(upstream, handshake, onSocket) {
  const socket = await openSocket(upstream.host, upstream.port);
  if (onSocket) onSocket(socket);
  socket.setTimeout(HANDSHAKE_TIMEOUT_MS, () => socket.destroy(new Error('Proxy không trả lời')));
  try {
    const result = await handshake(socket);
    socket.setTimeout(0);
    return result;
  } catch (err) {
    socket.destroy();
    throw err;
  }
}

const connectViaSocks5 = (upstream, target, onSocket) => withUpstream(upstream, async (socket) => {
  const reader = createSocketReader(socket);
  const withAuth = Boolean(upstream.username);
  socket.write(Buffer.from(withAuth ? [5, 2, 0, 2] : [5, 1, 0]));
  const [version, method] = await reader.bytes(2);
  if (version !== 5) throw new Error('Proxy không phải SOCKS5');
  if (method === 2) {
    const user = Buffer.from(upstream.username, 'utf8');
    const pass = Buffer.from(upstream.password || '', 'utf8');
    socket.write(Buffer.concat([Buffer.from([1, user.length]), user, Buffer.from([pass.length]), pass]));
    const [, status] = await reader.bytes(2);
    if (status !== 0) throw new Error('Sai tài khoản hoặc mật khẩu proxy');
  } else if (method !== 0) {
    throw new Error('Proxy không chấp nhận cách đăng nhập này');
  }
  socket.write(Buffer.concat([Buffer.from([5, 1, 0, target.atyp]), target.address.bytes, target.portBytes]));
  const reply = await reader.bytes(4);
  if (reply[1] !== 0) throw Object.assign(new Error(`Proxy từ chối kết nối (mã ${reply[1]})`), { socksCode: reply[1] });
  await skipBoundAddress(reader, reply[3]);
  return { socket, rest: reader.detach() };
}, onSocket);

const connectViaHttp = (upstream, target, onSocket) => withUpstream(upstream, async (socket) => {
  const reader = createSocketReader(socket);
  const authority = target.atyp === 4 ? `[${target.address.host}]:${target.port}` : `${target.address.host}:${target.port}`;
  const auth = upstream.username
    ? `Proxy-Authorization: Basic ${Buffer.from(`${upstream.username}:${upstream.password || ''}`, 'utf8').toString('base64')}\r\n`
    : '';
  socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n${auth}\r\n`);
  const head = (await reader.until(Buffer.from('\r\n\r\n'))).toString('latin1');
  const status = /^HTTP\/1\.[01] (\d{3})/.exec(head);
  if (!status || status[1] !== '200') {
    throw new Error(status && status[1] === '407' ? 'Sai tài khoản hoặc mật khẩu proxy' : `Proxy trả lỗi ${status ? status[1] : 'không rõ'}`);
  }
  return { socket, rest: reader.detach() };
}, onSocket);

function pipeBoth(a, aRest, b, bRest) {
  if (aRest.length) b.write(aRest);
  if (bRest.length) a.write(bRest);
  const destroy = () => { a.destroy(); b.destroy(); };
  for (const socket of [a, b]) {
    socket.on('error', destroy);
    socket.on('close', destroy);
  }
  a.pipe(b);
  b.pipe(a);
}

async function handleClient(client, upstream) {
  client.setNoDelay(true);
  const reader = createSocketReader(client);
  const timer = setTimeout(() => client.destroy(), HANDSHAKE_TIMEOUT_MS);
  let remote = null;
  let pending = null; // socket tới proxy thật đang handshake
  const dropPending = () => { if (pending) pending.destroy(); };
  client.once('close', dropPending); // trình duyệt bỏ kết nối / hết giờ / relay dừng → đóng luôn upstream
  const track = (socket) => {
    pending = socket;
    if (client.destroyed) socket.destroy();
  };
  try {
    const [version, methodCount] = await reader.bytes(2);
    if (version !== 5) throw new Error('Không phải SOCKS5');
    await reader.bytes(methodCount);
    client.write(Buffer.from([5, 0]));
    const [, command, , atyp] = await reader.bytes(4);
    if (command !== 1) throw Object.assign(new Error('Chỉ hỗ trợ CONNECT'), { socksCode: 7 });
    const address = await readAddress(reader, atyp);
    const portBytes = await reader.bytes(2);
    const target = { atyp, address, portBytes, port: portBytes.readUInt16BE(0) };
    remote = upstream.type === 'http' ? await connectViaHttp(upstream, target, track) : await connectViaSocks5(upstream, target, track);
    client.off('close', dropPending); // từ đây pipeBoth tự đóng cặp socket
    // Trình duyệt bỏ kết nối (hoặc hết giờ) trong lúc chờ upstream → đóng luôn kết nối upstream, không để mồ côi.
    if (client.destroyed) throw new Error('Client đã đóng kết nối');
    clearTimeout(timer);
    client.write(REPLY_OK);
    pipeBoth(client, reader.detach(), remote.socket, remote.rest);
  } catch (err) {
    clearTimeout(timer);
    if (remote) remote.socket.destroy();
    if (!client.destroyed) client.end(replyError(err.socksCode || 1));
  }
}

/**
 * @param {{type: 'http'|'socks5', host: string, port: number, username?: string, password?: string}} upstream
 * @returns {Promise<{port: number, close: () => void}>}
 */
function startRelay(upstream) {
  const sockets = new Set();
  const server = net.createServer((client) => {
    sockets.add(client);
    client.on('close', () => sockets.delete(client));
    client.on('error', () => {});
    handleClient(client, upstream);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      server.on('error', (err) => console.warn('[relay] Lỗi:', err.message));
      resolve({
        port: server.address().port,
        close() {
          server.close();
          for (const socket of sockets) socket.destroy();
        }
      });
    });
  });
}

module.exports = { startRelay };
