import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, createRasterLayer, createTextLayer } from '../src/document.js';
import { composeDocument } from '../src/compositor.js';

function contextRecorder() {
  const operations = [];
  const stack = [];
  return {
    operations,
    globalAlpha: 1,
    clearRect(...args) { operations.push({ op: 'clear', args }); },
    drawImage(canvas, x, y) { operations.push({ op: 'raster', id: canvas.id, x, y, alpha: this.globalAlpha }); },
    save() { stack.push(this.globalAlpha); operations.push({ op: 'save' }); },
    restore() { this.globalAlpha = stack.pop() ?? 1; operations.push({ op: 'restore' }); }
  };
}

test('composes raster layers bottom-to-top and applies each layer opacity', () => {
  const document = createDocument({ width: 80, height: 60, idFactory: (() => { let n = 0; return () => 'l' + (++n); })() });
  document.layers.push(createRasterLayer({ id: 'top', name: 'Topo', opacity: 0.35 }));
  const rasterSurfaces = new Map([
    ['l1', { canvas: { id: 'paper' } }],
    ['l2', { canvas: { id: 'paint' } }],
    ['top', { canvas: { id: 'top' } }]
  ]);
  const target = contextRecorder();
  composeDocument(document, rasterSurfaces, target);
  assert.deepEqual(target.operations.filter(item => item.op === 'raster').map(({ id, alpha }) => [id, alpha]), [
    ['paper', 1], ['paint', 1], ['top', 0.35]
  ]);
  assert.equal(target.operations[0].op, 'clear');
  assert.deepEqual(target.operations[0].args, [0, 0, 80, 60]);
});

test('skips hidden and missing raster layers', () => {
  const document = createDocument({ width: 40, height: 30, idFactory: (() => { let n = 0; return () => 'l' + (++n); })() });
  document.layers[1].visible = false;
  document.layers.push(createRasterLayer({ id: 'missing', name: 'Sem superfície' }));
  const target = contextRecorder();
  composeDocument(document, new Map([['l1', { canvas: { id: 'paper' } }]]), target);
  assert.deepEqual(target.operations.filter(item => item.op === 'raster').map(item => item.id), ['paper']);
});

test('dispatches visible text layers through the provided renderer with the layer opacity', () => {
  const document = createDocument({ width: 80, height: 60, idFactory: (() => { let n = 0; return () => 'l' + (++n); })() });
  document.layers.push(createTextLayer({ id: 'text-1', opacity: 0.6 }));
  const target = contextRecorder();
  const rendered = [];
  composeDocument(document, new Map([
    ['l1', { canvas: { id: 'paper' } }],
    ['l2', { canvas: { id: 'paint' } }]
  ]), target, (layer, context) => rendered.push([layer.id, context.globalAlpha]));
  assert.deepEqual(rendered, [['text-1', 0.6]]);
});

test('restores drawing state after every layer', () => {
  const document = createDocument({ width: 12, height: 10, idFactory: (() => { let n = 0; return () => 'l' + (++n); })() });
  document.layers[1].opacity = 0.25;
  const target = contextRecorder();
  composeDocument(document, new Map([
    ['l1', { canvas: { id: 'paper' } }],
    ['l2', { canvas: { id: 'paint' } }]
  ]), target);
  assert.equal(target.globalAlpha, 1);
  assert.equal(target.operations.filter(item => item.op === 'save').length, 2);
  assert.equal(target.operations.filter(item => item.op === 'restore').length, 2);
});
