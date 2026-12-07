'use strict';
/** RAM đang dùng theo từng tài khoản (tiến trình trang + popup) và tổng của cả app. */
const { app } = require('electron');

function measureMemory({ store, views }) {
  const metrics = app.getAppMetrics();
  const bytesByPid = new Map(metrics.map((metric) => [metric.pid, (metric.memory?.workingSetSize || 0) * 1024]));
  const accounts = store.accounts.map((account) => {
    const bytes = views.processIds(account.id).reduce((sum, pid) => sum + (bytesByPid.get(pid) || 0), 0);
    return { id: account.id, bytes, sleeping: views.isSleeping(account.id) };
  });
  const total = [...bytesByPid.values()].reduce((sum, value) => sum + value, 0);
  return { measuredAt: Date.now(), total, accounts };
}

module.exports = { measureMemory };
