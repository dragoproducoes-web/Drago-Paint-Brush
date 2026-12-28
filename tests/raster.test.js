import test from 'node:test';
import assert from 'node:assert/strict';
import { createRasterSurface, cloneRasterSurface, createDocumentRasterSurfaces } from '../src/raster.js';
import { createDocument, createTextLayer } from '../src/document.js';

function makeContext() {
  return {
    operations: [],
    fillStyle: '',
    globalAlpha: 1,
    clearRect(...args) { this.operations.push(['clearRect', ...args]); },
    fillRect(...args) { this.operations.push(['fillRect', this.fillStyle, ...args]); },
    drawImage(...args) { this.operations.push(['drawImage', ...args]); },
    save() { this.operations.push(['save']); },
    restore() { this.operations.push(['restore']); }
  };
}

function canvasFactory() {
  const context = makeContext();
  return {
    width: 0,
    height: 0,
    context,
    getContext(type) { return type === '2d' ? context : null; }
  };
}

test('creates document-sized transparent raster surfaces with a usable 2D context', () => {
  const surface = createRasterSurface(640, 480, canvasFactory);
  assert.equal(surface.canvas.width, 640);
  assert.equal(surface.canvas.height, 480);
  assert.equal(surface.context, surface.canvas.context);
  assert.deepEqual(surface.context.operations, []);
});

test('rejects unsafe raster surface dimensions', () => {
  assert.throws(() => createRasterSurface(0, 200, canvasFactory), RangeError);
  assert.throws(() => createRasterSurface(4097, 10, canvasFactory), RangeError);
  assert.throws(() => createRasterSurface(4096, 4096, canvasFactory), RangeError);
});

test('clones raster pixels to an independent canvas at the same dimensions', () => {
  const source = createRasterSurface(200, 100, canvasFactory);
  const clone = cloneRasterSurface(source, canvasFactory);
  assert.notEqual(clone.canvas, source.canvas);
  assert.equal(clone.canvas.width, 200);
  assert.equal(clone.canvas.height, 100);
  assert.deepEqual(clone.context.operations[0], ['drawImage', source.canvas, 0, 0]);
});

test('creates one transparent surface per raster layer and fills only the explicit paper layer', () => {
  const document = createDocument({ idFactory: (() => { let n = 0; return () => 'layer-' + (++n); })() });
  document.layers.push(createTextLayer({ id: 'text-1' }));
  const surfaces = createDocumentRasterSurfaces(document, canvasFactory);
  assert.equal(surfaces.size, 2);
  assert.equal(surfaces.get('layer-1').canvas.width, 1400);
  assert.deepEqual(surfaces.get('layer-1').context.operations, [['fillRect', '#ffffff', 0, 0, 1400, 900]]);
  assert.deepEqual(surfaces.get('layer-2').context.operations, []);
  assert.equal(surfaces.has('text-1'), false);
});
