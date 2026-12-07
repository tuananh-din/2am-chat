'use strict';
/**
 * Đọc dữ liệu handshake từ socket theo từng đoạn (đủ n byte / tới chuỗi phân cách),
 * rồi trả lại phần thừa khi chuyển sang chế độ pipe. Dùng cho relay proxy.
 */
const MAX_BUFFER = 64 * 1024;

function createSocketReader(socket) {
  let buffer = Buffer.alloc(0);
  let waiter = null;
  let failure = null;

  const settle = () => {
    if (!waiter) return;
    const result = waiter.test(buffer);
    if (result) {
      const { resolve } = waiter;
      waiter = null;
      const value = buffer.subarray(0, result);
      buffer = buffer.subarray(result);
      resolve(value);
    } else if (failure) {
      const { reject } = waiter;
      waiter = null;
      reject(failure);
    }
  };
  const onData = (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > MAX_BUFFER) failure = new Error('Dữ liệu handshake quá lớn');
    settle();
  };
  const onEnd = () => {
    failure = failure || new Error('Kết nối đóng giữa chừng');
    settle();
  };
  const onError = (err) => {
    failure = err;
    settle();
  };
  socket.on('data', onData);
  socket.on('end', onEnd);
  socket.on('close', onEnd);
  socket.on('error', onError);

  const wait = (test) => new Promise((resolve, reject) => {
    waiter = { test, resolve, reject };
    settle();
  });

  return {
    /** Chờ đủ n byte. */
    bytes: (n) => wait((buf) => (buf.length >= n ? n : 0)),
    /** Chờ tới khi gặp delimiter (trả về cả delimiter). */
    until: (delimiter) => wait((buf) => {
      const index = buf.indexOf(delimiter);
      return index >= 0 ? index + delimiter.length : 0;
    }),
    /** Ngừng đọc, trả về phần đã nhận nhưng chưa dùng. Socket được pause để không mất dữ liệu trước khi pipe. */
    detach() {
      socket.pause();
      socket.off('data', onData);
      socket.off('end', onEnd);
      socket.off('close', onEnd);
      socket.off('error', onError);
      const rest = buffer;
      buffer = Buffer.alloc(0);
      return rest;
    }
  };
}

module.exports = { createSocketReader };
