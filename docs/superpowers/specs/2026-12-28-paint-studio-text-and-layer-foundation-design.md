# Drago Paint Studio — Editable text and layer foundation

Date: 2026-12-28  
Status: Approved for implementation — user approved on 2026-12-28

## Intent

Add a genuinely editable Text tool while bringing forward the architectural work for the next major milestone: real raster layers. Text must remain an independent document object after creation, so its content and typography can be changed, moved, resized, and rotated without repainting it. The text object must live inside the same document/layer system that will own future raster content, masks, and blend modes.

The goal is not to paste text onto the existing flattened canvas. The goal is to replace the single-surface document assumption with a typed layer stack, while preserving the working drawing tools and viewport.

## What exists today

- The document is one opaque white HTML canvas plus a temporary overlay used for straight-line previews.
- `DrawingEngine` paints directly into that canvas and its undo history stores full-canvas `ImageData` snapshots.
- Image import resizes and replaces the current flattened canvas.
- IndexedDB stores one PNG blob plus dimensions and timestamp; it has no editable document model.
- PNG export serializes the one visible canvas.
- There is no layer list, object selection model, text renderer, or document-level command history.

These facts mean editable text cannot be added safely as a standalone overlay. If it were implemented separately, the subsequent layer milestone would need to migrate its selection, persistence, composition, and undo behaviour.

## Approaches considered

1. **Raster text on the current canvas.** Lowest implementation cost, but editing, moving, and changing typography after confirmation would be impossible. Rejected.
2. **Editable text objects kept beside the current raster canvas.** Text would be editable, but it would create a second object system and a second persistence/history path that would need to be merged into layers later. Rejected.
3. **One typed layer stack for raster and text content.** A document owns ordered raster and text layers. The same compositor, selection model, persistence format, and chronological history serve both. This is the selected approach, matching the user's instruction to choose the more complete route and advance the next stage's foundations.

## Goals

### Text tool

- Add a Text tool to the left rail with the `T` shortcut.
- Create multiple independent text layers in the document.
- Select a text layer from the canvas or layer list; edit its content and typography without rasterizing it.
- Support multiline text and automatic wrapping within a text frame.
- Support font family, font size, weight, italic, fill color, horizontal alignment, line spacing, and letter spacing.
- Support moving, resizing, and rotating a text object with visible selection bounds and touch-accessible handles.
- Text changes update the canvas preview immediately but are recorded as coherent undoable edits, not a separate history entry for every keystroke.
- Text renders at document resolution and remains sharp at different viewport zoom levels.
- Text layer visibility, opacity, lock state, order, duplication, rename, and deletion use the common layer system.

### Raster layer foundation

- Replace the single drawing surface with ordered independent raster layers.
- New documents start with a locked white paper/background layer and a transparent editable paint layer.
- The active raster layer receives brush, pencil, marker, charcoal, and line operations.
- The eraser removes pixels from the active transparent raster layer instead of painting white over other content.
- Provide the essential layer operations: add, select, rename, duplicate, show/hide, lock/unlock, reorder, change opacity, and delete. Protect the required background and prevent invalid empty-document states.
- Imported images become their own raster layer in a new document, rather than being flattened into the drawing surface. Preserve the current import UX of opening an image as the active document.

### Shared document infrastructure

- Introduce a document model with stable layer IDs and an explicit layer type discriminator (`raster` or `text`), with the ordered stack stored bottom-to-top.
- Introduce one composition pipeline that renders visible layers in order into the viewport canvas and can later host blend-mode and mask compositing without changing drawing tools or text objects.
- Introduce a document-level chronological command history. Raster strokes record changes to the affected raster layer; text edits/transforms and layer operations record reversible model changes. Undo/redo must follow the actual order in which actions occurred across layer types.
- Save each raster layer's pixels separately and text-layer properties as structured data. Export PNG by compositing the visible document layers.
- Version the saved project format and migrate existing single-PNG autosaves safely.
- Keep the application in vanilla JavaScript ES modules and Canvas 2D; no runtime dependencies or server-side processing.

## Proposed interaction and UI

- Add `Texto` to the tool rail. Clicking an empty area creates a text object at that document coordinate with a default 480 × 160 px frame, clamped to document bounds, initial content `Texto`, and immediate focus in the inspector's multiline editor. Dragging on empty canvas defines the initial frame instead. Clicking an existing text object selects it; double-clicking it or choosing its layer opens editing. Empty newly created text canceled without content is discarded.
- The right inspector shows text controls when a text layer is active. Content editing uses a multiline field; changes preview live and commit as one edit when the user finishes the field interaction.
- A selection rectangle appears around the active text object. Drag inside to move it; corner handles resize it; a rotation handle rotates it. Side handles change frame width and reflow the text without silently changing its chosen font size. Corner resizing scales the object proportionally, including its font size.
- The inspector also exposes a compact layer list. Each row identifies its type and name and offers visibility and lock controls; selected-layer actions provide add, duplicate, rename, reorder, opacity, and delete.
- When a raster layer is active, existing brush controls remain available. If a text layer is selected and the user switches to a painting tool, automatically reactivate the most recently used editable raster layer; if none exists, create a new transparent raster layer above the selected content. Selecting the Text tool reactivates the selected text layer or creates a new one on the next canvas interaction. The current canvas viewport, zoom, scrollbars, color well, line preview, and keyboard shortcuts must remain functional.
- On narrow screens, the inspector and layer list must remain reachable by normal page scrolling; no panel may cover the drawing surface or make the canvas impossible to pan.

## Document and layer model

The implementation should establish explicit model boundaries rather than putting layer logic into DOM event handlers.

A document contains width, height, name, schema version, and an ordered array of layers. All layers share stable ID, name, type, visibility, opacity, and lock metadata.

- A raster layer owns a document-sized in-memory canvas and 2D context. Its serialized representation is a PNG blob. New documents contain a locked white `Papel` layer at the bottom and a transparent editable `Camada 1` above it. Imported images and migrated legacy flattened drawings become a locked base raster layer with a transparent editable paint layer above; the base can be explicitly unlocked.
- A text layer owns text content, frame position and size, rotation, font family, font size, weight, style, fill color, horizontal alignment, line spacing, and letter spacing. Its serialized representation is structured data, not an image blob.
- The compositor renders a layer through a type-specific renderer. Its interface should leave a clear extension point for future blend modes, masks, and additional layer types; this milestone only exposes normal compositing and does not pretend unsupported modes or masks already work.
- The displayed canvas is a composite output, not the editable storage surface. Drawing tools receive the active raster layer's canvas/context. Selection overlays remain separate from document pixels.
- Layer order is explicit and deterministic: the first layer is at the bottom; the last layer is at the top.

## History, saving, migration, and export

- Use a single command timeline for operations on the document. Undoing a text move after a paint stroke must undo the move first; the next undo must undo the stroke.
- Do not snapshot every layer for every action. Keep reversible state local to the affected layer or model object and enforce a document-level memory budget comparable to the current 128 MB cap.
- Autosave records use a new schema version while retaining the current IndexedDB object store/key so existing installations can be read without losing data.
- When an older record contains only `blob`, `width`, and `height`, migrate its flattened image into a base raster layer and add a transparent paint layer above it. The older pixels must look identical after migration.
- New/imported projects use the new model. PNG export creates a full-resolution composite of visible layers and must not include selection handles or editor overlays.
- Storage failures remain non-fatal and must still leave the user able to export PNG.

## Implementation boundaries and future extension points

This milestone includes the real layer stack and editable text, not just scaffolding. It does not implement masks, user-selectable blend modes, groups, vector drawing tools, filters, animation, PSD/ORA, ICC management, external font downloads, text on a path, or physical pigment simulation.

The compositor must have a deliberate extension boundary for per-layer blending and masking. The layer model must allow later layer types to be added through their own renderer and serializer. Those seams should be tested, but future features must not be represented as functional UI controls until implemented.

## Compatibility and non-regression requirements

- Keep the existing freehand brush, pencil, marker, charcoal, eraser, straight-line preview, eyedropper, active color display, document sizing, zoom anchoring, explicit wheel scrolling, space-drag panning, touch/pen/mouse input, offline PWA loading, and PNG export.
- Keep the current viewport sizing and 100% startup behaviour.
- Keep old autosaves recoverable.
- Do not modify or merge the production app on `main` during implementation. Continue to use the isolated development preview. The existing open pull request remains unmerged unless the user separately authorizes integration.

## Acceptance criteria

1. A new project starts with a white locked background and a separate transparent paint layer.
2. At least two raster layers can be painted independently; hiding, reordering, changing opacity, locking, duplicating, and deleting layers produces the expected composite.
3. The eraser clears pixels only on the active raster layer and reveals lower layers.
4. Multiple text layers can be created, selected, renamed, hidden, reordered, duplicated, opacity-adjusted, and deleted independently.
5. Selecting a text object allows editing multiline content, font family, size, weight, italic, fill, alignment, line spacing, and letter spacing without rasterizing it.
6. Text can be moved, frame-resized, proportionally scaled, and rotated with mouse, pen, and touch; hit-testing remains correct after zooming and scrolling.
7. Text and layer operations are undoable in the same chronological history as raster strokes; redo restores the same state.
8. Autosave and recovery preserve all raster layers, text objects, order, visibility, opacity, names, and dimensions.
9. A legacy single-PNG autosave is migrated without visual change and remains editable with new layers above it.
10. PNG export matches the visible composite at full document resolution and excludes editor overlays.
11. Existing tests remain green; new tests cover text model/rendering, layer operations/composition, transforms/hit testing, global history, persistence migration, and export.
12. Browser verification covers desktop and narrow/mobile layouts, keyboard, mouse, touch, pen where available, zoom, and scroll.

## Builder decisions

Unless testing reveals a concrete incompatibility, the implementation should:
- use in-memory HTML canvas elements for raster layers (not depend on `OffscreenCanvas`, whose support is not uniform across target browsers);
- keep text drawing and hit-testing in document coordinates, with viewport transforms applied only at the canvas boundary;
- keep user text out of HTML markup and render it through Canvas 2D, avoiding HTML injection;
- coalesce live text-control updates into one undoable edit per completed edit interaction;
- retain the existing system-font approach and provide a curated list of common system font families, without downloading or bundling fonts;
- keep the current document dimension limits and use a composite dirty flag/requestAnimationFrame to avoid recompositing the whole document unnecessarily.


## Review pass — resolved interaction details

The design was reviewed as the implementer using the builder-check questions. No separate subagent-dispatch tool is available in this session, so the review was performed directly rather than claiming an independent review.

- **Initial text creation:** clicking empty canvas creates a 480 × 160 px frame at the clicked document coordinate, starts with the editable string `Texto`, and focuses the multiline inspector editor. Dragging creates the initial frame. A newly created empty text layer canceled before content is entered is removed.
- **Painting while a text layer is selected:** switching to a paint tool reactivates the most recently used editable raster layer; if no editable raster layer exists, a transparent layer is created above the selected content. This avoids painting into the composite or silently rasterizing text.
- **New and imported documents:** a new document starts with locked white `Papel` below transparent `Camada 1`. An imported image or legacy flattened autosave is preserved as a locked base raster layer with a transparent editable layer above it. The user can explicitly unlock the base.
- **Text resizing:** side handles change frame width and reflow without changing the selected font size; corner handles scale the object proportionally, including its font size; rotation uses a separate handle.
- **Undo granularity:** live edits preview immediately, but inspector typing is grouped into one command when the edit interaction is committed. Canvas transforms each produce one command on pointer release.
- **History memory:** keep the current approximate 128 MB history budget at the document level; discard oldest commands as needed rather than keeping unbounded full-document snapshots.

No remaining question requires the user to decide before a build plan can be made. These details are proposed design defaults and are subject to the user's approval of this document.


## Relationship to the master product brief

The full `PROJETO: ATELIÊ DIGITAL` prompt supplied by the user remains the master product brief. This increment advances the document/layer foundation of original Phase 3 and anticipates the editable-text foundation of Phase 4. It does not declare either phase complete. The longer-term scope — brushes and dynamics, selections/transforms, groups, masks, blend modes, colors, vector tools, filters, symmetry/perspective, references, animation, pixel art, advanced formats, ICC, performance, offline/PWA and pigment simulation — remains governed by that brief and the phase map in `docs/ATELIE-DIGITAL-MASTER-ROADMAP.md`.
