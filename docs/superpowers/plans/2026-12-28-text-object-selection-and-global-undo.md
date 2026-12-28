# Text Object Selection and Global Undo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Make text layers selectable and transformable with one click, editable with a double-click, and fully integrated with global undo/redo even while text fields have focus.

**Architecture:** Reuse the existing structured TextLayer, text geometry, TextPanel and DocumentHistory. Extract only the pointer target-resolution and history-shortcut decisions into small testable modules, then wire those decisions into the existing canvas lifecycle.

**Tech Stack:** Vanilla JavaScript ES modules, Node.js built-in test runner, Canvas 2D and DOM Pointer Events.

**Spec:** docs/superpowers/specs/2026-12-28-text-object-selection-and-global-undo-design.md

## Global Constraints

- Keep all application changes on feat/paint-studio-text-layer-engine.
- Do not merge PR #4 or change the production application at the Pages root.
- Preserve editable text layers, document schema v2, shared DocumentHistory, autosave and PNG composition.
- Do not add dependencies; use the existing Node.js test runner and Node 22 workflow.
- Preserve brush, eraser, line, viewport, layer manager and existing text typography controls.
- Publish preview only after validation; do not claim browser/device verification unless it was actually performed.

## Review Focus

- Two overlapping text layers: the topmost visible object should be selected; hidden objects must not intercept pointer input. Test in Task 1.
- Locked text objects: selectable but not draggable/resizable. Test in Task 1.
- A click on a selected object's resize/rotation handle must take precedence over the object's move hit area. Test in Task 1.
- Ctrl/Cmd+Z while a text edit is pending must commit exactly one edit and undo that command, not bypass it or duplicate history entries. Test in Task 2.
- Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y while text fields have focus must redo the correct chronological command. Test in Task 2.

---

### Task 1: Separate text object selection/manipulation from text editing

**Files:**
- Create: src/text-interaction.js
- Modify: src/main.js
- Modify: src/text-panel.js, index.html, styles.css, sw.js
- Modify: tests/ui-contract.test.js, tests/text-panel.test.js
- Create: tests/text-interaction.test.js

**Interfaces:**
- resolveTextInteraction(point, layers, selectedLayerId, handleSize) -> { layer, handle } | null
- Selected visible layer handles take precedence; otherwise hit-test visible text layers from top to bottom. Return handle:'move' for an object-body hit. Keep locked-state handling in the caller, so locked objects can still be selected.
- Main canvas pointer lifecycle continues to own Pointer Capture, transformTextLayer, history commands and rendering.

- [ ] Step 1: Write failing unit tests for selected resize/rotation handle priority, moving an object's body, topmost overlapping object selection, hidden-layer exclusion, locked object selection, and misses.
- [ ] Step 2: Run node --test tests/text-interaction.test.js.
  - Expected: FAIL because src/text-interaction.js does not exist.
- [ ] Step 3: Implement resolveTextInteraction using getTextHandleAtPoint and hitTestTextLayer; do not duplicate geometry algorithms.
- [ ] Step 4: Integrate into main.js:
  - Remove automatic textPanel.beginEdit() when activating the Text tool.
  - Keep the text-content textarea and Apply/Cancel buttons hidden while an object is merely selected; show them only when TextPanel.beginEdit() is called. Keep typography controls visible in object mode.
  - Remove automatic edit entry after a click with no movement.
  - Keep new text creation entering edit mode after its creation command is committed.
  - Enter edit mode for an existing object only from the canvas double-click handler, and only while the Text tool is active.
  - Use the resolver for pointer-down; a body press starts move, a handle press starts the corresponding transform, and an empty-canvas press creates text as before.
  - Keep selection overlay visible for selected text while Text is active and refresh it when switching tools.
  - Add transform cursor feedback on hover for move, resize and rotation handles without changing gesture behavior.
  - Bump the service worker cache version and precache the new text interaction/history modules plus the updated TextPanel.
- [ ] Step 5: Add interaction-contract regression tests proving tool activation and a single click do not open edit mode, double-click does, and drag/resize pointer movement reaches the existing transform/history path.
- [ ] Step 6: Run node --test tests/text-interaction.test.js tests/text-geometry.test.js tests/ui-contract.test.js.
  - Expected: all targeted tests pass, with move/resize routed to transformTextLayer and only double-click calling beginEdit.
- [ ] Step 7: Commit the text-object interaction change.

### Task 2: Route global undo/redo before editor focus guards

**Files:**
- Create: src/history-shortcuts.js
- Modify: src/main.js
- Create: tests/history-shortcuts.test.js

**Interfaces:**
- handleHistoryShortcut(event, { commitPending, undo, redo, onChange }) -> boolean
- Handle Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y before returning for text input focus.
- Commit the pending text edit before invoking the shared engine undo/redo callbacks.
- Call onChange only when an undo/redo action succeeds. Return true for a recognized shortcut so the keydown handler does not also run tool shortcuts.

- [ ] Step 1: Write failing tests using a real DocumentHistory and an editor target to cover pending edit commit + undo, undo of a previous action with no text changes, Ctrl+Y redo, Ctrl+Shift+Z redo, Meta/Cmd modifier support, and unrelated keystrokes.
- [ ] Step 2: Run node --test tests/history-shortcuts.test.js.
  - Expected: FAIL because src/history-shortcuts.js does not exist.
- [ ] Step 3: Implement the small shortcut router; keep actual command execution delegated to engine.undo() / engine.redo().
- [ ] Step 4: Integrate it at the beginning of the existing window keydown handler, before the input/textarea/contenteditable early return; remove the duplicated inline Ctrl+Z/Ctrl+Y branches.
- [ ] Step 5: Run node --test tests/history-shortcuts.test.js tests/history.test.js tests/text-panel.test.js tests/engine.test.js.
  - Expected: all targeted tests pass; no action is recorded twice.
- [ ] Step 6: Commit the global undo/redo change.

### Task 3: Full regression, review and isolated preview

**Files:**
- Modify: docs/superpowers/specs/2026-12-28-text-object-selection-and-global-undo-design.md only for any verified implementation decisions.
- Modify: docs/superpowers/plans/2026-12-28-text-object-selection-and-global-undo.md to record completion.

- [ ] Step 1: Run npm test.
  - Expected: the complete suite passes with no failures.
- [ ] Step 2: Run find src tests -type f -name '*.js' -print0 | xargs -0 -n1 node --check.
  - Expected: all modules pass syntax checks.
- [ ] Step 3: Review the changed source and tests against the design; verify no application files on main were changed and PR #4 remains unmerged.
- [ ] Step 4: Enable the isolated preview workflow to deploy on pushes to feat/paint-studio-text-layer-engine, keeping production files checked out from main and the preview files checked out from the feature branch.
- [ ] Step 5: Verify the validation and Pages deployment runs, then verify the deployed preview URL and cache/build marker. If available tooling cannot confirm live deployment or browser interaction, state that limitation rather than claiming it.
- [ ] Step 6: Commit documentation/workflow updates on the feature branch only.
