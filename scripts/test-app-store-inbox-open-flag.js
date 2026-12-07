'use strict';
/**
 * Kiểm tra cờ inboxOpen của AppStore (Hộp tin gộp toàn màn hình), chạy bằng node:
 *   node scripts/test-app-store-inbox-open-flag.js
 * Mở / rời Hộp tin gộp, lưu bền qua lần mở app sau, chỉ mở được khi có ít nhất một tài khoản.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AppStore } = require('../src/main/app-store');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'multichat-store-test-'));

// 1. Hộp tin gộp toàn màn hình: mở được, chọn tài khoản nào (kể cả tài khoản đang mở) / thêm tài khoản thì rời hộp,
//    trạng thái được lưu bền (mở lại app vẫn ở Hộp tin gộp), giá trị lạ trong file bị bỏ qua.
{
  const dir = tmpDir();
  const store = new AppStore(dir);
  store.load();
  assert.strictEqual(store.inboxOpen, false, 'mặc định không mở Hộp tin gộp');
  const a = store.addAccount({ serviceId: 'zalo', name: 'A' });
  const b = store.addAccount({ serviceId: 'telegram', name: 'B' });
  let changes = 0;
  store.on('changed', () => { changes += 1; });

  store.setInboxOpen(true);
  assert.strictEqual(store.inboxOpen, true);
  assert.strictEqual(changes, 1);
  store.setInboxOpen(true);
  assert.strictEqual(changes, 1, 'mở lại khi đang mở → không phát changed');

  store.setActive(b.id); // b đang là tài khoản mở sẵn
  assert.strictEqual(store.activeId, b.id);
  assert.strictEqual(store.inboxOpen, false, 'bấm tài khoản đang mở cũng rời Hộp tin gộp');
  assert.strictEqual(changes, 2);

  store.setInboxOpen(true);
  store.setActive(a.id);
  assert.deepStrictEqual([store.activeId, store.inboxOpen], [a.id, false]);

  store.setInboxOpen(true);
  const c = store.addAccount({ serviceId: 'zalo', name: 'C' });
  assert.deepStrictEqual([store.activeId, store.inboxOpen], [c.id, false], 'tài khoản vừa thêm được mở ngay');

  store.setInboxOpen(true);
  store.saveNow();
  const reloaded = new AppStore(dir);
  reloaded.load();
  assert.strictEqual(reloaded.inboxOpen, true, 'mở lại app vẫn ở Hộp tin gộp');

  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'multichat-store.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'multichat-store.json'), JSON.stringify({ ...raw, inboxOpen: 'yes' }));
  const odd = new AppStore(dir);
  odd.load();
  assert.strictEqual(odd.inboxOpen, false, 'chỉ nhận true thật');
}

// 2. Chưa có tài khoản thì không có gì để gom: không mở được Hộp tin gộp; xoá tài khoản cuối lúc đang xem → về màn hình
//    chào; file ghi inboxOpen: true mà không còn tài khoản nào → bỏ qua.
{
  const dir = tmpDir();
  const store = new AppStore(dir);
  store.load();
  store.setInboxOpen(true);
  assert.strictEqual(store.inboxOpen, false, 'chưa có tài khoản → không mở');
  const only = store.addAccount({ serviceId: 'zalo', name: 'Một' });
  store.setInboxOpen(true);
  assert.strictEqual(store.inboxOpen, true);
  store.removeAccount(only.id);
  assert.deepStrictEqual([store.activeId, store.inboxOpen], [null, false], 'xoá tài khoản cuối → rời Hộp tin gộp');
  store.saveNow();

  const file = path.join(dir, 'multichat-store.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), inboxOpen: true }));
  const reloaded = new AppStore(dir);
  reloaded.load();
  assert.strictEqual(reloaded.inboxOpen, false, 'không còn tài khoản → không mở lại Hộp tin gộp');
}

console.log('app-store-inbox-open-flag: 2 nhóm kiểm tra OK');
