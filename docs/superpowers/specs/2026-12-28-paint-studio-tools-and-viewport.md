# Drago Paint Studio — Drawing tools and viewport milestone

Date: 2026-12-28
Status: approved by the user's direct instruction to proceed.

## Intent
Advance the existing Drago Paint Studio without replacing its architecture or disturbing working freehand drawing, autosave, import/export, or history. This milestone fixes the drawing instrument and navigation controls that the user identified during real use.

## Goals
- Make erasing on the opaque white paper fully opaque, independent of brush opacity, so one pass restores clean white paper rather than leaving a translucent residue.
- Make the marker visibly denser and wider while retaining rounded caps/joins and marker-like overlap behavior.
- Make the canvas viewport genuinely scrollable in both axes whenever the scaled document exceeds the viewport; expose a clearly visible, usable scrollbar and keep the oversized paper reachable from its top-left edge.
- Make the active color well display the current selected color, not a fixed background.
- Add a straight-line tool with live drag preview, current brush size/opacity/color, and undo/redo history.
- Preserve mouse, touch, pen support, zoom anchoring, responsive layout, offline behavior, and current project persistence.

## Non-goals
- Layers, masks, vector paths, shapes beyond a straight line, fill, selection, PSD/ORA, filters, or a new framework.
- Replacing Canvas 2D or adding runtime dependencies.
- Changing the existing default document and file formats.

## Implementation decisions
- Stay with vanilla ES modules and Canvas 2D.
- Treat the current document as opaque white paper: the eraser paints fully opaque white. Erasing back to transparency or revealing pixels from an imported background requires a future layer model and is not part of this single-canvas milestone.
- Render line previews on a separate transparent overlay canvas; commit the final straight segment to the drawing canvas only on pointer release. This avoids repeatedly copying full-canvas ImageData during drag.
- Calculate stage dimensions from the scaled document and viewport size so overflow and scrollbars are deterministic; use safe centering only when the document fits.
- Keep the selected color in a CSS custom property on the visible color well and retain the color input as the native picker control.
- Bump the Service Worker cache version so installed clients replace stale app assets.

## Acceptance criteria
- Eraser paints solid white even when the opacity slider is below 100%; it never uses destination-out on the opaque paper.
- Marker is round-ended and uses a perceptibly stronger, wider stroke than the current alpha 0.58 / width 1.18 preset.
- Both scroll axes become scrollable when the scaled canvas plus margins exceed the viewport; the paper remains reachable at scroll origin.
- Selecting a palette swatch, native color, or eyedropper updates both HEX text and the visible color square.
- A drag with the Line tool shows a preview; release commits exactly one undoable line; undo and redo restore the expected image snapshots.
- Existing tests, new regression tests, syntax checks and GitHub Actions validation pass.
- `main` stays untouched during implementation; publish only after explicit integration authorization.
