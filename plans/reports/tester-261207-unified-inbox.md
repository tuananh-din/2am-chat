# Tester report: Hộp tin gộp (unified inbox), 2026-12-07

## Results

| # | Check | Result |
|---|---|---|
| 1a | `npm run check` (cmd.exe) | FAIL: `f was unexpected at this time.` POSIX `for` loop in package.json does not run under cmd. Tooling issue, not code. |
| 1b | Same steps in bash: `node --check` on 69 `src/**/*.js`, plus 6 node test scripts | PASS. 0 syntax errors. All 6 scripts rc=0 incl. `test-unified-inbox` ("gom cuộc trò chuyện, đánh dấu đã đọc, chèn trả lời OK") |
| 2 | `node --check` on test-unified-inbox.js, test-inbox-reply-in-electron.js, smoke-capture.js | PASS |
| 3 | `npm run test:electron` (before new case) | PASS: "chèn đúng ô, id lạ, onclick không mở gì, textarea, bỏ qua ô tìm kiếm OK" rc=0 |
| 4 | New case: multi-line insert, zero Enter/submit | PASS (after re-run): "...nhiều dòng không tự gửi OK" rc=0 |
| 5a | Smoke, fresh userData (`tester-smoke`) | rc=0. No UI console errors, no preload-error, no render-gone. `main-inbox-index.png` captured. `main-inbox-thread` NOT captured: no inbox rows in a fresh dir, so the row click finds nothing (expected). |
| 5b | Smoke, seeded userData (`tester-smoke-seeded`, seed-unified-inbox-demo.js) | rc=0. No UI console errors. `main-inbox-index.png` AND `main-inbox-thread-index.png` captured. Thread screenshot checked visually: renders list, messages, reply box, "Chèn vào ô chat" button. |
| 6 | Full-app e2e (`e2e-unified-inbox-reply.js`, seeded) | rc=0. Logs: composer = "Dạ 20 bông giá 450k ạ"; stale conversation → clipboard fallback + yellow toast. Screens e2e-1..4 saved. Note: script has no hard assert on composer text, only throws on missing elements. |

## New test case (item 4)

File: `scripts/test-inbox-reply-in-electron.js` (case 6, `PAGE_ENTER_COUNTER`).
- Page: contenteditable composer inside a form. Counts `keydown`/`keypress` with key Enter, and `submit`. Notification shim as in existing page.
- Flow: real `insertReplyIntoConversation(wc, id, 'dòng 1\ndòng 2')`, then assert `innerText` matches `/dòng 1\s*\n\s*dòng 2/` and counters `{enter:0, submit:0}`.
- Sensitivity check: probe in scratchpad sends real Enter via `sendInputEvent` to same counter setup. Counter reads `{"enter":2,"submit":0}`. So the zero assertion is not vacuous.
- No `src/` edits.

## Root causes / findings

1. `package.json` `check` script (`for f in $(find src ...)`) fails under npm's default cmd.exe on Windows. `npm run check` therefore cannot pass on this machine. Workaround used: same loop in bash (passes). Suggest a node-based file loop for portability. Not in scope to patch here.
2. `scripts/smoke-capture.js:68-72`: inbox-thread capture depends on seeded data. A fresh profile gives only the index screen. Not a bug, but CI-style smoke won't cover the thread without seed.
3. Smoke `3-example.org.png 0x0`: second account view is hidden/sleeping, so capture is empty. Cosmetic in the smoke tool, not the feature.

No failures in the unified-inbox feature code.

## Coverage notes

- Electron reply path covered: inserted, not-opened, no-composer (noop / search input), textarea, multi-line no-send.
- Not covered by automated tests: `markRead` by accountId+title, `inbox:mark-conversation-read` IPC, toast in ui-shared.js (covered only by e2e logs), clipboard fallback (covered by e2e only, not asserted).
- `e2e-unified-inbox-reply.js` should assert composer text and clipboard values instead of logging them. Suggest moving these checks into the repo test.

## Unresolved questions

- Is the `npm run check` cmd.exe failure pre-existing or introduced by this change? `package.json` is modified; baseline not checked.
- Should the e2e script be moved into `scripts/` with hard asserts? Still scratchpad-only.

**Status:** DONE_WITH_CONCERNS
**Summary:** All feature checks pass: 69 src files syntax-clean, 6 node tests pass, electron reply test passes incl. new never-auto-send case (sensitivity-verified), smoke and e2e run with no UI console errors and thread screen rendered when seeded. Only failure is `npm run check` under cmd.exe on Windows (tooling, not feature code).
**Concerns/Blockers:** `npm run check` unusable on Windows cmd (package.json `check` POSIX loop). Thread screenshot needs seeded data. e2e script logs but does not assert composer text.
