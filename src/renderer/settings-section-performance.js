'use strict';
/**
 * Mục Cài đặt > Ngủ đông & RAM: tự cho tài khoản lâu không mở đi ngủ (nhả RAM), giới hạn số tài khoản thức,
 * kiểm tra định kỳ; bảng RAM từng tài khoản với nút Ngủ ngay / Đánh thức / Luôn thức.
 */
window.SettingsSections = window.SettingsSections || {};
(() => {
  const { el, card, row, toggle, select, avatar, formatBytes, displayName, errorMessage } = window.UI;
  let report = null;
  let measuring = false;
  let refs = null;

  const redraw = () => { if (refs && refs.container.dataset.section === 'performance') draw(refs.container, refs.ctx); };

  async function measure() {
    if (measuring || !refs) return;
    measuring = true;
    try {
      report = await refs.ctx.api.invoke('performance:measure');
    } catch (err) {
      console.warn('[performance]', errorMessage(err));
    } finally {
      measuring = false;
      redraw();
    }
  }

  function sleepCard(state, api) {
    const s = state.settings;
    const set = (patch) => api.invoke('settings:update', patch);
    return card([
      row('Tự ngủ khi lâu không mở', 'Tài khoản ngủ nhả RAM; mở lại thì về đúng trang cũ. Tài khoản đang ngủ KHÔNG nhận tin/thông báo (trừ khi bật kiểm tra định kỳ hoặc Luôn thức).',
        toggle(s.sleepEnabled, (on) => set({ sleepEnabled: on }), 'Ngủ đông')),
      row('Ngủ sau', 'Tính từ lần cuối bạn mở tài khoản đó.',
        select([[5, '5 phút'], [15, '15 phút'], [30, '30 phút'], [60, '1 giờ'], [120, '2 giờ'], [240, '4 giờ']], s.sleepAfterMinutes, (v) => set({ sleepAfterMinutes: v }), 'Ngủ sau')),
      row('Số tài khoản thức cùng lúc', 'Máy ít RAM thì đặt thấp. Tài khoản đang mở và tài khoản Luôn thức không bao giờ bị cho ngủ.',
        select([[0, 'Không giới hạn'], [3, '3'], [5, '5'], [8, '8'], [12, '12'], [20, '20']], s.maxAwake, (v) => set({ maxAwake: v }), 'Số tài khoản thức')),
      row('Kiểm tra định kỳ', 'Lần lượt đánh thức tài khoản đang ngủ khoảng 2 phút để cập nhật số tin chưa đọc.',
        select([[0, 'Tắt'], [15, 'Mỗi 15 phút'], [30, 'Mỗi 30 phút'], [60, 'Mỗi giờ']], s.sleepCheckMinutes, (v) => set({ sleepCheckMinutes: v }), 'Kiểm tra định kỳ'))
    ]);
  }

  function memoryRows(state, api) {
    const byId = new Map((report ? report.accounts : []).map((item) => [item.id, item]));
    const max = Math.max(1, ...[...byId.values()].map((item) => item.bytes));
    return [...state.accounts]
      .sort((a, b) => (byId.get(b.id)?.bytes || 0) - (byId.get(a.id)?.bytes || 0))
      .map((account) => {
        const usage = byId.get(account.id);
        const bytes = usage ? usage.bytes : 0;
        const action = account.sleeping
          ? el('button', { class: 'btn', text: 'Đánh thức', onclick: () => api.invoke('account:wake', account.id).then(() => setTimeout(measure, 3000)) })
          : el('button', {
            class: 'btn', text: 'Ngủ ngay', disabled: account.id === state.activeId || account.alwaysAwake,
            onclick: () => api.invoke('account:sleep', account.id).then(() => setTimeout(measure, 800))
          });
        return row(displayName(account), account.sleeping ? 'Đang ngủ' : (account.alwaysAwake ? 'Luôn thức' : 'Đang thức'), [
          el('div', { class: 'usage-bar small' }, [el('span', { class: 'usage-data', style: { width: `${(bytes / max) * 100}%` } })]),
          el('span', { class: 'usage-size', text: account.sleeping ? '—' : formatBytes(bytes) }),
          el('span', { class: 'hint', text: 'Luôn thức' }),
          toggle(account.alwaysAwake, (on) => api.invoke('account:update', account.id, { alwaysAwake: on }), `Luôn thức ${account.name}`),
          action
        ], avatar(account, 28));
      });
  }

  function draw(container, ctx) {
    const { state, api } = ctx;
    const awake = state.accounts.filter((account) => !account.sleeping).length;
    container.replaceChildren(
      el('h1', { text: 'Ngủ đông & RAM' }),
      sleepCard(state, api),
      el('div', { class: 'section-head' }, [
        el('h2', { text: `RAM theo tài khoản · ${awake}/${state.accounts.length} đang thức · cả app ${report ? formatBytes(report.total) : '…'}` }),
        el('button', { class: 'btn', text: measuring ? 'Đang đo…' : 'Đo lại', disabled: measuring, onclick: measure })
      ]),
      state.accounts.length ? card(memoryRows(state, api)) : el('p', { class: 'muted-text', text: 'Chưa có tài khoản nào.' })
    );
  }

  window.SettingsSections.performance = {
    title: 'Ngủ đông & RAM',
    render(container, ctx) {
      refs = { container, ctx };
      draw(container, ctx);
      if (ctx.entered) measure();
    }
  };
})();
