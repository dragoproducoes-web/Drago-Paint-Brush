# Drago Paint Studio Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a useful first version of Drago Paint Studio with real freehand drawing, adjustable brushes, undo/redo, image import, PNG export and local recovery.

**Architecture:** Vanilla ES modules with Canvas 2D. Pure drawing primitives and bounded history stay independent of the DOM; a drawing engine owns canvas operations; the UI wires the engine to accessible controls; IndexedDB stores a debounced local recovery image.

**Tech Stack:** HTML5, CSS, JavaScript ES modules, Canvas 2D, Pointer Events, IndexedDB, Node.js built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-28-paint-studio-design.md`

## Global Constraints
- No runtime dependencies.
- Keep `main` untouched; work on `feat/paint-studio-foundation`.
- Draw in document pixels; zoom changes view size only.
- Controls must perform real actions.
- IndexedDB autosave must be debounced and must handle unavailable storage.
- Tablet pressure is used only when provided by the PointerEvent.
- Advanced features outside the foundation milestone must not be advertised as implemented.

## Review Focus
- Very short or zero-length pointer movements must not create NaN coordinates or repeated artifacts.
- High-DPI displays and zoomed canvas views must preserve pointer-to-document coordinate accuracy.
- Imported images with extreme dimensions must be bounded before allocating a huge canvas.
- Rapid drawing followed by undo/redo must keep history order correct and discard redo history after a new stroke.
- IndexedDB failures or quota errors must not block drawing or crash the interface.

---

### Task 1: Pure brush and history primitives

**Files:**
- Create: `src/core.js`
- Create: `tests/core.test.js`
- Create: `package.json`

**Interfaces:**
- Produces: `DEFAULT_BRUSH`, `normalizeBrushSettings(settings)`, `interpolateSegment(from, to, spacing)`, and `UndoHistory(limit)` with `reset(snapshot)`, `push(snapshot)`, `undo()`, `redo()`, `canUndo`, and `canRedo`.

- [ ] **Step 1: Write failing tests** for brush defaults/clamping, interpolation endpoints and finite coordinates, and bounded undo/redo behavior including redo invalidation after a new push.
- [ ] **Step 2: Run `npm test` and verify the tests fail** because `src/core.js` does not exist yet.
- [ ] **Step 3: Implement the minimal pure primitives** with finite-value guards and a bounded history list.
- [ ] **Step 4: Run `npm test` and verify all core tests pass.**
- [ ] **Step 5: Commit** as `feat: add tested brush and history primitives`.

### Task 2: Canvas drawing engine

**Files:**
- Create: `src/engine.js`
- Create: `tests/engine.test.js`
- Modify: `src/core.js` only if a test exposes a missing primitive.

**Interfaces:**
- Consumes: Task 1 `normalizeBrushSettings`, `interpolateSegment`, and `UndoHistory`.
- Produces: `DrawingEngine(canvas, options)` with `setBrush(settings)`, `beginStroke(point)`, `extendStroke(point)`, `endStroke()`, `undo()`, `redo()`, `clear()`, and `setDocumentSize(width, height)`.

- [ ] **Step 1: Write failing tests** using a minimal fake canvas/context for drawing calls, pressure-sensitive pen width, eraser compositing, snapshot history, undo and redo.
- [ ] **Step 2: Run the engine tests and verify the expected missing-module failure.**
- [ ] **Step 3: Implement the Canvas 2D engine** with brush-specific behavior for brush, pencil, marker and charcoal; use `destination-out` for erasing.
- [ ] **Step 4: Run the full `npm test` suite and verify all core and engine tests pass.**
- [ ] **Step 5: Commit** as `feat: implement canvas drawing engine`.

### Task 3: Studio interface and drawing workflow

**Files:**
- Create: `index.html`
- Create: `styles.css`
- Create: `src/main.js`
- Create: `src/viewport.js`
- Create: `tests/viewport.test.js`

**Interfaces:**
- Consumes: `DrawingEngine` from Task 2.
- Produces: `pointerToCanvasPoint(clientX, clientY, rect, canvasWidth, canvasHeight)`, `zoomScrollOffset(scrollOffset, pointerOffset, oldZoom, newZoom)`, and `clampZoom(value)`.
- DOM contracts: `#drawing-canvas`, `#tool-rail`, `#brush-size`, `#brush-opacity`, `#brush-stabilization`, `#color-picker`, `#undo-button`, `#redo-button`, `#clear-button`, `#new-button`, `#open-button`, `#image-input`, `#export-button`, `#zoom-in`, `#zoom-out`, and `#zoom-value`.

- [ ] **Step 1: Write failing viewport tests** for high-DPI/zoom coordinate mapping, zero-sized bounds and zoom anchoring.
- [ ] **Step 2: Run `npm test` and verify the new viewport tests fail** because `src/viewport.js` is absent.
- [ ] **Step 3: Implement the responsive dark studio UI** with working tool selection, brush controls, pointer capture, stabilised strokes, undo/redo, clear/new, open image, PNG export, zoom, and keyboard shortcuts.
- [ ] **Step 4: Run the complete `npm test` suite and verify viewport and engine tests pass.**
- [ ] **Step 5: Commit** as `feat: build Drago Paint Studio interface`.

### Task 4: Local recovery, documentation and static deployment

**Files:**
- Create: `src/storage.js`
- Create: `tests/storage.test.js`
- Create: `.github/workflows/pages.yml`
- Create: `.github/workflows/validate.yml`
- Modify: `src/main.js`
- Modify: `README.md`

**Interfaces:**
- Produces: `createAutosaveRecord(blob, width, height, updatedAt)` and `ProjectStore` with `save(record)` and `load()`.
- UI integration: restore the latest saved canvas when the page opens; debounce autosave after completed strokes and document changes; expose storage errors non-fatally.

- [ ] **Step 1: Write failing tests** for autosave metadata validation and record shape.
- [ ] **Step 2: Run `npm test` and verify the storage tests fail** because the module is absent.
- [ ] **Step 3: Implement IndexedDB storage** with graceful unavailable/quota/error handling, integrate debounced recovery, document keyboard shortcuts and controls, and add a GitHub Pages Actions workflow.
- [ ] **Step 4: Run the complete `npm test` suite and all JavaScript syntax checks.** Also check that every UI control maps to a real action and that no future feature is labelled as available.
- [ ] **Step 5: Commit** as `feat: add local recovery and Pages deployment`.

## Closing checks
- Run `npm test` from a fresh process; expected: all tests pass with exit code 0.
- Review every input and failure mode listed in Review Focus.
- Inspect the complete branch diff against `main`.
- Keep the branch unmerged. Create a pull request for review; do not publish or merge without explicit authorization.
