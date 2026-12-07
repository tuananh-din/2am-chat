'use strict';
/**
 * Đo dung lượng và dọn dữ liệu theo từng tài khoản.
 * Mỗi tài khoản là partition "persist:acc-<id>" → thư mục userData/Partitions/acc-<id>.
 */
const fs = require('fs/promises');
const path = require('path');
const { app, session } = require('electron');

/** Thư mục con tính là "cache" — đúng những gì clearAccountCache() xoá được (không mất đăng nhập). */
const CACHE_SUBDIRS = ['Cache', 'Code Cache', 'GPUCache', path.join('Service Worker', 'CacheStorage')];

const partitionName = (accountId) => `persist:acc-${accountId}`;
const partitionsRoot = () => path.join(app.getPath('userData'), 'Partitions');
const partitionDir = (accountId) => path.join(partitionsRoot(), `acc-${accountId}`);

/** Tổng dung lượng thư mục, duyệt tuần tự để không mở quá nhiều file cùng lúc. */
async function dirSize(dir) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  let total = 0;
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    try {
      if (entry.isDirectory()) total += await dirSize(full);
      else if (entry.isFile()) total += (await fs.stat(full)).size;
    } catch { /* file bị xoá giữa chừng */ }
  }
  return total;
}

async function measureAccount(accountId) {
  const dir = partitionDir(accountId);
  const total = await dirSize(dir);
  let cache = 0;
  for (const sub of CACHE_SUBDIRS) cache += await dirSize(path.join(dir, sub));
  cache = Math.min(cache, total);
  return { id: accountId, total, cache, data: total - cache };
}

async function measureAll(accountIds, storeFile) {
  const accounts = [];
  for (const id of accountIds) accounts.push(await measureAccount(id));
  let appData = 0;
  try {
    appData = (await fs.stat(storeFile)).size;
  } catch { /* chưa có file cấu hình */ }
  const data = accounts.reduce((sum, a) => sum + a.data, 0);
  const cache = accounts.reduce((sum, a) => sum + a.cache, 0);
  return { measuredAt: Date.now(), location: partitionsRoot(), accounts, appData, data, cache, total: data + cache + appData };
}

async function clearAccountCache(accountId) {
  const ses = session.fromPartition(partitionName(accountId));
  await ses.clearCache();
  await ses.clearCodeCaches({});
  await ses.clearStorageData({ storages: ['cachestorage', 'shadercache'] });
}

/** Xoá thư mục partition; trả về true nếu xoá xong (hoặc vốn không tồn tại). */
async function removePartitionDir(accountId) {
  try {
    await fs.rm(partitionDir(accountId), { recursive: true, force: true });
    return true;
  } catch (err) {
    console.warn(`[storage] Chưa xoá được thư mục acc-${accountId}, sẽ thử lại ở lần mở sau:`, err.message);
    return false;
  }
}

/** Xoá sạch phiên đăng nhập + thư mục dữ liệu của tài khoản (gọi sau khi đã huỷ web view). */
async function deleteAccountData(accountId) {
  try {
    const ses = session.fromPartition(partitionName(accountId));
    await ses.clearStorageData();
    await ses.clearCache();
  } catch (err) {
    console.warn('[storage] Không xoá được dữ liệu phiên:', err.message);
  }
  return removePartitionDir(accountId);
}

/**
 * Lúc khởi động: xoá thư mục của các tài khoản người dùng đã xoá mà lần trước chưa dọn xong.
 * Chỉ xoá đúng các id trong danh sách — không bao giờ đoán "thư mục mồ côi".
 * @returns {Promise<string[]>} các id đã xoá xong
 */
async function deletePartitionDirs(accountIds) {
  const done = [];
  for (const id of accountIds) if (await removePartitionDir(id)) done.push(id);
  return done;
}

module.exports = { partitionName, measureAll, clearAccountCache, deleteAccountData, deletePartitionDirs };
