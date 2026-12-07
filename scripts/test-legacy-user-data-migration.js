'use strict';
/**
 * Kiểm tra chuyển thư mục dữ liệu khi đổi tên app MultiChat → 2AM Chat (chạy bằng node, không cần Electron):
 *   node scripts/test-legacy-user-data-migration.js
 * Nguyên tắc: không bao giờ xoá dữ liệu; chỉ đổi tên thư mục hoặc dùng tiếp thư mục cũ.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { adoptLegacyUserData } = require('../src/main/legacy-user-data-migration');

const STORE = 'multichat-store.json';
const tmpRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), '2am-migration-test-'));

/** Giả lập app.getPath/setPath của Electron với appData = root. */
function fakeApp(root) {
  const paths = { appData: root, userData: path.join(root, '2AM Chat') };
  return { getPath: (key) => paths[key], setPath: (key, value) => { paths[key] = value; } };
}

function seedLegacy(root) {
  fs.mkdirSync(path.join(root, 'MultiChat'));
  fs.writeFileSync(path.join(root, 'MultiChat', STORE), '{}');
}

// 1. Có dữ liệu bản cũ, chưa có thư mục mới → đổi tên thư mục
{
  const root = tmpRoot();
  seedLegacy(root);
  const app = fakeApp(root);
  assert.strictEqual(adoptLegacyUserData(app), 'moved');
  assert.ok(fs.existsSync(path.join(root, '2AM Chat', STORE)));
  assert.ok(!fs.existsSync(path.join(root, 'MultiChat')));
}

// 2. Thư mục mới đã tồn tại nhưng chưa có cấu hình → dùng tiếp thư mục cũ, không xoá gì
{
  const root = tmpRoot();
  seedLegacy(root);
  fs.mkdirSync(path.join(root, '2AM Chat'));
  const app = fakeApp(root);
  assert.strictEqual(adoptLegacyUserData(app), 'legacy');
  assert.strictEqual(app.getPath('userData'), path.join(root, 'MultiChat'));
  assert.ok(fs.existsSync(path.join(root, '2AM Chat')));
}

// 3. Đã có cấu hình ở thư mục mới → không đụng tới gì
{
  const root = tmpRoot();
  seedLegacy(root);
  fs.mkdirSync(path.join(root, '2AM Chat'));
  fs.writeFileSync(path.join(root, '2AM Chat', STORE), '{}');
  const app = fakeApp(root);
  assert.strictEqual(adoptLegacyUserData(app), 'none');
  assert.strictEqual(app.getPath('userData'), path.join(root, '2AM Chat'));
  assert.ok(fs.existsSync(path.join(root, 'MultiChat', STORE)));
}

// 4. Không có bản cũ → không làm gì
{
  const app = fakeApp(tmpRoot());
  assert.strictEqual(adoptLegacyUserData(app), 'none');
}

console.log('legacy-user-data-migration: 4 trường hợp OK');
