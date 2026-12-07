# Test report: Hộp tin gộp toàn màn hình, ghim đầu thanh bên (v0.3.1, uncommitted)

Scope: full manual run per QA brief. No files under src/ or scripts/ edited. Scratch data only (seeded demo dirs in scratchpad, never real user data).

## Results

| Step | Check | Result |
|---|---|---|
| 1 | `node --check` all `src/**/*.js` | PASS (no FAIL lines) |
| 2 | test-badge-title-parser | PASS (11 cases) |
| 2 | test-app-store | PASS (7 groups, incl. group 7 inboxOpen) |
| 2 | test-pure-policies | PASS |
| 2 | test-socks5-auth-relay | PASS |
| 2 | test-legacy-user-data-migration | PASS (4 cases) |
| 2 | test-unified-inbox | PASS |
| 3 | test-inbox-reply-in-electron (Electron) | PASS, exit 0 |
| 4 | smoke-capture (seeded data), run 1 and rerun | no `[console:ui]`, `[preload-error]`, `[render-gone]`, `[smoke-error]`. 16 shots. Reproduces 2/2 |
| 5 | e2e-inbox-pinned-page (real app) | **18/18 PASS** |
| 6 | Screenshot review (5 files) | No overlap or truncation in inbox list, thread, quick-replies. Minor: toast overlaps topbar search (see below) |

Test counts: Node 6 scripts all green. Electron 1 script. E2E 18/18. Total checks ≈ 6 scripts + 18 e2e assertions + electron cases (not counted by script).

Note: step 2 `echo exit=$?` captured `tail` exit code, not node's. Pass judged from the "OK" line each script prints on success; script exit codes not separately re-verified.

## Smoke: `[shot-failed] 2`

- Message: `[shot-failed] 2: Current display surface not available for capture`
- Also `3-example.org.png 0x0` (expected: hidden view).
- Reproduces on rerun (2/2 on change tree).
- Identical on clean HEAD export (`git archive HEAD` into scratchpad, same seed, same script). Pre-existing, not caused by this change.
- Not chased further. Likely harness-side (capture of a view not composited when Settings window is focused), not verified.

## E2E detail (18/18 PASS)

Covered: pinned item shows page, active state, topbar/buttons swap, focus in search, keyboard leaves page, thread open, reply inserts into page textarea without clipboard write, reply leaves page and re-lights account, Ctrl+Shift+U reopens with reply empty, Ctrl+J quick reply into inbox textarea, Ctrl+J blocked into hidden account view (main refuses), lock hides and clears page, unlock rebuilds, clicking active account leaves page, "Mở cuộc trò chuyện" leaves page, inboxOpen=true persisted on quit.

Expected stderr noise: `Error occurred in handler for 'quick-reply:insert': Hãy mở một tài khoản trước`. Produced by the intentional negative case (main refuses insert into hidden view). Not a failure.

## Screenshots reviewed

- main-inbox-index: layout clean. Pinned sidebar item active, list/detail split fine.
- main-inbox-thread-index: thread, "Mở cuộc trò chuyện", reply textarea, "Chèn vào ô chat" button, hint line all visible. No overlap.
- main-quick-replies-index: picker over inbox, orange "Đang ở Hộp tin gộp" hint visible. Clean.
- p2-inbox-page: clean.
- p4-after-reply-toast: account page body is blank because example.com unreachable offline (expected in sandbox). Success toast sits over topbar search box and partially hides it. Transient (few seconds) but a layout nit.

## Known, not chased (per brief)

- Electron 33 `document.visibilityState` 'hidden' on shown view; e2e uses `document.hasFocus()`. Same on v0.3.0.
- Focus at startup under automation. Same on v0.3.0.

## Coverage gaps

- [!] `AccountViewsManager.visibleId()` and `inbox:show` / `inboxOpen` main-process flow: no direct unit test. `test-app-store.js` group 7 covers store flag only. Behaviour covered by e2e only.
- [!] Renderer changes (`unified-inbox-panel`, `inbox-thread-view`, `quick-replies-picker`, `main-window-app`, `sidebar-and-topbar`, `notification-inbox-panel`): no unit tests. Covered by e2e/smoke only.
- Suggest: unit test for `visibleId()` returning null when `inboxOpen`, and for `quick-reply:insert` refusing hidden view. Add to a `test-account-views-manager.js` (new file, not run here).

## Critical issues

None blocking. All required checks pass.

## Recommendations

1. Add unit tests for `visibleId()` and inboxOpen gating (gap above).
2. Make toast position avoid topbar controls (or move below topbar) on inbox/account pages. Cosmetic.
3. Fix or document smoke `[shot-failed] 2` (pre-existing); make smoke skip non-visible views rather than fail.
4. Fix `scripts/test-*` exit-code reporting in CI (verify exit code, not `tail`).

## Next steps (priority)

1. Add visibleId / inboxOpen unit tests.
2. Toast placement fix.
3. Smoke harness: handle hidden/uncaptured views.

## Unresolved questions

- Is `[shot-failed] 2` (Shop account view, pre-existing on HEAD) acceptable for release gate, or must smoke pass clean?
- Should the toast-over-topbar overlap block v0.3.1, or ship as-is?
