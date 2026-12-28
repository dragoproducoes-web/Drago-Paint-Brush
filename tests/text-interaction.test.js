import test from 'node:test';
import assert from 'node:assert/strict';
import { createTextLayer } from '../src/document.js';
import { resolveTextInteraction } from '../src/text-interaction.js';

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
