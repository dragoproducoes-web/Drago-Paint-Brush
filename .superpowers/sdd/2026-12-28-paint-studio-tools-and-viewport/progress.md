# SDD ledger — plan: docs/superpowers/plans/2026-12-28-paint-studio-tools-and-viewport.md

Workspace adaptation: GitHub connector exposes branch and file operations but no local clone/worktree shell. Isolated workspace is `feat/paint-studio-tools-and-viewport`; all writes stay on this remote branch. Main is unchanged.
Ruling: Use the isolated GitHub branch in place of a local worktree because connector-only GitHub access is available; this prevents edits to main, but requires GitHub Actions to execute tests.
Pre-flight: Task 1 engine line API is consumed by Task 3 pointer integration; preview canvas is created in Task 3 and passed to the engine constructor from the UI.
