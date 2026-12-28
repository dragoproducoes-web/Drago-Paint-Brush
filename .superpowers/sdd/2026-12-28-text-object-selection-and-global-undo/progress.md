# SDD ledger — plan: docs/superpowers/plans/2026-12-28-text-object-selection-and-global-undo.md

Baseline PR #4 head: 406d9497de2746cd43220f667045dec484c39bd6.
Base branch remains feat/paint-studio-tools-and-viewport; main is not a target.
Pre-flight: resolveTextInteraction consumes text-geometry hit tests; main.js consumes the resolver and the existing transformTextLayer path. history-shortcuts consumes DocumentHistory through the existing engine.undo/redo callbacks. No interface conflicts found.
Root-cause evidence:
- main.js keydown returns for input/textarea/contenteditable before checking Ctrl/Cmd+Z/Y.
- setTool('text') invokes beginEdit for selected text.
- finishTextInteraction invokes beginEdit after an unmoved body click.
- text-geometry.js already contains move, side/corner resize and rotation functions.
Plan/spec created on branch; tests will be run locally from exact fetched source where GitHub Actions does not start, and CI status will be checked independently.
Ruling: The existing TextPanel was retained as the typography inspector. Object mode hides only the content textarea and Apply/Cancel actions; font family, size, weight, italic, fill, alignment, line-height and letter-spacing stay available. This fits the user's single-click-as-object / double-click-to-edit requirement without adding a second canvas DOM editor.
Task 1: implemented — added target resolution, removed single-click/toolbar auto-edit, routed body and handles to the existing transformation geometry, added cursor feedback, and separated TextPanel object/edit modes. New failing test committed at d232cf6c6a6aa8e55585498f8c2f24ee31846dfe; expected missing-module red was reproduced. Targeted local harness: 11/11 pass, including resolver, move/side/corner resize, global shortcut/history and TextPanel object/edit mode. Syntax checks on the targeted harness modules passed. Full repository npm test and browser interaction are not yet verified.
Task 2: implemented — global Ctrl/Cmd+Z, Ctrl/Cmd+Y and Ctrl/Cmd+Shift+Z are handled before the input focus guard. Pending text changes are committed once, undo/redo uses engine's shared history, and content editing is reopened after the shortcut when its textarea was focused. Expected missing-module red was reproduced for the shortcut router; targeted local harness passed.
Task 3: in progress — service worker cache bumped to v9 and tests/docs updated. GitHub Actions has not returned a validation run for the current branch commits; no full npm test result is being claimed. The current Pages workflow still checks out the prior base branch for /preview/ and is not configured to auto-deploy this feature branch. Browser/device verification remains pending.
