'use strict';
/**
 * Session mặc định chỉ dành cho giao diện của app (file://) — không có proxy, đi bằng IP thật của máy.
 * Chặn mọi request mạng (http/https/ws/wss) trong session này: nếu sau này có chỗ lỡ tải ảnh/trang/popup bằng
 * session mặc định thì bị chặn ngay thay vì âm thầm lộ IP thật hoặc dùng chung cookie giữa các tài khoản.
 * Trang của tài khoản luôn chạy trong partition riêng "persist:acc-<id>" nên không bị ảnh hưởng.
 */
const { session } = require('electron');

const NETWORK_URLS = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'];

function blockDefaultSessionNetwork() {
  session.defaultSession.webRequest.onBeforeRequest({ urls: NETWORK_URLS }, (details, callback) => {
    console.warn(`[guard] Chặn request mạng trong session mặc định: ${details.url.slice(0, 200)}`);
    callback({ cancel: true });
  });
}

module.exports = { blockDefaultSessionNetwork };
