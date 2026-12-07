# Code Review — Split-view Unified Inbox (Hộp tin gộp chia đôi)

## Scope
- Files: src/main/{account-views-manager,main-window,account-actions,account-feature-actions,account-sleep-scheduler,ipc-handlers-features,main}.js, src/preload/ui-preload.js, src/renderer/{notification-inbox-panel,inbox-thread-view,quick-replies-picker}.js, unified-inbox-panel.css, scripts/test-inbox-page-view-gating.js, scripts/test-unified-inbox.js; deleted inbox-reply-inserter.js, test-inbox-reply-in-electron.js
- LOC: +253 / -600
- Verified: `node --check` all src OK; all 9 node test scripts pass
- Removed-API grep: no code references left; stale docs only (see Low)

## Overall
Clean simplification; removes the fragile insert-into-composer path. Main-side gating (inboxPaneAccountId requires inboxOpen + account exists; lock clears pane; destroyView clears pane; quick-reply checks visibleId) is solid. Remaining issues are pane wake ordering, renderer/main pane desync, and the header promising a conversation the page may not be showing.

## High

### H1. viewInboxEntry wakes the account BEFORE it is the pane → view may not exist; conversation click lost
account-feature-actions.js:106-108. `scheduler.wake(id)` → `views.sync()` computes the awake set with `getPaneId()` still = OLD pane. With `sleepEnabled` + `maxAwake` (e.g. 3: active + old pane + periodic-check/alwaysAwake fill the slots) `room=0` → target not created. Then `setInboxPane(B)` only calls `showActive()` (no sync) → old pane hidden, B has no view, `focusActive()` returns without focusing anything, `dispatchNotificationClick` no-ops (wc null). Pane stays blank ("Đang mở trang…") up to 30 s until the tick, then the page opens at its last URL, not the selected conversation.
Comment "trước setInboxPane: view phải có rồi mới hiện" is the opposite of what is needed.
Fix: set pane first, then wake (wake→sync creates view and showActive focuses it), then dispatch:
```js
views.setInboxPane(entry.accountId);
scheduler.wake(entry.accountId);
views.dispatchNotificationClick(entry.accountId, entry.notificationId);
```
Add a gating test with maxAwake filled.

### H2. Header claims conversation B while the page may show C (wrong-recipient risk)
inbox-thread-view.js show(): header always shows the selected conversation title; the page opens it only if `__mcNotificationClick(id)` succeeds. It returns false (service-preload.js:140) when the page reloaded/slept since the notification (registry lost), notification not clickable, or page still loading (freshly woken view: script runs on new page → empty registry). Then the same-account page stays on whatever chat was open (C) under a header reading "B" → user types reply to C believing it is B. Old code explicitly guarded this ("Không khẳng định đã vào đúng người").
Fix: have `dispatchNotificationClick` return the boolean (`executeJavaScript(...).then(v => v === true)`), return it from `viewInboxEntry`, and in renderer show a warning line in the header when false ("Không tự mở được cuộc trò chuyện — chọn đúng người trong trang trước khi gửi"). At minimum, soften header copy to "Tin mới nhất từ …".

## Medium

### M1. Renderer paneOpen/selectedKey desync when pane account slept while inbox closed
Flow: pane=A, user clicks sidebar account X (inboxOpen=false; inboxPaneId=A kept, but `getPaneId()` → null so A unprotected) → A sleeps (sleepView→destroyView clears inboxPaneId). Reopen inbox: renderer still `paneOpen=true`, selected row highlighted, header + "Đang mở trang của A…" forever; main shows nothing; `focusDefault` skips search (paneOpen true). Same outcome after proxy edit (`restartView` → destroyView clears pane, recreated view not re-attached) — copy for proxy error tells user to reselect, but non-error restarts give no hint.
Fix options: (a) on inbox show (`container.hidden` → visible in update()), if `paneOpen` re-invoke `inbox:view` for the selected conversation (also restores A if awake); or (b) main includes `inboxPaneId` in state snapshot and renderer derives paneOpen from it.

### M2. Live messages in the conversation being read in the pane are counted unread
notification-inbox-panel.js:107-112 `markSelectedSeen` requires `document.hasFocus()`. While the user reads/types in the pane, focus is in the account WebContentsView, so the UI document never has focus → every new message in the open conversation bumps unread (list + sidebar/taskbar badge). Regression vs. old in-renderer thread view.
Fix: decide in main: on inbox add, if `store.inboxOpen && views.inboxPaneAccountId() === entry.accountId && win.isFocused()` and title matches the pane's selected key (store `{accountId,title}` in viewInboxEntry) → mark read. Or expose window-focused via state and relax the renderer check to `(document.hasFocus() || paneFocused)`.

### M3. Ctrl+Shift+U while pane has keyboard focus does not move keys to search
main-window-app.js:21 → `InboxPanel.focusSearch()` = DOM `search.focus()` only; OS focus stays in the pane webContents (Overlay.close sends nothing if no overlay). User types expecting search; text goes into the chat composer (visible, no auto-send, but surprising). Before this change no view was visible in inbox, so main had focused the UI.
Fix: main handler for `ui:open-inbox` / `inbox:show` (or a new `ui:focus-ui`) calls `win.webContents.focus()` before the renderer focuses search.

### M4. Proxy error / loading text in the slot is never visible
inbox-thread-view.js:28-32 + header comment ("chỉ hiện khi trang chưa phủ lên (đang tải, … proxy lỗi)"). View is created immediately with white background (account-view-factory.js:38) and is visible regardless of proxyError, so it covers `.inbox-pane-slot` → user sees a blank white pane; the topbar proxy chip is also hidden in inbox mode (sidebar-and-topbar.js:107). Fix: hide the pane view when `proxyErrors.has(paneId)` (in visibleId/showActive for pane only), or render the error in the 52px header.

## Low
- L1. UI renderer reload (did-start-loading, main.js:177) keeps `inboxPaneId`; fresh renderer has no selection → page view sits over "Chọn một cuộc trò chuyện…" placeholder, closePane never sent (paneOpen=false). Fix: also `views.setInboxPane(null)` on did-start-loading. (Crash path already closes inbox.)
- L2. Entry pruned / account missing in main between render and click → `viewInboxEntry` returns silently, previous pane account stays visible under the NEW header. Return a status and let renderer clear on failure.
- L3. Focus inconsistency: selecting a conversation of a different account moves keyboard into the page (showActive→focusActive), same account keeps it in the list (`focusedId` unchanged though the user clicked the UI). Harmless; consider explicit behavior.
- L4. Account deleted while selected: if entries survive, `paneOpen` stays true → `focusDefault` won't focus search. In practice `remove()` clears inbox entries first → closePane runs. OK.
- L5. Command palette hides "Tải lại trang đang xem" in inbox (command-palette.js:18-19) though Ctrl+R now reloads the pane; stale comments: app-menu.js:50 ("Hộp tin gộp đang mở → null"), app-store-collections.js:79 ("toàn màn hình … web view bị ẩn"), main-window-app.js:10, overlay-dialog.js:5.
- L6. Context menu "Ngủ ngay" stays enabled for the pane account (account-context-menu.js:27 checks activeId only); scheduler silently ignores it.
- L7. Docs stale: docs/system-architecture.md:88 still says onClick → `cancelInboxReply`; docs/journals/261207-unified-inbox-v0-3-0.md references inbox-reply-inserter (journal = history, fine). Changelog already records removal.
- L8. Reopen after "Xoá hết" while away: main shows old pane view immediately on setInboxOpen(true), renderer closes it after `inbox:list` → brief flash + focus bounce.

## Bounds check (CSS vs main)
- 340/260 px list, 52 px header (box-sizing border-box), breakpoint `max-width: 820px` vs `getContentSize()[0] <= 820` — consistent (both inclusive, DIP = CSS px at zoom 1; no UI zoom accelerator exists). Layout recomputed on resize events. OK.

## IPC / security
- `inbox:view` validated via `asId`, trusted-sender + lock gate in `handle()`; `inbox:close-pane` no args. Preload allowlist updated, `inbox:reply` removed. No issues.

## Focus / keyboard safety (hidden view must not hold focus)
- Pane switch A→B, closePane, lock, overlay: showActive→focusActive moves focus to visible view or UI. OK.
- Only gap: H1 path (visible id has no wc → no focus call); mitigated because the click originates in the UI webContents, so UI already has focus.

## Positive
- `inboxPaneAccountId()` double-gates on inboxOpen + account existence; `visibleId()` single source for menu/quick-reply targeting.
- Lock clears pane in main + renderer destroys page → consistent.
- Scheduler protects pane account from tick sleep and manual sleep.
- Large deletion of timing-sensitive insertion code; tests updated.

## Recommended actions
1. H1 swap wake/setInboxPane order + test.
2. H2 surface dispatch-click failure in header.
3. M1 re-sync pane on inbox re-show.
4. M2 move "seen while viewing" to main.
5. M3 focus UI webContents on Ctrl+Shift+U in inbox.
6. M4 hide pane view on proxy error or show error in header.

## Metrics
- Tests: 9/9 node scripts pass; syntax check clean. No type checker/linter in project.

## Unresolved questions
- Is registry expiry in service-preload short enough that H2 is common (e.g. after page auto-reload by account-view-events retry)?
- Should selecting a row always move keyboard into the page (L3)?
