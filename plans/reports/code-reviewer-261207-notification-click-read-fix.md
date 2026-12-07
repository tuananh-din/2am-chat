# Code review — 0.3.2: OS notification click marks only that conversation read

**Score: 9.6/10 · Critical: 0 · High: 0 · Medium: 0 · Low: 3 · Nits: 3** → meets auto-approve bar (≥9.5, 0 critical).

Bash tool: did NOT work (same `line 162: syntax error: unexpected end of file`) → no tests/lint run by reviewer; reviewed with
Read/Grep/Glob. Old code checked by grepping installed `C:\Users\Admin\AppData\Local\Programs\2AM Chat\resources\app.asar`
(v0.3.0; its `onClick` + dispatcher block = the "before" described in the task). `dist/win-unpacked` asar already = new code.

## Scope
- `src/main/notification-dispatcher.js` (129 lines): `title` computed once (l.51), used for `inbox.add` + `onClick(accountId, id, title)` (l.76)
- `src/main/main.js` (238 lines): onClick 7 → 5 lines (l.187-191) — file not grown
- `src/main/account-feature-actions.js` (160 lines): `openNotification` (l.105-109) reuses `openFromInbox`
- `scripts/test-inbox-page-view-gating.js` (163 lines): group 5; `package.json` / lock → 0.3.2
- Diff vs old: markRead narrowed `{accountId}` → `{accountId, title}`; plus a second `showMainWindow()` and a `scheduler.wake()`
  (both repeat work that already happened, harmless); deleted-account case now returns before `dispatchNotificationClick` (old: no-op anyway)

## Requested scenarios — all PASS
| Scenario | Result |
|---|---|
| Preview toggled between show and click | `title` computed after avatar await, same value stored (sanitizeEntry `clip` idempotent) and captured in click closure → always equals the stored entry |
| Shown while locked | popup hides content (`showContent = preview && !locked`) but stored + captured title both use `preview` → consistent. Click while locked: cancel reply + show window only (same as before). Click after unlock → right conversation |
| Tag replacement | each Notification captures its own id + title; old toast dismissed; a late click on it marks its own conversation (still correct) |
| saveInbox off | nothing stored; markRead touches only older stored entries of that same conversation (correct); account + page click still open |
| Account deleted before click | `remove()` closes toasts + drops inbox entries; `openNotification` returns before markRead/dispatch; main.js still cancels reply + shows window (same as before) |
| Reply in progress | `cancelInboxReply()` still first, before lock check (main.js:188) → inserter's final `isStillTarget()` (inbox-reply-inserter.js:84) → `interrupted` |
| Never auto-send | path only fires the page's own notification click handler (unchanged); no insertText / key events |
| Trust boundary | `title` is page-controlled but only a string filter on the sender's own account (accountId from `event.sender`); never put into code. `String(entry.title \|\| '')` guarantees by-title mode — never falls back to whole account |
| Other callers | dispatcher `onClick` only consumer = main.js; `openNotification` not exposed via IPC (no way around the lock). Other `activate` callers (sidebar, ⌘K account item, ⌘1..9, tray, Ctrl+Tab) = explicit "open account" → unchanged on purpose. Taskbar/tray badges come from page badges, not the inbox → only the pinned inbox badge is affected |

## Findings
1. **[Low] Dispatcher → onClick title contract has no committed test** — `notification-dispatcher.js:51,76`.
   Group 5 passes titles in by hand; the real-app e2e that covers the wiring is not in `scripts/`. Scenario: a later edit takes the
   click title from `showContent` or re-reads preview at click time → toast shown while locked / preview toggled → click title
   (`''` vs `'Lan'`) matches no conversation → nothing marked read, and nothing fails. Fix: commit the e2e (run it with `npm run test:electron`) with
   cases: preview on→off between show and click; shown locked, clicked after unlock; 2 toasts with the same tag but different titles.
2. **[Low] Real-store `markRead({accountId, title: ''})` untested** — `scripts/test-unified-inbox.js:58-68` covers only non-empty titles; group 5 uses a fake inbox.
   Scenario: someone "tidies" `byTitle` (`notification-inbox-store.js:80`) to `Boolean(accountId && title)` → `''` is falsy →
   clicking a hidden-content toast marks the WHOLE account read again (silently undoes this fix for preview-off accounts).
   Fix: add an entry with title `''` + one `'An'` for SHOP; `markRead({accountId: SHOP, title: ''})` → `''` read, `'An'` still unread.
3. **[Low][docs] Wrong test group in `docs/system-architecture.md:230-231`**: "bấm tài khoản đánh dấu cả tài khoản — nhóm 5", but that
   assertion is group 2 (`test-inbox-page-view-gating.js:92`). Fix: "(nhóm 2)" for account click, "(nhóm 5)" for notification click.

Nits (no action needed):
- Second `showMainWindow()` (main.js:189 + feature-actions:28) and extra `views.sync()` via `scheduler.wake` — repeat calls, harmless; main.js call is still needed for the locked path.
- `openFromInbox` now also handles notification clicks; its comment (l.22-25) explains this. Rename to `openConversation` only if you want.
- package-lock `name: "multichat"` vs package.json `"2am-chat"` — likely there before this change, only cosmetic; the next `npm install` rewrites it.

## Accepted by design (no change)
- Hidden-content toast click marks that account's whole `''` group read — finest grain possible (sender unknown); matches UI key `accountId|title`; noted in plan risks.
- Marking read is optimistic: if the page has no click handler (`__mcNotificationClick` → false) the conversation is still marked read — same as inbox "open" (0.3.1); the toast already showed sender/body.

## Positive
- Single source for the key (computed once, captured in closure) → no drift between show/click; `String(...||'')` blocks whole-account fallback.
- DRY: reuses `openFromInbox`, so inbox open / reply / OS click behave the same. Lock gate + reply cancel kept in exact order. Docs + changelog already updated.

## Unresolved questions
1. Ctrl+Tab (`account-actions.js:53-61`) marks every account it passes through fully read in the inbox (going from account 1 to 4 clears 2 and 3) — this was already so before this change and is documented as intended; ok for product?
2. Should the notification-click e2e be committed (finding 1), or stay as a one-off script?
3. Plan todo "Review" not ticked — caller said no file edits.
