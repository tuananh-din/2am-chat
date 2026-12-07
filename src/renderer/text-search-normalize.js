'use strict';
/**
 * Tìm kiếm không dấu cho giao diện (bảng lệnh ⌘K, hộp thông báo): "nguyen van a" khớp "Nguyễn Văn A".
 * Dùng được cả trong renderer (window.TextSearch) lẫn node (module.exports) để test.
 */
(function install(root) {
  function normalize(text) {
    return String(text ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Mọi từ trong câu tìm đều xuất hiện trong các trường (không phân biệt dấu, hoa/thường, thứ tự). */
  function matches(query, ...fields) {
    const words = normalize(query).split(' ').filter(Boolean);
    if (!words.length) return true;
    const haystack = normalize(fields.join(' '));
    return words.every((word) => haystack.includes(word));
  }

  const api = { normalize, matches };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TextSearch = api;
})(typeof window !== 'undefined' ? window : globalThis);
