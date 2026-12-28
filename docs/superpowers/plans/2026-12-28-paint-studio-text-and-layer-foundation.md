# Drago Paint Studio — Text and Layer Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver an editable Text tool and a real mixed raster/text layer system, with shared composition, chronological undo/redo, versioned local persistence, and PNG export.

**Architecture:** Replace the assumption that one canvas is the document with a typed document model. Raster layers own independent transparent canvases; text layers own structured editable typography and geometry. A compositor renders both into the visible canvas, while one document-level command history, serializer, and layer manager serve every layer type and leave extension points for masks and blend modes.

**Tech Stack:** Existing vanilla JavaScript ES modules, HTML/CSS, Canvas 2D, IndexedDB, Node.js built-in test runner. No runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-28-paint-studio-text-and-layer-foundation-design.md`

## Global Constraints

- The user's full Ateliê Digital prompt is the master product brief; see `docs/ATELIE-DIGITAL-MASTER-ROADMAP.md` for phase traceability.
- Treat this increment as partial progress across original Phases 3 and 4; do not mark either phase complete.
- Stay with vanilla ES modules and Canvas 2D; add no runtime dependencies.
- Preserve the current document dimension limits: maximum 4096 px per dimension and 16,000,000 pixels.
- Keep drawing and text geometry in document coordinates; apply viewport zoom and scroll only at the display/input boundary.
- Keep the viewport at native 100% startup, with existing zoom anchoring, wheel scrolling, and Space + drag panning.
- Preserve mouse, touch, and pen input; pressure remains available to raster tools when the PointerEvent supplies it.
- Keep the IndexedDB database name, object store, and `autosave` key so old local projects remain discoverable.
- Migrate old single-PNG autosaves into the new schema without changing their visible pixels.
- Keep storage failures non-fatal and keep PNG export available when autosave is unavailable.
- Do not expose masks, blend modes, vector tools, filters, animation, PSD/ORA, ICC, or pigment simulation as functional controls in this milestone.
- Do not modify application code on `main`; build on a new branch from the current tested feature branch and keep the production application unchanged.
- Keep the existing development preview workflow and publish the new branch under `/preview/`; verify deployment before giving the preview URL.
- Keep the existing pull request unmerged. Open the next pull request against the current tested feature branch so it can be integrated after that base milestone.

## Review Focus

- **Unicode and multiline typography:** Portuguese accents, combining marks, emoji, explicit newlines, and long words must render and remain editable; pin with `layoutText` tests in Task 5.
- **Transform hit-testing after navigation:** handles and object hits must remain aligned after zoom, scroll, rotation, and pointer capture outside the object; pin with `hitTestTextLayer` and transform geometry tests in Task 5 and Task 6.
- **Hidden, locked, and deleted active layers:** no draw operation may write to a hidden/locked/deleted surface, and selection must fall back deterministically; pin in Tasks 1, 4, and 8.
- **Large documents and memory pressure:** respect 4096 px / 16 MP limits and the approximate 128 MB global undo budget without creating unbounded full-document snapshots; pin in Tasks 1, 3, and 4.
- **Corrupt and legacy local records:** malformed version-2 layer data or undecodable legacy PNGs must fail safely without overwriting a recoverable record; pin in Task 9.

---

## File Map

### New modules

- `src/document.js` — serializable document/layer metadata, IDs, validation, and deterministic layer operations.
- `src/raster.js` — runtime raster-layer canvas/context creation and safe resize/clone helpers.
- `src/compositor.js` — ordered layer composition into the display canvas; type dispatch and future blend/mask extension seam.
- `src/history.js` — global chronological reversible command history with byte accounting and a 128 MB cap.
- `src/text.js` — text style normalization, wrapping/measurement, Canvas 2D drawing, and text-layer renderer.
- `src/text-geometry.js` — document-coordinate hit tests, local-coordinate transforms, resize/scale/rotation geometry, and handle selection.
- `src/text-panel.js` — text inspector controls and edit-session coalescing.
- `src/layer-panel.js` — layer list rendering, selection, visibility, lock, ordering, opacity, duplicate, rename, add, and delete controls.
- `src/project-io.js` — project serialization, version checks, legacy migration, hydration, and composited PNG generation.

### Existing modules to modify

- `src/engine.js` — paint only to the active raster layer; emit raster commands to the shared document history; preserve current stroke and line rendering.
- `src/main.js` — create/restore the document, wire tool and layer state, route pointer actions, compose dirty documents, autosave, import, and export.
- `src/storage.js` — store schema-versioned project records in the existing IndexedDB record slot.
- `src/core.js` — retain brush and dimension utilities; remove or deprecate engine-owned snapshot history only after all consumers move to `src/history.js`.
- `index.html` — add Text tool and the text/layer inspector sections without removing existing brush controls.
- `styles.css` — style selection overlay, text controls, layer list, and responsive inspector.
- `sw.js` — include new modules in the offline shell and bump the cache version.
- `README.md` — document the actual Text and layer capabilities, shortcuts, limitations, and persistence format.

### Tests

- `tests/document.test.js`
- `tests/raster.test.js`
- `tests/compositor.test.js`
- `tests/history.test.js`
- `tests/engine.test.js` (extend existing)
- `tests/text.test.js`
- `tests/text-geometry.test.js`
- `tests/project-io.test.js`
- `tests/storage.test.js` (extend existing)
- `tests/app-contract.test.js` (new UI/PWA contract tests)

---

### Task 1: Typed document and layer model

**Files:**
- Create: `src/document.js`
- Test: `tests/document.test.js`

**Interfaces:**
- `createDocument({ width, height, name, idFactory }) -> Document`
- `createRasterLayer({ id, name, visible, opacity, locked }) -> RasterLayerDescriptor`
- `createTextLayer({ id, name, text, x, y, width, height, rotation, fontFamily, fontSize, fontWeight, italic, color, align, lineHeight, letterSpacing, visible, opacity, locked }) -> TextLayer`
- `findLayer(document, layerId) -> Layer | null`
- `moveLayer(document, layerId, targetIndex) -> boolean`
- `removeLayer(document, layerId) -> Layer | null`
- `updateLayer(document, layerId, patch) -> boolean`
- Layer types are exactly `raster` and `text`; layer order is bottom-to-top.

- [ ] **Step 1: Write failing model tests.** Cover schema version 2, 1400 × 900 defaults, stable injected IDs, locked white-background descriptor plus transparent paint descriptor, text style defaults, invalid opacity/dimensions, stable layer lookup, reorder boundaries, and protection against deleting the required background.
- [ ] **Step 2: Run `node --test tests/document.test.js`.** Expected: failures because the document model does not exist.
- [ ] **Step 3: Implement the pure document model.** Keep HTML canvas objects out of this serializable module. A new document has a bottom `Papel` raster descriptor (locked) and `Camada 1` (visible, opacity 1, unlocked) above it. Keep selected and active layer IDs explicit.
- [ ] **Step 4: Re-run `node --test tests/document.test.js`.** Expected: all document model tests pass.
- [ ] **Step 5: Commit Task 1.**

### Task 2: Raster surfaces and the layer compositor

**Files:**
- Create: `src/raster.js`
- Create: `src/compositor.js`
- Test: `tests/raster.test.js`
- Test: `tests/compositor.test.js`

**Interfaces:**
- `createRasterSurface(width, height, canvasFactory) -> { canvas, context }`
- `cloneRasterSurface(sourceSurface, canvasFactory) -> { canvas, context }`
- `createDocumentRasterSurfaces(document, canvasFactory) -> Map<layerId, { canvas, context }>` creates transparent surfaces for paint layers and fills descriptors marked as the white paper/background with opaque white.
- `composeDocument(document, rasterSurfaces, targetContext, renderTextLayer) -> void`
- `rasterSurfaces` is a `Map<layerId, { canvas, context }>`; text rendering is dispatched through the supplied renderer.
- The compositor clears the target, then paints visible layers bottom-to-top with per-layer opacity. Unsupported future blend modes/masks remain absent; the compositor keeps one isolated per-layer operation boundary for them.

- [ ] **Step 1: Write failing raster/compositor tests.** Verify transparent new surfaces, exact document dimensions, clone independence, hidden-layer omission, bottom-to-top order, per-layer opacity, and correct raster/text renderer dispatch using fake canvas contexts.
- [ ] **Step 2: Run `node --test tests/raster.test.js tests/compositor.test.js`.** Expected: missing-module failures.
- [ ] **Step 3: Implement raster surfaces and composition.** Use regular HTML canvas elements rather than requiring `OffscreenCanvas`. Mark the bottom paper descriptor explicitly as the required background role/color so `createDocumentRasterSurfaces` fills it opaque white; all editable paint surfaces begin transparent.
- [ ] **Step 4: Re-run the two test files.** Expected: all surface and compositor tests pass.
- [ ] **Step 5: Commit Task 2.**

### Task 3: One chronological document history

**Files:**
- Create: `src/history.js`
- Test: `tests/history.test.js`

**Interfaces:**
- `new DocumentHistory({ maxBytes = 128 * 1024 * 1024, onChange })`
- `history.push({ label, undo, redo, byteSize = 0 }) -> boolean`
- `history.undo() -> boolean`
- `history.redo() -> boolean`
- Read-only `history.canUndo`, `history.canRedo`, `history.usedBytes`.

- [ ] **Step 1: Write failing command-history tests.** Verify chronological order across different command types, redo-branch truncation after a new command, oldest-command eviction under the byte cap, oversized-command behavior, zero-byte metadata commands, and notification after push/undo/redo.
- [ ] **Step 2: Run `node --test tests/history.test.js`.** Expected: missing-module failures.
- [ ] **Step 3: Implement reversible command history.** Commands are already applied when pushed; undo/redo invoke their closures. Evict oldest commands while retaining the newest command and enforce the approximate 128 MB document-wide history budget.
- [ ] **Step 4: Re-run `node --test tests/history.test.js`.** Expected: all history tests pass.
- [ ] **Step 5: Commit Task 3.**

### Task 4: Reconnect drawing tools to active raster layers

**Files:**
- Modify: `src/engine.js`
- Modify: `src/core.js` only where legacy history helpers become unused
- Test: `tests/engine.test.js`

**Interfaces:**
- `new DrawingEngine({ getActiveRasterLayer, history, previewCanvas, onDocumentDirty })`
- `getActiveRasterLayer() -> { id, canvas, context } | null`
- Engine drawing methods continue to be `setBrush`, `beginStroke`, `extendStroke`, `endStroke`, `beginLine`, `updateLine`, `endLine`, `undo`, and `redo`; undo/redo delegate to the shared history.
- A completed raster stroke/line emits one history command targeting the exact raster layer it started on.

- [ ] **Step 1: Extend engine tests to fail.** Verify drawing writes only to the active layer context, stroke commands store before/after pixels for that layer only, eraser uses `destination-out` on transparent raster surfaces, line preview remains separate, and a locked/missing active layer refuses to start a stroke.
- [ ] **Step 2: Run `node --test tests/engine.test.js`.** Expected: failures against the current single-canvas engine.
- [ ] **Step 3: Refactor the engine to resolve and capture the active raster layer at gesture start.** Store before/after `ImageData` for that surface, emit one command on completion, and call `onDocumentDirty` during preview updates and commits so the compositor remains live. Keep the existing brush formulas, interpolation, pressure, and straight-line preview behavior.
- [ ] **Step 4: Re-run engine tests and prior brush/viewport tests.** Expected: all pass; no brush behavior regression.
- [ ] **Step 5: Commit Task 4.**

### Task 5: Editable text renderer and transform geometry

**Files:**
- Create: `src/text.js`
- Create: `src/text-geometry.js`
- Test: `tests/text.test.js`
- Test: `tests/text-geometry.test.js`

**Interfaces:**
- `normalizeTextLayer(input, documentWidth, documentHeight) -> TextLayer`
- `layoutText(text, style, measureText) -> { lines, lineHeight, width, height }`
- `drawTextLayer(context, textLayer) -> void`
- `hitTestTextLayer(documentPoint, textLayer) -> boolean`
- `getTextHandleAtPoint(documentPoint, textLayer, handleSize) -> HandleName | null`
- `transformTextLayer(textLayer, transform, startPoint, currentPoint) -> TextLayer`
- Supported handles: 4 sides, 4 corners, and one rotation handle.

- [ ] **Step 1: Write failing typography tests.** Cover explicit newlines, word wrapping, long unbroken strings, accented Portuguese text, combining marks, emoji/surrogate pairs, letter-spacing fallback when native Canvas `letterSpacing` is unavailable, invalid font/size/color fallback, and opacity.
- [ ] **Step 2: Write failing geometry tests.** Cover translated and rotated hit-tests, side-handle reflow without font-size change, proportional corner scaling including font size, rotation normalization, and misses outside the bounds.
- [ ] **Step 3: Run `node --test tests/text.test.js tests/text-geometry.test.js`.** Expected: missing-module failures.
- [ ] **Step 4: Implement text layout and rendering.** Use Canvas 2D `measureText`; avoid HTML injection by rendering the text value only through the canvas API. Keep text geometry in document coordinates.
- [ ] **Step 5: Implement transform and handle geometry.** Convert pointer coordinates to rotated text-local coordinates before hit-testing; ensure the rotation and handle hit regions remain consistent regardless of viewport zoom.
- [ ] **Step 6: Re-run both text test files.** Expected: all rendering/layout/geometry tests pass.
- [ ] **Step 7: Commit Task 5.**

### Task 6: Text object creation, selection, movement, resizing, and rotation

**Files:**
- Modify: `src/main.js`
- Modify: `index.html`
- Modify: `styles.css`
- Test: `tests/app-contract.test.js`
- Test: `tests/text-geometry.test.js`

**Interfaces:**
- Text creation and selection are driven by the document layer model from Task 1.
- Text drawing uses `drawTextLayer`; transforms use `getTextHandleAtPoint` and `transformTextLayer`.
- The visible selection frame and handles live on a UI overlay, never in a raster layer or PNG export.

- [ ] **Step 1: Add failing interaction-contract tests.** Verify `T` selects Text, click-empty creates a 480 × 160 px frame at the clicked document point, drag-empty defines its initial frame, double-click on a text object requests editing, and selection overlay is separate from export content.
- [ ] **Step 2: Run `node --test tests/app-contract.test.js tests/text-geometry.test.js`.** Expected: new UI contract failures.
- [ ] **Step 3: Add Text tool and a dedicated selection overlay.** Keep the current line-preview overlay for line rendering. Selection handles must not intercept brush pointer events when no text object is selected.
- [ ] **Step 4: Wire canvas pointer interactions.** Prioritize handle hits, then selected/existing text hit tests, then creation on empty space. Use pointer capture for move/resize/rotate gestures and commit exactly one history command on pointer-up.
- [ ] **Step 5: Verify geometry and UI contract tests.** Expected: all new tests pass; existing panning and line interactions remain intact.
- [ ] **Step 6: Commit Task 6.**

### Task 7: Text inspector and edit-session history

**Files:**
- Create: `src/text-panel.js`
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `src/main.js`
- Test: `tests/app-contract.test.js`
- Test: `tests/text.test.js`

**Interfaces:**
- `createTextPanel({ root, getSelectedTextLayer, updateTextLayer, commitEdit, onDirty }) -> { render, beginEdit, commit, cancel }`
- Inspector controls edit `text`, `fontFamily`, `fontSize`, `fontWeight`, `italic`, `color`, `align`, `lineHeight`, and `letterSpacing`.
- Live input updates preview; one coherent history command is committed on blur or explicit commit. Undo/redo shortcuts do not fire while a text editor control has focus.

- [ ] **Step 1: Write failing inspector contract tests.** Verify the control set and values, multiline editing, live preview, one history command per editing session, cancel behavior, and shortcut suppression while editing.
- [ ] **Step 2: Run the targeted tests.** Expected: inspector contract failures.
- [ ] **Step 3: Implement the text inspector.** Provide a curated system-font list without remote font downloads; validate and clamp numeric settings. Selecting an existing text layer repopulates the inspector with its exact values.
- [ ] **Step 4: Wire edit-session lifecycle.** Capture one before-state, preview successive changes without growing history, then push one before/after command on commit. Flush or commit pending edits before switching layer, exporting, or autosaving.
- [ ] **Step 5: Re-run inspector and shortcut tests.** Expected: one history operation per committed edit session.
- [ ] **Step 6: Commit Task 7.**

### Task 8: Layer panel and operations

**Files:**
- Create: `src/layer-panel.js`
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `src/main.js`
- Modify: `src/document.js` only when tests require a missing invariant
- Test: `tests/document.test.js`
- Test: `tests/app-contract.test.js`

**Interfaces:**
- `createLayerPanel({ root, getDocument, selectLayer, executeLayerCommand }) -> { render }`
- Every layer row displays name and type and provides visibility/lock controls.
- The panel exposes add raster, duplicate, rename, move up/down, opacity, and delete actions. Text layers use the same actions as raster layers.

- [ ] **Step 1: Write failing layer UI and operation tests.** Verify add/select/rename/duplicate/reorder/visibility/lock/opacity/delete, selected-layer fallback after deletion, inability to delete the required paper layer, and refusal to paint into locked layers.
- [ ] **Step 2: Run targeted tests.** Expected: failures for absent panel and any missing model operation.
- [ ] **Step 3: Implement the layer panel.** Use accessible buttons and labels; keep each layer row compact, with an explicit active state and visible type distinction. Duplicating a raster layer must clone its pixels; deleting/reordering/undoing a raster layer must preserve or restore its matching runtime surface.
- [ ] **Step 4: Route every layer mutation through the document model and global command history.** When deleting or locking the active paint layer, choose the next eligible unlocked raster layer; if none exists, create one above the current selection.
- [ ] **Step 5: Verify tests and responsive layout contracts.** Expected: all operations are undoable and no operation changes the wrong layer.
- [ ] **Step 6: Commit Task 8.**

### Task 9: Versioned project persistence and legacy migration

**Files:**
- Create: `src/project-io.js`
- Modify: `src/storage.js`
- Modify: `src/main.js`
- Test: `tests/project-io.test.js`
- Test: `tests/storage.test.js`

**Interfaces:**
- `serializeProject(document, rasterSurfaces, canvasToBlob) -> Promise<ProjectRecordV2>`
- `migrateLegacyAutosave(record, { decodeBlob, canvasFactory, idFactory }) -> Promise<ProjectRecordV2>`
- `hydrateProject(record, { decodeBlob, canvasFactory }) -> Promise<{ document, rasterSurfaces }>`
- Project record fields: `id: 'autosave'`, `schemaVersion: 2`, document metadata/layers, `rasterBlobs` keyed by layer ID, and `updatedAt`.
- The existing `projects` IndexedDB object store and `autosave` key stay unchanged.

- [ ] **Step 1: Write failing serialization tests.** Verify raster blobs are stored by layer ID, text properties stay structured/editable, layer order and visibility/opacity/lock state survive, and no selection overlay or composite-only pixels are persisted as a substitute for source layers.
- [ ] **Step 2: Write failing migration tests.** A legacy record with only `blob`, `width`, `height`, and `updatedAt` must become a locked base image layer plus a transparent active paint layer, preserving its visible image.
- [ ] **Step 3: Add malformed-record tests.** Unknown schema versions, missing required fields, invalid dimensions, missing raster blobs, and decode failures must return a safe restore error and must not overwrite the stored record.
- [ ] **Step 4: Run `node --test tests/project-io.test.js tests/storage.test.js`.** Expected: failures before implementation.
- [ ] **Step 5: Implement schema-versioned serialization, hydration, and migration.** Keep the IndexedDB database/store/key stable; do not bump the database version unless an actual object-store schema change is required.
- [ ] **Step 6: Integrate autosave and recovery.** Save after completed strokes, text edits, transforms, and layer operations. Keep IndexedDB errors non-fatal and expose the same export recovery message.
- [ ] **Step 7: Re-run project I/O and storage tests.** Expected: all schema, migration, and error-path tests pass.
- [ ] **Step 8: Commit Task 9.**

### Task 10: Import, composited PNG export, and document lifecycle

**Files:**
- Modify: `src/project-io.js`
- Modify: `src/main.js`
- Modify: `src/document.js`
- Test: `tests/project-io.test.js`
- Test: `tests/document.test.js`

**Interfaces:**
- `createCompositeCanvas(document, rasterSurfaces, canvasFactory) -> HTMLCanvasElement`
- `exportProjectPNG(document, rasterSurfaces, canvasFactory) -> Promise<Blob>`
- New document, import, restore, and export all operate on the document model rather than directly replacing the display canvas.

- [ ] **Step 1: Write failing export tests.** Verify full-resolution output, bottom-to-top composition, visibility and opacity, text inclusion, locked base image inclusion, and exclusion of selection handles and line-preview UI.
- [ ] **Step 2: Write failing import/lifecycle tests.** Imported images become a locked base raster layer with a transparent paint layer above; a new document resets to white paper plus transparent paint layer; dimensions still obey 4096 px / 16 MP bounds.
- [ ] **Step 3: Implement composite export and lifecycle operations.** Export from a temporary document-sized surface; do not export the scaled viewport or selection overlay.
- [ ] **Step 4: Verify PNG dimensions and composite pixels in browser tests.** Expected: PNG dimensions equal document dimensions and visually match the visible composite.
- [ ] **Step 5: Commit Task 10.**

### Task 11: Keyboard, responsive inspector, accessibility, and offline shell

**Files:**
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `src/main.js`
- Modify: `sw.js`
- Modify: `README.md`
- Test: `tests/app-contract.test.js`

- [ ] **Step 1: Add failing UI contract tests.** Verify the Text shortcut `T`, existing shortcuts, editor focus guard, accessible labels for text/layer actions, responsive layer panel reachability, and the new PWA cache version including all new modules.
- [ ] **Step 2: Run `node --test tests/app-contract.test.js`.** Expected: failures for new controls/cache entries.
- [ ] **Step 3: Implement responsive UI and keyboard handling.** On narrow layouts preserve normal page scrolling and keep both text controls and layer list reachable without covering the paint surface.
- [ ] **Step 4: Bump the service worker cache from v5 to v6** (or the next unused version if the branch has advanced) and include every new module in `APP_FILES`.
- [ ] **Step 5: Update README.** Document Text editing, transforms, layer operations, migration behavior, and the explicit non-goals.
- [ ] **Step 6: Run the full suite with `npm test`.** Expected: all tests pass.
- [ ] **Step 7: Commit Task 11.**

### Task 12: Full integration verification and isolated preview deployment

**Files:**
- Review all changed source/tests.
- Modify on `main` only: `.github/workflows/pages.yml` to select the new preview branch and copy the new feature build under `dist/preview/`.
- Create the feature branch from the current tested `feat/paint-studio-tools-and-viewport` head; create the follow-up PR with that feature branch as its base. Keep the current PR #3 unmerged.

- [ ] **Step 1: Create isolated branch `feat/paint-studio-text-layer-engine` from the current tested tools-and-viewport branch.** Do not change production app files on `main`.
- [ ] **Step 2: Review the complete diff against the approved spec.** Confirm all acceptance criteria map to source and tests; remove dead single-canvas/document-history assumptions.
- [ ] **Step 3: Run static and automated checks.** Run `npm test`; run `node --check` on every JavaScript module and test file; inspect the GitHub Actions validation run. Expected: no failures.
- [ ] **Step 4: Run browser verification at desktop and narrow/mobile widths.** Test text create/edit/move/side-resize/corner-scale/rotate, raster paint and eraser across layers, layer visibility/order/opacity/lock/delete/undo, save/reload, migration, PNG export, zoom, vertical/horizontal scroll, and Space + drag pan.
- [ ] **Step 5: Add the new feature branch to the existing Pages preview workflow.** Keep root production artifact sourced from `main`; only `/preview/` is sourced from the new branch.
- [ ] **Step 6: Wait for the validation and Pages deployment workflows to complete successfully; inspect the deployed preview and confirm its build/version marker.** Do not report a working URL until this check succeeds.
- [ ] **Step 7: Create a follow-up pull request based on `feat/paint-studio-tools-and-viewport`, not `main`.** Leave both PRs unmerged pending the user's real-device test and explicit integration authorization.
- [ ] **Step 8: Deliver the direct preview URL, PR link, test summary, deployment run, and any remaining device-only checks.**

---

## Completion Checklist

- [ ] All twelve tasks are complete and committed independently.
- [ ] `npm test` passes with the complete suite.
- [ ] All JavaScript source/test files pass syntax checks.
- [ ] Browser verification confirms text remains editable across reload and PNG export contains the composed document only.
- [ ] Legacy single-PNG autosaves recover with visually unchanged pixels.
- [ ] No masks/blend modes or other future features are falsely exposed as working controls.
- [ ] Main production app remains unchanged.
- [ ] New feature preview deployment is green and independently verified.
- [ ] Follow-up PR is open and unmerged.
