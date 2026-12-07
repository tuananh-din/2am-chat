'use strict';
/**
 * Lịch ngủ đông của tài khoản (phần có timer; quyết định thuần nằm ở account-sleep-policy.js).
 * - Ghi lại lúc mỗi tài khoản được dùng gần nhất; cứ 30 giây xét lại ai được thức.
 * - "Ngủ ngay" / "Đánh thức" thủ công.
 * - Kiểm tra định kỳ: lần lượt đánh thức từng tài khoản đang ngủ ~2 phút để cập nhật số tin chưa đọc
 *   (bỏ qua tài khoản người dùng vừa bấm "Ngủ ngay" — họ muốn nó ngủ hẳn cho tới khi tự mở lại).
 */
const { computeAwakeSet } = require('./account-sleep-policy');

const TICK_MS = 30 * 1000;
const CHECK_AWAKE_MS = 2 * 60 * 1000;

class AccountSleepScheduler {
  /**
   * @param {{store: object, isSleeping: (id: string) => boolean, onChange: () => void, getPaneId?: () => string|null}} deps
   *   getPaneId: tài khoản đang mở ở khung phải Hộp tin gộp — luôn thức như tài khoản đang mở.
   */
  constructor({ store, isSleeping, onChange, getPaneId = () => null }) {
    Object.assign(this, { store, isSleeping, onChange, getPaneId });
    this.lastActiveAt = new Map();
    this.checking = new Map(); // accountId -> hết hạn kiểm tra (ms)
    this.forcedAsleep = new Set();
    this.checkQueue = [];
    this.nextCheckRoundAt = 0;
    this.timer = null;
  }

  /** Lúc mở app coi như mọi tài khoản vừa được dùng (giới hạn maxAwake vẫn áp dụng theo thứ tự). */
  start() {
    const now = Date.now();
    for (const account of this.store.accounts) this.lastActiveAt.set(account.id, now);
    this.nextCheckRoundAt = now + this.checkIntervalMs();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  checkIntervalMs() {
    return (this.store.settings.sleepCheckMinutes || 0) * 60 * 1000;
  }

  awakeSet() {
    return computeAwakeSet({
      accounts: this.store.accounts,
      activeId: this.store.activeId,
      lastActiveAt: this.lastActiveAt,
      now: Date.now(),
      settings: this.store.settings,
      checkingIds: new Set([...this.checking.keys(), this.getPaneId()].filter(Boolean)),
      forcedAsleep: this.forcedAsleep
    });
  }

  noteActive(id) {
    if (!id) return;
    this.lastActiveAt.set(id, Date.now());
    this.forcedAsleep.delete(id);
  }

  wake(id) {
    this.noteActive(id);
    this.onChange();
  }

  sleep(id) {
    if (!id || id === this.store.activeId || id === this.getPaneId()) return;
    this.forcedAsleep.add(id);
    this.lastActiveAt.set(id, 0);
    this.checking.delete(id);
    this.onChange();
  }

  tick() {
    const now = Date.now();
    this.noteActive(this.store.activeId);
    this.noteActive(this.getPaneId());
    for (const [id, until] of this.checking) if (now >= until || !this.store.getAccount(id)) this.checking.delete(id);
    this.runPeriodicCheck(now);
    this.onChange();
  }

  runPeriodicCheck(now) {
    const interval = this.checkIntervalMs();
    if (!interval || !this.store.settings.sleepEnabled) {
      this.checkQueue = [];
      return;
    }
    if (!this.checkQueue.length && now >= this.nextCheckRoundAt) {
      this.checkQueue = this.store.accounts.map((account) => account.id).filter((id) => this.isSleeping(id) && !this.forcedAsleep.has(id));
      this.nextCheckRoundAt = now + interval;
    }
    if (this.checking.size === 0) {
      const id = this.checkQueue.shift();
      if (id && this.store.getAccount(id) && this.isSleeping(id) && !this.forcedAsleep.has(id)) this.checking.set(id, now + CHECK_AWAKE_MS);
    }
  }
}

module.exports = { AccountSleepScheduler };
