'use strict';
/** Mục Cài đặt > Dung lượng: đo Data/Cache của từng tài khoản (giống trang Storage của MChat), xoá cache. */
window.SettingsSections = window.SettingsSections || {};
(() => {
  const { el, avatar, card, row, formatBytes, errorMessage, displayName } = window.UI;
  let report = null;
  let measuring = false;
  let lastError = '';
  let containerRef = null;
  let ctxRef = null;
  const clearing = new Set(); // id tài khoản đang xoá cache (giữ nút bị khoá dù giao diện vẽ lại)

  /** Chỉ vẽ lại nếu người dùng vẫn đang ở mục Dung lượng. */
  function redraw() {
    if (containerRef && ctxRef && containerRef.dataset.section === 'storage') draw(containerRef, ctxRef);
  }

  async function measure() {
    if (measuring || !ctxRef) return;
    measuring = true;
    lastError = '';
    redraw();
    try {
      report = await ctxRef.api.invoke('storage:measure');
    } catch (err) {
      lastError = errorMessage(err);
    } finally {
      measuring = false;
      redraw();
    }
  }

  function bar(data, cache, max, size) {
    const pct = (value) => `${max > 0 ? Math.max(value > 0 ? 2 : 0, (value / max) * 100) : 0}%`;
    return el('div', { class: `usage-bar ${size}` }, [
      el('span', { class: 'usage-data', style: { width: pct(data) } }),
      el('span', { class: 'usage-cache', style: { width: pct(cache) } })
    ]);
  }

  function summaryCard() {
    const time = report ? new Date(report.measuredAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
    return card([
      el('div', { class: 'usage-head' }, [
        el('div', { class: 'usage-total' }, [el('strong', { text: report ? formatBytes(report.total) : '—' }), el('span', { text: ' trên ổ đĩa' })]),
        el('div', { class: 'usage-meta' }, [
          el('span', { text: measuring ? 'Đang đo…' : (time ? `Đo lúc ${time}` : '') }),
          el('button', { class: 'btn', text: 'Đo lại', disabled: measuring, onclick: measure })
        ])
      ]),
      bar(report ? report.data : 0, report ? report.cache : 0, report ? report.total : 0, 'large'),
      el('div', { class: 'usage-legend' }, [
        el('span', { class: 'legend-data', text: `Data ${formatBytes(report ? report.data : 0)}` }),
        el('span', { class: 'legend-cache', text: `Cache ${formatBytes(report ? report.cache : 0)}` })
      ]),
      lastError ? el('div', { class: 'error-text', text: lastError }) : null
    ]);
  }

  function accountRows(state, api) {
    const byId = new Map((report ? report.accounts : []).map((item) => [item.id, item]));
    const max = Math.max(1, ...[...byId.values()].map((item) => item.total));
    const sorted = [...state.accounts].sort((a, b) => (byId.get(b.id)?.total || 0) - (byId.get(a.id)?.total || 0));
    return sorted.map((account) => {
      const usage = byId.get(account.id) || { data: 0, cache: 0, total: 0 };
      const isClearing = clearing.has(account.id);
      const clear = el('button', {
        class: 'btn',
        text: isClearing ? 'Đang xoá…' : 'Xoá cache',
        disabled: measuring || isClearing || usage.cache === 0,
        onclick: async () => {
          if (clearing.has(account.id)) return;
          clearing.add(account.id);
          redraw();
          try {
            await api.invoke('account:clear-cache', account.id);
          } catch (err) {
            lastError = errorMessage(err);
          } finally {
            clearing.delete(account.id);
          }
          measure();
        }
      });
      return row(
        displayName(account),
        `Data ${formatBytes(usage.data)} · Cache ${formatBytes(usage.cache)}`,
        [bar(usage.data, usage.cache, max, 'small'), el('span', { class: 'usage-size', text: formatBytes(usage.total) }), clear],
        avatar(account, 30)
      );
    });
  }

  function draw(container, ctx) {
    const { state, api } = ctx;
    const rows = accountRows(state, api);
    rows.push(row('2AM Chat', 'Cài đặt và danh sách tài khoản', el('span', { class: 'usage-size', text: formatBytes(report ? report.appData : 0) })));
    container.replaceChildren(
      el('h1', { text: 'Dung lượng' }),
      summaryCard(),
      card([row('Nơi lưu dữ liệu tài khoản', report ? report.location : state.dataLocation,
        el('button', { class: 'btn', text: 'Mở thư mục', onclick: () => api.invoke('storage:open-folder') }))]),
      el('h2', { text: 'Theo tài khoản' }),
      card(rows)
    );
  }

  window.SettingsSections.storage = {
    title: 'Dung lượng',
    render(container, ctx) {
      containerRef = container;
      ctxRef = ctx;
      draw(container, ctx);
      if (ctx.entered) measure();
    }
  };
})();
