# Code review: Hộp tin gộp toàn màn hình, ghim đầu thanh bên (uncommitted, v0.3.1)

Score: **8/10** — no Critical. 2 Major, 10 Minor, a few Low.

## Scope
- Files: 18 changed (src/main ×6, preload ×1, renderer ×9 incl. CSS/HTML, scripts ×2) + package.json bump. ~+322/−108.
- Focus: uncommitted diff vs HEAD 32ae196 (v0.3.0), plus all callers of activate / store.activeId / quick-reply / overlay paths.
- Checks run: `node --check` all src + 6 node test scripts: PASS. `npx electron scripts/test-inbox-reply-in-electron.js`: PASS.
  Node probe (scratchpad `probe-views-focus.js`, real AppStore + AccountViewsManager + account-actions, fake window/views):
  inbox:show / overlay on+off / lock+unlock / re-click active / unfocused activate / Ctrl+Tab — all behave as designed (table at end).
- Tester report (plans/reports/tester-261207-inbox-pinned-page.md, e2e 18/18) read; not duplicated here.

## Overall assessment
Design is sound: one flag in main (`store.inboxOpen`) folded into `views.visibleId()`, so every existing guard
(`isStillTarget`, new `insertQuickReply` check, `showActive`) becomes inbox-aware for free. `focusActive()` fallback to the UI
webContents (only when window focused) closes the "hidden view keeps keyboard focus" hole for inbox, overlay and lock.
Hard invariants 1–4 hold on every path I traced. Gaps are in secondary commands still keyed on `store.activeId`
instead of what's visible, and a few renderer UX/semantics edges.

## Critical
None. Verified: no `wc.insertText`/`wc.focus()` reachable while `inboxOpen` (insertQuickReply throws, replyFromInbox
isStillTarget → `visibleId()` null → interrupted, final check + focus + insertText are same tick); IPC `inbox:show` goes through
lock gate; page DOM purged + listener removed on lock; no innerHTML (el() uses textContent/setAttribute, svgIcon uses createElementNS).

## Major

### M1. ⌘K "Chèn mẫu: …" silently does nothing on the inbox page
- `src/renderer/command-palette.js:43` calls `quick-reply:insert` directly; `:73` swallows errors (`console.warn`).
- Main refuses (correctly) at `src/main/account-feature-actions.js:81` because `visibleId()` is null while inbox open.
- Scenario: app restarts on the inbox (flag persisted), user selects "Chị Lan", ⌘K → "báo giá" → Enter. Palette closes,
  nothing lands in the reply box, no toast. Same template via ⌘J works (picker has the inbox branch) → inconsistent, looks broken.
- Fix: share one insert function between picker and palette, e.g. `QuickRepliesPicker.insertReply(reply)`:
  `if (state.inboxOpen) { if (!InboxPanel.insertText(reply.text)) toast(...,'warn'); return; } return api.invoke('quick-reply:insert', reply.id);`
  and in palette `run` show `toast(errorMessage(err), 'error')` instead of console.warn. Make main's message accurate when
  `store.inboxOpen` ("Đang ở Hộp tin gộp — chọn tài khoản trước khi chèn vào ô chat").

### M2. Page commands (menu + palette) act on the hidden active account while the inbox is shown
- `src/main/account-actions.js:83-92` `navigateActive` uses `store.activeId`; `src/main/app-menu.js:50` `activeWc()` same.
  Affected: ⌘R reload (`app-menu.js:82`), "Về trang chủ dịch vụ" (:83), ⌘[ / ⌘] (:84-85), zoom ⌘= ⌘- ⌘0 (:87-89),
  devtools Ctrl+Shift+I (:91); palette "Tải lại trang đang xem" (`command-palette.js:18`). Topbar buttons are hidden by CSS, but
  accelerators/palette are not.
- Scenario: user half-types an order reply in Zalo (account A), clicks pinned inbox to check another customer, presses Ctrl+R
  expecting the inbox to refresh → A's invisible page reloads; `will-prevent-unload` is force-suppressed
  (`src/main/account-view-events.js:87`) so no "Leave page?" prompt → composer draft/scroll/open conversation in A lost.
  Zoom/back/forward/home likewise change a page the user can't see; palette label "trang đang xem" is false on the inbox.
- Was equally mis-targeted under the old transient modal, but the inbox is now a persistent, persisted home page where Ctrl+R
  is a reflex → much more likely.
- Fix: target `store.inboxOpen ? null : store.activeId` (or `views.visibleId()`) in `navigateActive` and `activeWc`; on the
  inbox make ⌘R reload the inbox list (send `inbox:changed`/`ui:open-inbox`) or no-op; hide/relabel the palette command when
  `state.inboxOpen`.

## Minor

### m1. Showing the page steals focus from an open dialog; picker `intoInbox` is a stale snapshot
- `src/renderer/notification-inbox-panel.js:169-173` calls `page.focusSearch()` on every hidden→shown transition, even when
  `Overlay.isOpen()`. `src/renderer/quick-replies-picker.js:22` freezes `intoInbox` at open time.
- Scenario: Add-account dialog (Ctrl+N) or ⌘J picker open on account A, user hits Ctrl+Shift+U (menu accelerator still fires) →
  page builds behind the backdrop, focus jumps to the inbox search behind it; next keystrokes go into an invisible field,
  dialog Enter/arrows dead. In the picker case choosing a template then hits main's refusal → `alert('Hãy mở một tài khoản trước')`
  although an account is open (`quick-replies-picker.js:30-32`).
- Fix: `if (!window.Overlay.isOpen()) page.focusSearch();` (or close the overlay in `panels.inbox` like the old modal replaced
  it); decide `intoInbox` at insert time (`InboxPanel.isShown()`), not at open.

### m2. Returning to the inbox auto-marks the previously selected conversation read before it is seen
- `notification-inbox-panel.js:124-130` runs `markSelectedSeen()` after every load, including the load done on show (:171);
  selection persists across hide/show by design. Also fires while ⌘K/⌘J overlay covers the thread (`document.hasFocus()` still true).
- Scenario: "Anh Minh" selected, user works in account B 20 min, 3 new messages arrive; click pinned inbox → marked read on the
  first load → row never shows "3", sidebar badge drops — the triage signal for that conversation is erased.
- Fix: only auto-mark on `inbox:changed` while already shown (not on the show-transition load), skip when `Overlay.isOpen()`;
  or drop `selectedKey` on hide.

### m3. Reply text removed from the box even when not inserted; `restoreDraft` is effectively dead
- `src/renderer/inbox-thread-view.js:53-55` clears draft + textarea on submit; restore only in the invoke-rejected catch
  (`notification-inbox-panel.js:68`). Realistic rejection = lock race, and lock destroys the page ~30 ms later, so the restore
  is discarded (comment "vd app vừa khoá" misleading).
- Scenario: long reply → Ctrl+Enter → page slow → `no-composer`/`interrupted` → toast "đã chép" → box already empty; user copies
  an order code elsewhere before pasting → reply gone.
- Fix: page now persists — on any non-`inserted` result call `thread.restoreDraft(conversation, text)` (keep clipboard copy).

### m4. Opening/replying to one conversation marks every conversation of that account read (pre-existing, amplified)
- `src/main/account-actions.js:37` `inbox.markRead({ accountId })` runs for `inbox:open` (`account-feature-actions.js:92`)
  and `inbox:reply` (:117).
- Scenario: shop account has 5 unread conversations; user replies to one from the inbox, comes back → other 4 show as read.
  With the inbox as the pinned triage home this is now the main path.
- Fix: `activate(id, { markAccountRead: false })` from inbox:open/inbox:reply (entry/conversation already marked).

### m5. Ctrl+Tab / Ctrl+Shift+Tab from the inbox are relative to the hidden active account
- `account-actions.js:48-54`. Probe: inbox with active=A (index 0) → Ctrl+Tab opens B, A skipped. Ctrl+1 opens first account,
  not the pinned first item.
- Fix: when `store.inboxOpen` treat current index as −1 (Ctrl+Tab → first, Ctrl+Shift+Tab → last). Document Ctrl+1 mapping.

### m6. UI renderer crash while on the inbox leaves a blank window
- `src/main/main.js:175` only `setOverlay(false)`; views stay hidden because `inboxOpen` → dead sidebar + empty content
  (v0.3.0 would re-show the account). Recovery only via Ctrl+1..9 / tray.
- Fix: on `render-process-gone` also `webContents.reload()` (or `store.setInboxOpen(false)`).

### m7. Settings window re-renders on every inbox toggle
- `src/renderer/settings-app.js:60-63` excludes `inboxUnread`/badges but not `inboxOpen` → open Settings section redraws each time
  user enters/leaves the inbox (unused there). Fix: also strip `inboxOpen` from the signature.

### m8. File size guideline
- `src/main/app-store.js` 232 → 248; `src/main/account-views-manager.js` 196 → 205 (crossed 200). Move
  `inboxOpen` getter/`setInboxOpen` to `app-store-collections.js` (or a small navigation mixin); move focus helpers
  (`focusActive`/`focusLockScreen`) next to page actions.

### m9. Docs/comments still describe the modal
- `docs/system-architecture.md`: "nút ở thanh bên", reply flow "đóng bảng", isStillTarget list lacks inbox, IPC table lacks
  `inbox:show`, store schema lacks `inboxOpen`, focus section predates new `focusActive`. README feature bullets (⌘J target, pinned
  item). `src/renderer/overlay-dialog.js:3` header still lists Hộp tin gộp as an overlay. Plan todo "docs" still open.

### m10. No direct tests for the main-side gating
- Only store flag tested (`scripts/test-app-store.js` group 7). `account-views-manager.js` loads in plain node (electron import
  resolves to a path string) → my probe can become `scripts/test-account-views-visibility.js`: inbox:show hides + focuses UI,
  overlay off keeps hidden, unlock keeps hidden, re-click active leaves inbox, unfocused activate defers focus, and
  `insertQuickReply` throws while `inboxOpen`.

## Low
- Zero accounts + persisted `inboxOpen` → welcome/onboarding grid unreachable until an account is added
  (`main-window-app.js:30`; `setInboxOpen(false)` never called). "+" still works.
- Workspace switch on the inbox changes `activeId` (`app-store-collections.js:63`) → `noteActive` (main.js:200) wakes + keeps the new
  workspace's first account awake though nothing is shown; "Ngủ ngay" disabled for that hidden account (`account-context-menu.js:27`).
- Show transition + `inbox:changed` in same broadcast → two `inbox:list` loads; `syncAccounts` signature stringifies favicon data
  URLs each broadcast (cheap, sidebar does same).
- Lock teardown of the page relies on the 30 ms debounced `state:changed` + renderer (same mechanism as lock screen; page is
  now commonly on screen at idle-lock time). Optional hardening: immediate lock push.
- Tester's toast-over-search overlap (cosmetic).

## Edge cases traced (all main-side activation paths)
| Path | Result |
|---|---|
| Sidebar click (incl. already-active) / Ctrl+1..9 / tray / palette account | leaves inbox via setActive ✓ |
| Ctrl+Tab / Ctrl+Shift+Tab | leaves inbox ✓ (index quirk m5) |
| OS notification click | cancelInboxReply + leaves inbox ✓ |
| inbox:open / inbox:reply | leaves inbox, view visible before isStillTarget ✓ |
| Workspace switch / move account / remove account | stays on inbox ✓ (consistent) |
| Add / duplicate (sidebar, Settings) | leaves inbox, opens new account ✓ |
| Overlay open→close on inbox | views stay hidden, focus stays in UI ✓ (probe) |
| Lock/unlock on inbox; start with inboxOpen locked/unlocked | views hidden throughout, page purged/rebuilt ✓ |
| Return to inbox mid-reply | visibleId null → interrupted → clipboard ✓ |
| Window refocus with no visible view | UI webContents focused ✓ (probe) |
| ⌘J on inbox / stale picker | inserts into reply box / main refuses ✓ (m1 message) |
| ⌘K Chèn mẫu on inbox | silent no-op ✗ (M1) |
| ⌘R/zoom/back/home/devtools on inbox | hits hidden account ✗ (M2) |

## Positive observations
- Single source of truth; renderer derives page, sidebar active state, topbar, empty states from `state.inboxOpen`.
- `setActive` dirty check includes `inboxOpen`; `insertAccount` clears it; load accepts only `=== true`.
- `focusActive` reorder: early `isFocused()` gate preserves macOS no-steal rule.
- `inbox:changed` ignored while hidden, reload on show; one listener max, unsubscribed on lock.
- Picker Enter `preventDefault` → no stray newline into the reply box; `insertText` uses setRangeText + manual draft sync.

## Recommended actions (priority)
1. M2: retarget navigate/zoom/devtools to visible view; define Ctrl+R on inbox.
2. M1: share inbox-aware quick-reply insert between picker and palette; toast errors.
3. m3 restore draft on non-inserted results; m2 auto-mark only on live changes; m1 overlay-aware focus.
4. m10 tests; m9 docs; m8 split files.
5. Decide m4/m5 semantics (product call).

## Metrics
- Type coverage: n/a (plain JS). Lint: none configured; `node --check` clean.
- Tests: node suites 6/6 pass, electron reply test pass; new main gating covered only by tester e2e + this probe.

## Unresolved questions
1. Ctrl+R on the inbox: refresh inbox list, or no-op?
2. Keep account-wide mark-read when opening/replying from the inbox (m4)?
3. Should Ctrl+1 open the pinned inbox, shifting accounts to Ctrl+2..9?
4. On return to the inbox with a draft, focus reply box instead of search?
