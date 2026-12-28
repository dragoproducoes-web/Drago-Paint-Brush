import test from 'node:test';
import assert from 'node:assert/strict';
import { DrawingEngine } from '../src/engine.js';
import { DocumentHistory } from '../src/history.js';

class FakeContext {
  constructor() {
    this.operations = [];
    this.snapshots = 0;
    this.restored = [];
    this.globalAlpha = 1;
    this.globalCompositeOperation = 'source-over';
  }
  beginPath() { this.operations.push(['beginPath']); }
  moveTo(x, y) { this.operations.push(['moveTo', x, y]); }
  lineTo(x, y) { this.operations.push(['lineTo', x, y]); }
  stroke() { this.operations.push(['stroke', this.lineWidth, this.globalAlpha, this.globalCompositeOperation, this.strokeStyle]); }
  clearRect(x, y, width, height) { this.operations.push(['clearRect', x, y, width, height]); }
  fillRect(x, y, width, height) { this.operations.push(['fillRect', x, y, width, height, this.fillStyle]); }
  save() { this.operations.push(['save']); }
  restore() { this.operations.push(['restore']); }
  getImageData() {
    this.snapshots += 1;
    return { id: 'snapshot-' + this.snapshots, data: new Uint8ClampedArray(4) };
  }
  putImageData(snapshot) { this.restored.push(snapshot.id); }
}

function createLayer(id) {
  const context = new FakeContext();
  const canvas = { width: 100, height: 80, getContext: () => context };
  return { layer: { id, canvas, context, locked: false }, context };
}

function createEngine(activeLayer, options = {}) {
  const history = options.history || new DocumentHistory({ maxBytes: 1024 });
  const preview = options.previewContext
    ? { width: 100, height: 80, getContext: () => options.previewContext }
    : null;
  const dirty = options.dirty || [];
  const engine = new DrawingEngine({
    getActiveRasterLayer: () => typeof activeLayer === 'function' ? activeLayer() : activeLayer,
    history,
    previewCanvas: preview,
    onDocumentDirty: reason => dirty.push(reason)
  });
  return { engine, history, dirty };
}

test('writes a stroke only to the raster layer captured when the gesture starts', () => {
  const first = createLayer('first');
  const second = createLayer('second');
  let active = first.layer;
  const { engine } = createEngine(() => active);
  engine.beginStroke({ x: 2, y: 4, pressure: 1 });
  active = second.layer;
  engine.extendStroke({ x: 30, y: 4, pressure: 1 });
  engine.endStroke();

  assert.ok(first.context.operations.some(operation => operation[0] === 'stroke'));
  assert.equal(second.context.operations.length, 0);
});

test('a completed stroke stores before and after pixels for its own layer in shared history', () => {
  const raster = createLayer('paint');
  const { engine, history } = createEngine(raster.layer);
  engine.beginStroke({ x: 3, y: 5, pressure: 1 });
  engine.endStroke();

  assert.equal(raster.context.snapshots, 2);
  assert.equal(history.usedBytes, 8);
  assert.equal(history.canUndo, true);
  assert.equal(engine.undo(), true);
  assert.deepEqual(raster.context.restored, ['snapshot-1']);
  assert.equal(engine.redo(), true);
  assert.deepEqual(raster.context.restored, ['snapshot-1', 'snapshot-2']);
});

test('pen pressure changes the effective brush width', () => {
  const raster = createLayer('paint');
  const { engine } = createEngine(raster.layer);
  engine.setBrush({ tool: 'brush', size: 40, pressure: true });
  engine.beginStroke({ x: 3, y: 3, pressure: 0.25 });
  const stroke = raster.context.operations.find(operation => operation[0] === 'stroke');
  assert.equal(stroke[1], 10);
});

test('eraser removes alpha from a transparent layer rather than painting white', () => {
  const raster = createLayer('paint');
  const { engine } = createEngine(raster.layer);
  engine.setBrush({ tool: 'eraser', color: '#e45f4f', opacity: 0.2 });
  engine.beginStroke({ x: 5, y: 5, pressure: 1 });
  const stroke = raster.context.operations.find(operation => operation[0] === 'stroke');
  assert.equal(stroke[2], 1);
  assert.equal(stroke[3], 'destination-out');
  assert.equal(stroke[4], '#000000');
});

test('marker preserves its established width, density, and rounded ends', () => {
  const raster = createLayer('paint');
  const { engine } = createEngine(raster.layer);
  engine.setBrush({ tool: 'marker', size: 20, opacity: 0.5 });
  engine.beginStroke({ x: 5, y: 5, pressure: 1 });
  const stroke = raster.context.operations.find(operation => operation[0] === 'stroke');
  assert.equal(stroke[1], 30);
  assert.equal(stroke[2], 0.41);
  assert.equal(raster.context.lineCap, 'round');
  assert.equal(raster.context.lineJoin, 'round');
});

test('straight line previews on its overlay and commits one command to the captured layer', () => {
  const raster = createLayer('paint');
  const previewContext = new FakeContext();
  const { engine, history } = createEngine(raster.layer, { previewContext });
  engine.setBrush({ color: '#e45f4f', size: 12, opacity: 0.7 });

  assert.equal(engine.beginLine({ x: 5, y: 7, pressure: 1 }), true);
  assert.equal(history.canUndo, false);
  assert.equal(raster.context.snapshots, 1);
  assert.equal(engine.updateLine({ x: 70, y: 40, pressure: 1 }), true);
  assert.ok(previewContext.operations.some(operation => operation[0] === 'lineTo' && operation[1] === 70 && operation[2] === 40));
  assert.equal(raster.context.operations.length, 0);

  assert.equal(engine.endLine(), true);
  assert.ok(raster.context.operations.some(operation => operation[0] === 'lineTo' && operation[1] === 70 && operation[2] === 40));
  assert.ok(previewContext.operations.some(operation => operation[0] === 'clearRect'));
  assert.equal(history.canUndo, true);
  assert.equal(engine.undo(), true);
  assert.equal(engine.redo(), true);
  assert.equal(engine.undo(), true);
  assert.equal(engine.undo(), false);
});

test('missing and locked raster layers refuse to start a stroke', () => {
  const missing = createEngine(null).engine;
  assert.equal(missing.beginStroke({ x: 1, y: 1 }), false);

  const lockedLayer = createLayer('locked');
  lockedLayer.layer.locked = true;
  const locked = createEngine(lockedLayer.layer).engine;
  assert.equal(locked.beginStroke({ x: 1, y: 1 }), false);
});

test('dirty notifications are emitted while preview changes and after commit', () => {
  const raster = createLayer('paint');
  const { engine, dirty } = createEngine(raster.layer);
  engine.beginStroke({ x: 1, y: 1 });
  engine.extendStroke({ x: 20, y: 1 });
  engine.endStroke();
  assert.ok(dirty.includes('preview'));
  assert.ok(dirty.includes('commit'));
});


test('does not accept the obsolete one-canvas drawing constructor', () => {
  const obsoleteCanvas = {width:80,height:60,getContext:()=>new FakeContext()};
  assert.throws(() => new DrawingEngine(obsoleteCanvas), TypeError);
});

test('can refresh its current raster reference after a document replacement', () => {
  const first = createLayer('before');
  const second = createLayer('after');
  let active = first.layer;
  const {engine} = createEngine(() => active);
  assert.equal(engine.syncActiveRasterLayer().id, 'before');
  active = second.layer;
  assert.equal(engine.syncActiveRasterLayer().id, 'after');
  engine.beginStroke({x:2,y:2,pressure:1});
  engine.endStroke();
  assert.ok(second.context.operations.some(operation => operation[0] === 'stroke'));
  assert.equal(first.context.operations.length, 0);
});


test('typed document engine exposes no obsolete flattened-document lifecycle methods', () => {
  const raster=createLayer('only');
  const {engine}=createEngine(raster.layer);
  assert.equal(engine.legacyCanvasMode, undefined);
  assert.equal(engine.setDocumentSize, undefined);
  assert.equal(engine.drawImage, undefined);
  assert.equal(engine.paintPaper, undefined);
});
