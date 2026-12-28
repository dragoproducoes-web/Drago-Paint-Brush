# Drago Paint Studio — Design

Date: 2026-12-28
Status: implementation approved by the user's direct instruction to build.

## Intent
Create a personal, offline-capable digital painting workspace in the existing Drago-Paint-Brush repository. The first delivery must be a genuinely usable drawing instrument, not a feature mockup.

## Goals for this delivery
- Responsive drawing canvas with a white paper surface and dark studio workspace.
- Real brush, pencil, marker, charcoal and eraser behavior.
- Brush size, opacity, color and stabilisation controls.
- Mouse, touch and Pointer Events pressure support where hardware exposes it.
- Undo/redo, clear, zoom, open/import image, export PNG.
- Local autosave and recovery using IndexedDB.
- Keyboard shortcuts and useful empty/new-document defaults.
- Static deployment path suitable for GitHub Pages, without introducing a server dependency.

## Non-goals for this delivery
- Full layer stack, masks and blend modes.
- PSD/ORA editing, ICC color management, vector editor, filters, animation, pixel-art workspace, plugin system, AI features or physical pigment simulation.
These remain future milestones and must not be represented as already implemented.

## Approaches considered
1. **Vanilla HTML/CSS/ES modules + Canvas 2D (chosen):** minimal dependencies, direct control of pointer input and drawing, simple static/offline deployment. GPU acceleration can be added later behind the engine boundary.
2. React/Vue plus a canvas library: faster component scaffolding but unnecessary framework and dependency cost for a personal single-canvas tool.
3. WebGPU-first engine: offers future acceleration but increases compatibility and implementation risk before basic painting is proven.

## Architecture
- `src/core.js`: pure brush-setting, point sampling and bounded history primitives.
- `src/engine.js`: Canvas 2D drawing engine; pointer-independent methods for beginning, extending and finishing strokes.
- `src/storage.js`: IndexedDB autosave/load wrapper.
- `src/main.js`: DOM wiring, controls, file import/export and shortcuts.
- `styles.css` and `index.html`: responsive studio interface.
- `tests/`: Node's built-in test runner for pure logic and engine behavior using a small fake canvas context.
- No runtime dependencies; use Node built-in `node:test` for tests.

## UX direction
A compact dark graphite studio. Left tool rail; center paper canvas on a neutral workspace; right inspector with brush presets, size, opacity, stabilisation and color; top file/history controls; bottom zoom and document status. Keep the paper and drawing area visually dominant.

## Constraints and quality rules
- No account, remote API, ads, paid service or required network connection.
- Draw to native document pixels; zoom must not change brush size in document coordinates.
- Import should create a document fitted to the imported image's native dimensions, with safe upper bounds.
- Autosave must not freeze pointer movement; debounce and handle storage errors gracefully.
- Do not claim tablet pressure support when the event/device does not provide pressure.
- Never display a control that does not work. No decorative fake tools.
- Keep `main` untouched; implement on `feat/paint-studio-foundation`.
- No external runtime dependencies.
- Advanced modules are future work, not part of this first delivery.
