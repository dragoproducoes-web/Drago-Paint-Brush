import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [markup, styles, main] = await Promise.all([
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../styles.css', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8')
]);

test('active color well has a visible sample surface connected to selected color state', () => {
  assert.match(markup, /class="color-well-swatch"/);
  assert.match(main, /setProperty\(['"]--selected-color['"]/);
  assert.match(styles, /\.color-well-swatch/);
});

test('canvas viewport exposes visible scrollbars and safe oversized content alignment', () => {
  assert.match(styles, /\.canvas-viewport\s*\{[^}]*scrollbar-width:\s*auto/s);
  assert.match(styles, /\.canvas-viewport::?-webkit-scrollbar/);
  assert.match(main, /canvasStageSize\(/);
});

test('straight-line tool is present and uses a separate preview canvas', () => {
  assert.match(markup, /data-tool="line"/);
  assert.match(markup, /id="drawing-preview"/);
  assert.match(main, /beginLine\(/);
  assert.match(main, /updateLine\(/);
  assert.match(main, /endLine\(/);
  assert.match(main, /l:\s*'line'/);
});

test('desktop shell has a definite viewport height so the canvas viewport can scroll internally', () => {
  const shell = styles.match(/\.app-shell\s*\{([^}]*)\}/)?.[1] ?? '';
  const workbench = styles.match(/\.workbench\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(shell, /height:\s*100vh/);
  assert.match(shell, /height:\s*100dvh/);
  assert.match(shell, /min-height:\s*0/);
  assert.match(workbench, /height:\s*100%/);
});

test('mobile layout restores document scrolling instead of forcing the desktop viewport lock', () => {
  const mobile = styles.match(/@media\(max-width:820px\)\{([\s\S]*?)(?=@media\(max-width:580px\))/)?.[1] ?? '';
  assert.match(mobile, /\.app-shell\{[^}]*height:auto/);
  assert.match(mobile, /\.app-shell\{[^}]*min-height:100dvh/);
});
