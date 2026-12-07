'use strict';
/**
 * Kiểm tra AppStore (chạy bằng node, không cần Electron): node scripts/test-app-store.js
 * Trọng tâm: file cấu hình hỏng phải được sao lưu, không mất dữ liệu; pendingDeletes được lưu bền.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AppStore } = require('../src/main/app-store');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'multichat-store-test-'));

// 1. Chưa có file → missing, danh sách trống
{
  const dir = tmpDir();
  const store = new AppStore(dir);
  assert.strictEqual(store.load(), 'missing');
  assert.deepStrictEqual(store.accounts, []);
}

// 2. Thêm / đổi tên / xoá → ghi đúng, pendingDeletes lưu bền sau khi load lại
{
  const dir = tmpDir();
  const store = new AppStore(dir);
  store.load();
  const zalo1 = store.addAccount({ serviceId: 'zalo', name: '' });
  const zalo2 = store.addAccount({ serviceId: 'zalo', name: '  Zalo phụ  ' });
  assert.strictEqual(zalo1.name, 'Zalo');
  assert.strictEqual(zalo2.name, 'Zalo phụ');
  assert.strictEqual(store.activeId, zalo2.id);
  assert.throws(() => store.addAccount({ serviceId: 'custom', url: 'javascript:alert(1)' }), /không hợp lệ/);

  store.removeAccount(zalo2.id);
  assert.strictEqual(store.activeId, zalo1.id);
  assert.deepStrictEqual(store.pendingDeletes, [zalo2.id]);
  store.saveNow();

  const reloaded = new AppStore(dir);
  assert.strictEqual(reloaded.load(), 'ok');
  assert.deepStrictEqual(reloaded.accounts.map((a) => a.id), [zalo1.id]);
  assert.deepStrictEqual(reloaded.pendingDeletes, [zalo2.id]);
  reloaded.finishPendingDelete(zalo2.id);
  reloaded.saveNow();
  const again = new AppStore(dir);
  again.load();
  assert.deepStrictEqual(again.pendingDeletes, []);
}

// 3. File hỏng (rỗng sau mất điện) → corrupt, được sao lưu, không có id nào bị đánh dấu xoá
{
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'multichat-store.json'), '');
  const store = new AppStore(dir);
  assert.strictEqual(store.load(), 'corrupt');
  assert.deepStrictEqual(store.pendingDeletes, []);
  const backups = fs.readdirSync(dir).filter((name) => name.startsWith('multichat-store.json.corrupt-'));
  assert.strictEqual(backups.length, 1, 'phải có đúng một bản sao lưu file hỏng');
}

// 4. Dữ liệu bẩn trong file bị lọc bỏ
{
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'multichat-store.json'), JSON.stringify({
    accounts: [{ id: '../../etc', serviceId: 'zalo', name: 'x' }, { id: 'abcdef123456', serviceId: 'zalo', name: 'ok' }],
    pendingDeletes: ['../..', 'abcdef999999'],
    settings: { dnd: 'yes', notificationSound: false }
  }));
  const store = new AppStore(dir);
  assert.strictEqual(store.load(), 'ok');
  assert.deepStrictEqual(store.accounts.map((a) => a.id), ['abcdef123456']);
  assert.deepStrictEqual(store.pendingDeletes, ['abcdef999999']);
  assert.strictEqual(store.settings.dnd, false);
  assert.strictEqual(store.settings.notificationSound, false);
}

// 5. v2: workspace, đổi workspace, nhân bản, proxy giữ mật khẩu, mẫu tin, mật khẩu khoá
{
  const dir = tmpDir();
  const store = new AppStore(dir);
  store.load();
  const work = store.addWorkspace('  Công việc ');
  const home = store.addWorkspace('Nhà');
  assert.strictEqual(work.name, 'Công việc');
  assert.strictEqual(work.schedule.enabled, false);

  store.setActiveWorkspace(work.id);
  const zalo = store.addAccount({ serviceId: 'zalo', name: 'Zalo việc' });
  assert.strictEqual(zalo.workspaceId, work.id, 'tài khoản mới vào workspace đang xem');
  store.setActiveWorkspace(home.id);
  assert.strictEqual(store.activeId, null, 'workspace trống → không tài khoản nào đang mở');
  const tele = store.addAccount({ serviceId: 'telegram', name: '' });
  assert.deepStrictEqual(store.visibleAccounts().map((a) => a.id), [tele.id]);

  // Mở tài khoản ở workspace khác → tự chuyển workspace
  store.setActive(zalo.id);
  assert.strictEqual(store.activeWorkspaceId, work.id);
  store.updateAccount(zalo.id, { workspaceId: 'khong-ton-tai' });
  assert.strictEqual(store.getAccount(zalo.id).workspaceId, null, 'workspace lạ → bỏ gán');
  store.updateAccount(zalo.id, { workspaceId: work.id, label: 'Khách sỉ', alwaysAwake: true });

  // Proxy: giữ mật khẩu đã mã hoá khi không nhập lại; host sai → tắt proxy
  store.setAccountProxy(zalo.id, { type: 'socks5', host: 'Proxy.Example.com', port: 1080, username: 'u', passwordEnc: 'v1:abc' });
  store.setAccountProxy(zalo.id, { type: 'socks5', host: 'proxy.example.com', port: 1081, username: 'u' }, { keepPassword: true });
  assert.strictEqual(store.getAccount(zalo.id).proxy.passwordEnc, 'v1:abc');
  assert.strictEqual(store.getAccount(zalo.id).proxy.port, 1081);
  store.setAccountProxy(tele.id, { type: 'http', host: 'bad host!', port: 8080 });
  assert.strictEqual(store.getAccount(tele.id).proxy.type, 'none');

  // Nhân bản: cùng cài đặt + proxy, id/màu mới, nằm ngay sau bản gốc
  const copy = store.duplicateAccount(zalo.id);
  assert.notStrictEqual(copy.id, zalo.id);
  assert.strictEqual(copy.name, 'Zalo việc (bản sao)');
  assert.strictEqual(copy.label, 'Khách sỉ');
  assert.strictEqual(copy.workspaceId, work.id);
  assert.deepStrictEqual(copy.proxy, store.getAccount(zalo.id).proxy);
  assert.notStrictEqual(copy.proxy, store.getAccount(zalo.id).proxy, 'proxy phải là bản sao, không dùng chung object');
  assert.strictEqual(store.accounts.indexOf(copy), store.accounts.findIndex((a) => a.id === zalo.id) + 1);

  // Mẫu tin
  const reply = store.saveQuickReply({ title: '', text: 'Dạ shop gửi giá ạ' });
  assert.strictEqual(reply.title, 'Dạ shop gửi giá ạ', 'không tiêu đề → lấy đầu nội dung');
  store.saveQuickReply({ id: reply.id, title: 'Giá', text: 'Giá mới' });
  assert.strictEqual(store.quickReplies.length, 1);
  assert.strictEqual(store.quickReplies[0].text, 'Giá mới');
  assert.throws(() => store.saveQuickReply({ text: '   ' }), /trống/);

  // Lịch + xoá workspace: tài khoản được giữ, về "không workspace"
  store.updateWorkspace(work.id, { schedule: { enabled: true, days: [1, 2, 9], start: '25:00', end: '17:00' } });
  const schedule = store.getWorkspace(work.id).schedule;
  assert.strictEqual(schedule.enabled, true);
  assert.ok(!schedule.days.includes(9), 'ngày không hợp lệ bị bỏ');
  assert.match(schedule.start, /^([01]\d|2[0-3]):[0-5]\d$/, 'giờ sai → về mặc định hợp lệ');

  store.setPasswordHash({ hash: 'aa', salt: 'bb' });
  store.updateSettings({ lockEnabled: true });
  store.saveNow();

  const reloaded = new AppStore(dir);
  assert.strictEqual(reloaded.load(), 'ok');
  assert.strictEqual(reloaded.workspaces.length, 2);
  assert.strictEqual(reloaded.getAccount(zalo.id).proxy.passwordEnc, 'v1:abc');
  assert.strictEqual(reloaded.getAccount(zalo.id).alwaysAwake, true);
  assert.strictEqual(reloaded.hasPassword, true);
  assert.strictEqual(reloaded.settings.lockEnabled, true);

  reloaded.removeWorkspace(work.id);
  assert.strictEqual(reloaded.getAccount(zalo.id).workspaceId, null);
  assert.strictEqual(reloaded.accounts.length, 3, 'xoá workspace không xoá tài khoản');
  reloaded.setPasswordHash(null);
  assert.strictEqual(reloaded.settings.lockEnabled, false, 'bỏ mật khẩu thì tắt tự khoá');
}

// 6. Tài khoản đang mở luôn nằm trong workspace đang xem; favicon chỉ nhận data URL ảnh
{
  const dir = tmpDir();
  const store = new AppStore(dir);
  store.load();
  const work = store.addWorkspace('Việc');
  const home = store.addWorkspace('Nhà');
  store.setActiveWorkspace(work.id);
  const a = store.addAccount({ serviceId: 'zalo', name: 'A' });
  const b = store.addAccount({ serviceId: 'zalo', name: 'B' });
  store.setActiveWorkspace(home.id);
  const c = store.addAccount({ serviceId: 'telegram', name: 'C' });

  // Nhân bản tài khoản ở workspace khác → bản sao được mở và workspace chuyển theo
  const copy = store.duplicateAccount(a.id);
  assert.strictEqual(store.activeId, copy.id);
  assert.strictEqual(store.activeWorkspaceId, work.id);

  // Chuyển tài khoản đang mở sang workspace khác → mở tài khoản đầu tiên còn hiện
  store.setActive(b.id);
  store.updateAccount(b.id, { workspaceId: home.id });
  assert.strictEqual(store.activeWorkspaceId, work.id);
  assert.ok(store.isVisible(store.getAccount(store.activeId)), 'tài khoản đang mở phải hiện trong workspace');

  // Xoá tài khoản đang mở → chỉ chọn tài khoản trong workspace đang xem (không nhảy sang workspace khác)
  store.setActiveWorkspace(home.id);
  store.setActive(c.id);
  store.removeAccount(c.id);
  assert.strictEqual(store.activeId, b.id);
  store.removeAccount(b.id);
  assert.strictEqual(store.activeId, null, 'workspace trống → không mở tài khoản ở workspace khác');

  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  store.updateAccount(a.id, { faviconUrl: 'https://example.com/favicon.ico' });
  assert.strictEqual(store.getAccount(a.id).faviconUrl, null, 'không lưu URL mạng (giao diện không tự tải ảnh)');
  store.updateAccount(a.id, { faviconUrl: 'data:text/html;base64,PHNjcmlwdD4=' });
  assert.strictEqual(store.getAccount(a.id).faviconUrl, null, 'chỉ nhận data URL ảnh');
  store.updateAccount(a.id, { faviconUrl: png });
  assert.strictEqual(store.getAccount(a.id).faviconUrl, png);
  store.updateAccount(a.id, { faviconUrl: `data:image/png;base64,${'A'.repeat(70000)}` });
  assert.strictEqual(store.getAccount(a.id).faviconUrl, null, 'favicon quá lớn bị bỏ');
}

console.log('app-store: 6 nhóm kiểm tra OK');
