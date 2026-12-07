# Code review: Hộp tin gộp (unified inbox), 2026-12-07

**Score: 6.5/10.** The code is clean, small and well tested. One Critical issue in the reply pipeline's focus handling blocks release.

## Scope
- `git diff` (19 tracked files) plus untracked: `src/main/inbox-reply-inserter.js`, `src/renderer/inbox-conversation-grouping.js`, `src/renderer/inbox-thread-view.js`, `src/renderer/unified-inbox-panel.css`, `scripts/test-unified-inbox.js`, `scripts/test-inbox-reply-in-electron.js`.
- Checks run:
  - `node --check` on every changed JS file: OK.
  - `node scripts/test-unified-inbox.js`: OK.
  - `npx electron scripts/test-inbox-reply-in-electron.js`: OK, including the tester's multi-line case.
- Probe (scratchpad, hidden Electron window): `wc.insertText('a\nb')` fires one `beforeinput` (inputType `insertText`, data `'a\nb'`), then `textInput` and `input`. It fires no `keydown` and no `insertParagraph`/`insertLineBreak`. Multi-line inserts do not look like an Enter key.

## Critical

### C1. The inserter keeps running after the target view is hidden or unfocused, then calls `wc.focus()`. Keyboard focus moves into a hidden account page, so the user's next Enter can send the reply
- **Where:**
  - `src/main/inbox-reply-inserter.js:50-59`: the visibility and focus state is never re-checked. `wc.focus()` is at L57 and `insertText` at L58.
  - `src/main/account-feature-actions.js:104-108`: `setOverlay(false)` and `activate()` run once, before a wait of 2.5 s or more.
- **What can happen during the wait:**
  - The user opens ⌘K, ⌘⇧U or ⌘J. `setOverlay(true)` hides the view and focuses the UI.
  - The user clicks another account.
  - The user locks the app (⌘⇧L). `handle()` checks the lock only when the call starts.
  - The user alt-tabs to another app.
- **Why it goes wrong:**
  - The hidden page still reports a focused composer, because DOM focus survives hiding. So the inserter goes on to `wc.focus()` and `insertText`.
  - On Windows (Aura), a hidden view can take keyboard focus. The project's own comment says so: `account-views-manager.js:176` "view bị ẩn vẫn có thể giữ focus và nhận phím gõ".
  - On macOS, Electron's `WebContents::Focus` also focuses the owner window and brings 2AM Chat to the front (see `docs/system-architecture.md:135`).
  - The user's next keystrokes go into account A's hidden composer, after the inserted reply. That could be a palette query, a message meant for account B, or the lock-screen password. Pressing Enter sends it. In practice this breaks the "never auto-send" rule.
- **Fix:** pass a guard into the inserter. Check it on every poll and again right before focusing and inserting. Never call a bare `wc.focus()` unless the view is visible and the window is focused.
  ```js
  // account-feature-actions.js
  let replySeq = 0; // module/closure level
  // in replyFromInbox, after validation:
  const seq = ++replySeq;
  const win = views.getWindow();
  const stillTarget = () => seq === replySeq && views.visibleId() === entry.accountId
    && Boolean(win) && !win.isDestroyed() && win.isFocused();
  const result = await insertReplyIntoConversation(wc, entry.notificationId, text, { stillTarget });

  // inbox-reply-inserter.js: at the top of each iteration AND right before insert
  if (!stillTarget()) return 'interrupted';
  ...
  if (!stillTarget() || !pageReady(wc) || !(await runInPage(wc, COMPOSER_FOCUSED_SCRIPT)) || !stillTarget()) continue;
  wc.focus();
  await wc.insertText(text);
  ```
  - `views.visibleId()` already covers both the overlay and the lock.
  - `'interrupted'` should fall back to the clipboard, with a toast such as "Đã dừng chèn vì bạn đã chuyển màn hình — nội dung đã được chép".
  - Add node tests: when the guard turns false mid-poll, there must be no `focus()` and no `insertText`.
  - Manual repro to confirm the bug: reply, press Ctrl+K at once, and type. The characters land in the chat page.

## Major

### M1. Two replies at once can interleave, so text meant for X lands in Y
- **Where:** `account-feature-actions.js:98-112`; `inbox-reply-inserter.js:50-59`.
- **What happens:**
  1. Reply #1 is still polling.
  2. The user reopens the inbox and replies to Y in the same account.
  3. Reply #2 blurs the composer and clicks Y.
  4. Reply #1's next poll sees Y's composer focused and inserts X's text into Y. Reply #2 then inserts its own text as well.
- There is no mutex or generation counter.
- **Fix:** the `replySeq` from C1. A newer reply makes the older one return `'interrupted'` before it inserts. C1's visibility guard narrows the window; the counter closes it.

### M2. The "opened the conversation" signal is weaker than documented, so the old conversation's composer can be accepted
- **Where:** `src/preload/service-preload.js:107-114` and `123-127`; `inbox-reply-inserter.js:48`.
- **Problem:** `__mcNotificationClick` returns `true` whenever the id is still in the registry, even if nothing handles the click:
  - Notifications made through the shimmed `registration.showNotification` (L124-126) never get an `onclick`. The page has no handle on them, and a real click would go to the service worker.
  - Some pages' `onclick` only calls `window.focus()`.
- In those cases the only safeguard is "some composer gets focused within 2.5 s", and the page can do that by itself:
  - Pages may refocus the composer on window `focus` or `visibilitychange`.
  - `activate()` calls `wc.focus()` and makes the view visible just before the blur, so those events can arrive after the blur.
- **Result:** the text goes into the currently open (wrong) conversation, and the success toast names the intended person.
- **Fix:**
  - (a) In `AppNotification`, override `addEventListener` to record `'click'` listeners. Return `true` only if `typeof this.onclick === 'function'` or a click listener exists. Notifications from the `showNotification` shim then return `false` and fall back to the clipboard.
  - (b) Before blur and click, poll for up to about 500 ms until `document.visibilityState === 'visible' && document.hasFocus()`. Window-focus side effects then run before the blur.
  - (c) Reword the toast so it does not assert the recipient: "Đã chèn vào ô chat — kiểm tra đúng cuộc trò chuyện với “X” rồi mới bấm gửi" (`notification-inbox-panel.js:56`).

### M3. The `accountId|title` key merges different chats that share a title, and the reply goes to the newest notification, not the message the user is reading
- **Where:** `src/renderer/inbox-conversation-grouping.js:11`; `notification-inbox-panel.js:55` (uses `conversation.latest.id`).
- **When it happens:** two contacts with the same display name, or services whose notification title is generic. Seller centres (Shopee, TikTok Shop, Lazada, Pancake) may use the shop name or "Tin nhắn mới".
- **Effect:** one thread mixes several buyers, and "Chèn" goes to whoever notified last. Shops are the main audience, and they will answer the wrong buyer unless they re-check.
- **Fix:**
  - Minimum: show the target in the composer hint, e.g. "Trả lời vào cuộc trò chuyện của tin lúc 14:05: “…”".
  - Better: store a sanitised `tag` as an optional entry field. The dispatcher already reads it (`notification-dispatcher.js:62`). Key conversations by `accountId|tag` when a tag is present, since many chat apps tag per chat.
  - Optional: let the user reply to a specific bubble, using that bubble's `notificationId`.
  - An optional field keeps the storage format backward compatible.

### M4. There is no real deadline, and `executeJavaScript` has no timeout, so a reply can hang forever or insert many seconds later
- **Where:** `inbox-reply-inserter.js:30` and `50-56`.
- **Problem:**
  - The loop only counts `waited += pollMs`. Each `runInPage` is an IPC round-trip into a page that may be busy, for example a heavy single-page app switching chats.
  - If the renderer hangs, the promise never settles.
  - Settle time is not counted. The worst case is about 17 × 400 ms plus script latency.
- **Effect:** `inbox:reply` may never resolve, so there is no toast and nothing is copied. Or the insert happens late, after the user has moved on, which makes C1 worse.
- **Fix:**
  - Use `const deadline = Date.now() + timeoutMs; while (Date.now() < deadline) …`.
  - Wrap `runInPage` in `Promise.race` with a per-call timeout (about 1 s, then treat it as `false`).
  - Put a timeout on `insertText` too.

## Minor

- **m1. Errors after the panel closes lose the typed text.**
  - Where: `account-feature-actions.js:108`, `notification-inbox-panel.js:58-60`, `inbox-thread-view.js:49`.
  - Causes: `insertText` (inserter L58) can reject if the frame is disposed or navigates. The entry may also have been pruned (500-entry cap, or "Xoá hết" from Settings).
  - What happens: the renderer only shows an error toast. The draft was already deleted and the panel is closed.
  - Fix: in `replyFromInbox`, wrap everything after validation in try/catch and fall back to the clipboard. In the renderer's catch block, also copy the text with `navigator.clipboard.writeText(text)`.
- **m2. `userGesture=true` on every poll.** At `inbox-reply-inserter.js:30`, this gives the page transient user activation about 17 times per reply (popups, fullscreen, clipboard). Only the click script needs it.
- **m3. Closed notifications drop out of the registry** (`service-preload.js:90-94`). Many apps close their notifications after a while or once read elsewhere, so anything but very recent messages ends as `not-opened`.
  - Option: keep closed notifications (with a flag) for inbox use.
  - Option: try the conversation's older `notificationId`s, newest first, before falling back.
- **m4. An empty title does not always mean a hidden preview.** Some pages send notifications with no title while preview is on.
  - Those land in the "Tin nhắn mới (nội dung bị ẩn)" group, with the hint "Nội dung bị ẩn…" (`inbox-thread-view.js:10,77,85-87`), even though the message text shows.
  - Fix: use "Không rõ người gửi" unless the body is empty too.
- **m5. Every `inbox:changed` rebuilds the list and the thread.** This includes any account's new message, and the mark-read that `select()` itself triggers.
  - The thread jumps to the bottom (`inbox-thread-view.js:82,90`) while the user is reading older messages.
  - The focused row button is replaced, so keyboard focus drops to `<body>` (`notification-inbox-panel.js:69`).
  - Fix: scroll to the bottom only when the conversation switched or the user was near the bottom. After rendering, re-focus the row with the same key.
- **m6. Accessibility.**
  - The reply textarea has no `aria-label` (`inbox-thread-view.js:38`).
  - The selected row has no `aria-pressed` or `aria-current`.
  - Ctrl/⌘+Enter should ignore `event.isComposing` (`inbox-thread-view.js:58`). macOS Vietnamese Telex uses marked text.
- **m7. Test gaps.**
  - Nothing covers the C1, M1 or M4 guards. Add fake-page tests: guard turns false mid-poll, slow `executeJavaScript`, two overlapping calls.
  - Nothing tests the `inbox:mark-conversation-read` IPC guard. A store-level `markRead({title})` marks everything (`test-unified-inbox.js:66-67`), so the IPC `isId` check is the only protection.
  - The `mkdtempSync` directory is not removed (`test-unified-inbox.js:54`).
- **m8. Performance (low).** Each change re-sends the whole list (up to 500 entries, icons included) and regroups it, and `select()` adds a round-trip. This is fine at 500 entries; revisit if the limits grow.

## Edge cases found while scouting
- Changing the lock, the overlay or the active account while a reply waits leads to C1. A second reply while one is waiting leads to M1.
- If the page reloads within one poll interval, its registry is lost. The pre-click blur makes a wrong insert unlikely. A per-call page token (`window.__mcReplyToken`) set by the open script and re-checked would make it airtight.
- Gmail and service-worker-style pages, where opening a message does not focus a composer, end as `no-composer` and the clipboard. That is safe.
- A composer inside an iframe or shadow DOM shows up as `activeElement` = IFRAME or the host element, so the check fails and the clipboard is used. That is safe.

## Positive observations
- IPC is tight:
  - The channel allowlist plus `handle()` check trusted senders and the lock.
  - Ids go through `asId`/`isId`. Text is coerced, trimmed and cut to `LIMITS.replyText`.
  - `mark-conversation-read` refuses to fall back to "mark all".
- User text never goes into `executeJavaScript`; only `insertText` carries it. `notificationId` is checked against a regex at ingestion (`ipc-handlers.js:16`) and passed through `JSON.stringify`.
- The renderer is XSS-clean:
  - Every page-derived string goes through `textContent` or `setAttribute`.
  - Icons can only be `data:image` (sanitised by the store), and the CSP allows `img-src data:`.
- The fallback design is careful:
  - Clipboard fallback, and `<input>` fields are excluded.
  - A settle delay plus re-check before inserting.
  - Loading pages are skipped.
  - Replies to hidden-preview conversations are blocked in both the renderer and main.
  - Hidden-preview conversations are marked read correctly (an empty title only matches empty-title entries).
- Tests are good, including the real-Electron test and the multi-line no-Enter case. Files are under 200 lines and named in kebab-case. The `inbox:changed` listener is removed through Overlay `onClose`, and drafts live only as long as the panel.

## Recommended actions
1. C1 and M1: add the guard and generation counter, and remove the bare `wc.focus()`. This blocks the release.
2. M4: add a real deadline and per-call timeouts.
3. M2: make `__mcNotificationClick` handler-aware, wait for page focus before the blur, and reword the toast.
4. M3: show the reply target now; key conversations by tag next.
5. The minor items.

## Metrics
- Type coverage: not applicable (plain JS; the new APIs have JSDoc).
- Tests: node and Electron suites pass; the guards have no tests yet.
- Lint: no linter configured; syntax clean.

## Unresolved questions
- Which services actually switch conversation from a page notification's `onclick`, and what titles and tags do they use? Zalo, Messenger, WhatsApp, Telegram, Shopee and TikTok Shop need a manual check before the app promises "mở đúng cuộc trò chuyện".
- The tester asked whether the `npm run check` failure under cmd.exe is new. It is not: the POSIX loop was already there, and this change only appends a test.

---

## Re-review (2026-12-07, after fixes)

**New score: 8.5/10. No Critical or Major issues remain.**

Checks I re-ran:
- `node --check` on all 69 `src/**/*.js`: OK.
- All 6 node test scripts: OK.
- `npx --no-install electron scripts/test-inbox-reply-in-electron.js`: all 9 cases OK.

### Verification of earlier findings
| Item | Verdict | Evidence |
|---|---|---|
| C1 (focus moved into a hidden page) | **Fixed** | `account-feature-actions.js:111-120`: the guard checks `seq`, `visibleId`, that the window exists and that it is focused. `inbox-reply-inserter.js:73,79,84`: the guard runs before the click, on every poll, and as the last step before `wc.focus()`/`insertText`, with no `await` in between, so the check, focus and IPC dispatch happen in one main-process tick. If an overlay opens, the app locks or the account switches afterwards, focus goes back to the UI or the new account. Node tests cover all three interrupt points (no focus, no insert). |
| M1 (two replies at once) | **Fixed** | `replySeq` (L19, L111) is part of `isStillTarget`, so an older reply stops at its next check. |
| M2 (weak "opened" signal) | **Fixed** (main risk) | `service-preload.js:82-89,127`: `__mcNotificationClick` returns false when nothing handles the click (`showNotification` path), and the Electron test confirms it. Readiness wait at `inserter:71-72`. Toast reworded (`notification-inbox-panel.js:61`). |
| M3 (same-title chats merged) | **Mitigated, deferred** | Hint names the target message's time (`inbox-thread-view.js:91-93`); toast no longer asserts the recipient. Tag-based keying deferred (reasonable). Now an accepted risk; see r3. |
| M4 (no deadline or timeouts) | **Fixed** | Wall-clock deadline (`inserter:76-77`); `withTimeout` on every script and on `insertText` (L43-47, L67-68, L86); the hang tests pass. |
| m1 (text lost on error) | Fixed | `replyFromInbox:101-109` copies the text instead of throwing after the panel has closed; try/catch at L122-126. |
| m2 (userGesture on polls) | Fixed | Only the click script uses userGesture (`inserter:74`). |
| m3 (closed notifications) | Fixed | `close()` keeps the entry in the registry; Electron test case 9 passes. |
| m5 (scroll and focus on re-render) | Fixed | `atBottom` check (`thread-view:86,96`); row re-focus by `data-key` (`panel:76,80`). |
| m6 (accessibility) | Fixed | `aria-label`, `aria-current`, `isComposing` guard. |
| m7 (test gaps) | Fixed | Fake clock, interrupt, deadline and hang cases; temp dir removed. |
| m4, m8 | Deferred | As stated by the coordinator. |

### Remaining minor items (not blocking)
- **r1. An `insertText` timeout reports "not inserted", but the insert may still happen** (`inbox-reply-inserter.js:86-87`, `notification-inbox-panel.js:63`).
  - The IPC is already dispatched; the timeout only changes what gets reported.
  - If the page was just busy, the text lands later, while the toast says "chưa chèn được, đã chép". The user then pastes and gets the text twice.
  - Fix: return `'insert-uncertain'` with a toast like "Có thể đã chèn — kiểm tra ô chat trước khi dán (nội dung cũng đã được chép)".
- **r2. The guard cannot see actions inside the same page.** Two cases:
  - The user clicks the old conversation's composer while the page is still switching.
  - An OS notification for the same account is clicked during the wait (`main.js:183-188`), and the page opens a different chat.
  - Either way, the reply lands in that composer. The user still has to press Send and the toast warns, but the target is wrong.
  - Fix, part 1: during the wait, subscribe to `wc.on('input-event')` (available in Electron 33). Any `mouseDown`/`keyDown` makes the reply `'interrupted'`.
  - Fix, part 2: add `actions.cancelInboxReply()` (`replySeq += 1`). Call it from the notifier `onClick`, from `openInboxEntry`, and from `account:activate` when the account changes.
- **r3. Document the residual M3 risk** in README "Giới hạn hiện tại" (`README.md:198-201`): contacts or groups with the same name (or services with a generic notification title) are merged, and a reply always opens the conversation of the newest message, so check before sending.
- **r4. Esc during IME composition may now close the panel.**
  - `inbox-thread-view.js:60` returns early without `stopPropagation`, so Esc reaches the Overlay handler (`overlay-dialog.js:31-36`).
  - On platforms that report `key === 'Escape'` while composing (likely macOS), this closes the panel and loses the draft.
  - One-line fix: in the Overlay key handler, `if (event.isComposing) return;`.
- **r5. `_hasClickListener` never resets** (`service-preload.js:82-89`).
  - `removeEventListener` does not clear it, and neither does a `{ once: true }` listener consumed by an earlier OS click. The click can then be reported as handled when nothing listens.
  - Fix: override `removeEventListener` as well. `once` can be left as an accepted gap.
- **r6. Memory held per page** (`service-preload.js:100-110`).
  - The registry now keeps up to 200 closed notifications per page, each with its original `icon` string (possibly a large data URL) and its `onclick` closure.
  - Fix: on close, set `this.icon = ''`. Keep `data`, because `onclick` handlers often read it.
- **r7. `replyFromInbox` has no unit test** (sequence counter, guard composition, copied paths).
  - The module requires `electron` (for `clipboard`) when it loads, so node tests cannot import it.
  - Fix: inject `clipboard` (or a `copyText` function) through deps so it can be tested.

### Re-review status
DONE. The release blockers are resolved. r1 and r2 are the most worthwhile follow-ups (correct reporting, and the same-page wrong-target cases). r3 is a one-line README change.

---

## Re-review 2 (2026-12-07)

**Final score: 9/10. No Critical or Major issues.**

Checks I re-ran:
- `node --check` on all `src` files: OK.
- The 6 node test scripts: OK.
- The Electron reply test: all cases OK, including `once`/removed listeners.

| Item | Verdict | Evidence |
|---|---|---|
| r1 | Fixed | `inbox-reply-inserter.js:86-88`: a rejection returns `insert-failed`, a timeout returns `insert-uncertain`. The toast is honest (`notification-inbox-panel.js:63`). Node tests cover both. |
| r2 | Fixed | `account-feature-actions.js:14,119-135`: an `input-event` listener (mouseDown/rawKeyDown/keyDown/touchStart only; keyUp and mouseMove are ignored) feeds `!touched` into the guard and is removed in `finally`. `cancelInboxReply()` is called first in the OS-notification `onClick` (`main.js:184`). The other entry points (inbox panel, ⌘K, account switch) go through the overlay or `visibleId`, so the guard trips. |
| r3 | Fixed | `README.md:202-203`. |
| r4 | Fixed | `overlay-dialog.js:32`. |
| r5 | Fixed | `service-preload.js:82-97,106-109`: click listeners tracked in a Map; `removeEventListener` deletes; `once` listeners pruned after a click. When it's wrong, it errs toward `not-opened` (clipboard). |
| r6 | Fixed | `service-preload.js:120`. The icon was already passed to the bridge at construction, so clearing it on close is safe. |
| r7 | Not done (accepted) | `replyFromInbox` is covered only by the full-app e2e. |

Nits, all optional:
- A click listener removed through an `AbortSignal` stays in the Map. This only brings back the old weak-signal case and is rare.
- If the user holds Ctrl+Enter long enough for key auto-repeat, the repeated keydown reaches the account page, so the reply stops and falls back to the clipboard. That is safe.
