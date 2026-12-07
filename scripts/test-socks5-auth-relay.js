'use strict';
/**
 * Kiểm tra relay SOCKS5 → proxy có mật khẩu (chạy bằng node): node scripts/test-socks5-auth-relay.js
 * Dựng tại chỗ: máy chủ echo, proxy SOCKS5 giả (user/pass), proxy HTTP CONNECT giả (Basic auth).
 * Kiểm tra: đúng mật khẩu → dữ liệu đi hai chiều (kể cả dữ liệu gửi dồn ngay sau lệnh CONNECT);
 * sai mật khẩu → relay trả lỗi SOCKS và đóng kết nối tới proxy thật (không rò socket).
 */
const assert = require('assert');
const net = require('net');
const { startRelay } = require('../src/main/socks5-auth-relay');
const { createSocketReader } = require('../src/main/socket-reader');

const USER = 'khach';
const PASS = 'mật-khẩu';

function listen(handler) {
  const server = net.createServer(handler);
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** Máy chủ echo: trả lại nguyên dữ liệu nhận được. */
const startEcho = () => listen((socket) => { socket.on('error', () => {}); socket.pipe(socket); });

/** Proxy SOCKS5 giả bắt buộc user/pass; ghi lại các socket đã đóng để kiểm tra relay không rò. */
async function startFakeSocks5(stats) {
  return listen(async (socket) => {
    socket.on('error', () => {});
    socket.on('close', () => { stats.closed += 1; });
    const reader = createSocketReader(socket);
    try {
      const [, count] = await reader.bytes(2);
      const methods = [...await reader.bytes(count)];
      if (!methods.includes(2)) { socket.end(Buffer.from([5, 0xff])); return; }
      socket.write(Buffer.from([5, 2]));
      const [, userLen] = await reader.bytes(2);
      const user = (await reader.bytes(userLen)).toString('utf8');
      const [passLen] = await reader.bytes(1);
      const pass = (await reader.bytes(passLen)).toString('utf8');
      if (user !== USER || pass !== PASS) { socket.write(Buffer.from([1, 1])); return; } // cố ý không tự đóng
      socket.write(Buffer.from([1, 0]));
      const [, , , atyp] = await reader.bytes(4);
      let host;
      if (atyp === 1) host = [...await reader.bytes(4)].join('.');
      else { const [len] = await reader.bytes(1); host = (await reader.bytes(len)).toString('latin1'); }
      const port = (await reader.bytes(2)).readUInt16BE(0);
      const target = net.connect({ host, port }, () => {
        socket.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]));
        const rest = reader.detach();
        if (rest.length) target.write(rest);
        socket.pipe(target).pipe(socket);
      });
      target.on('error', () => socket.destroy());
    } catch { socket.destroy(); }
  });
}

/** Proxy HTTP CONNECT giả bắt buộc Proxy-Authorization: Basic. */
async function startFakeHttp(stats) {
  const expected = `Basic ${Buffer.from(`${USER}:${PASS}`, 'utf8').toString('base64')}`;
  return listen(async (socket) => {
    socket.on('error', () => {});
    socket.on('close', () => { stats.closed += 1; });
    const reader = createSocketReader(socket);
    try {
      const head = (await reader.until(Buffer.from('\r\n\r\n'))).toString('latin1');
      const [, host, port] = /^CONNECT ([^:\s]+):(\d+) HTTP/.exec(head);
      const auth = /\r\nProxy-Authorization: ([^\r]+)/i.exec(head);
      if (!auth || auth[1] !== expected) { socket.write('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n'); return; }
      const target = net.connect({ host, port: Number(port) }, () => {
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        const rest = reader.detach();
        if (rest.length) target.write(rest);
        socket.pipe(target).pipe(socket);
      });
      target.on('error', () => socket.destroy());
    } catch { socket.destroy(); }
  });
}

/**
 * Client SOCKS5 tối giản: gửi dồn greeting + CONNECT (tên miền "127.0.0.1") + payload trong một lần ghi.
 * Trả về { reply: mã trả lời SOCKS, echoed: phần dữ liệu nhận lại sau trả lời }.
 */
function socksRequest(relayPort, targetPort, payload) {
  return new Promise((resolve, reject) => {
    const host = Buffer.from('127.0.0.1');
    const port = Buffer.alloc(2);
    port.writeUInt16BE(targetPort);
    const request = Buffer.concat([Buffer.from([5, 1, 0, 5, 1, 0, 3, host.length]), host, port, Buffer.from(payload)]);
    const socket = net.connect({ host: '127.0.0.1', port: relayPort }, () => socket.write(request));
    let data = Buffer.alloc(0);
    const finish = () => {
      clearTimeout(timer);
      socket.destroy();
      resolve({ reply: data.length >= 4 ? data[3] : null, echoed: data.subarray(12).toString() });
    };
    const timer = setTimeout(finish, 3000);
    socket.on('data', (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (data.length >= 12 + Buffer.byteLength(payload)) finish();
    });
    socket.on('end', finish);
    socket.on('error', reject);
  });
}

const waitFor = async (check, ms = 2000) => {
  const until = Date.now() + ms;
  while (!check() && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
  return check();
};

async function main() {
  const echo = await startEcho();
  const echoPort = echo.address().port;
  const socksStats = { closed: 0 };
  const httpStats = { closed: 0 };
  const socks = await startFakeSocks5(socksStats);
  const http = await startFakeHttp(httpStats);
  const cases = [
    ['socks5', socks.address().port, socksStats],
    ['http', http.address().port, httpStats]
  ];

  for (const [type, port, stats] of cases) {
    const good = await startRelay({ type, host: '127.0.0.1', port, username: USER, password: PASS });
    const ok = await socksRequest(good.port, echoPort, 'xin chào qua proxy');
    assert.strictEqual(ok.reply, 0, `${type}: đúng mật khẩu phải kết nối được`);
    assert.strictEqual(ok.echoed, 'xin chào qua proxy', `${type}: dữ liệu gửi dồn sau CONNECT không được mất`);
    good.close();

    const closedBefore = stats.closed;
    const bad = await startRelay({ type, host: '127.0.0.1', port, username: USER, password: 'sai' });
    const denied = await socksRequest(bad.port, echoPort, 'không tới được');
    assert.notStrictEqual(denied.reply, 0, `${type}: sai mật khẩu phải bị từ chối`);
    assert.strictEqual(denied.echoed, '', `${type}: không có dữ liệu nào đi qua khi bị từ chối`);
    assert.ok(await waitFor(() => stats.closed > closedBefore), `${type}: relay phải đóng kết nối tới proxy thật khi đăng nhập lỗi`);
    bad.close();
  }

  // Proxy thật không chạy → relay trả lỗi thay vì treo
  const dead = await startRelay({ type: 'socks5', host: '127.0.0.1', port: 1, username: USER, password: PASS });
  const refused = await socksRequest(dead.port, echoPort, 'x');
  assert.notStrictEqual(refused.reply, 0, 'proxy không chạy phải trả lỗi');
  dead.close();

  // Proxy nhận kết nối rồi im lặng; trình duyệt bỏ kết nối giữa chừng → relay phải đóng luôn socket tới proxy
  const silentStats = { opened: 0, closed: 0 };
  const silent = await listen((socket) => {
    silentStats.opened += 1;
    socket.resume(); // đọc (bỏ qua) dữ liệu nhưng không bao giờ trả lời; cần đọc thì mới thấy được kết nối bị đóng
    socket.on('error', () => {});
    socket.on('close', () => { silentStats.closed += 1; });
  });
  const stalled = await startRelay({ type: 'socks5', host: '127.0.0.1', port: silent.address().port, username: USER, password: PASS });
  const client = net.connect({ host: '127.0.0.1', port: stalled.port }, () => {
    const host = Buffer.from('127.0.0.1');
    const port = Buffer.alloc(2);
    port.writeUInt16BE(echoPort);
    client.write(Buffer.concat([Buffer.from([5, 1, 0, 5, 1, 0, 3, host.length]), host, port]));
  });
  client.on('error', () => {});
  assert.ok(await waitFor(() => silentStats.opened === 1), 'relay phải mở kết nối tới proxy');
  client.destroy();
  assert.ok(await waitFor(() => silentStats.closed === 1), 'trình duyệt bỏ kết nối → relay phải đóng socket tới proxy đang im lặng');
  stalled.close();

  for (const server of [echo, socks, http, silent]) server.close();
  console.log('socks5-auth-relay: SOCKS5 + HTTP CONNECT (đúng/sai mật khẩu, proxy chết, proxy im lặng) OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
