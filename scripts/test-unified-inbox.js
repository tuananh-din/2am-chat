'use strict';
/**
 * Kiểm tra Hộp tin gộp (chạy bằng node, không cần Electron): node scripts/test-unified-inbox.js
 * - gom tin thành cuộc trò chuyện, lọc theo tài khoản + tìm không dấu
 * - đánh dấu đã đọc theo cuộc trò chuyện (NotificationInboxStore)
 * - chèn trả lời: mở cuộc trò chuyện → chờ ô soạn tin → chèn (webContents + đồng hồ giả); không bao giờ chèn khi
 *   không chắc, dừng ngay khi người dùng rời đi (không focus view bị ẩn), trang treo thì hết giờ
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { groupConversations, filterConversations, conversationKey } = require('../src/renderer/inbox-conversation-grouping');
const { NotificationInboxStore } = require('../src/main/notification-inbox-store');
const { insertReplyIntoConversation } = require('../src/main/inbox-reply-inserter');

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

// ---- Chèn trả lời (webContents giả, đồng hồ giả) ----
function fakePage({ opened = true, shownFrom = 1, focusFrom = 1, focusUntil = Infinity, url = 'https://chat.example/', loading = false } = {}) {
  let shownChecks = 0;
  let composerChecks = 0;
  const page = {
    scripts: [], inserted: [], focused: 0,
    isDestroyed: () => false,
    getURL: () => url,
    isLoadingMainFrame: () => loading,
    focus: () => { page.focused += 1; },
    insertText: async (text) => { page.inserted.push(text); },
    executeJavaScript: async (code) => {
      page.scripts.push(code);
      if (code.includes('visibilityState')) return ++shownChecks >= shownFrom;
      if (code.includes('__mcNotificationClick')) return opened;
      composerChecks += 1;
      return composerChecks >= focusFrom && composerChecks <= focusUntil;
    }
  };
  return page;
}
/** Đồng hồ giả: wait(ms) chỉ cộng giờ, không chờ thật. */
const fast = (extra = {}) => {
  let time = 0;
  return { wait: async (ms) => { time += ms; }, now: () => time, timeoutMs: 1000, pollMs: 100, settleMs: 10, ...extra };
};
const clickIndex = (page) => page.scripts.findIndex((code) => code.includes('__mcNotificationClick'));
const composerChecks = (page) => page.scripts.filter((code) => code.includes('isContentEditable')).length;
const never = () => new Promise(() => {});
/** isStillTarget trả true cho (n - 1) lần hỏi đầu, từ lần thứ n là false. */
const leavesAtCall = (n) => { let calls = 0; return () => ++calls < n; };

(async () => {
  {
    const page = fakePage({ focusFrom: 3 });
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'Dạ còn ạ', fast()), 'inserted');
    assert.deepStrictEqual(page.inserted, ['Dạ còn ạ']);
    const click = page.scripts[clickIndex(page)];
    assert.ok(click.includes('blur()') && click.includes('"n-1"'), 'bỏ focus ô cũ rồi mới bấm đúng thông báo');
    assert.strictEqual(page.focused, 1);
  }
  {
    // Trang chưa hiện / chưa có focus → chờ có rồi mới bấm (để trang tự focus ô cũ xong trước, rồi mới blur).
    const page = fakePage({ shownFrom: 3 });
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast()), 'inserted');
    assert.strictEqual(clickIndex(page), 3, 'bấm thông báo sau 3 lần dò "trang đã hiện"');
  }
  {
    const page = fakePage({ opened: false });
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast()), 'not-opened', 'trang không còn thông báo / không xử lý click');
    assert.deepStrictEqual(page.inserted, []);
  }
  {
    const page = fakePage({ focusFrom: Infinity });
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast()), 'no-composer', 'trang không focus ô soạn tin');
    assert.deepStrictEqual(page.inserted, []);
  }
  {
    // Ô soạn chỉ focus thoáng qua (lần kiểm tra sau khi chờ ổn định đã mất) → chờ tiếp, không chèn vội.
    const page = fakePage({ focusFrom: 1, focusUntil: 1 });
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast()), 'no-composer');
    assert.deepStrictEqual(page.inserted, []);
  }
  {
    // Hạn chờ tính theo đồng hồ, gồm cả lúc chờ ổn định: 100 (chờ) + 200 (ổn định) = hết 300 ms → không dò thêm.
    const page = fakePage({ focusFrom: 1, focusUntil: 1 });
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast({ timeoutMs: 300, settleMs: 200 })), 'no-composer');
    assert.strictEqual(composerChecks(page), 2);
  }
  for (const options of [{ loading: true }, { url: '' }]) {
    const page = fakePage(options);
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast()), 'not-opened', 'trang đang tải: không chờ, không chèn');
    assert.strictEqual(page.scripts.length, 0);
  }
  assert.strictEqual(await insertReplyIntoConversation(null, 'n-1', 'x', fast()), 'not-opened', 'tài khoản đang ngủ (không có trang)');
  assert.strictEqual(await insertReplyIntoConversation(fakePage(), '', 'x', fast()), 'not-opened', 'thiếu id thông báo');
  {
    const page = fakePage();
    page.executeJavaScript = async () => { throw new Error('Script failed to execute'); };
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast()), 'not-opened', 'lỗi chạy script = không mở được');
  }

  // Người dùng rời đi (mở bảng khác, đổi tài khoản, khoá app, chuyển app, bấm trả lời lần nữa) → dừng,
  // KHÔNG focus trang (view bị ẩn vẫn nhận phím gõ → Enter sau đó có thể gửi nhầm), không chèn.
  for (const [label, page, leaveAt] of [
    ['trước khi bấm thông báo', fakePage(), 1],
    ['giữa lúc chờ ô soạn tin', fakePage({ focusFrom: 3 }), 3],
    ['ngay trước khi chèn', fakePage(), 3]
  ]) {
    const result = await insertReplyIntoConversation(page, 'n-1', 'x', fast({ isStillTarget: leavesAtCall(leaveAt) }));
    assert.strictEqual(result, 'interrupted', label);
    assert.deepStrictEqual([page.focused, page.inserted.length], [0, 0], `${label}: không focus, không chèn`);
    if (leaveAt === 1) assert.strictEqual(clickIndex(page), -1, 'chưa bấm thông báo');
  }

  // Trang treo: không chờ mãi (hết giờ = thất bại → nơi gọi chép vào clipboard).
  {
    const page = fakePage();
    page.executeJavaScript = (code) => { page.scripts.push(code); return never(); };
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast({ readyMs: 0, scriptTimeoutMs: 20 })), 'not-opened');
  }
  {
    // insertText treo: lệnh chèn đã tới trang, chữ có thể vào sau → "không chắc" (không báo là chưa chèn).
    const page = fakePage();
    page.insertText = () => never();
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast({ scriptTimeoutMs: 20 })), 'insert-uncertain');
    page.insertText = async () => { throw new Error('WebContents was destroyed'); };
    assert.strictEqual(await insertReplyIntoConversation(page, 'n-1', 'x', fast()), 'insert-failed');
  }
  console.log('unified-inbox: gom cuộc trò chuyện, đánh dấu đã đọc, chèn trả lời, dừng khi rời đi, hết giờ OK');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
