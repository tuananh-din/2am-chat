'use strict';
/**
 * Kiểm tra (node, không cần Electron): node scripts/test-notification-click-conversation.js
 * Bấm thông báo hệ thống → onClick nhận đúng tiêu đề cuộc trò chuyện đã lưu vào Hộp tin gộp (khoá accountId|title), để
 * chỉ cuộc trò chuyện đó được đánh dấu đã đọc: cả khi tắt "hiện nội dung" giữa lúc hiện và lúc bấm, app khoá lúc hiện,
 * tài khoản ẩn nội dung (''), nhiều thông báo cùng lúc / cùng tag, tắt lưu tin.
 * Module electron được thay bằng đồ giả qua require.cache (Notification chỉ ghi lại, không hiện thật).
 */
const assert = require('assert');
const { EventEmitter } = require('events');

class FakeNotification extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    FakeNotification.all.push(this);
  }

  static isSupported() { return true; }

  show() {}

  close() { this.closed = true; }
}
FakeNotification.all = [];
const electronPath = require.resolve('electron');
require.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: {
    Notification: FakeNotification,
    nativeImage: { createFromDataURL: () => ({ isEmpty: () => true }) },
    session: { fromPartition: () => ({}) }
  }
};
const { NotificationDispatcher } = require('../src/main/notification-dispatcher');

const account = { id: 'aaaaaa01', name: 'Shop Hoa', serviceId: 'zalo', muted: false, hidePreview: false, workspaceId: null };
const settings = { notificationPreview: true, saveInbox: true, dnd: false, notificationSound: true };
const store = { settings, getAccount: (id) => (id === account.id ? account : null), getWorkspace: () => null };
const saved = [];
const clicks = [];
let locked = false;
const dispatcher = new NotificationDispatcher({
  store,
  inbox: { add: (entry) => saved.push(entry) },
  getServiceName: () => 'Zalo',
  isLocked: () => locked,
  onClick: (...args) => clicks.push(args)
});
const latest = () => FakeNotification.all[FakeNotification.all.length - 1];
const clickTitle = (notification) => {
  notification.emit('click');
  return clicks[clicks.length - 1][2];
};

async function main() {
  // 1. Bình thường: tiêu đề lưu vào hộp = tiêu đề onClick nhận; id thông báo của trang được giữ nguyên.
  await dispatcher.show(account.id, { id: 'n1', title: 'Lan', body: 'Còn hàng không?' });
  assert.strictEqual(saved[0].title, 'Lan');
  latest().emit('click');
  assert.deepStrictEqual(clicks[0], [account.id, 'n1', 'Lan']);

  // 2. Tắt "hiện nội dung" sau khi thông báo đã hiện: vẫn khớp mục đã lưu ('Minh'), không bị đổi thành ''.
  await dispatcher.show(account.id, { id: 'n2', title: 'Minh', body: 'Giao chiều nay nhé' });
  const shownWithPreview = latest();
  settings.notificationPreview = false;
  assert.strictEqual(clickTitle(shownWithPreview), 'Minh');

  // 3. Ẩn nội dung lúc hiện: lưu '' và bấm cũng là '' (nhóm tin ẩn nội dung, không phải cả tài khoản).
  await dispatcher.show(account.id, { id: 'n3', title: 'Hoa', body: 'Bí mật' });
  assert.strictEqual(saved[2].title, '');
  assert.strictEqual(clickTitle(latest()), '');
  settings.notificationPreview = true;

  // 4. App khoá lúc hiện: thông báo không lộ người gửi, nhưng khoá cuộc trò chuyện vẫn đúng (bấm sau khi mở khoá).
  locked = true;
  await dispatcher.show(account.id, { id: 'n4', title: 'Lan', body: 'Alo' });
  const lockedPopup = latest();
  assert.strictEqual(lockedPopup.options.body, 'Bạn có tin nhắn mới');
  assert.ok(!lockedPopup.options.title.includes('Lan'), 'khoá app → tiêu đề thông báo không có tên người gửi');
  locked = false;
  assert.strictEqual(clickTitle(lockedPopup), 'Lan');

  // 5. Nhiều thông báo cùng lúc: mỗi cái bấm ra đúng người gửi của nó; cùng tag thì thông báo mới thay cái cũ.
  await dispatcher.show(account.id, { id: 'n5', title: 'An', body: '1' });
  const fromAn = latest();
  await dispatcher.show(account.id, { id: 'n6', title: 'Bình', body: '2', tag: 'chat' });
  const fromBinh = latest();
  await dispatcher.show(account.id, { id: 'n7', title: 'Cúc', body: '3', tag: 'chat' });
  assert.ok(fromBinh.closed && !fromAn.closed, 'cùng tag → chỉ thông báo cũ cùng tag bị thay');
  assert.strictEqual(clickTitle(latest()), 'Cúc');
  assert.strictEqual(clickTitle(fromAn), 'An');

  // 6. Tắt lưu tin: không ghi vào hộp, bấm vẫn mang tiêu đề (đánh dấu các tin cũ của đúng cuộc trò chuyện đó).
  settings.saveInbox = false;
  const before = saved.length;
  await dispatcher.show(account.id, { id: 'n8', title: 'Tú', body: 'Hi' });
  assert.strictEqual(saved.length, before);
  latest().emit('click');
  assert.deepStrictEqual(clicks[clicks.length - 1], [account.id, 'n8', 'Tú']);

  console.log('notification-click-conversation: 6 nhóm kiểm tra OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
