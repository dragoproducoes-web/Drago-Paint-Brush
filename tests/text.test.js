import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTextLayer, layoutText, drawTextLayer } from '../src/text.js';

function measureText(value) {
  return { width: Array.from(value).length * 10 };
}

function contextRecorder({ letterSpacing = undefined } = {}) {
  const calls = [];
  const styleSnapshots = [];
  const stateStack = [];
  const context = {
    calls,
    styleSnapshots,
    globalAlpha: 1,
    fillStyle: '#000',
    font: '',
    textAlign: '',
    textBaseline: '',
    save() {
      stateStack.push({
        globalAlpha: this.globalAlpha,
        fillStyle: this.fillStyle,
        font: this.font,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
        letterSpacing: this.letterSpacing
      });
      calls.push(['save']);
    },
    restore() {
      Object.assign(this, stateStack.pop());
      calls.push(['restore']);
    },
    translate(x, y) { calls.push(['translate', x, y]); },
    rotate(angle) { calls.push(['rotate', angle]); },
    measureText(value) { return measureText(value); },
    fillText(value, x, y) {
      styleSnapshots.push({
        globalAlpha: this.globalAlpha,
        fillStyle: this.fillStyle,
        font: this.font,
        textAlign: this.textAlign,
        letterSpacing: this.letterSpacing
      });
      calls.push(['fillText', value, x, y]);
    }
  };
  if (letterSpacing !== undefined) context.letterSpacing = letterSpacing;
  return context;
}

test('normalizes editable text data and clamps geometry to document bounds', () => {
  const layer = normalizeTextLayer({
    id: 'txt-1', text: 'Olá', x: 1300, y: 850, width: 480, height: 160,
    fontFamily: 'Georgia', fontSize: 32, fontWeight: 700, italic: true,
    color: '#ab12ef', align: 'center', opacity: 0.7
  }, 1400, 900);
  assert.equal(layer.type, 'text');
  assert.equal(layer.text, 'Olá');
  assert.equal(layer.x, 920);
  assert.equal(layer.y, 740);
  assert.equal(layer.width, 480);
  assert.equal(layer.height, 160);
  assert.equal(layer.fontFamily, 'Georgia');
  assert.equal(layer.fontSize, 32);
  assert.equal(layer.fontWeight, 700);
  assert.equal(layer.italic, true);
  assert.equal(layer.color, '#ab12ef');
  assert.equal(layer.align, 'center');
  assert.equal(layer.opacity, 0.7);
});

test('uses safe defaults when imported typography is invalid', () => {
  const layer = normalizeTextLayer({
    id: 'txt-2', text: 'Teste', fontFamily: '', fontSize: 0,
    fontWeight: 1200, color: 'red', align: 'middle', lineHeight: 0
  }, 800, 600);
  assert.equal(layer.fontFamily, 'Arial, sans-serif');
  assert.equal(layer.fontSize, 48);
  assert.equal(layer.fontWeight, 400);
  assert.equal(layer.color, '#20242c');
  assert.equal(layer.align, 'left');
  assert.equal(layer.lineHeight, 1.2);
});

test('preserves explicit newlines as separate text lines', () => {
  const layout = layoutText('primeira\nsegunda\nterceira', {
    width: 300, fontSize: 20, lineHeight: 1.25, letterSpacing: 0
  }, measureText);
  assert.deepEqual(layout.lines, ['primeira', 'segunda', 'terceira']);
  assert.equal(layout.lineHeight, 25);
  assert.equal(layout.height, 75);
});

test('wraps words within the available text frame width', () => {
  const layout = layoutText('um dois três', {
    width: 60, fontSize: 20, lineHeight: 1.2, letterSpacing: 0
  }, measureText);
  assert.deepEqual(layout.lines, ['um', 'dois', 'três']);
});

test('breaks very long unspaced words at grapheme boundaries', () => {
  const layout = layoutText('ABCDEFGHI', {
    width: 30, fontSize: 20, lineHeight: 1.2, letterSpacing: 0
  }, measureText);
  assert.deepEqual(layout.lines, ['ABC', 'DEF', 'GHI']);
});

test('preserves Portuguese combining accents and emoji without splitting surrogate pairs', () => {
  const content = 'Ãção 😀';
  const layout = layoutText(content, {
    width: 500, fontSize: 20, lineHeight: 1.2, letterSpacing: 0
  }, measureText);
  assert.equal(layout.lines.join(''), content);
  assert.ok(layout.lines.join('').includes('😀'));
  assert.ok(layout.lines.join('').includes('Ã'));
});

test('applies letter spacing in text width when measuring without native canvas support', () => {
  const layout = layoutText('ABC', {
    width: 100, fontSize: 20, lineHeight: 1.2, letterSpacing: 2
  }, measureText);
  assert.equal(layout.width, 34);
});

test('draws each grapheme with manual letter spacing when the context lacks native letterSpacing', () => {
  const context = contextRecorder();
  drawTextLayer(context, {
    id: 'txt-3', text: 'ABC', x: 10, y: 20, width: 100, height: 40, rotation: 0,
    fontFamily: 'Arial', fontSize: 20, fontWeight: 400, italic: false,
    color: '#123456', align: 'left', lineHeight: 1.2, letterSpacing: 2, opacity: 0.5
  });
  const glyphCalls = context.calls.filter(call => call[0] === 'fillText');
  assert.deepEqual(glyphCalls, [
    ['fillText', 'A', -50, -20],
    ['fillText', 'B', -38, -20],
    ['fillText', 'C', -26, -20]
  ]);
  assert.equal(context.globalAlpha, 1);
  assert.equal(context.styleSnapshots[0].globalAlpha, 0.5);
  assert.ok(context.calls.some(call => call[0] === 'translate' && call[1] === 60 && call[2] === 40));
});

test('uses native letterSpacing when the canvas context supports it', () => {
  const context = contextRecorder({ letterSpacing: '0px' });
  drawTextLayer(context, {
    id: 'txt-4', text: 'AB', x: 0, y: 0, width: 100, height: 50, rotation: 0,
    fontFamily: 'Arial', fontSize: 20, fontWeight: 400, italic: false,
    color: '#000000', align: 'left', lineHeight: 1.2, letterSpacing: 3, opacity: 1
  });
  assert.equal(context.letterSpacing, '0px');
  assert.equal(context.styleSnapshots[0].letterSpacing, '3px');
  assert.deepEqual(context.calls.filter(call => call[0] === 'fillText'), [['fillText', 'AB', -50, -25]]);
});

test('renders multiline text with opacity and aligns each line inside its frame', () => {
  const context = contextRecorder();
  drawTextLayer(context, {
    id: 'txt-5', text: 'A\nBB', x: 10, y: 20, width: 100, height: 60, rotation: 0,
    fontFamily: 'Arial', fontSize: 20, fontWeight: 700, italic: true,
    color: '#abcdef', align: 'center', lineHeight: 1.5, letterSpacing: 0, opacity: 0.4
  });
  assert.equal(context.fillStyle, '#000');
  assert.equal(context.globalAlpha, 1);
  assert.equal(context.styleSnapshots[0].fillStyle, '#abcdef');
  assert.equal(context.styleSnapshots[0].globalAlpha, 0.4);
  assert.ok(context.calls.some(call => call[0] === 'rotate' && call[1] === 0));
  assert.deepEqual(context.calls.filter(call => call[0] === 'fillText').map(call => call.slice(1)), [
    ['A', -5, -30],
    ['BB', -10, 0]
  ]);
});
