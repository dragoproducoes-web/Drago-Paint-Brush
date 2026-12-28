import test from 'node:test';
import assert from 'node:assert/strict';
import { createTextLayer } from '../src/document.js';
import { resolveTextInteraction } from '../src/text-interaction.js';
import { transformTextLayer } from '../src/text-geometry.js';

function textLayer(id, overrides = {}) {
  return createTextLayer({
    id, name:id, text:id, x:100, y:80, width:200, height:100,
    visible:true, locked:false, ...overrides
  });
}

test('selected resize and rotation handles take priority over object movement', () => {
  const layer = textLayer('selected');
  const topRight = { x:300, y:80 };
  const rotation = { x:200, y:52 };
  assert.equal(resolveTextInteraction(topRight, [layer], layer.id, 10).handle, 'top-right');
  assert.equal(resolveTextInteraction(rotation, [layer], layer.id, 10).handle, 'rotate');
});

test('a click inside an existing text object resolves to a move interaction', () => {
  const layer = textLayer('selected');
  const result = resolveTextInteraction({ x:150, y:120 }, [layer], layer.id, 10);
  assert.equal(result.layer.id, layer.id);
  assert.equal(result.handle, 'move');
});

test('the topmost overlapping visible text object wins hit testing', () => {
  const lower = textLayer('lower');
  const upper = textLayer('upper');
  const result = resolveTextInteraction({ x:150, y:120 }, [lower, upper], null, 10);
  assert.equal(result.layer.id, 'upper');
  assert.equal(result.handle, 'move');
});

test('hidden text layers do not intercept a click on a visible layer below', () => {
  const lower = textLayer('lower');
  const hidden = textLayer('hidden', { visible:false });
  const result = resolveTextInteraction({ x:150, y:120 }, [lower, hidden], null, 10);
  assert.equal(result.layer.id, 'lower');
});

test('locked text objects remain selectable and report their interaction target', () => {
  const locked = textLayer('locked', { locked:true });
  const result = resolveTextInteraction({ x:150, y:120 }, [locked], null, 10);
  assert.equal(result.layer.id, 'locked');
  assert.equal(result.handle, 'move');
});

test('clicks outside all visible text objects resolve to no text interaction', () => {
  const layer = textLayer('selected');
  assert.equal(resolveTextInteraction({ x:500, y:500 }, [layer], layer.id, 10), null);
});


test('drag transforms move text, resize sides, and scale corners without rasterizing', () => {
  const layer = textLayer('transformable');
  const moved = transformTextLayer(layer, 'move', {x:110,y:90}, {x:150,y:125});
  assert.equal(moved.x, 140);
  assert.equal(moved.y, 115);
  const side = transformTextLayer(layer, 'right', {x:300,y:130}, {x:340,y:130});
  assert.equal(side.width, 240);
  assert.equal(side.fontSize, layer.fontSize);
  const corner = transformTextLayer(layer, 'bottom-right', {x:300,y:180}, {x:400,y:230});
  assert.ok(Math.abs(corner.width - 300) < 1e-9);
  assert.ok(Math.abs(corner.height - 150) < 1e-9);
  assert.ok(Math.abs(corner.fontSize - layer.fontSize * 1.5) < 1e-9);
  assert.equal(corner.type, 'text');
  assert.equal(corner.text, layer.text);
});
