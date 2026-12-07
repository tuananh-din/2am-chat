'use strict';
/**
 * Kiểm tra (node, không cần Electron): node scripts/test-inbox-page-view-gating.js
 * Hộp tin gộp toàn màn hình, phía main: lúc đang xem thì không web view tài khoản nào hiện / giữ bàn phím, và các thao
 * tác trên "trang đang mở" (menu tải lại / điều hướng, chèn mẫu tin) không đụng vào trang đang bị ẩn.
 * Dùng AppStore, AccountViewsManager và các thao tác thật; cửa sổ, web view, kho Hộp tin gộp là đồ giả.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AppStore } = require('../src/main/app-store');
const { AccountViewsManager } = require('../src/main/account-views-manager');
const { createAccountActions } = require('../src/main/account-actions');
const { createFeatureActions } = require('../src/main/account-feature-actions');

const focusLog = []; // thứ tự webContents được gọi focus() ('UI' = giao diện app)
const fakeWebContents = (name) => ({
  name,
  inserted: [],
  isDestroyed: () => false,
  focus() { focusLog.push(name); },
  insertText(text) { this.inserted.push(text); return Promise.resolve(); }
});

/** Hai tài khoản A, B (B vừa thêm nên đang mở), web view giả cho cả hai, store 'changed' → showActive như main.js. */
function setup() {
  const store = new AppStore(fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-gating-test-')));
  store.load();
  const a = store.addAccount({ serviceId: 'zalo', name: 'A' });
  const b = store.addAccount({ serviceId: 'telegram', name: 'B' });
  const win = { focused: true, isDestroyed: () => false, isFocused() { return this.focused; }, webContents: fakeWebContents('UI') };
  const views = new AccountViewsManager({
    store, getWindow: () => win, getBounds: () => ({}), getFullBounds: () => ({}), getAwakeSet: () => new Set(), getProxyPassword: () => ''
  });
  views.popups = { setLocked() {} }; // popup thật cần Electron
  for (const account of [a, b]) {
    views.views.set(account.id, { visible: true, webContents: fakeWebContents(account.name), setVisible(on) { this.visible = on; } });
  }
  const calls = { navigate: [], clicks: [], markRead: [], wake: [] };
  views.navigate = (id, action) => calls.navigate.push([id, action]);
  views.dispatchNotificationClick = (id, notificationId) => calls.clicks.push([id, notificationId]);
  store.on('changed', () => views.showActive()); // main.js: 'changed' → views.sync() → showActive()
  const entries = new Map([
    ['e1', { id: 'e1', accountId: a.id, title: 'Lan', notificationId: 'n1' }],
    ['e2', { id: 'e2', accountId: b.id, title: 'Minh', notificationId: 'n2' }]
  ]);
  const inbox = { markRead: (filter) => calls.markRead.push(filter), get: (id) => entries.get(id) || null };
  const baseActions = createAccountActions({ store, views, notifier: {}, inbox, getWindow: () => win, showMainWindow() {} });
  const scheduler = { wake: (id) => calls.wake.push(id) };
  const features = createFeatureActions({ store, views, inbox, scheduler, baseActions, showMainWindow() {} });
  const shown = () => [...views.views].filter(([, view]) => view.visible).map(([id]) => store.getAccount(id).name);
  views.showActive();
  focusLog.length = 0;
  return { store, views, win, a, b, calls, baseActions, features, shown };
}

async function main() {
  // 1. Mở Hộp tin gộp: mọi web view ẩn, bàn phím về giao diện app; mở rồi đóng hộp thoại / khoá vẫn ở Hộp tin gộp.
  {
    const { store, views, win, b, baseActions, shown } = setup();
    assert.deepStrictEqual(shown(), ['B']);
    baseActions.showInbox();
    assert.deepStrictEqual([store.inboxOpen, views.visibleId(), shown()], [true, null, []]);
    assert.deepStrictEqual(focusLog, ['UI'], 'trang vừa bị ẩn không được giữ bàn phím');
    views.setOverlay(true);
    views.setOverlay(false);
    views.setLocked(true);
    views.setLocked(false);
    assert.deepStrictEqual([views.visibleId(), shown()], [null, []], 'đóng hộp thoại / mở khoá vẫn ở Hộp tin gộp');
    focusLog.length = 0;
    views.focusActive(); // cửa sổ vừa được focus lại
    assert.deepStrictEqual(focusLog, ['UI']);
    assert.strictEqual(baseActions.shownAccountId(), null, 'menu tải lại / phóng to không có trang nào để đụng vào');

    // Cửa sổ không được focus → không giành focus (macOS: webContents.focus() kéo app ra trước).
    baseActions.activate(b.id);
    win.focused = false;
    focusLog.length = 0;
    baseActions.showInbox();
    assert.deepStrictEqual([shown(), focusLog], [[], []]);
  }

  // 2. Rời Hộp tin gộp: bấm tài khoản (kể cả tài khoản đang mở); Ctrl+Tab / Ctrl+Shift+Tab → đầu / cuối danh sách.
  {
    const { store, a, b, baseActions, calls, shown } = setup();
    baseActions.showInbox();
    focusLog.length = 0;
    baseActions.activate(b.id);
    assert.deepStrictEqual([store.inboxOpen, store.activeId, shown()], [false, b.id, ['B']]);
    assert.deepStrictEqual(focusLog, ['B']);
    assert.deepStrictEqual(calls.markRead, [{ accountId: b.id }], 'mở tài khoản = đã xem thông báo của nó');
    assert.strictEqual(baseActions.shownAccountId(), b.id);
    baseActions.showInbox();
    baseActions.activateOffset(1);
    assert.deepStrictEqual([store.inboxOpen, store.activeId], [false, a.id], 'Ctrl+Tab từ Hộp tin gộp → tài khoản đầu');
    baseActions.showInbox();
    baseActions.activateOffset(-1);
    assert.deepStrictEqual([store.inboxOpen, store.activeId], [false, b.id], 'Ctrl+Shift+Tab → tài khoản cuối');
  }

  // 3. Đang ở Hộp tin gộp: điều hướng / chèn mẫu tin không đụng vào trang bị ẩn; mở tài khoản rồi thì làm được.
  {
    const { store, views, b, baseActions, features, calls } = setup();
    const reply = store.saveQuickReply({ title: 'Chào', text: 'Xin chào!' });
    baseActions.showInbox();
    baseActions.navigateActive('back');
    baseActions.navigateActive('reload');
    assert.deepStrictEqual(calls.navigate, []);
    await assert.rejects(features.insertQuickReply(reply.id), /Hãy mở một tài khoản trước/);
    assert.deepStrictEqual(views.getWebContents(b.id).inserted, []);
    assert.strictEqual(store.inboxOpen, true, 'chèn mẫu tin không tự rời Hộp tin gộp');

    baseActions.activate(b.id);
    baseActions.navigateActive('back');
    assert.deepStrictEqual(calls.navigate, [[b.id, 'back']]);
    await features.insertQuickReply(reply.id);
    assert.deepStrictEqual(views.getWebContents(b.id).inserted, ['Xin chào!']);
  }

  // 4. Mở cuộc trò chuyện từ Hộp tin gộp: rời hộp, mở + đánh thức đúng tài khoản (kể cả tài khoản đang mở), báo trang
  //    mở cuộc trò chuyện; chỉ cuộc trò chuyện đó là đã đọc (các cuộc trò chuyện khác cùng tài khoản giữ số chưa đọc).
  {
    const { store, a, b, baseActions, features, calls, shown } = setup();
    baseActions.showInbox();
    features.openInboxEntry('e1');
    assert.deepStrictEqual([store.inboxOpen, store.activeId, shown()], [false, a.id, ['A']]);
    baseActions.activate(b.id);
    calls.markRead.length = 0;
    baseActions.showInbox();
    features.openInboxEntry('e2');
    assert.deepStrictEqual([store.inboxOpen, store.activeId, shown()], [false, b.id, ['B']]);
    assert.deepStrictEqual(calls.markRead, [{ accountId: b.id, title: 'Minh' }]);
    assert.deepStrictEqual(calls.wake, [a.id, b.id]);
    assert.deepStrictEqual(calls.clicks, [[a.id, 'n1'], [b.id, 'n2']]);
    baseActions.showInbox();
    features.openInboxEntry('không-còn'); // tin vừa bị xoá khỏi hộp → không làm gì, vẫn ở Hộp tin gộp
    assert.deepStrictEqual([store.inboxOpen, calls.clicks.length], [true, 2]);
  }

  // 5. Bấm thông báo hệ thống (kể cả lúc đang ở Hộp tin gộp): mở tài khoản, báo trang mở cuộc trò chuyện; như mở từ
  //    Hộp tin gộp, chỉ cuộc trò chuyện của thông báo là đã đọc (title '' = nhóm tin ẩn nội dung của tài khoản đó).
  {
    const { store, a, b, baseActions, features, calls, shown } = setup();
    baseActions.showInbox();
    features.openNotification(a.id, 'n9', 'Lan');
    assert.deepStrictEqual([store.inboxOpen, store.activeId, shown()], [false, a.id, ['A']]);
    assert.deepStrictEqual(calls.markRead, [{ accountId: a.id, title: 'Lan' }], 'không đánh dấu đã đọc cả tài khoản');
    assert.deepStrictEqual([calls.wake, calls.clicks], [[a.id], [[a.id, 'n9']]]);
    features.openNotification(b.id, 'n10', '');
    assert.deepStrictEqual(calls.markRead[1], { accountId: b.id, title: '' });
    assert.deepStrictEqual([store.activeId, shown()], [b.id, ['B']]);
    features.openNotification('tài-khoản-đã-xoá', 'n11', 'X');
    assert.deepStrictEqual([calls.markRead.length, calls.clicks.length], [2, 2]);
  }

  console.log('inbox-page-view-gating: 5 nhóm kiểm tra OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
