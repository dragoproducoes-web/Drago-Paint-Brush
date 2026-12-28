# SDD ledger — plan: docs/superpowers/plans/2026-12-28-paint-studio-tools-and-viewport.md

Workspace adaptation: GitHub connector exposes branch and file operations but no local clone/worktree shell. Isolated workspace is `feat/paint-studio-tools-and-viewport`; all writes stay on this remote branch. Main is unchanged.
Ruling: Use the isolated GitHub branch in place of a local worktree because connector-only GitHub access is available; this prevents edits to main, but requires GitHub Actions to execute tests.
Pre-flight: Task 1 engine line API is consumed by Task 3 pointer integration; preview canvas is created in Task 3 and passed to the engine constructor from the UI.

Task 1: complete (engine commit 62c99a0; RED confirmed by CI run 52311942367: eraser alpha 0.2 != 1, marker width 23.6 != 30, missing beginLine; GREEN confirmed in later full run 52312466871).
Task 2: complete (viewport helper and UI commit 87515a6 / main UI 6b102b1 / HTML 9d5b19a / CSS e17d7d7; RED confirmed in CI runs 52312015622 and 52312038285 before implementation; GREEN in run 52312466871).
Task 3: complete (line tool and pointer wiring in commits 62c99a0, 6b102b1, 9d5b19a; full UI-contract and engine tests passed).
Task 4: complete (Service Worker cache v2 commit 8890813; docs README commits 06a1fae, 8945cf9, 47e8743).
Final verification: GitHub Actions run 52312698792 passed — 29/29 tests, zero failures; all JS syntax checks passed. Same complete suite passed previously in run 52312466871.
Final review: compared main with feature branch (17 commits, 13 changed files) and inspected the relevant code, UI markup, styles, tests, documentation and cache configuration. No browser visual or physical stylus verification is available in this session.
Ruling: Keep branch unmerged and Pages unchanged until the user explicitly authorizes integration/deployment — this milestone is ready for review, but remote CI cannot replace the user's live UI test.


## Follow-up — viewport scroll regression (2026-12-28)

User retested the published preview and confirmed that the scrollbar still did not work. Root-cause hypothesis: the desktop app shell used only `min-height:100vh` rather than a definite height. The auto-sized grid could therefore expand its 1fr row with the canvas stage, leaving no bounded internal overflow region; `body{overflow:hidden}` then clipped the excess. Added regression contracts for definite desktop viewport height, a 100%-height workbench, and mobile auto-height behavior. Updated CSS to constrain desktop `.app-shell` to `100vh/100dvh`, give `.workbench` `height:100%`, keep `.canvas-area` shrinkable, and explicitly restore document scrolling in the mobile media query.

Verification status: source read-back confirms the new desktop and mobile declarations are present. The connector session exposed no runnable local repository shell and no new GitHub Actions run/status for the latest commit, so the new tests have not yet been executed here. Browser interaction/visual verification remains pending; do not mark this follow-up complete until the test suite and live scrollbar behavior are verified.


Regression test cycle for this follow-up: test-only commit `67513272` produced the expected RED result in GitHub Actions run `52316379680` (30 passed, 3 failed on the missing desktop height/mobile override contracts). After the CSS correction, full suite run `52316639664` completed successfully: 33/33 tests passed and all JavaScript syntax checks passed. This proves the layout contract, not a real browser scrollbar drag; live visual interaction remains pending.
