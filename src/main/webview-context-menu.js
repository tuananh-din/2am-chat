'use strict';
/** Menu chuột phải cho trang web trong app (Electron không có sẵn): chính tả, link, ảnh, cắt/chép/dán. */
const { Menu, clipboard } = require('electron');
const { safeOpenExternal } = require('./safe-open-external');

function buildTemplate(wc, params) {
  const items = [];
  const separator = () => {
    if (items.length && items[items.length - 1].type !== 'separator') items.push({ type: 'separator' });
  };

  if (params.misspelledWord) {
    for (const word of (params.dictionarySuggestions || []).slice(0, 5)) {
      items.push({ label: word, click: () => wc.replaceMisspelling(word) });
    }
    items.push({ label: 'Thêm vào từ điển', click: () => wc.session.addWordToSpellCheckerDictionary(params.misspelledWord) });
    separator();
  }
  if (params.linkURL) {
    items.push({ label: 'Mở liên kết trong trình duyệt', click: () => safeOpenExternal(params.linkURL) });
    items.push({ label: 'Sao chép liên kết', click: () => clipboard.writeText(params.linkURL) });
    separator();
  }
  if (params.mediaType === 'image' && params.srcURL) {
    items.push({ label: 'Sao chép ảnh', click: () => wc.copyImageAt(params.x, params.y) });
    items.push({ label: 'Lưu ảnh…', click: () => wc.downloadURL(params.srcURL) });
    separator();
  }
  if (params.isEditable) {
    const flags = params.editFlags || {};
    items.push(
      { label: 'Cắt', enabled: Boolean(flags.canCut), click: () => wc.cut() },
      { label: 'Sao chép', enabled: Boolean(flags.canCopy), click: () => wc.copy() },
      { label: 'Dán', enabled: Boolean(flags.canPaste), click: () => wc.paste() },
      { label: 'Chọn tất cả', click: () => wc.selectAll() }
    );
    separator();
  } else if (params.selectionText) {
    items.push({ label: 'Sao chép', click: () => wc.copy() });
    separator();
  }
  items.push({ label: 'Tải lại trang', click: () => wc.reload() });
  items.push({ label: 'Kiểm tra phần tử', click: () => wc.inspectElement(params.x, params.y) });
  return items;
}

function attachWebviewContextMenu(wc) {
  wc.on('context-menu', (_event, params) => {
    Menu.buildFromTemplate(buildTemplate(wc, params)).popup();
  });
}

module.exports = { attachWebviewContextMenu };
