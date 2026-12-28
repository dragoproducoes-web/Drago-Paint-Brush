import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BRUSH,
  normalizeBrushSettings,
  interpolateSegment,
  normalizeDocumentSize,
  sanitizeFilename,
  UndoHistory
} from '../src/core.js';

test('brush settings use usable defaults and clamp invalid extremes', () => {
  assert.equal(normalizeBrushSettings().size, DEFAULT_BRUSH.size);
  assert.equal(normalizeBrushSettings({ size: 0, opacity: 4, smoothing: -2 }).size, 1);
  const normalized = normalizeBrushSettings({ size: 500, opacity: 1.8, smoothing: 2, color: 'nope' });
  assert.equal(normalized.size, 200);
  assert.equal(normalized.opacity, 1);
  assert.equal(normalized.smoothing, 1);
  assert.equal(normalized.color, DEFAULT_BRUSH.color);
});

test('stroke interpolation preserves endpoints and emits finite evenly spaced points', () => {
  const points = interpolateSegment({ x: 0, y: 0, pressure: 0.2 }, { x: 12, y: 0, pressure: 1 }, 4);
  assert.deepEqual(points.map(point => [point.x, point.y]), [[0, 0], [4, 0], [8, 0], [12, 0]]);
  assert.equal(points[0].pressure, 0.2);
  assert.equal(points.at(-1).pressure, 1);
  assert.ok(points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test('stroke interpolation handles zero distance and invalid coordinates safely', () => {
  assert.deepEqual(interpolateSegment({ x: 2, y: 3 }, { x: 2, y: 3 }, 0), [{ x: 2, y: 3, pressure: 0.5 }]);
  assert.deepEqual(interpolateSegment({ x: NaN, y: 3 }, { x: 2, y: 3 }, 4), []);
});

test('document dimensions preserve aspect ratio and stay within pixel limits', () => {
  assert.deepEqual(normalizeDocumentSize(1200, 800), { width: 1200, height: 800 });
  const huge = normalizeDocumentSize(100000, 50000);
  assert.deepEqual(huge, { width: 4096, height: 2048 });
  assert.ok(huge.width * huge.height <= 16_000_000);
  assert.deepEqual(normalizeDocumentSize(0, -1), { width: 1400, height: 900 });
});

test('undo history bounds snapshots and discards redo after a new edit', () => {
  const history = new UndoHistory(3);
  history.reset('blank');
  history.push('one');
  history.push('two');
  assert.equal(history.undo(), 'one');
  assert.equal(history.redo(), 'two');
  assert.equal(history.undo(), 'one');
  history.push('branch');
  assert.equal(history.canRedo, false);
  history.push('latest');
  assert.equal(history.push('overflow'), undefined);
  assert.equal(history.undo(), 'latest');
  assert.equal(history.undo(), 'branch');
  assert.equal(history.undo(), null);
  assert.equal(history.canUndo, false);
});

test('download filenames keep readable characters and remove unsafe punctuation', () => {
  assert.equal(sanitizeFilename('Meu desenho #2'), 'Meu-desenho-2');
  assert.equal(sanitizeFilename('  arte!@#$  '), 'arte');
  assert.equal(sanitizeFilename('   '), 'drago-paint');
});
