'use strict';
/**
 * Mục Cài đặt > Workspace: tách tài khoản việc / nhà. Mỗi workspace có lịch tập trung tuỳ chọn:
 * ngoài ngày/giờ đã chọn, tài khoản trong workspace không bật thông báo (vẫn nhận tin, vẫn đếm số).
 */
window.SettingsSections = window.SettingsSections || {};
window.SettingsSections.workspaces = {
  title: 'Workspace',
  keepWhileEditing: true,
  render(container, { state, api }) {
    const { el, card, row, toggle, errorMessage } = window.UI;
    const DAYS = [[1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [0, 'CN']];
    const fail = (err) => window.alert(errorMessage(err));
    const save = (ws, patch) => api.invoke('workspace:update', ws.id, patch).catch(fail);

    function scheduleEditor(ws) {
      const schedule = ws.schedule;
      const setSchedule = (patch) => save(ws, { schedule: { ...schedule, ...patch } });
      const dayButtons = DAYS.map(([day, label]) => el('button', {
        class: schedule.days.includes(day) ? 'day-chip on' : 'day-chip', type: 'button', text: label, disabled: !schedule.enabled,
        onclick: () => {
          const days = schedule.days.includes(day) ? schedule.days.filter((d) => d !== day) : [...schedule.days, day];
          setSchedule({ days });
        }
      }));
      const time = (value, key) => {
        const input = el('input', { class: 'text-input time', type: 'time', value, disabled: !schedule.enabled });
        input.addEventListener('change', () => { if (input.value) setSchedule({ [key]: input.value }); });
        return input;
      };
      return el('div', { class: 'schedule' }, [
        el('div', { class: 'schedule-line' }, [
          toggle(schedule.enabled, (on) => setSchedule({ enabled: on }), 'Lịch tập trung'),
          el('span', { text: 'Chỉ báo thông báo từ' }),
          time(schedule.start, 'start'),
          el('span', { text: 'đến' }),
          time(schedule.end, 'end')
        ]),
        el('div', { class: 'schedule-line' }, dayButtons)
      ]);
    }

    function workspaceCard(ws) {
      const name = el('input', { class: 'text-input compact', type: 'text', maxlength: '40', value: ws.name, 'aria-label': 'Tên workspace' });
      name.addEventListener('change', () => { if (name.value.trim()) save(ws, { name: name.value }); });
      name.addEventListener('keydown', (event) => { if (event.key === 'Enter') name.blur(); });
      const members = state.accounts.filter((account) => account.workspaceId === ws.id).map((account) => account.name);
      return card([
        el('div', { class: 'settings-row' }, [
          el('div', { class: 'settings-row-text' }, [
            name,
            el('div', { class: 'settings-row-desc', text: members.length ? `${members.length} tài khoản: ${members.join(', ')}` : 'Chưa có tài khoản — chuột phải vào tài khoản ở thanh bên → Chuyển tới workspace.' })
          ]),
          el('div', { class: 'settings-row-control' }, [
            el('button', { class: 'btn', text: state.activeWorkspaceId === ws.id ? 'Đang xem' : 'Xem', disabled: state.activeWorkspaceId === ws.id, onclick: () => api.invoke('workspace:activate', ws.id) }),
            el('button', {
              class: 'btn danger', text: 'Xoá',
              onclick: () => { if (window.confirm(`Xoá workspace "${ws.name}"? Tài khoản trong đó được giữ lại.`)) api.invoke('workspace:remove', ws.id).catch(fail); }
            })
          ])
        ]),
        el('div', { class: 'settings-row' }, [scheduleEditor(ws)])
      ]);
    }

    const newName = el('input', { class: 'text-input compact', type: 'text', maxlength: '40', placeholder: 'vd Công việc, Nhà, Shop A' });
    const add = () => {
      api.invoke('workspace:add', newName.value || 'Workspace mới').then(() => { newName.value = ''; }).catch(fail);
    };
    newName.addEventListener('keydown', (event) => { if (event.key === 'Enter') add(); });

    container.replaceChildren(
      el('h1', { text: 'Workspace' }),
      el('p', { class: 'muted-text', text: 'Nhóm tài khoản để tách việc và nhà. Đổi workspace bằng nút trên cùng thanh bên hoặc ⌘K.' }),
      card([row('Workspace mới', null, [newName, el('button', { class: 'btn primary', text: 'Thêm', onclick: add })])]),
      ...state.workspaces.map(workspaceCard)
    );
  }
};
