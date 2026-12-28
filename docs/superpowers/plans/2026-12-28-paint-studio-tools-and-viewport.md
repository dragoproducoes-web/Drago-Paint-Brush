# Drago Paint Studio Tools and Viewport Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Fix the drawing instrument and navigation controls in the existing Drago Paint Studio, and add a usable straight-line tool.

**Architecture:** Keep the established vanilla ES modules + Canvas 2D architecture. Add a transparent preview canvas above the paper for temporary straight-line feedback; draw only the final line into the document canvas. Keep viewport size calculations pure and tested in `src/viewport.js`, with visible scrollbars handled by the existing stylesheet.

**Tech Stack:** HTML, CSS, JavaScript ES modules, Canvas 2D, Node.js built-in `node:test`, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-28-paint-studio-tools-and-viewport.md`

## Global Constraints
- No runtime dependencies.
- Keep `main` untouched; use branch `feat/paint-studio-tools-and-viewport`.
- Draw in document pixels; zoom changes view size only.
- Controls must perform real actions.
- The current single canvas remains opaque white paper.
- Preserve autosave, image import/export, undo/redo, pressure handling, responsive layout, and offline use.
- Publish only after explicit integration authorization.

## Review Focus
- Erasing with opacity below 100% must still restore solid white paper.
- Line preview must not become part of the saved image until the gesture is committed.
- Repeated line preview updates must not grow the undo history or copy the entire document every pointer move.
- Oversized documents must remain reachable from the top/left scroll origin.
- The native color picker, palette, and eyedropper must all update the same visible active-color sample.

---

### Task 1: Drawing engine behavior and line primitive

**Files:**
- Modify: `src/engine.js`
- Modify: `tests/engine.test.js`

**Interfaces:**
- Consumes: existing `normalizeBrushSettings`, `UndoHistory`, and Canvas 2D engine.
- Produces: `DrawingEngine(canvas, { historyLimit, previewCanvas })`, `beginLine(point)`, `updateLine(point)`, and `endLine(point?)`.
- The optional preview canvas mirrors document pixel dimensions and is cleared on line completion/cancellation. Final line is committed once to the main context and one history snapshot is pushed.

- [x] **Step 1: Write failing regression tests**:
  - Eraser with opacity 0.2 still uses `source-over`, white stroke, alpha 1.
  - Marker uses rounded caps/joins, width multiplier 1.5 and style alpha 0.82.
  - Line preview renders to the overlay, updates endpoints without adding history snapshots, clears on commit, and leaves exactly one undoable line in history.
- [x] **Step 2: Run `npm test` and verify the new assertions fail** for the current engine behavior.
- [x] **Step 3: Implement the smallest engine changes** to satisfy the tests. Make eraser alpha independent of brush opacity. Increase marker density/width. Add preview-context configuration and line commit behavior.
- [x] **Step 4: Run `npm test` and verify all engine and existing tests pass.**
- [x] **Step 5: Commit** as `fix: improve eraser marker and line engine`.

### Task 2: Viewport scrolling and active-color presentation

**Files:**
- Modify: `src/viewport.js`
- Modify: `src/main.js`
- Modify: `styles.css`
- Modify: `index.html`
- Modify: `tests/viewport.test.js`
- Create: `tests/ui-contract.test.js`

**Interfaces:**
- Produces: `canvasStageSize(contentWidth, contentHeight, viewportWidth, viewportHeight, margin = 46)`, returning a concrete stage `{ width, height }` large enough for the canvas and margins or at least the viewport.
- `syncCanvasDisplay()` assigns these stage dimensions after every zoom/document resize.
- The color well receives the selected HEX value via `--selected-color`; its visible surface displays that value while the native color input remains interactive.
- The viewport has accessible, high-contrast 12px browser scrollbars in both axes.

- [x] **Step 1: Write failing viewport tests** for content larger than the viewport and content that fits.
- [x] **Step 2: Add UI contract tests** for the visible color well, scrollbar styling, and preview canvas markup.
- [x] **Step 3: Run the tests and verify the new assertions fail** on the current implementation.
- [x] **Step 4: Implement stage geometry, CSS scrollbar styling, and live color-well styling.**
- [x] **Step 5: Run `npm test` and verify all existing and new tests pass.**
- [x] **Step 6: Commit** as `fix: make canvas viewport scrollable and color visible`.

### Task 3: Straight-line tool and pointer integration

**Files:**
- Modify: `index.html`
- Modify: `src/main.js`
- Modify: `styles.css`
- Modify: `tests/ui-contract.test.js`

**Interfaces:**
- Consumes: `DrawingEngine.beginLine/updateLine/endLine` and the preview canvas from Task 1.
- Produces: a `data-tool="line"` tool button, active state/status label, line keyboard shortcut `L`, and pointer routing that previews during drag and commits on pointer release.
- Line uses the current selected color, brush size, opacity and pressure at the start point. Pan/space-drag and eyedropper behavior remain unchanged.

- [x] **Step 1: Add failing UI contract assertions** for the Line tool, keyboard shortcut, and pointer routing.
- [x] **Step 2: Run the targeted test and verify it fails** because the current UI has no Line control or routing.
- [x] **Step 3: Add the tool button, overlay canvas, pointer routing, shortcut and completion status.**
- [x] **Step 4: Run `npm test` and JavaScript syntax checks.**
- [x] **Step 5: Commit** as `feat: add straight line drawing tool`.

### Task 4: Documentation and offline cache version

**Files:**
- Modify: `README.md`
- Modify: `sw.js`

- [x] **Step 1: Document** the Line tool, full-opacity white eraser, and scroll behavior; bump the Service Worker cache from `v1` to `v2`.
- [x] **Step 2: Run the complete test suite and syntax checks.**
- [x] **Step 3: Review the full diff against `main` and inspect the updated file contents.**
- [x] **Step 4: Commit** as `docs: describe updated drawing tools and refresh offline cache`.

## Closing checks
- [x] Run `npm test` from a fresh process; expected: all tests pass with exit code 0.
- [x] Run `node --check` on every JavaScript module and test.
- [x] Confirm every tool control maps to real behavior.
- [x] Confirm no future feature is labelled as implemented.
- [x] Keep the branch unmerged and unpublished until explicit integration authorization.
