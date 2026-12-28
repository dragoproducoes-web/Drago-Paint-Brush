import test from 'node:test';
import assert from 'node:assert/strict';
import { DrawingEngine } from '../src/engine.js';

class FakeContext {
  constructor() {
    this.operations = [];
    this.snapshots = 0;
    this.restored = [];
  }
  beginPath() { this.operations.push(['beginPath']); }
  moveTo(x, y) { this.operations.push(['moveTo', x, y]); }
  lineTo(x, y) { this.operations.push(['lineTo', x, y]); }
  stroke() { this.operations.push(['stroke']); }
  clearRect(x, y, width, height) { this.operations.push(['clearRect', x, y, width, height]); }
  fillRect(x, y, width, height) { this.operations.push(['fillRect', x, y, width, height, this.fillStyle]); }
  getImageData() { this.snapshots += 1; return { snapshot: this.snapshots }; }
  putImageData(snapshot) { this.restored.push(snapshot.snapshot); }
}

function createCanvas() {
  const context = new FakeContext();
  return { canvas: { width: 100, height: 80, getContext: () => context }, context };
}

test('drawing engine renders interpolated segments and snapshots a completed stroke', () => {
  const { canvas, context } = createCanvas();
  const engine = new DrawingEngine(canvas);
  engine.setBrush({ smoothing: 0 });
  engine.beginStroke({ x: 2, y: 4, pressure: 1 });
  engine.extendStroke({ x: 22, y: 4, pressure: 1 });
  engine.endStroke();
  assert.ok(context.operations.some(operation => operation[0] === 'lineTo' && operation[1] === 22));
  assert.ok(context.operations.some(operation => operation[0] === 'stroke'));
  assert.equal(context.snapshots, 2);
});

test('pen pressure changes the effective brush width', () => {
  const { canvas, context } = createCanvas();
  const engine = new DrawingEngine(canvas);
  engine.setBrush({ tool: 'brush', size: 40, pressure: true });
  engine.beginStroke({ x: 3, y: 3, pressure: 0.25 });
  assert.equal(context.lineWidth, 10);
});

test('eraser restores solid white paper even when brush opacity is below 100%', () => {
  const { canvas, context } = createCanvas();
  const engine = new DrawingEngine(canvas);
  engine.setBrush({ tool: 'eraser', color: '#e45f4f', opacity: 0.2 });
  engine.beginStroke({ x: 5, y: 5, pressure: 1 });
  assert.equal(context.globalCompositeOperation, 'source-over');
  assert.equal(context.strokeStyle, '#ffffff');
  assert.equal(context.globalAlpha, 1);
});

test('marker uses a dense wide stroke with rounded caps and joins', () => {
  const { canvas, context } = createCanvas();
  const engine = new DrawingEngine(canvas);
  engine.setBrush({ tool: 'marker', size: 20, opacity: 0.5 });
  engine.beginStroke({ x: 5, y: 5, pressure: 1 });
  assert.equal(context.lineWidth, 30);
  assert.equal(context.globalAlpha, 0.41);
  assert.equal(context.lineCap, 'round');
  assert.equal(context.lineJoin, 'round');
});

test('straight line previews on an overlay and commits one undoable document change', () => {
  const { canvas, context } = createCanvas();
  const { canvas: previewCanvas, context: previewContext } = createCanvas();
  const engine = new DrawingEngine(canvas, { previewCanvas });

  engine.setBrush({ color: '#e45f4f', size: 12, opacity: 0.7 });
  assert.equal(engine.beginLine({ x: 5, y: 7, pressure: 1 }), true);
  assert.equal(engine.history.canUndo, false);
  assert.equal(context.snapshots, 1);

  assert.equal(engine.updateLine({ x: 70, y: 40, pressure: 1 }), true);
  assert.ok(previewContext.operations.some(operation => operation[0] === 'lineTo' && operation[1] === 70 && operation[2] === 40));
  assert.equal(context.snapshots, 1);

  assert.equal(engine.endLine(), true);
  assert.ok(context.operations.some(operation => operation[0] === 'lineTo' && operation[1] === 70 && operation[2] === 40));
  assert.ok(previewContext.operations.some(operation => operation[0] === 'clearRect'));
  assert.equal(context.snapshots, 2);
  assert.equal(engine.history.canUndo, true);
  assert.equal(engine.undo(), true);
  assert.equal(engine.redo(), true);
});

test('undo and redo restore the corresponding canvas snapshots', () => {
  const { canvas, context } = createCanvas();
  const engine = new DrawingEngine(canvas);
  engine.beginStroke({ x: 1, y: 1, pressure: 1 });
  engine.endStroke();
  assert.equal(engine.undo(), true);
  assert.deepEqual(context.restored, [1]);
  assert.equal(engine.redo(), true);
  assert.deepEqual(context.restored, [1, 2]);
  assert.equal(engine.redo(), false);
});

test('clear creates an undoable white document state', () => {
  const { canvas, context } = createCanvas();
  const engine = new DrawingEngine(canvas);
  engine.clear();
  assert.ok(context.operations.some(operation => operation[0] === 'fillRect' && operation[5] === '#ffffff'));
  assert.equal(engine.undo(), true);
});

test('history capacity shrinks for large canvases to bound snapshot memory', () => {
  const context = new FakeContext();
  const canvas = { width: 4096, height: 4096, getContext: () => context };
  const engine = new DrawingEngine(canvas, { historyLimit: 40 });
  assert.equal(engine.history.limit, 2);
  engine.setDocumentSize(1400, 900);
  assert.ok(engine.history.limit > 2);
});
