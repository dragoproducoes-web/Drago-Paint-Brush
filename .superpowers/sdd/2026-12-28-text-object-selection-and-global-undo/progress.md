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
Task 1: in progress — failing regression tests for target resolution added at commit d232cf6c6a6aa8e55585498f8c2f24ee31846dfe.
