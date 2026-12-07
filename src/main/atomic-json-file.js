'use strict';
/**
 * Ghi JSON "nguyên tử": ghi file tạm (quyền 0600) → fsync → rename đè file thật.
 * Máy tắt đột ngột giữa chừng thì file cũ vẫn còn nguyên, không bao giờ bị rỗng/cụt.
 */
const fs = require('fs');

/**
 * @param {string} file đường dẫn file đích
 * @param {unknown} data dữ liệu sẽ JSON.stringify
 * @param {{ pretty?: boolean }} [options] pretty = thụt lề 2 (dễ đọc khi cần sửa tay)
 * @throws lỗi ghi đĩa — người gọi tự quyết định log/bỏ qua
 */
function writeJsonAtomic(file, data, { pretty = false } = {}) {
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeSync(fd, pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

module.exports = { writeJsonAtomic };
