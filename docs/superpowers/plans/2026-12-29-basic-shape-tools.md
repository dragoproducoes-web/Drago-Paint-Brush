# Drago Paint Studio Basic Shape Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax.

**Goal:** Add real outline rectangle and ellipse tools with live preview, Shift constraints and shared undo/redo.

**Architecture:** Extend `DrawingEngine` with one generic shape gesture using the existing transparent preview canvas and captured raster-layer history transaction. Wire the two tools through the existing pointer flow and preserve the current active paint style.

**Tech Stack:** Vanilla JavaScript ES modules, Canvas 2D, Pointer Events, Node.js built-in `node:test`, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-29-basic-shape-tools-design.md`

## Global Constraints
- No runtime dependencies.
- Keep the current branch based on `main` commit `680f05cac97e1617cbcee4d0f0041320b46565e8`.
- Preserve the Canvas 2D document compositor, raster layers, text objects, autosave, import/export, zoom, scroll and shared history.
- Shapes are outline-only and inherit current paint style; no fake controls.
- Preview is transient; only pointer release commits.
- Cancelled pointer gestures do not modify document pixels or history.
- Keep the default branch untouched; publish only after explicit integration authorization.

## Review Focus
- Reverse-direction drags normalize geometry without changing the intended corner/center.
- Shift constraint preserves the direction signs and uses the maximum absolute delta.
- Pointer cancellation and lost pointer capture clear preview without committing.
- Degenerate click/no-size gestures do not create empty history commands.
- Switching tools during an active gesture does not leave the preview or gesture lock active.

---

### Task 1: Shape gesture engine

**Files:**
- Modify: `src/engine.js`
- Modify: `tests/engine.test.js`

**Interfaces:**
- Produces `beginShape(type, point)`, `updateShape(point, {constrain} = {})`, `endShape(point?, {constrain} = {})`, and `cancelShape()`.
- `type` is exactly `'rectangle'` or `'ellipse'`.
- Shape preview draws only to `previewContext`; final geometry draws once to the captured layer context and calls the existing `finishGesture(label)`.

- [x] Write tests for rectangle preview/commit/undo/redo, ellipse preview/commit, Shift square/circle constraints, reverse drags, cancellation, and degenerate gestures.
- [x] Push tests only and verify GitHub Actions fails for the expected missing shape API.
- [x] Implement the minimal generic shape gesture and preview renderer.
- [x] Run the full test suite and syntax checks; confirm all tests pass.
- [x] Commit the engine implementation.

### Task 2: Tool rail and pointer integration

**Files:**
- Modify: `index.html`
- Modify: `src/main.js`
- Modify: `tests/ui-contract.test.js`
- Modify: `sw.js`

**Interfaces:**
- Tool IDs: `rectangle` shortcut `r`; `ellipse` shortcut `o`.
- Pointer flow: begin on pointerdown, update on pointermove with `event.shiftKey`, end on pointerup with final point/constraint, cancel on pointercancel or lost capture.
- Both shape tools use the existing `lastPaintTool` style mapping, like Line.
- Service worker cache advances from `drago-paint-studio-v10` to `drago-paint-studio-v11`.

- [x] Add buttons and UI contract tests for labels, shortcuts, preview and cancel wiring.
- [x] Run tests to verify the new UI contract fails before the integration.
- [x] Wire tool labels, shortcuts, active paint style and pointer lifecycle.
- [x] Bump service-worker cache to v11.
- [x] Run full tests and all JavaScript syntax checks.
- [x] Inspect the complete diff against the base commit and open a PR to main.

## Closing checks
- Full `npm test` suite must pass in GitHub Actions.
- All JavaScript files under `src` and `tests`, plus `sw.js`, pass `node --check`.
- Confirm branch and PR state; do not merge or publish to the production root without explicit authorization.
