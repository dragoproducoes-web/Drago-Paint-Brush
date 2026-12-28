import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [markup, styles, main, serviceWorker] = await Promise.all([
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../styles.css', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8')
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

test('desktop shell grows with the document while retaining a viewport-sized minimum', () => {
  const shell = styles.match(/\.app-shell\s*\{([^}]*)\}/)?.[1] ?? '';
  const workbench = styles.match(/\.workbench\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(shell, /height:\s*auto/);
  assert.match(shell, /min-height:\s*100dvh/);
  assert.match(workbench, /min-height:\s*calc\(100dvh\s*-\s*68px\)/);
});

test('mobile layout preserves page scrolling and lets the inspector expand naturally', () => {
  const mobile = styles.match(/@media\(max-width:820px\)\{([\s\S]*?)(?=@media\(max-width:580px\))/)?.[1] ?? '';
  assert.match(mobile, /\.app-shell\{[^}]*height:auto/);
  assert.match(mobile, /\.app-shell\{[^}]*min-height:100dvh/);
  assert.match(mobile, /\.inspector\{[^}]*max-height:none/);
});

test('the app page owns vertical navigation instead of trapping it inside the inspector', () => {
  assert.match(styles, /html\s*\{[^}]*overflow-y:\s*scroll/s);
  assert.match(styles, /body\s*\{[^}]*overflow:\s*visible/s);
  assert.match(styles, /\.inspector\s*\{[^}]*min-height:auto;overflow:visible/s);
  assert.match(styles, /\.canvas-viewport\s*\{[^}]*overflow-y:\s*scroll/s);
  assert.match(styles, /\.canvas-viewport\s*\{[^}]*overflow-x:\s*auto/s);
});

test('canvas work area remains a viewport-height editor instead of growing with its content', () => {
  assert.match(styles, /\.app-shell\s*\{[^}]*minmax\(calc\(100dvh\s*-\s*68px\),auto\)/s);
  assert.match(styles, /\.canvas-area\s*\{[^}]*height:\s*calc\(100dvh\s*-\s*68px\)/s);
  assert.match(styles, /\.canvas-area\s*\{[^}]*min-height:\s*0/s);
  assert.match(styles, /\.canvas-area\s*\{[^}]*grid-template-rows:\s*65px\s+minmax\(0,1fr\)\s+35px/s);
});

test('desktop document keeps a persistent root scrollbar and allows the page to grow', () => {
  assert.match(styles, /html\s*\{[^}]*overflow-y:\s*scroll/s);
  assert.match(styles, /body\s*\{[^}]*overflow:\s*visible/s);
  assert.match(styles, /\.app-shell\s*\{[^}]*min-height:\s*100dvh/s);
  assert.match(styles, /\.app-shell\s*\{[^}]*height:\s*auto/s);
});

test('canvas viewport explicitly preserves vertical and horizontal scrolling', () => {
  const viewport = styles.match(/\.canvas-viewport\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(viewport, /overflow-x:\s*auto/);
  assert.match(viewport, /overflow-y:\s*scroll/);
  assert.match(viewport, /scrollbar-gutter:\s*stable/);
  const stage = styles.match(/\.stage-inner\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(stage, /align-items:\s*safe center/);
  assert.match(stage, /justify-content:\s*safe center/);
});

test('scrolling layout changes invalidate the previous offline cache', () => {
  assert.match(serviceWorker, /CACHE_NAME=['"]drago-paint-studio-v5['"]/);
});

test('desktop canvas viewport stays bounded by the browser window while the inspector can extend the page', () => {
  const area = styles.match(/\.canvas-area\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(area, /height:\s*calc\(100dvh\s*-\s*68px\)/);
  assert.match(area, /min-height:\s*0/);
  const mobile = styles.match(/@media\(max-width:820px\)\{([\s\S]*?)(?=@media\(max-width:580px\))/)?.[1] ?? '';
  assert.match(mobile, /\.canvas-area\{[^}]*height:auto/);
});


test('editor opens at native 100 percent zoom instead of fitting away vertical canvas overflow', () => {
  assert.match(main, /autoFit:false/);
  assert.match(main, /state\.zoom=1; state\.autoFit=false; syncCanvasDisplay\(\); restoreAutosave\(\)/);
  assert.doesNotMatch(main, /requestAnimationFrame\(fitToViewport\)/);
  assert.match(main, /state\.projectName='Recuperado'; state\.zoom=1; state\.autoFit=false; syncCanvasDisplay\(\); updateHistory\(\)/);
});

test('unmodified trackpad wheel gestures explicitly move the canvas while modifier gestures zoom', () => {
  assert.match(main, /scrollViewportByWheel\(viewport,event\.deltaX,event\.deltaY,event\.deltaMode\)/);
  assert.match(main, /if \(scrollViewportByWheel\(viewport,event\.deltaX,event\.deltaY,event\.deltaMode\)\) event\.preventDefault\(\)/);
  assert.match(main, /if \(event\.ctrlKey\|\|event\.metaKey\)/);
});

test('a resized canvas viewport recalculates the stage even when the user controls zoom manually', () => {
  assert.match(main, /new ResizeObserver\(\(\)=>\{if\(state\.autoFit\)fitToViewport\(\);else syncCanvasDisplay\(\);\}\)/);
});
