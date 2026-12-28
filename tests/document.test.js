import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDocument,
  createRasterLayer,
  createTextLayer,
  findLayer,
  moveLayer,
  removeLayer,
  updateLayer
} from '../src/document.js';

test('creates the v2 document at the established default canvas size', () => {
  const document = createDocument({ idFactory: () => 'id-' + Math.random() });
  assert.equal(document.schemaVersion, 2);
  assert.equal(document.width, 1400);
  assert.equal(document.height, 900);
  assert.equal(document.name, 'Sem título');
  assert.equal(document.layers.length, 2);
});

test('uses injected stable IDs and creates locked paper below transparent paint', () => {
  const ids = ['paper-id', 'paint-id'];
  const document = createDocument({ idFactory: () => ids.shift() });
  assert.deepEqual(document.layers.map(layer => layer.id), ['paper-id', 'paint-id']);
  assert.deepEqual(document.layers.map(layer => layer.type), ['raster', 'raster']);
  assert.equal(document.layers[0].name, 'Papel');
  assert.equal(document.layers[0].role, 'background');
  assert.equal(document.layers[0].backgroundColor, '#ffffff');
  assert.equal(document.layers[0].locked, true);
  assert.equal(document.layers[1].name, 'Camada 1');
  assert.equal(document.layers[1].role, 'content');
  assert.equal(document.layers[1].locked, false);
  assert.equal(document.selectedLayerId, 'paint-id');
  assert.equal(document.activeRasterLayerId, 'paint-id');
});

test('validates document dimensions and pixel budget', () => {
  assert.throws(() => createDocument({ width: 0, height: 900 }), RangeError);
  assert.throws(() => createDocument({ width: 4097, height: 100 }), RangeError);
  assert.throws(() => createDocument({ width: 4096, height: 4096 }), RangeError);
});

test('creates a raster descriptor with safe defaults and validates opacity', () => {
  const layer = createRasterLayer({ id: 'r1', name: 'Pintura' });
  assert.equal(layer.id, 'r1');
  assert.equal(layer.type, 'raster');
  assert.equal(layer.visible, true);
  assert.equal(layer.opacity, 1);
  assert.equal(layer.locked, false);
  assert.throws(() => createRasterLayer({ id: 'r2', opacity: 1.1 }), RangeError);
  assert.throws(() => createRasterLayer({ id: 'r3', opacity: -0.1 }), RangeError);
});

test('creates editable text layers with predictable typography and geometry defaults', () => {
  const layer = createTextLayer({ id: 'text-1' });
  assert.equal(layer.type, 'text');
  assert.equal(layer.text, 'Texto');
  assert.equal(layer.x, 0);
  assert.equal(layer.y, 0);
  assert.equal(layer.width, 480);
  assert.equal(layer.height, 160);
  assert.equal(layer.rotation, 0);
  assert.equal(layer.fontSize, 48);
  assert.equal(layer.fontWeight, 400);
  assert.equal(layer.italic, false);
  assert.equal(layer.color, '#20242c');
  assert.equal(layer.align, 'left');
  assert.equal(layer.lineHeight, 1.2);
  assert.equal(layer.letterSpacing, 0);
  assert.equal(layer.visible, true);
  assert.equal(layer.opacity, 1);
});

test('text layer constructor rejects invalid typography and opacity', () => {
  assert.throws(() => createTextLayer({ id: 'bad-size', fontSize: 0 }), RangeError);
  assert.throws(() => createTextLayer({ id: 'bad-opacity', opacity: 2 }), RangeError);
  assert.throws(() => createTextLayer({ id: 'bad-align', align: 'middle' }), TypeError);
});

test('finds layers by stable ID and returns null when absent', () => {
  const document = createDocument({ idFactory: () => 'layer-' + (Math.random() + '').slice(2) });
  assert.equal(findLayer(document, document.layers[1].id), document.layers[1]);
  assert.equal(findLayer(document, 'missing'), null);
});

test('reorders the bottom-to-top layer array without crossing its bounds', () => {
  const document = createDocument({ idFactory: (() => { let n = 0; return () => String(++n); })() });
  const extra = createRasterLayer({ id: 'top', name: 'Topo' });
  document.layers.push(extra);
  assert.equal(moveLayer(document, 'top', 1), true);
  assert.deepEqual(document.layers.map(layer => layer.id), ['1', 'top', '2']);
  assert.equal(moveLayer(document, 'top', -1), false);
  assert.equal(moveLayer(document, 'top', 3), false);
  assert.equal(moveLayer(document, 'missing', 0), false);
});

test('protects the required paper layer from deletion and selects a safe layer after deletion', () => {
  const document = createDocument({ idFactory: (() => { let n = 0; return () => String(++n); })() });
  assert.equal(removeLayer(document, '1'), null);
  assert.equal(removeLayer(document, '2').id, '2');
  assert.equal(document.selectedLayerId, '1');
  assert.equal(document.activeRasterLayerId, '1');
});

test('updates layer metadata without allowing invalid opacity or type mutation', () => {
  const document = createDocument({ idFactory: (() => { let n = 0; return () => String(++n); })() });
  assert.equal(updateLayer(document, '2', { name: 'Tinta', opacity: 0.5, visible: false }), true);
  assert.equal(document.layers[1].name, 'Tinta');
  assert.equal(document.layers[1].opacity, 0.5);
  assert.equal(document.layers[1].visible, false);
  assert.equal(updateLayer(document, '2', { opacity: 1.5 }), false);
  assert.equal(updateLayer(document, '2', { type: 'text' }), false);
  assert.equal(updateLayer(document, 'missing', { name: 'x' }), false);
});
