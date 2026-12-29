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
  rect(x, y, width, height) { this.operations.push(['rect', x, y, width, height]); }
  ellipse(x, y, radiusX, radiusY, rotation, startAngle, endAngle) { this.operations.push(['ellipse', x, y, radiusX, radiusY, rotation, startAngle, endAngle]); }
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


test('rectangle previews without touching pixels, then commits one undoable outline', () => {
  const raster = createLayer('paint');
  const previewContext = new FakeContext();
  const { engine, history } = createEngine(raster.layer, { previewContext });
  engine.setBrush({ tool:'brush', color:'#e45f4f', size:8, opacity:0.6 });

  assert.equal(engine.beginShape('rectangle', {x:80,y:60}), true);
  assert.equal(engine.updateShape({x:20,y:10}), true);
  assert.deepEqual(previewContext.operations.find(operation => operation[0] === 'rect'), ['rect',20,10,60,50]);
  assert.equal(raster.context.operations.length, 0);
  assert.equal(history.canUndo, false);

  assert.equal(engine.endShape({x:20,y:10}), true);
  assert.deepEqual(raster.context.operations.find(operation => operation[0] === 'rect'), ['rect',20,10,60,50]);
  assert.ok(previewContext.operations.some(operation => operation[0] === 'clearRect'));
  assert.equal(history.canUndo, true);
  assert.equal(engine.undo(), true);
  assert.equal(engine.redo(), true);
});

test('ellipse preview and commit use the dragged bounds center and radii', () => {
  const raster = createLayer('paint');
  const previewContext = new FakeContext();
  const { engine, history } = createEngine(raster.layer, { previewContext });

  assert.equal(engine.beginShape('ellipse', {x:10,y:20}), true);
  assert.equal(engine.updateShape({x:50,y:80}), true);
  const preview = previewContext.operations.find(operation => operation[0] === 'ellipse');
  assert.deepEqual(preview, ['ellipse',30,50,20,30,0,0,Math.PI*2]);
  assert.equal(raster.context.operations.length, 0);
  assert.equal(engine.endShape({x:50,y:80}), true);
  assert.deepEqual(raster.context.operations.find(operation => operation[0] === 'ellipse'), preview);
  assert.equal(history.canUndo, true);
});

test('Shift constrains reverse rectangle drags to a square', () => {
  const raster = createLayer('paint');
  const previewContext = new FakeContext();
  const { engine } = createEngine(raster.layer, { previewContext });

  assert.equal(engine.beginShape('rectangle', {x:80,y:70}), true);
  assert.equal(engine.updateShape({x:30,y:50}, {constrain:true}), true);
  assert.deepEqual(previewContext.operations.filter(operation => operation[0] === 'rect').at(-1), ['rect',30,20,50,50]);
});

test('Shift constrains ellipse drags to a circle', () => {
  const raster = createLayer('paint');
  const previewContext = new FakeContext();
  const { engine } = createEngine(raster.layer, { previewContext });

  assert.equal(engine.beginShape('ellipse', {x:10,y:10}), true);
  assert.equal(engine.updateShape({x:50,y:30}, {constrain:true}), true);
  assert.deepEqual(previewContext.operations.filter(operation => operation[0] === 'ellipse').at(-1), ['ellipse',30,30,20,20,0,0,Math.PI*2]);
});

test('cancelled shape gestures clear preview without changing pixels or history', () => {
  const raster = createLayer('paint');
  const previewContext = new FakeContext();
  const { engine, history } = createEngine(raster.layer, { previewContext });

  assert.equal(engine.beginShape('rectangle', {x:5,y:5}), true);
  assert.equal(engine.updateShape({x:40,y:30}), true);
  assert.equal(engine.cancelShape(), true);
  assert.equal(engine.isDrawing, false);
  assert.equal(raster.context.operations.length, 0);
  assert.equal(history.canUndo, false);
  assert.ok(previewContext.operations.some(operation => operation[0] === 'clearRect'));
});

test('degenerate shape gestures are discarded without empty history entries', () => {
  const raster = createLayer('paint');
  const previewContext = new FakeContext();
  const { engine, history } = createEngine(raster.layer, { previewContext });

  assert.equal(engine.beginShape('ellipse', {x:12,y:12}), true);
  assert.equal(engine.endShape({x:12,y:12}), false);
  assert.equal(engine.isDrawing, false);
  assert.equal(raster.context.operations.length, 0);
  assert.equal(history.canUndo, false);
});


test('shape gestures cannot fall through the freehand stroke lifecycle', () => {
  const raster = createLayer('paint');
  const previewContext = new FakeContext();
  const {engine} = createEngine(raster.layer, {previewContext});
  assert.equal(engine.beginShape('rectangle', {x:4,y:4}), true);
  assert.equal(engine.extendStroke({x:30,y:20}), false);
  assert.equal(engine.endStroke(), false);
  assert.equal(engine.cancelShape(), true);
});
