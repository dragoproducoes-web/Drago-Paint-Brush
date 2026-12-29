import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [markup, styles, main, serviceWorker, layerPanelSource, textInteractionSource, textPanelSource] = await Promise.all([
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../styles.css', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/layer-panel.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/text-interaction.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/text-panel.js', import.meta.url), 'utf8')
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
  assert.match(serviceWorker, /CACHE_NAME=['"]drago-paint-studio-v11['"]/);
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
  assert.match(main, /state\.zoom=1;\s*state\.autoFit=false;\s*syncCanvasDisplay\(\);\s*restoreAutosave\(\)/);
  assert.doesNotMatch(main, /requestAnimationFrame\(fitToViewport\)/);
  assert.match(main, /hydrateProject\(versionedRecord, \{decodeBlob:loadImage\}\)/);
});

test('unmodified trackpad wheel gestures explicitly move the canvas while modifier gestures zoom', () => {
  assert.match(main, /scrollViewportByWheel\(viewport,event\.deltaX,event\.deltaY,event\.deltaMode\)/);
  assert.match(main, /if \(scrollViewportByWheel\(viewport,event\.deltaX,event\.deltaY,event\.deltaMode\)\) event\.preventDefault\(\)/);
  assert.match(main, /if \(event\.ctrlKey\|\|event\.metaKey\)/);
});

test('a resized canvas viewport recalculates the stage even when the user controls zoom manually', () => {
  assert.match(main, /new ResizeObserver\(\(\)=>\{if\(state\.autoFit\)fitToViewport\(\);else syncCanvasDisplay\(\);\}\)/);
});


test('Text tool is reachable from the left rail and uses the T shortcut', () => {
  assert.match(markup, /data-tool="text"/);
  assert.match(main, /const tools=\{[^}]*t:'text'/);
  assert.match(main, /toolLabels\s*=\s*\{[^}]*text:'Texto'/);
});

test('editable text uses the document layer model and the shared chronological history', () => {
  assert.ok(main.includes("import { createDocument, createTextLayer, findLayer, updateLayer } from './document.js'"));
  assert.match(main, /import \{ DocumentHistory \} from '\.\/history\.js'/);
  assert.match(main, /import \{ createDocumentRasterSurfaces \} from '\.\/raster\.js'/);
  assert.match(main, /import \{ composeDocument \} from '\.\/compositor\.js'/);
  assert.match(main, /import \{ drawTextLayer \} from '\.\/text\.js'/);
  assert.match(main, /import \{ hitTestTextLayer, transformTextLayer \} from '\.\/text-geometry\.js'/);
  assert.match(main, /import \{ resolveTextInteraction \} from '\.\/text-interaction\.js'/);
  assert.match(main, /new DrawingEngine\(\{\s*getActiveRasterLayer:/);
});

test('text selection and transform handles stay on an export-excluded overlay', () => {
  assert.match(markup, /id="selection-overlay"/);
  assert.match(styles, /#selection-overlay[^}]*pointer-events:\s*none/s);
  assert.match(main, /renderSelectionOverlay\(/);
  assert.match(main, /transformTextLayer\(/);
  assert.match(main, /resolveTextInteraction\(/);
  assert.match(textInteractionSource, /getTextHandleAtPoint\(/);
  assert.match(main, /drago:text-edit-request/);
});

test('new text creation and object transforms each commit a single undoable history command', () => {
  assert.match(main, /label:\s*['"]Criar texto['"]/);
  assert.match(main, /pushTextCommand\(['"]Transformar texto['"]/);
  assert.match(main, /documentHistory\.push\(/);
  assert.match(main, /state\.textCreation/);
  assert.match(main, /state\.textTransform/);
});

test('raster painting and text edits render through one document compositor', () => {
  assert.match(main, /function renderDocument\(/);
  assert.match(main, /composeDocument\(documentModel, rasterSurfaces, displayContext, \(layer, context\) => drawTextLayer\(context, layer, \{applyOpacity:false\}\)\)/);
  assert.match(main, /onDocumentDirty:\s*\(\)\s*=>\s*renderDocument\(\)/);
});


test('text inspector exposes editable content and every approved typography control', () => {
  for (const id of ['text-inspector','text-content','text-font-family','text-font-size','text-font-weight','text-italic','text-color','text-align','text-line-height','text-letter-spacing','text-commit','text-cancel']) {
    assert.match(markup, new RegExp('id="' + id + '"'));
  }
  assert.match(markup, /<textarea id="text-content"/);
  assert.match(markup, /<datalist id="text-font-families"/);
  assert.match(markup, /Georgia, serif/);
  assert.match(markup, /Courier New, monospace/);
});

test('text inspector commits one edit session and supports cancel and double-click editing', () => {
  assert.match(main, /import \{ createTextPanel \} from '\.\/text-panel\.js'/);
  assert.match(main, /updateTextLayer:\(layerId, patch\) =>/);
  assert.match(main, /updateLayer\(documentModel, layerId, patch\)/);
  assert.match(main, /commitEdit:\(before, after\) =>/);
  assert.match(main, /textPanel\?\.beginEdit\(\)/);
  assert.match(main, /textPanel\?\.commit\(\)/);
  assert.match(markup, /id="text-cancel"/);
  assert.match(main, /canvas\.addEventListener\('dblclick'/);
});

test('pending text edits are committed before autosave, export, and replacing a document', () => {
  assert.match(main, /async function saveNow\(\)\s*\{\s*textPanel\?\.commit\(\)/);
  assert.match(main, /\$\('#export-button'\)\.addEventListener\('click', async \(\) => \{\s*textPanel\?\.commit\(\)/);
  assert.match(main, /function newDocument\(\)\s*\{\s*if \(!window\.confirm\([\s\S]*?textPanel\?\.commit\(\)/);
  assert.match(main, /function importImageAsDocument\(image, name\)\s*\{\s*textPanel\?\.commit\(\)/);
  assert.match(main, /createDocumentFromImage\(image, \{name\}\)/);
});

test('typing in inspector fields suppresses drawing shortcuts and mobile text fields remain reachable', () => {
  assert.match(main, /const editing=target instanceof HTMLInputElement\|\|target instanceof HTMLTextAreaElement\|\|target\?\.isContentEditable/);
  assert.match(styles, /\.text-control textarea[^}]*resize:vertical/);
  assert.match(styles, /@media\(max-width:820px\)\{\.text-section\{grid-column:1\/-1\}\}/);
});


test('layer panel is reachable in the inspector and provides compact responsive layer controls', () => {
  assert.ok(markup.includes('id="layer-panel"'));
  for (const action of ['add-raster','select','toggle-visible','toggle-lock','move-up','move-down','duplicate','delete','rename']) {
    assert.ok(layerPanelSource.includes('data-layer-action="' + action + '"') || layerPanelSource.includes("actionButton('" + action + "'") || action === 'select');
  }
  assert.ok(styles.includes('.layer-list'));
  assert.ok(styles.includes('.layer-row-actions'));
  assert.ok(styles.includes('@media(max-width:820px){.layer-manager-section'));
});

test('layer commands share document history and keep raster canvas surfaces undoable', () => {
  assert.ok(main.includes("import { LayerManager } from './layer-manager.js'"));
  assert.ok(main.includes("import { createLayerPanel } from './layer-panel.js'"));
  assert.ok(main.includes('new LayerManager({'));
  assert.ok(main.includes('layerManager.history = documentHistory'));
  assert.ok(main.includes("case 'duplicate':"));
  assert.ok(main.includes("case 'preview-opacity':"));
  assert.ok(main.includes("case 'commit-opacity':"));
  assert.ok(main.includes("case 'delete':"));
});


test('autosave stores a schema-v2 document with independent raster layer blobs instead of a flattened canvas', () => {
  assert.ok(main.includes("import { serializeProject, migrateLegacyAutosave, hydrateProject, createDocumentFromImage, exportProjectPNG } from './project-io.js'"));
  assert.match(main, /serializeProject\(documentModel, rasterSurfaces\)/);
  const save = main.slice(main.indexOf('async function saveNow'), main.indexOf('function scheduleAutosave'));
  assert.doesNotMatch(save, /canvas\.toBlob/);
  assert.doesNotMatch(save, /createAutosaveRecord/);
});

test('legacy autosaves are migrated only after successful decode and hydration', () => {
  const restore = main.slice(main.indexOf('async function restoreAutosave'), main.indexOf("$('#open-button')"));
  assert.match(restore, /record\.schemaVersion !== 2/);
  assert.match(restore, /migrateLegacyAutosave\(record, \{decodeBlob:loadImage\}\)/);
  assert.match(restore, /hydrateProject\(versionedRecord, \{decodeBlob:loadImage\}\)/);
  assert.ok(restore.indexOf('hydrateProject') < restore.indexOf('projectStore.save(versionedRecord)'));
  assert.match(restore, /projectStore\.save\(versionedRecord\)/);
});

test('project replacement commits any active opacity drag before resetting the shared timeline', () => {
  assert.match(main, /function replaceDocument\(nextDocument, nextSurfaces = null\)\s*\{\s*layerManager\?\.commitOpacityEdit\(\)/);
  assert.match(main, /layerManager\.history = documentHistory/);
});


test('PNG export composes all visible document layers at native resolution without editor overlays', () => {
  assert.match(main, /exportProjectPNG\(documentModel, rasterSurfaces\)/);
  assert.ok(main.includes("import { serializeProject, migrateLegacyAutosave, hydrateProject, createDocumentFromImage, exportProjectPNG } from './project-io.js'"));
  const exportHandler = main.slice(main.indexOf("$('#export-button')"), main.indexOf("$('#zoom-in')"));
  assert.match(exportHandler, /await exportProjectPNG\(documentModel, rasterSurfaces\)/);
  assert.doesNotMatch(exportHandler, /canvas\.toBlob/);
  assert.match(main, /drawTextLayer\(context, layer, \{applyOpacity:false\}\)/);
});

test('editable text opacity is not multiplied twice by both the compositor and text renderer', () => {
  assert.match(main, /composeDocument\(documentModel, rasterSurfaces, displayContext, \(layer, context\) => drawTextLayer\(context, layer, \{applyOpacity:false\}\)\)/);
});


test('offline app shell caches every module imported by the layered editor', () => {
  for (const path of [
    'src/document.js','src/raster.js','src/compositor.js','src/history.js',
    'src/text.js','src/text-geometry.js','src/text-interaction.js','src/text-panel.js',
    'src/history-shortcuts.js','src/layer-manager.js','src/layer-panel.js','src/project-io.js'
  ]) {
    assert.ok(serviceWorker.includes(path), 'Missing offline cache entry: ' + path);
  }
  assert.match(serviceWorker, /drago-paint-studio-v11/);
});

test('native document workflow no longer exposes the flattened-canvas engine bridge', () => {
  assert.doesNotMatch(main, /legacyCanvasMode|engine\.setDocumentSize\(|engine\.drawImage\(/);
  assert.match(main, /engine\.syncActiveRasterLayer\(\)/);
});


test('text rotation handle keeps its document-space offset aligned at every zoom level', () => {
  assert.match(main, /-layer\.height \/ 2 - 28/);
  assert.doesNotMatch(main, /layer\.height \/ 2 - 28 \* zoomScale/);
});


test('the left tool rail is the single source of tool selection and the inspector is contextual', () => {
  assert.match(markup, /<aside class="tool-rail"[^>]*aria-label="Ferramentas de desenho"/);
  assert.doesNotMatch(markup, /id="brush-presets"|data-preset=/);
  assert.match(markup, /id="text-tool-help"/);
  assert.match(main, /inspector\.dataset\.activeTool\s*=\s*state\.tool/);
  assert.match(main, /textHelp\.hidden\s*=\s*state\.tool\s*!==\s*'text'\s*\|\|/);
  assert.match(main, /\$\$\('\.tool-button\[data-tool\]'\)\.forEach/);
  assert.match(styles, /\.inspector\[data-active-tool="text"\] \.settings-section/);
});

test('text controls are placed immediately after the layer manager and before brush controls', () => {
  const layers = markup.indexOf('id="layer-panel"');
  const text = markup.indexOf('id="text-inspector"');
  const brush = markup.indexOf('settings-section"');
  assert.ok(layers >= 0 && text > layers && brush > text);
  assert.match(markup, /Clique para selecionar o texto como objeto/);
});


test('switching tools commits pending text editing and selection handles stay contextual', () => {
  const toolSwitch = main.slice(main.indexOf('function setTool('), main.indexOf('function setColor('));
  assert.match(toolSwitch, /if \(state\.tool !== tool\) textPanel\?\.commit\(\)/);
  assert.match(toolSwitch, /renderSelectionOverlay\(\)/);
  assert.doesNotMatch(toolSwitch, /textPanel\?\.beginEdit\(\)/);
  const overlay = main.slice(main.indexOf('function renderSelectionOverlay('), main.indexOf('function renderDocument('));
  assert.match(overlay, /if \(state\.tool !== 'text'\) return/);
});


test('single-click selection stays in object mode; only double-click enters text editing', () => {
  const toolSwitch = main.slice(main.indexOf('function setTool('), main.indexOf('function setColor('));
  assert.doesNotMatch(toolSwitch, /textPanel\?\.beginEdit\(\)/);
  const finish = main.slice(main.indexOf('function finishTextInteraction('), main.indexOf('function finishPointer('));
  assert.doesNotMatch(finish, /!transform\.moved[\s\S]*?textPanel\?\.beginEdit\(\)/);
  const pointer = main.slice(main.indexOf('function beginTextInteraction('), main.indexOf('function updateTextCreation('));
  assert.match(pointer, /resolveTextInteraction\(/);
  assert.match(pointer, /state\.textTransform/);
  const doubleClick = main.slice(main.indexOf("canvas.addEventListener('dblclick'"), main.indexOf("canvas.addEventListener('contextmenu'"));
  assert.match(doubleClick, /state\.tool !== 'text'/);
  assert.match(doubleClick, /textPanel\?\.beginEdit\(\)/);
});


test('global undo and redo shortcuts run before the text-input focus guard', () => {
  const keydown = main.slice(main.indexOf("window.addEventListener('keydown'"), main.indexOf("window.addEventListener('keyup'"));
  assert.match(main, /import \{ handleHistoryShortcut \} from '\.\/history-shortcuts\.js'/);
  assert.ok(keydown.indexOf('handleHistoryShortcut(event') < keydown.indexOf('if (editing) return;'));
  assert.match(keydown, /commitPending:\(\) => textPanel\?\.commit\(\)/);
  assert.match(keydown, /undo:\(\) => engine\.undo\(\)/);
  assert.match(keydown, /redo:\(\) => engine\.redo\(\)/);
  assert.match(keydown, /const resumeTextEditing = event\.target\?\.id === 'text-content'/);
  assert.match(keydown, /if \(resumeTextEditing\) textPanel\?\.beginEdit\(\)/);
});


test('content editor is hidden in object mode while typography settings remain available', () => {
  assert.match(markup, /class="text-control text-control-wide text-content-control" for="text-content"/);
  assert.match(styles, /#text-inspector:not\(\[data-editing="true"\]\) \.text-content-control/);
  assert.match(styles, /#text-inspector:not\(\[data-editing="true"\]\) \.text-edit-actions/);
  assert.match(textPanelSource, /root\.dataset\.editing = 'true'/);
  assert.match(textPanelSource, /root\.dataset\.editing = 'false'/);
  assert.match(markup, /dê duplo clique para editar o conteúdo/);
});

test('canvas startup does not bind events to the removed legacy brush preset container', () => {
  assert.doesNotMatch(markup, /id="brush-presets"/);
  assert.doesNotMatch(main, /\$\('#brush-presets'\)\.addEventListener/);
  assert.match(main, /\$\('#zoom-in'\)\.addEventListener/);
  assert.match(main, /\$\('#zoom-out'\)\.addEventListener/);
  assert.match(main, /viewport\.addEventListener\('wheel'/);
});


test('rectangle and ellipse are real tools with dedicated keyboard shortcuts', () => {
  assert.match(markup, /data-tool="rectangle"/);
  assert.match(markup, /data-tool="ellipse"/);
  assert.match(main, /rectangle:'Retângulo'/);
  assert.match(main, /ellipse:'Elipse'/);
  assert.match(main, /r:'rectangle'/);
  assert.match(main, /o:'ellipse'/);
});

test('shape tools inherit the last paint tool and route pointer gestures through preview and commit', () => {
  assert.match(main, /state\.tool === 'rectangle' \|\| state\.tool === 'ellipse'/);
  assert.match(main, /engine\.beginShape\(state\.tool, point\)/);
  assert.match(main, /engine\.updateShape\(point, \{constrain:event\.shiftKey\}\)/);
  assert.match(main, /engine\.endShape\(point, \{constrain:event\.shiftKey\}\)/);
  assert.match(main, /engine\.cancelShape\(\)/);
  assert.ok(main.includes('if (cancel) committed = engine.cancelShape()'));
});

test('basic shape tools invalidate the old offline cache', () => {
  assert.match(serviceWorker, /CACHE_NAME=['"]drago-paint-studio-v11['"]/);
});


test('shape tools preserve the selected paint style and cancel safely when switching tools mid-gesture', () => {
  const brush = main.slice(main.indexOf('function applyBrush()'), main.indexOf('function syncToolInspector()'));
  assert.match(brush, /state\.tool === 'rectangle' \|\| state\.tool === 'ellipse'/);
  const switchTool = main.slice(main.indexOf('function setTool('), main.indexOf('function setColor('));
  assert.match(switchTool, /engine\.shapeState && state\.activePointer !== null/);
  assert.match(switchTool, /engine\.cancelShape\(\)/);
});
