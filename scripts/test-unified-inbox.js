'use strict';
/**
 * Kiểm tra Hộp tin gộp (chạy bằng node, không cần Electron): node scripts/test-unified-inbox.js
 * - gom tin thành cuộc trò chuyện, lọc theo tài khoản + tìm không dấu
 * - đánh dấu đã đọc theo cuộc trò chuyện (NotificationInboxStore)
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { groupConversations, filterConversations, conversationKey } = require('../src/renderer/inbox-conversation-grouping');
const { NotificationInboxStore } = require('../src/main/notification-inbox-store');

const SHOP = 'aaaaaa01';
const HOME = 'bbbbbb02';
const entry = (id, accountId, title, body, time, read = false, icon = '') => ({ id, accountId, notificationId: `n-${id}`, title, body, icon, time, read });

// ---- Gom + lọc cuộc trò chuyện ----
{
  const entries = [
    entry('e5', SHOP, 'Nguyễn Văn An', 'Giao trước 5h được không?', 500),
    entry('e4', HOME, 'Mẹ', 'Tối về ăn cơm không con?', 400, false, 'data:image/png;base64,AAA'),
    entry('e3', SHOP, 'Nguyễn Văn An', 'Mình lấy 2 bó', 300, true, 'data:image/png;base64,OLD'),
    entry('e2', HOME, '', '', 200),
    entry('e1', SHOP, 'Nguyễn Văn An', 'Còn hoa hồng không shop?', 100, true),
    entry('e0', HOME, 'Nguyễn Văn An', 'Trùng tên nhưng khác tài khoản', 50, true)
  ];
  const conversations = groupConversations(entries);
  assert.deepStrictEqual(conversations.map((c) => c.key), [`${SHOP}|Nguyễn Văn An`, `${HOME}|Mẹ`, `${HOME}|`, `${HOME}|Nguyễn Văn An`],
    'mới nhất trước; cùng tên khác tài khoản là 2 cuộc trò chuyện');
  const an = conversations[0];
  assert.deepStrictEqual(an.messages.map((m) => m.id), ['e1', 'e3', 'e5'], 'tin trong cuộc trò chuyện xếp cũ → mới');
  assert.strictEqual(an.latest.id, 'e5');
  assert.strictEqual(an.unread, 1);
  assert.strictEqual(an.icon, 'data:image/png;base64,OLD', 'ảnh = ảnh mới nhất có ảnh');
  assert.strictEqual(conversations[2].title, '', 'tin ẩn nội dung gom chung một mục');
  assert.strictEqual(conversationKey({ accountId: SHOP, title: undefined }), `${SHOP}|`);
  assert.deepStrictEqual(groupConversations([]), []);

  const names = { [SHOP]: 'Zalo · Shop Hoa', [HOME]: 'Zalo · Nhà' };
  const keys = (filter) => filterConversations(conversations, { accountName: (id) => names[id], ...filter }).map((c) => c.key);
  assert.strictEqual(keys({}).length, 4, 'không lọc = tất cả');
  assert.deepStrictEqual(keys({ query: 'hoa hong' }), [`${SHOP}|Nguyễn Văn An`], 'tìm không dấu trong nội dung tin cũ');
  assert.deepStrictEqual(keys({ query: 'van an', accountId: HOME }), [`${HOME}|Nguyễn Văn An`], 'lọc theo tài khoản');
  assert.deepStrictEqual(keys({ query: 'an', accountId: HOME }).length, 2, '"an" khớp cả "ăn" (tìm không dấu)');
  assert.deepStrictEqual(keys({ query: 'shop hoa' }), [`${SHOP}|Nguyễn Văn An`], 'tìm theo tên tài khoản');
  assert.deepStrictEqual(keys({ query: 'xyz' }), []);
}

// ---- Đánh dấu đã đọc theo cuộc trò chuyện ----
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unified-inbox-test-'));
  const inbox = new NotificationInboxStore(dir);
  inbox.load();
  inbox.add({ accountId: SHOP, notificationId: 'n1', title: 'An', body: 'a', icon: null });
  inbox.add({ accountId: SHOP, notificationId: 'n2', title: 'An', body: 'b', icon: null });
  inbox.add({ accountId: SHOP, notificationId: 'n3', title: 'Bình', body: 'c', icon: null });
  inbox.add({ accountId: HOME, notificationId: 'n4', title: 'An', body: 'd', icon: null });
  inbox.markRead({ accountId: SHOP, title: 'An' });
  const unreadOf = (accountId, title) => inbox.list().filter((e) => e.accountId === accountId && e.title === title && !e.read).length;
  assert.strictEqual(unreadOf(SHOP, 'An'), 0, 'cuộc trò chuyện được chọn đã đọc');
  assert.strictEqual(unreadOf(SHOP, 'Bình'), 1, 'người khác cùng tài khoản giữ nguyên');
  assert.strictEqual(unreadOf(HOME, 'An'), 1, 'cùng tên ở tài khoản khác giữ nguyên');
  inbox.add({ accountId: SHOP, notificationId: 'n5', title: '', body: '', icon: null }); // tài khoản ẩn nội dung
  inbox.markRead({ accountId: SHOP, title: '' }); // bấm thông báo của tin ẩn nội dung
  assert.strictEqual(unreadOf(SHOP, ''), 0, "tiêu đề '' = nhóm tin ẩn nội dung");
  assert.strictEqual(unreadOf(SHOP, 'Bình'), 1, "tiêu đề '' không đánh dấu cả tài khoản");
  inbox.markRead({ title: 'Bình' });
  assert.strictEqual(inbox.unreadCount(), 0, 'không có accountId thì title bị bỏ qua → đánh dấu tất cả (IPC chặn trường hợp này)');
  inbox.saveNow();
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('unified-inbox: gom cuộc trò chuyện, lọc, đánh dấu đã đọc OK');
