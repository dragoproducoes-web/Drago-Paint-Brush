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

test('desktop app shell is height-constrained so the canvas viewport can own overflow', () => {
  assert.match(styles, /\.app-shell\s*\{[^}]*height:\s*100vh/s);
  assert.match(styles, /\.app-shell\s*\{[^}]*height:\s*100dvh/s);
  assert.match(styles, /\.workbench\s*\{[^}]*min-height:\s*0/s);
  assert.match(styles, /\.canvas-area\s*\{[^}]*min-height:\s*0/s);
  assert.match(styles, /\.canvas-viewport\s*\{[^}]*overflow:\s*auto/s);
});

test('canvas viewport remains a bounded scroll region at desktop widths', () => {
  assert.match(styles, /\.app-shell\s*\{[^}]*grid-template-rows:\s*68px\s+minmax\(0,1fr\)/s);
  assert.match(styles, /\.canvas-area\s*\{[^}]*grid-template-rows:\s*65px\s+minmax\(0,1fr\)\s+35px/s);
});

test('desktop document keeps a real vertical page scroll instead of clipping the application', () => {
  assert.match(styles, /html\\s*\\{[^}]*overflow-y:\\s*auto/s);
  assert.match(styles, /body\\s*\\{[^}]*overflow-y:\\s*auto/s);
  assert.match(styles, /\\.app-shell\\s*\\{[^}]*min-height:\\s*100dvh/s);
  assert.match(styles, /\\.app-shell\\s*\\{[^}]*height:\\s*auto/s);
});

test('canvas viewport explicitly preserves vertical and horizontal scrolling', () => {
  const viewport = styles.match(/\\.canvas-viewport\\s*\\{([^}]*)\\}/)?.[1] ?? '';
  assert.match(viewport, /overflow-x:\\s*auto/);
  assert.match(viewport, /overflow-y:\\s*scroll/);
  assert.match(viewport, /scrollbar-gutter:\\s*stable/);
  const stage = styles.match(/\\.stage-inner\\s*\\{([^}]*)\\}/)?.[1] ?? '';
  assert.match(stage, /align-items:\\s*safe center/);
  assert.match(stage, /justify-content:\\s*safe center/);
});
