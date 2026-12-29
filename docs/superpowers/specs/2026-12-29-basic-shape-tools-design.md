# Drago Paint Studio — basic geometric tools

Date: 2026-12-29
Status: implementation authorized by the user's request to choose and implement a small next step.

## Intent
Add two genuinely usable geometric drawing tools to the existing Drago Paint Studio: rectangle and ellipse. This is the next small increment after freehand tools and straight-line drawing.

## Goals
- Add Retângulo and Elipse to the left tool rail, with keyboard shortcuts R and O.
- Draw each shape by dragging from a start point to an end point in document coordinates.
- Show the shape on the existing transparent preview canvas during the gesture; only commit to the active raster layer on pointer release.
- Reuse the current active paint tool's stroke style, color, size and opacity.
- Holding Shift constrains a rectangle to a square and an ellipse to a circle.
- Commit each completed shape as exactly one shared-history command, so Ctrl+Z/Ctrl+Y work chronologically with strokes and text.
- Cancelled pointer gestures clear the preview and do not change document pixels or history.
- Bump the service-worker cache so clients load the new code.

## Non-goals
- Filled shapes, rounded rectangles, polygons, freeform paths, vector objects, selection, or shape-specific inspector controls.
- Changing the existing line tool, text editing, layer model, file format, autosave, import/export, or Canvas 2D architecture.
- Adding runtime dependencies.

## Approaches
1. Reuse the existing preview canvas and shared raster-history transaction with a small generic shape API (chosen): minimal change, same interaction model as Line, no duplicated canvas layer.
2. Create independent shape canvases/modules: more isolation but unnecessary for two simple outlines.
3. Store shapes as editable vector document objects: more powerful but expands the document model and export/persistence scope beyond this small step.

## Decisions
- Shapes are outlines only and inherit the current brush appearance.
- Drag direction may be any direction; geometry is normalized for rectangle bounds and ellipse center/radii.
- Shift uses the larger absolute drag delta for both dimensions while preserving the drag direction.
- A shape with either dimension below one document pixel is discarded as an accidental click.
- Pointer cancellation discards an uncommitted shape. A normal pointer release commits one history entry.
- Keep vanilla ES modules, Canvas 2D, Pointer Events and node:test.

## Acceptance criteria
- Rectangle and ellipse preview without modifying the active raster layer before pointer release.
- Rectangle uses CanvasRenderingContext2D.rect/stroke; ellipse uses ellipse/stroke with correct center and radii.
- Shift produces equal dimensions/radii for square/circle, including reverse drag direction.
- Completion commits once; undo and redo restore the before/after snapshots.
- Cancellation clears preview and adds no history entry.
- Buttons and R/O shortcuts select the correct tools; tool selection does not overwrite the last freehand paint tool.
- Existing behavior and full test suite remain green; JavaScript syntax checks pass.
