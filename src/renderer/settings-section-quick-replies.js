'use strict';
/**
 * Mục Cài đặt > Mẫu tin nhắn: soạn sẵn câu trả lời hay dùng (giá, địa chỉ, số tài khoản…).
 * Dùng bằng ⌘J / nút trên thanh tiêu đề → chèn vào ô chat; người dùng tự bấm gửi.
 */
window.SettingsSections = window.SettingsSections || {};
(() => {
  // Bản nháp đang gõ dở (theo id mẫu, 'new' = mẫu mới): giữ qua các lần mục này vẽ lại khi state đổi.
  const drafts = new Map();

  window.SettingsSections.quickReplies = {
    title: 'Mẫu tin nhắn',
    keepWhileEditing: true,
    render(container, { state, api }) {
      const { el, card, errorMessage } = window.UI;
      const ids = new Set(state.quickReplies.map((reply) => reply.id));
      for (const key of [...drafts.keys()]) if (key !== 'new' && !ids.has(key)) drafts.delete(key);

      function editor(reply) {
        const key = reply ? reply.id : 'new';
        const draft = drafts.get(key);
        const title = el('input', {
          class: 'text-input compact', type: 'text', maxlength: '60', placeholder: 'Tiêu đề (vd Báo giá sỉ)',
          value: draft ? draft.title : (reply ? reply.title : '')
        });
        const text = el('textarea', { class: 'text-input', rows: '3', maxlength: '2000', placeholder: 'Nội dung tin nhắn…' });
        text.value = draft ? draft.text : (reply ? reply.text : '');
        const remember = () => drafts.set(key, { title: title.value, text: text.value });
        title.addEventListener('input', remember);
        text.addEventListener('input', remember);
        // Xoá nháp trước khi lưu (state mới về sẽ vẽ lại ô trống/giá trị đã lưu); lưu lỗi thì trả nháp lại.
        const save = () => {
          const values = { title: title.value, text: text.value };
          drafts.delete(key);
          return api.invoke('quick-reply:save', { id: reply ? reply.id : undefined, ...values }).then(() => {
            if (!reply) {
              title.value = '';
              text.value = '';
            }
          }, (err) => {
            drafts.set(key, values);
            window.alert(errorMessage(err));
          });
        };
        const remove = () => {
          drafts.delete(key);
          api.invoke('quick-reply:remove', reply.id).catch((err) => window.alert(errorMessage(err)));
        };
        const controls = reply
          ? [el('button', { class: 'btn', text: 'Lưu', onclick: save }), el('button', { class: 'btn danger', text: 'Xoá', onclick: remove })]
          : [el('button', { class: 'btn primary', text: 'Thêm mẫu', onclick: save })];
        return el('div', { class: 'settings-row column' }, [title, text, el('div', { class: 'settings-row-control' }, controls)]);
      }

      container.replaceChildren(
        el('h1', { text: 'Mẫu tin nhắn nhanh' }),
        el('p', { class: 'muted-text', text: 'Bấm ⌘J (Ctrl+J trên Windows) khi đang chat để chèn mẫu vào ô nhập. App không tự gửi — bạn kiểm tra rồi bấm gửi.' }),
        el('h2', { text: 'Mẫu mới' }),
        card([editor(null)]),
        el('h2', { text: `Đã lưu (${state.quickReplies.length})` }),
        state.quickReplies.length ? card(state.quickReplies.map(editor)) : el('p', { class: 'muted-text', text: 'Chưa có mẫu nào.' })
      );
    }
  };
})();
