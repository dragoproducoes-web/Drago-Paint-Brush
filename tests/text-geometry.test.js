import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hitTestTextLayer,
  getTextHandleAtPoint,
  transformTextLayer
} from '../src/text-geometry.js';

const base = {
  id: 'txt-geometry', type: 'text', text: 'Olá',
  x: 100, y: 80, width: 200, height: 100, rotation: 0,
  fontFamily: 'Arial', fontSize: 40, fontWeight: 400, italic: false,
  color: '#20242c', align: 'left', lineHeight: 1.2, letterSpacing: 0,
  visible: true, opacity: 1, locked: false
};

function rotatedPoint(layer, localX, localY) {
  const cx = layer.x + layer.width / 2;
  const cy = layer.y + layer.height / 2;
  const angle = layer.rotation;
  return {
    x: cx + localX * Math.cos(angle) - localY * Math.sin(angle),
    y: cy + localX * Math.sin(angle) + localY * Math.cos(angle)
  };
}

test('hit-tests points inside a translated text frame and rejects points outside', () => {
  assert.equal(hitTestTextLayer({ x: 120, y: 100 }, base), true);
  assert.equal(hitTestTextLayer({ x: 350, y: 100 }, base), false);
  assert.equal(hitTestTextLayer({ x: 99, y: 80 }, base), false);
});

test('hit-tests against the rotated text frame in document coordinates', () => {
  const layer = { ...base, rotation: Math.PI / 4 };
  const inside = rotatedPoint(layer, 20, 10);
  const outside = rotatedPoint(layer, 140, 0);
  assert.equal(hitTestTextLayer(inside, layer), true);
  assert.equal(hitTestTextLayer(outside, layer), false);
});

test('returns the appropriate resize handle in local space after rotation', () => {
  const layer = { ...base, rotation: Math.PI / 3 };
  const topRight = rotatedPoint(layer, layer.width / 2, -layer.height / 2);
  const rotate = rotatedPoint(layer, 0, -layer.height / 2 - 28);
  assert.equal(getTextHandleAtPoint(topRight, layer, 10), 'top-right');
  assert.equal(getTextHandleAtPoint(rotate, layer, 10), 'rotate');
  assert.equal(getTextHandleAtPoint({ x: 0, y: 0 }, layer, 10), null);
});

test('moves a text object by the pointer delta without altering typography', () => {
  const moved = transformTextLayer(base, 'move', { x: 110, y: 90 }, { x: 150, y: 125 });
  assert.equal(moved.x, 140);
  assert.equal(moved.y, 115);
  assert.equal(moved.fontSize, 40);
  assert.equal(moved.width, 200);
});

test('side handles resize and reflow the frame without changing font size', () => {
  const resized = transformTextLayer(base, 'right', { x: 300, y: 130 }, { x: 340, y: 130 });
  assert.equal(resized.width, 240);
  assert.equal(resized.fontSize, 40);
  assert.equal(resized.x, 100);
});

test('corner handles scale the frame and font proportionally around the opposite corner', () => {
  const scaled = transformTextLayer(base, 'bottom-right', { x: 300, y: 180 }, { x: 400, y: 230 });
  assert.ok(Math.abs(scaled.width - 300) < 1e-9);
  assert.ok(Math.abs(scaled.height - 150) < 1e-9);
  assert.ok(Math.abs(scaled.fontSize - 60) < 1e-9);
  assert.ok(Math.abs(scaled.x - 100) < 1e-9);
  assert.ok(Math.abs(scaled.y - 80) < 1e-9);
});

test('rotation handle adjusts angle and normalizes the result', () => {
  const start = { x: 300, y: 130 };
  const current = { x: 200, y: 30 };
  const rotated = transformTextLayer(base, 'rotate', start, current);
  assert.equal(rotated.rotation, -Math.PI / 2);
  const normalized = transformTextLayer({ ...base, rotation: Math.PI * 1.8 }, 'rotate', start, current);
  assert.ok(normalized.rotation >= -Math.PI && normalized.rotation <= Math.PI);
});

test('transform rejects unknown handles and missing coordinates without mutating the source', () => {
  const before = { ...base };
  assert.equal(transformTextLayer(base, 'unknown', { x: 0, y: 0 }, { x: 1, y: 1 }), null);
  assert.equal(transformTextLayer(base, 'move', null, { x: 1, y: 1 }), null);
  assert.deepEqual(base, before);
});
