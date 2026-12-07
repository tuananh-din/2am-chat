'use strict';
/**
 * Kiểm tra (node, không cần Electron): node scripts/test-inbox-page-view-gating.js
 * Hộp tin gộp chia đôi, phía main: chưa chọn cuộc trò chuyện thì không web view tài khoản nào hiện / giữ bàn phím, và các
 * thao tác trên "trang đang mở" (menu tải lại / điều hướng, chèn mẫu tin) không đụng vào trang đang bị ẩn. Chọn cuộc trò
 * chuyện → trang của tài khoản hiện ở khung phải (vùng riêng), nhận bàn phím, thao tác trên trang đi vào đúng trang đó.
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
const { AccountSleepScheduler } = require('../src/main/account-sleep-scheduler');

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
    store, getWindow: () => win, getBounds: () => 'content', getInboxPaneBounds: () => 'pane', getFullBounds: () => 'full',
    getAwakeSet: () => new Set(), getProxyPassword: () => ''
  });
  views.popups = { setLocked() {} }; // popup thật cần Electron
  for (const account of [a, b]) {
    views.views.set(account.id, {
      visible: true, bounds: null, webContents: fakeWebContents(account.name), setVisible(on) { this.visible = on; }, setBounds(b) { this.bounds = b; }
    });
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
    await assert.rejects(features.insertQuickReply(reply.id), /Hãy chọn một cuộc trò chuyện trước/);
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

  // 6. Chia đôi: chọn cuộc trò chuyện → trang của tài khoản hiện ở khung phải, nhận bàn phím, được đánh thức; mở cuộc
  //    trò chuyện của tin; chỉ cuộc trò chuyện đó đã đọc; vẫn ở Hộp tin gộp; tài khoản đang mở (activeId) không đổi.
  {
    const { store, views, a, b, baseActions, features, calls, shown } = setup();
    const reply = store.saveQuickReply({ title: 'Chào', text: 'Xin chào!' });
    baseActions.showInbox();
    focusLog.length = 0;
    features.viewInboxEntry('e1');
    assert.deepStrictEqual([store.inboxOpen, store.activeId, shown()], [true, b.id, ['A']]);
    assert.strictEqual(views.views.get(a.id).bounds, 'pane', 'trang nằm ở khung phải, không phủ danh sách');
    assert.deepStrictEqual(focusLog, ['A'], 'bàn phím vào trang chat để gõ ngay');
    assert.deepStrictEqual([calls.markRead, calls.wake, calls.clicks], [[{ accountId: a.id, title: 'Lan' }], [a.id], [[a.id, 'n1']]]);
    assert.strictEqual(baseActions.shownAccountId(), a.id, 'tải lại / điều hướng / mẫu tin đi vào trang ở khung phải');
    baseActions.navigateActive('reload');
    assert.deepStrictEqual(calls.navigate, [[a.id, 'reload']]);
    await features.insertQuickReply(reply.id);
    assert.deepStrictEqual([views.getWebContents(a.id).inserted, views.getWebContents(b.id).inserted], [['Xin chào!'], []]);

    // Hộp thoại che → ẩn; đóng → hiện lại đúng chỗ. Chọn cuộc trò chuyện khác → đổi trang.
    views.setOverlay(true);
    assert.deepStrictEqual(shown(), []);
    views.setOverlay(false);
    features.viewInboxEntry('e2');
    assert.deepStrictEqual([shown(), views.views.get(b.id).bounds], [['B'], 'pane']);

    // Rời Hộp tin gộp (bấm tài khoản): cùng trang về vùng nội dung bình thường; quay lại thì khung phải vẫn mở như cũ.
    baseActions.activate(a.id);
    assert.deepStrictEqual([store.inboxOpen, shown(), views.views.get(a.id).bounds], [false, ['A'], 'content']);
    baseActions.showInbox();
    assert.deepStrictEqual([shown(), views.views.get(b.id).bounds], [['B'], 'pane']);

    // Đóng khung (không còn cuộc trò chuyện) → như trước: không trang nào hiện, thao tác trang bị chặn.
    features.closeInboxPane();
    assert.deepStrictEqual([shown(), baseActions.shownAccountId()], [[], null]);
    await assert.rejects(features.insertQuickReply(reply.id), /Hãy chọn một cuộc trò chuyện trước/);

    // Khoá app gỡ trang Hộp tin gộp → đóng khung; mở khoá không tự hiện lại trang cũ.
    features.viewInboxEntry('e1');
    views.setLocked(true);
    views.setLocked(false);
    assert.deepStrictEqual([views.visibleId(), shown()], [null, []]);

    // Không ở Hộp tin gộp (vd vừa bấm tài khoản) → chọn từ trang cũ không kéo người dùng quay lại.
    baseActions.activate(b.id);
    calls.clicks.length = 0;
    features.viewInboxEntry('e1');
    assert.deepStrictEqual([store.inboxOpen, shown(), calls.clicks], [false, ['B'], []]);

    // Tài khoản ở khung phải bị xoá → khung trống (không hiện nhầm trang khác).
    baseActions.showInbox();
    features.viewInboxEntry('e1');
    store.removeAccount(a.id);
    assert.deepStrictEqual([views.inboxPaneAccountId(), views.visibleId()], [null, null]);
  }

  // 7. Ngủ đông bật + giới hạn thức đã đầy: tài khoản vừa chọn ở khung phải vẫn được thức (đặt khung trước rồi mới
  //    wake → sync); "Ngủ ngay" bỏ qua nó. Kết quả mở cuộc trò chuyện từ trang được trả về giao diện.
  {
    const { store, views, a, b, baseActions } = setup();
    const c = store.addAccount({ serviceId: 'zalo', name: 'C' }); // C đang mở (activeId)
    Object.assign(store.settings, { sleepEnabled: true, maxAwake: 3, sleepAfterMinutes: 5 });
    const scheduler = new AccountSleepScheduler({ store, isSleeping: () => false, onChange() {}, getPaneId: () => views.inboxPaneAccountId() });
    // Giới hạn 3 đã đầy: C đang mở + B, D "Luôn thức" → không còn chỗ cho tài khoản thường như A.
    const d = store.addAccount({ serviceId: 'zalo', name: 'D' });
    store.setActive(c.id);
    store.updateAccount(b.id, { alwaysAwake: true });
    store.updateAccount(d.id, { alwaysAwake: true });
    scheduler.lastActiveAt.set(a.id, 0);
    const before = scheduler.awakeSet();
    assert.ok(!before.has(a.id) && before.has(c.id), 'trước khi chọn: A ngủ, C (đang mở) thức');
    // Như main.js: wake → onChange → views.sync() đọc awakeSet; ghi lại awakeSet ở thời điểm wake gọi sync.
    let awakeAtWake = null;
    scheduler.onChange = () => { awakeAtWake = scheduler.awakeSet(); };
    const featuresReal = createFeatureActions({ store, views, inbox: { markRead() {}, get: (id) => (id === 'e1' ? { id, accountId: a.id, title: 'Lan', notificationId: 'n1' } : null) }, scheduler, baseActions, showMainWindow() {} });
    views.dispatchNotificationClick = async () => false; // trang đã mất thông báo (vừa tải lại)
    baseActions.showInbox();
    const result = await featuresReal.viewInboxEntry('e1');
    assert.ok(awakeAtWake && awakeAtWake.has(a.id), 'sync của wake đã thấy A là tài khoản ở khung phải → tạo view');
    assert.deepStrictEqual(result, { opened: false }, 'giao diện được báo để cảnh báo người dùng');
    scheduler.sleep(a.id);
    assert.ok(!scheduler.forcedAsleep.has(a.id), '"Ngủ ngay" bỏ qua tài khoản ở khung phải');
    assert.deepStrictEqual(await featuresReal.viewInboxEntry('không-còn'), { opened: false });
  }

  // 8. Tin mới tới cuộc trò chuyện ở khung phải: chỉ đánh dấu đã đọc khi trang đó đang hiện và cửa sổ đang focus.
  {
    const { store, views, win, a, b, baseActions, features, calls } = setup();
    baseActions.showInbox();
    features.viewInboxEntry('e1');
    calls.markRead.length = 0;
    features.markPaneConversationSeen(a.id, 'Lan');
    features.markPaneConversationSeen(b.id, 'Minh'); // không phải trang đang hiện
    win.focused = false;
    features.markPaneConversationSeen(a.id, 'Lan'); // cửa sổ ở nền
    win.focused = true;
    views.setOverlay(true);
    features.markPaneConversationSeen(a.id, 'Lan'); // hộp thoại che trang
    views.setOverlay(false);
    assert.deepStrictEqual(calls.markRead, [{ accountId: a.id, title: 'Lan' }]);
  }

  console.log('inbox-page-view-gating: 8 nhóm kiểm tra OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
