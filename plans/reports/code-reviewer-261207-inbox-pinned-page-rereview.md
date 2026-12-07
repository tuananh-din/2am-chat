# Re-review: Hộp tin gộp toàn màn hình, ghim đầu thanh bên (v0.3.1, after fix round)

Score: **9.5/10** · Critical: **0** · Major: 0 · Medium: 0 · Low: 7 (+ nits)

## Scope
- `git diff HEAD` (26 src/scripts files + README/docs updated in working tree by docs-manager) + untracked
  `src/renderer/inbox-conversation-row.js`, `scripts/test-inbox-page-view-gating.js`.
- Checks run (Git Bash, plain node): `node --check` all src+scripts: clean. Node suites incl. new gating test: all exit 0
  (exit codes verified without pipe). Electron/smoke/e2e not run (tester owns).
- Node probe (scratchpad `probe-rereview-inbox.js`, real AppStore + AccountViewsManager + actions, fake window/views):
  dialog-close→inbox ordering, inbox→crash recovery.

## Prior findings status
| # | Finding | Status | Evidence |
|---|---|---|---|
| M1 | ⌘K "Chèn mẫu" silent no-op on inbox | **Resolved** | `command-palette.js:43` → `QuickRepliesPicker.insertTemplate` (`quick-replies-picker.js:14-24`): inbox branch, toast on fail/err. Main msg (`account-feature-actions.js:88`) unchanged but only reachable in ≤30 ms stale-state window |
| M2 | menu/palette page cmds hit hidden account | **Resolved** | `account-actions.js:44-46` `shownAccountId`, `:91-92`; `app-menu.js:50`. Reload/home/back/fwd/zoom/devtools no-op on inbox; test group 3. Leftover → L5 |
| m1 | page steals focus from dialog; stale picker target | **Resolved** | `main-window-app.js:18` closes dialog first; `notification-inbox-panel.js:167` skips focus under overlay; target decided at insert time (`quick-replies-picker.js:15,39-42`). Side effect → L1 |
| m2 | return auto-marks selected conv read | **Resolved** | `load({live})` only from `inbox:changed` while shown (`:117-128`); `markSelectedSeen` gates shown+hasFocus+no overlay (`:109-114`). Residual race → L4 |
| m3 | reply text lost when not inserted | **Resolved** | restore on IPC error + every non-`inserted` result (`:47,:56`; `inbox-thread-view.js:120-126`). Nuance → L3 |
| m4 | open/reply marks whole account read | **Resolved** | `openFromInbox` (`account-feature-actions.js:23-28`) marks `{accountId,title}` (= UI key `accountId\|title`, hidden ''-title group consistent), `activate(…,{markAccountRead:false})`; test group 4 |
| m5 | Ctrl+Tab relative to hidden account | **Resolved** | `account-actions.js:57` first/last; test group 2. Ctrl+1 = first account (product decision) |
| m6 | UI crash on inbox → blank window | **Resolved** | `main.js:176-179`; probe: `show:A focus:A`, view visible |
| m7 | Settings redraw per toggle | **Resolved** | `settings-app.js:64` strips `inboxOpen` |
| m8 | file size | **Mostly** | views-manager 196→198 OK; app-store 232→221 (setActive moved). New: test-app-store 197→263 → L6 |
| m9 | docs describe modal | **Resolved** | overlay-dialog header; README, system-architecture, changelog match code (spot-checked flows/tables) |
| m10 | no main gating tests | **Resolved** | `test-inbox-page-view-gating.js` (4 groups, in `npm run check`) + test-app-store groups 7–8 |
| Low | 0 accounts + persisted flag → welcome unreachable | **Resolved** | load/`setInboxOpen` require accounts; remove-last clears; `panels.inbox` toasts |
| Low | workspace switch wakes hidden account; lock teardown via debounce; toast over topbar | Open, unchanged (accepted) | |

Invariants re-verified: no `insertText`/`wc.focus()` reachable on a hidden view; `inbox:show` behind trusted-sender + lock gate;
page DOM + listener purged on lock; restore-after-lock writes to detached node only; toast z 50 < lock screen z 100; no innerHTML;
all `activate` callers pass 1 arg (no `null` destructure hazard); `markRead` emits only when dirty → no live-load mark loop.

## New findings (all Low)

### L1. Ctrl+Shift+U with a dialog open: hidden account view briefly shown + keyboard-focused
- `src/renderer/main-window-app.js:18-20` sends `ui:overlay false` (via `Overlay.close()`) before `inbox:show`.
- Probe (real modules): `close-then-show : show:A focus:A hide:A focus:UI`; reversed order: no events.
- Scenario: Add-account dialog open on Zalo A → Ctrl+Shift+U → main shows A + `wcA.focus()`, next IPC task hides it, UI focused.
  Possible one-frame flash; key typed in that ~1 ms hop lands in A. Final state correct, invariant not broken → Low.
  Palette "Hộp tin gộp" command has same hop (`command-palette.js:72` closes before `item.run()`; pre-existing in v0.3.0).
- Fix: invoke first (IPC order is preserved): `if (state.inboxOpen) { Overlay.close(); focusSearch(); return; }
  api.invoke('inbox:show').catch(...); window.Overlay.close();`

### L2. Cancelling ⌘K/⌘J on the inbox leaves focus on `<body>`
- `src/renderer/overlay-dialog.js:43-54` never restores focus; main `setOverlay(false)` keeps `visibleId` null → no refocus
  (`account-views-manager.js:151`). On account pages main refocuses the view, so behaviour differs.
- Scenario: typing a draft, ⌘J to peek templates, Esc → next keystrokes go nowhere until user clicks reply box.
- Fix: in `Overlay.open` remember `document.activeElement` (first open only), in `close()` refocus it if `isConnected` and not
  inside `[hidden]`; or `if (InboxPanel.isOpen()) InboxPanel.focusDefault()` (export it).

### L3. Draft restored on `insert-uncertain` → stale duplicate later
- `src/renderer/notification-inbox-panel.js:55-58` restores for every non-inserted reason.
- `insert-uncertain` = insertText already reached the slow page; text usually lands in the chat box. User sends it there,
  returns to inbox → `focusDefault` focuses the same text again; Ctrl+Enter inserts a duplicate (user still presses send).
- Fix: skip `restoreDraft` for `insert-uncertain` (clipboard already holds it). Same staleness after manual paste for
  other reasons is acceptable (explicit "don't lose text" choice).

### L4. Residual auto-mark race on show transition
- `main.js:63-66` sends `state:changed` then `inbox:changed` in the same broadcast; renderer shows page on the first
  (`notification-inbox-panel.js:164-166`), then treats the second as live (`:128`) → `markSelectedSeen`.
- Only if a notification for the selected conversation lands within the 30 ms window of entering the inbox → that
  message marked read unseen. Rare.
- Fix (optional): record `shownAt = Date.now()` in `update()` on the hidden→shown transition; in `markSelectedSeen` skip
  when `selected.messages.some((m) => !m.read && m.time < shownAt)` (anything that arrived while away stays unread;
  same-machine clock for `entry.time` and renderer).

### L5. Palette "Tải lại trang đang xem" still offered on inbox (silent no-op)
- `src/renderer/command-palette.js:18`. Label false on the inbox; nothing happens (correct per product decision, but looks broken).
- Fix: omit item when `state.inboxOpen`.

### L6. File size
- `scripts/test-app-store.js` crossed 200 (197 → 263). `src/main/main.js` 236 → 240 (already >200).
- Fix: move groups 7–8 to e.g. `scripts/test-app-store-inbox-open-flag.js` (+ add to `check`).

### L7. "Lưu tin vào Hộp tin gộp" off → pinned page promises messages that never come
- `notification-dispatcher.js:51` skips recording when `saveInbox` false; empty text `notification-inbox-panel.js:83`
  says "Tin mới của mọi tài khoản sẽ gom ở đây". Now the page is the pinned first item / persisted home → more visible.
- Fix: when `!latestState.settings.saveInbox` show "Đang tắt lưu tin (Cài đặt › Chung) — tin mới không được gom".

### Nits
- `quick-replies-picker.js:16` toast "Chọn một cuộc trò chuyện…" also shown when a hidden-content conversation is selected
  (can't reply) → "Chọn cuộc trò chuyện trả lời được…".
- `quick-replies-picker.js:38,72-77` hint is open-time snapshot (cosmetic only; target decided at insert).
- `quick-replies-picker.js:32,75` `error` div never written (pre-existing dead code).
- `scripts/test-inbox-page-view-gating.js:28` temp dirs not removed.

## Positive observations
- Fixes are minimal and land at the right layer: one `shownAccountId()` used by menu + navigate; one shared `insertTemplate`.
- `openFromInbox` dedups open/reply paths; mark-read key matches UI grouping exactly (incl. '' title group).
- Store invariants complete: flag needs ≥1 account at load / set / remove; crash path restores views.
- Gating test uses real AppStore/ViewsManager/actions with fakes only at Electron edges; wired into `npm run check`.
- Docs (architecture keyboard/focus table, reply flow, IPC table, changelog) accurate vs code.

## Recommended actions
1. L1 swap order in `panels.inbox` (1-line, removes flash/focus hop for hotkey path).
2. L3 skip restore on `insert-uncertain`; L5 hide palette reload on inbox.
3. Optional polish: L2 focus restore, L7 saveInbox hint, L6 split test, L4.

## Metrics
- Type coverage: n/a (plain JS). Lint: none configured; `node --check` clean.
- Tests: 7 node suites pass (exit 0). Main-side gating now unit-tested; renderer covered by tester e2e/smoke only.

## Unresolved questions
1. OS notification click (`main.js:191` → `activate` default) still marks the whole account read, unlike inbox open/reply.
   With inbox as triage home, clicking a toast for X clears unread of Y/Z in same account. Intended?
2. Fix palette path of L1 too (needs item flag to run before overlay close), or accept (pre-existing since v0.3.0)?
