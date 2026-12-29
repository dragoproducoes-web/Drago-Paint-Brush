import { DrawingEngine } from './engine.js';
import { sanitizeFilename } from './core.js';
import { clampZoom, pointerToCanvasPoint, zoomScrollOffset, canvasStageSize, scrollViewportByWheel } from './viewport.js';
import { ProjectStore } from './storage.js';
import { serializeProject, migrateLegacyAutosave, hydrateProject, createDocumentFromImage, exportProjectPNG } from './project-io.js';
import { createDocument, createTextLayer, findLayer, updateLayer } from './document.js';
import { createDocumentRasterSurfaces } from './raster.js';
import { DocumentHistory } from './history.js';
import { composeDocument } from './compositor.js';
import { drawTextLayer } from './text.js';
import { hitTestTextLayer, transformTextLayer } from './text-geometry.js';
import { resolveTextInteraction } from './text-interaction.js';
import { createTextPanel } from './text-panel.js';
import { LayerManager } from './layer-manager.js';
import { createLayerPanel } from './layer-panel.js';
import { handleHistoryShortcut } from './history-shortcuts.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const canvas = $('#drawing-canvas');
const displayContext = canvas.getContext('2d', { willReadFrequently: true });
const viewport = $('#canvas-viewport');
const paperFrame = $('#paper-frame');
const previewCanvas = $('#drawing-preview');
const selectionOverlay = $('#selection-overlay');
const selectionContext = selectionOverlay.getContext('2d');
const stageInner = $('.stage-inner');
const projectStore = new ProjectStore();
const toolLabels = {
  brush:'Pincel', pencil:'Lápis', marker:'Marcador', charcoal:'Carvão',
  eraser:'Borracha', line:'Linha', rectangle:'Retângulo', ellipse:'Elipse', eyedropper:'Conta-gotas', text:'Texto'
};
let documentModel = createDocument();
let rasterSurfaces = createDocumentRasterSurfaces(documentModel);
let engine = null;
let textPanel = null;
let layerManager = null;
let layerPanel = null;
let textIdCounter = 0;

const state = {
  tool:'brush', lastPaintTool:'brush', size:24, opacity:.9, smoothing:.18,
  color:'#20242c', pressure:true, zoom:1, spaceDown:false, activePointer:null,
  pan:null, projectName:'Sem título', autoFit:false, autosaveTimer:null,
  saving:false, saveAgain:false, textCreation:null, textTransform:null
};

function setStatus(message) {
  $('#status-message').textContent = message;
}

function updateInfo() {
  $('#document-title').textContent = state.projectName;
  $('#canvas-context-title').textContent = state.projectName === 'Sem título' ? 'Untitled canvas' : state.projectName;
  $('#document-dimensions').textContent = `${canvas.width.toLocaleString('pt-BR')} × ${canvas.height.toLocaleString('pt-BR')} px`;
  $('#active-tool-status').textContent = toolLabels[state.tool] || 'Pincel';
  $('#active-tool-name').textContent = `01 / ${(toolLabels[state.tool] || 'Pincel').toLocaleUpperCase('pt-BR')}`;
}

function updateHistory() {
  if (!engine) return;
  $('#undo-button').disabled = !engine.history.canUndo;
  $('#redo-button').disabled = !engine.history.canRedo;
}

function renderSelectionOverlay() {
  selectionContext.clearRect(0, 0, selectionOverlay.width, selectionOverlay.height);
  if (state.tool !== 'text') return;
  const layer = findLayer(documentModel, documentModel.selectedLayerId);
  if (!layer || layer.type !== 'text' || !layer.visible) return;

  const zoomScale = 1 / Math.max(.15, state.zoom);
  const centerX = layer.x + layer.width / 2;
  const centerY = layer.y + layer.height / 2;
  selectionContext.save();
  selectionContext.translate(centerX, centerY);
  selectionContext.rotate(layer.rotation);
  selectionContext.lineWidth = zoomScale;
  selectionContext.strokeStyle = '#80b4ee';
  selectionContext.setLineDash([5 * zoomScale, 3 * zoomScale]);
  selectionContext.strokeRect(-layer.width / 2, -layer.height / 2, layer.width, layer.height);
  selectionContext.setLineDash([]);
  selectionContext.beginPath();
  selectionContext.moveTo(0, -layer.height / 2);
  selectionContext.lineTo(0, -layer.height / 2 - 28);
  selectionContext.stroke();
  const radius = 4 * zoomScale;
  const handles = [
    [-layer.width / 2, -layer.height / 2],
    [0, -layer.height / 2],
    [layer.width / 2, -layer.height / 2],
    [layer.width / 2, 0],
    [layer.width / 2, layer.height / 2],
    [0, layer.height / 2],
    [-layer.width / 2, layer.height / 2],
    [-layer.width / 2, 0],
    [0, -layer.height / 2 - 28]
  ];
  for (const [x, y] of handles) {
    selectionContext.beginPath();
    selectionContext.arc(x, y, radius, 0, Math.PI * 2);
    selectionContext.fillStyle = '#f4f7fb';
    selectionContext.fill();
    selectionContext.strokeStyle = '#447caf';
    selectionContext.stroke();
  }
  selectionContext.restore();
}

function renderDocument() {
  composeDocument(documentModel, rasterSurfaces, displayContext, (layer, context) => drawTextLayer(context, layer, {applyOpacity:false}));
  renderSelectionOverlay();
}

function activeRasterLayer() {
  const layer = findLayer(documentModel, documentModel.activeRasterLayerId);
  const surface = layer ? rasterSurfaces.get(layer.id) : null;
  if (!layer || layer.type !== 'raster' || !surface) return null;
  return {
    id:layer.id, name:layer.name, canvas:surface.canvas,
    context:surface.context, locked:layer.locked
  };
}

let documentHistory = new DocumentHistory({ onChange:updateHistory });
layerManager = new LayerManager({
  getDocument:() => documentModel,
  getRasterSurfaces:() => rasterSurfaces,
  history:documentHistory,
  onChange:() => {
    renderDocument();
    textPanel?.render();
    layerPanel?.render();
    syncToolInspector();
    updateHistory();
  },
  onPreview:() => renderDocument()
});
engine = new DrawingEngine({
  getActiveRasterLayer:activeRasterLayer,
  history:documentHistory,
  previewCanvas,
  onDocumentDirty:() => renderDocument()
});

function syncCanvasDisplay() {
  const width = Math.round(canvas.width * state.zoom);
  const height = Math.round(canvas.height * state.zoom);
  paperFrame.style.width = `${width}px`;
  paperFrame.style.height = `${height}px`;
  for (const surface of [canvas, previewCanvas, selectionOverlay]) {
    surface.style.width = `${width}px`;
    surface.style.height = `${height}px`;
  }
  const stageSize = canvasStageSize(width, height, viewport.clientWidth, viewport.clientHeight);
  stageInner.style.width = `${stageSize.width}px`;
  stageInner.style.height = `${stageSize.height}px`;
  $('#zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
  updateInfo();
  renderSelectionOverlay();
}

function fitToViewport() {
  const width = Math.max(180, viewport.clientWidth - 104);
  const height = Math.max(180, viewport.clientHeight - 104);
  state.zoom = clampZoom(Math.min(1, width / canvas.width, height / canvas.height));
  state.autoFit = true;
  syncCanvasDisplay();
  viewport.scrollLeft = 0;
  viewport.scrollTop = 0;
}

function setZoom(value, event = null) {
  const old = state.zoom, next = clampZoom(value);
  if (Math.abs(next - old) < .001) return;
  const rect = viewport.getBoundingClientRect();
  const x = event ? event.clientX - rect.left : rect.width / 2;
  const y = event ? event.clientY - rect.top : rect.height / 2;
  const left = viewport.scrollLeft, top = viewport.scrollTop;
  state.zoom = next; state.autoFit = false; syncCanvasDisplay();
  requestAnimationFrame(() => {
    viewport.scrollLeft = zoomScrollOffset(left, x, old, next);
    viewport.scrollTop = zoomScrollOffset(top, y, old, next);
  });
}

function applyBrush() {
  engine.setBrush({
    tool:state.tool === 'eyedropper' || state.tool === 'line' || state.tool === 'rectangle' || state.tool === 'ellipse' || state.tool === 'text' ? state.lastPaintTool : state.tool,
    size:state.size, opacity:state.opacity, smoothing:state.smoothing,
    color:state.color, pressure:state.pressure
  });
}

function syncToolInspector() {
  const inspector = $('.inspector');
  if (inspector) inspector.dataset.activeTool = state.tool;
  const selected = findLayer(documentModel, documentModel.selectedLayerId);
  const textHelp = $('#text-tool-help');
  if (textHelp) textHelp.hidden = state.tool !== 'text' || selected?.type === 'text';
}

function setTool(tool) {
  if (!toolLabels[tool]) return;
  if (engine.shapeState && state.activePointer !== null) {
    const pointerId = state.activePointer;
    engine.cancelShape();
    state.activePointer = null;
    if (canvas.hasPointerCapture?.(pointerId)) canvas.releasePointerCapture(pointerId);
  }
  if (state.tool !== tool) textPanel?.commit();
  state.tool = tool;
  renderSelectionOverlay();
  if (tool !== 'eyedropper' && tool !== 'line' && tool !== 'rectangle' && tool !== 'ellipse' && tool !== 'text') state.lastPaintTool = tool;
  if (tool !== 'eyedropper' && tool !== 'text') applyBrush();
  $$('.tool-button[data-tool]').forEach(button => button.classList.toggle('is-active', button.dataset.tool === tool));
  syncToolInspector();
  updateInfo();
  setStatus(`${toolLabels[tool]} selecionado`);
}

function setColor(color) {
  state.color = color;
  $('#color-picker').value = color;
  $('#color-hex').textContent = color.toUpperCase();
  $('.color-well').style.setProperty('--selected-color', color);
  $$('.swatch').forEach(button => button.classList.toggle('is-selected', button.dataset.color.toLowerCase() === color.toLowerCase()));
  applyBrush();
}

async function saveNow() {
  textPanel?.commit();
  layerManager?.commitOpacityEdit();
  clearTimeout(state.autosaveTimer);
  if (state.saving) { state.saveAgain = true; return; }
  state.saving = true;
  try {
    const record = await serializeProject(documentModel, rasterSurfaces);
    const saved = await projectStore.save(record);
    setStatus(saved ? `Salvo neste dispositivo · ${new Date(record.updatedAt).toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit'})}` : 'Armazenamento local indisponível · exporte o PNG para guardar');
  } catch (error) {
    setStatus(error?.message || 'Falha no salvamento local · exporte o PNG para guardar');
  } finally {
    state.saving = false;
    if (state.saveAgain) { state.saveAgain = false; scheduleAutosave(); }
  }
}

function scheduleAutosave() {
  clearTimeout(state.autosaveTimer);
  setStatus('Alterações pendentes · salvamento local');
  state.autosaveTimer = setTimeout(saveNow, 700);
}

function canvasPoint(event) {
  const point = pointerToCanvasPoint(event.clientX, event.clientY, canvas.getBoundingClientRect(), canvas.width, canvas.height);
  if (!point) return null;
  return {...point, pressure:event.pointerType === 'pen' && Number.isFinite(event.pressure) && event.pressure > 0 ? event.pressure : 1};
}

function pickColor(point) {
  try {
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(point.x)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(point.y)));
    const [r,g,b] = displayContext.getImageData(x,y,1,1).data;
    setColor('#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join(''));
    setTool(state.lastPaintTool);
    setStatus('Cor capturada da tela');
  } catch { setStatus('Não foi possível capturar essa cor'); }
}

function cloneTextLayer(layer) {
  return { ...layer };
}

function nextTextId() {
  textIdCounter += 1;
  return `text-${Date.now().toString(36)}-${textIdCounter.toString(36)}`;
}

function visibleTextAt(point) {
  return [...documentModel.layers].reverse().find(layer =>
    layer.type === 'text' && layer.visible && hitTestTextLayer(point, layer)
  ) ?? null;
}

function pushTextCommand(label, layerId, before, after) {
  const byteSize = (JSON.stringify(before).length + JSON.stringify(after).length) * 2;
  documentHistory.push({
    label, byteSize,
    undo:() => {
      const layer = findLayer(documentModel, layerId);
      if (layer) Object.assign(layer, before);
      renderDocument();
      layerPanel?.render();
      textPanel?.render();
    },
    redo:() => {
      const layer = findLayer(documentModel, layerId);
      if (layer) Object.assign(layer, after);
      renderDocument();
      layerPanel?.render();
      textPanel?.render();
    }
  });
}

textPanel = createTextPanel({
  root:$('#text-inspector'),
  getSelectedTextLayer:() => {
    const layer = findLayer(documentModel, documentModel.selectedLayerId);
    return layer?.type === 'text' ? layer : null;
  },
  updateTextLayer:(layerId, patch) => {
    const updated = updateLayer(documentModel, layerId, patch);
    if (updated) renderDocument();
    return updated;
  },
  commitEdit:(before, after) => {
    pushTextCommand('Editar texto', before.id, before, after);
    scheduleAutosave();
  },
  onDirty:() => renderDocument()
});
textPanel.render();

function executeLayerCommand(action, args = {}) {
  textPanel?.commit();
  let result = false;
  switch (action) {
    case 'add-raster':
      result = layerManager.addRaster();
      break;
    case 'duplicate':
      result = layerManager.duplicate(args.layerId);
      break;
    case 'rename':
      result = layerManager.rename(args.layerId, args.name);
      break;
    case 'move-up':
      result = layerManager.move(args.layerId, 'up');
      break;
    case 'move-down':
      result = layerManager.move(args.layerId, 'down');
      break;
    case 'toggle-visible':
      result = layerManager.toggleVisible(args.layerId);
      break;
    case 'toggle-lock':
      result = layerManager.toggleLock(args.layerId);
      break;
    case 'delete':
      result = layerManager.delete(args.layerId);
      break;
    case 'preview-opacity':
      result = layerManager.previewOpacity(args.layerId, args.opacity);
      return result;
    case 'commit-opacity':
      result = layerManager.commitOpacityEdit(args.layerId);
      break;
    default:
      return false;
  }
  if (result) {
    setStatus('Camadas atualizadas');
    scheduleAutosave();
  }
  return Boolean(result);
}

layerPanel = createLayerPanel({
  root:$('#layer-panel'),
  getDocument:() => documentModel,
  selectLayer:layerId => {
    textPanel?.commit();
    const selected = layerManager.selectLayer(layerId);
    if (selected) syncToolInspector();
    return selected;
  },
  executeLayerCommand
});
layerPanel.render();

function beginTextInteraction(point, event) {
  textPanel?.commit();
  const interaction = resolveTextInteraction(
    point, documentModel.layers, documentModel.selectedLayerId, Math.max(7, 11 / state.zoom)
  );

  if (interaction) {
    const layer = interaction.layer;
    documentModel.selectedLayerId = layer.id;
    if (!layer.locked) {
      state.textTransform = {
        layerId:layer.id, handle:interaction.handle, startPoint:{x:point.x,y:point.y},
        original:cloneTextLayer(layer), moved:false
      };
      state.activePointer = event.pointerId;
      canvas.setPointerCapture?.(event.pointerId);
    }
    renderDocument();
    layerPanel?.render();
    textPanel?.render();
    syncToolInspector();
    return;
  }

  const width = Math.min(480, documentModel.width);
  const height = Math.min(160, documentModel.height);
  const layer = createTextLayer({
    id:nextTextId(),
    name:`Texto ${textIdCounter}`,
    text:'Texto',
    x:Math.min(Math.max(0, point.x), documentModel.width - width),
    y:Math.min(Math.max(0, point.y), documentModel.height - height),
    width,
    height
  });
  const index = documentModel.layers.length;
  const previousSelected = documentModel.selectedLayerId;
  documentModel.layers.push(layer);
  documentModel.selectedLayerId = layer.id;
  state.textCreation = {
    layerId:layer.id, index, layer, previousSelected,
    startPoint:{x:point.x,y:point.y}, original:cloneTextLayer(layer), moved:false
  };
  state.activePointer = event.pointerId;
  canvas.setPointerCapture?.(event.pointerId);
  renderDocument();
  layerPanel?.render();
  textPanel?.render();
  syncToolInspector();
}

function textCursorAtPoint(point) {
  const interaction = resolveTextInteraction(
    point, documentModel.layers, documentModel.selectedLayerId, Math.max(7, 11 / state.zoom)
  );
  if (!interaction) return 'crosshair';
  if (interaction.layer.locked) return 'not-allowed';
  const cursors = {
    move:'move',
    rotate:'grab',
    left:'ew-resize',
    right:'ew-resize',
    top:'ns-resize',
    bottom:'ns-resize',
    'top-left':'nwse-resize',
    'bottom-right':'nwse-resize',
    'top-right':'nesw-resize',
    'bottom-left':'nesw-resize'
  };
  return cursors[interaction.handle] ?? 'move';
}

function updateTextCreation(point) {
  const creation = state.textCreation;
  if (!creation || !point) return;
  const dx = point.x - creation.startPoint.x;
  const dy = point.y - creation.startPoint.y;
  if (Math.hypot(dx, dy) <= 3 && !creation.moved) return;
  creation.moved = true;
  const x = Math.min(creation.startPoint.x, point.x);
  const y = Math.min(creation.startPoint.y, point.y);
  const right = Math.max(creation.startPoint.x, point.x);
  const bottom = Math.max(creation.startPoint.y, point.y);
  const layer = findLayer(documentModel, creation.layerId);
  if (!layer) return;
  layer.x = Math.min(documentModel.width - 1, Math.max(0, x));
  layer.y = Math.min(documentModel.height - 1, Math.max(0, y));
  layer.width = Math.max(1, Math.min(documentModel.width - layer.x, right - x));
  layer.height = Math.max(1, Math.min(documentModel.height - layer.y, bottom - y));
  renderDocument();
}

function updateTextTransform(point) {
  const transform = state.textTransform;
  if (!transform || !point) return;
  const layer = findLayer(documentModel, transform.layerId);
  if (!layer) return;
  const next = transformTextLayer(
    transform.original, transform.handle, transform.startPoint, point
  );
  if (!next) return;
  Object.assign(layer, next);
  transform.moved = Math.hypot(point.x - transform.startPoint.x, point.y - transform.startPoint.y) > 0.5;
  renderDocument();
}

function finishTextInteraction(cancel = false) {
  if (state.textCreation) {
    const creation = state.textCreation;
    const layer = findLayer(documentModel, creation.layerId);
    state.textCreation = null;
    if (cancel) {
      documentModel.layers = documentModel.layers.filter(item => item.id !== creation.layerId);
      documentModel.selectedLayerId = creation.previousSelected;
    } else if (layer) {
      const after = cloneTextLayer(layer);
      const savedIndex = creation.index;
      const layerId = layer.id;
      const previousSelected = creation.previousSelected;
      const insert = () => {
        const current = findLayer(documentModel, layerId);
        if (current) return;
        documentModel.layers.splice(Math.min(savedIndex, documentModel.layers.length), 0, after);
        documentModel.selectedLayerId = layerId;
        renderDocument();
        layerPanel?.render();
        textPanel?.render();
      };
      const remove = () => {
        documentModel.layers = documentModel.layers.filter(item => item.id !== layerId);
        documentModel.selectedLayerId = previousSelected;
        renderDocument();
        layerPanel?.render();
        textPanel?.render();
      };
      documentHistory.push({
        label:'Criar texto', byteSize:JSON.stringify(after).length * 2,
        undo:remove, redo:insert
      });
      textPanel?.render();
      textPanel?.beginEdit();
      setStatus('Texto criado · edite as propriedades no painel');
      scheduleAutosave();
    }
    renderDocument();
    layerPanel?.render();
    textPanel?.render();
    updateHistory();
  }

  if (state.textTransform) {
    const transform = state.textTransform;
    const layer = findLayer(documentModel, transform.layerId);
    state.textTransform = null;
    if (layer) {
      const after = cloneTextLayer(layer);
      if (cancel) Object.assign(layer, transform.original);
      else if (transform.moved && JSON.stringify(transform.original) !== JSON.stringify(after)) {
        pushTextCommand('Transformar texto', transform.layerId, transform.original, after);
        scheduleAutosave();
      }
    }
    renderDocument();
    layerPanel?.render();
    textPanel?.render();
    updateHistory();
  }
  syncToolInspector();
}

function finishPointer(event, cancel = event.type === 'pointercancel') {
  if (state.pan?.pointerId === event.pointerId) {
    state.pan = null;
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    canvas.style.cursor = 'crosshair';
    return;
  }
  if (state.activePointer !== event.pointerId) return;

  if (state.textCreation || state.textTransform) {
    finishTextInteraction(cancel);
  } else {
    const point = canvasPoint(event);
    if (engine.shapeState) {
      let committed = false;
      if (cancel) committed = engine.cancelShape();
      else committed = engine.endShape(point, {constrain:event.shiftKey});
      updateHistory();
      if (committed && !cancel) {
        setStatus('Forma concluída');
        scheduleAutosave();
      }
    } else {
      if (engine.lineState) engine.endLine(point);
      else engine.endStroke();
      updateHistory();
      if (!cancel) {
        setStatus('Traço concluído');
        scheduleAutosave();
      }
    }
  }

  state.activePointer = null;
  if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
}

canvas.addEventListener('pointerdown', event => {
  if (state.spaceDown || event.button === 1) {
    event.preventDefault();
    state.pan = {pointerId:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    canvas.setPointerCapture?.(event.pointerId);
    canvas.style.cursor = 'grabbing';
    return;
  }
  if (event.button !== 0) return;
  const point = canvasPoint(event);
  if (!point) return;
  if (state.tool === 'eyedropper') { pickColor(point); return; }
  event.preventDefault();
  if (state.tool === 'text') {
    beginTextInteraction(point, event);
    return;
  }
  applyBrush();
  const started = state.tool === 'line' ? engine.beginLine(point)
    : state.tool === 'rectangle' || state.tool === 'ellipse' ? engine.beginShape(state.tool, point)
    : engine.beginStroke(point);
  if (started) {
    state.activePointer = event.pointerId;
    canvas.setPointerCapture?.(event.pointerId);
    updateHistory();
  }
});

canvas.addEventListener('pointermove', event => {
  const point = canvasPoint(event);
  if (point) $('#cursor-position').textContent = `${Math.round(point.x)}, ${Math.round(point.y)}`;
  if (state.pan?.pointerId === event.pointerId) {
    viewport.scrollLeft = state.pan.left - (event.clientX - state.pan.x);
    viewport.scrollTop = state.pan.top - (event.clientY - state.pan.y);
    return;
  }
  if (state.activePointer === event.pointerId && point) {
    if (state.textCreation) updateTextCreation(point);
    else if (state.textTransform) updateTextTransform(point);
    else if (engine.shapeState) engine.updateShape(point, {constrain:event.shiftKey});
    else if (engine.lineState) engine.updateLine(point);
    else engine.extendStroke(point);
  } else if (state.tool === 'text' && point) {
    canvas.style.cursor = textCursorAtPoint(point);
  }
});

canvas.addEventListener('pointerup', event => finishPointer(event, false));
canvas.addEventListener('pointercancel', event => finishPointer(event, true));
canvas.addEventListener('lostpointercapture', event => finishPointer(event, true));
canvas.addEventListener('dblclick', event => {
  if (state.tool !== 'text') return;
  const point = canvasPoint(event);
  const layer = point ? visibleTextAt(point) : null;
  if (!layer || layer.locked) return;
  event.preventDefault();
  textPanel?.commit();
  documentModel.selectedLayerId = layer.id;
  renderDocument();
  textPanel?.render();
  textPanel?.beginEdit();
  window.dispatchEvent(new CustomEvent('drago:text-edit-request', {detail:{layerId:layer.id}}));
});
canvas.addEventListener('contextmenu', event => event.preventDefault());

// The left tool rail is the single source of tool selection; preset markup was removed.
$('#tool-rail').addEventListener('click', event => {
  const button = event.target.closest('[data-tool]');
  if (button) setTool(button.dataset.tool);
});
$('#brush-size').addEventListener('input', event => {
  state.size = Number(event.target.value);
  $('#brush-size-value').textContent = `${state.size} px`;
  applyBrush();
});
$('#brush-opacity').addEventListener('input', event => {
  state.opacity = Number(event.target.value) / 100;
  $('#brush-opacity-value').textContent = `${event.target.value}%`;
  applyBrush();
});
$('#brush-stabilization').addEventListener('input', event => {
  state.smoothing = Number(event.target.value) / 100;
  $('#brush-stabilization-value').textContent = `${event.target.value}%`;
  applyBrush();
});
$('#pressure-toggle').addEventListener('change', event => { state.pressure = event.target.checked; applyBrush(); });
$('#color-picker').addEventListener('input', event => setColor(event.target.value));
$('#quick-palette').addEventListener('click', event => {
  const swatch = event.target.closest('[data-color]');
  if (swatch) setColor(swatch.dataset.color);
});

$('#undo-button').addEventListener('click', () => {
  textPanel?.commit();
  if (engine.undo()) {
    renderDocument(); layerPanel?.render(); textPanel?.render(); updateHistory();
    setStatus('Última ação desfeita'); scheduleAutosave();
  }
});
$('#redo-button').addEventListener('click', () => {
  textPanel?.commit();
  if (engine.redo()) {
    renderDocument(); layerPanel?.render(); textPanel?.render(); updateHistory();
    setStatus('Ação refeita'); scheduleAutosave();
  }
});
$('#clear-button').addEventListener('click', () => {
  if (engine.clear()) {
    renderDocument(); updateHistory(); setStatus('Camada ativa limpa'); scheduleAutosave();
  }
});

function replaceDocument(nextDocument, nextSurfaces = null) {
  layerManager?.commitOpacityEdit();
  documentModel = nextDocument;
  rasterSurfaces = nextSurfaces ?? createDocumentRasterSurfaces(documentModel);
  canvas.width = documentModel.width;
  canvas.height = documentModel.height;
  previewCanvas.width = documentModel.width;
  previewCanvas.height = documentModel.height;
  selectionOverlay.width = documentModel.width;
  selectionOverlay.height = documentModel.height;
  state.projectName = documentModel.name;
  state.textCreation = null;
  state.textTransform = null;
  state.activePointer = null;
  engine.syncActiveRasterLayer();
  documentHistory = new DocumentHistory({ onChange:updateHistory });
  engine.history = documentHistory;
  layerManager.history = documentHistory;
  renderDocument();
  layerPanel?.render();
  textPanel?.render();
  syncToolInspector();
  updateHistory();
  syncCanvasDisplay();
}

function newDocument() {
  if (!window.confirm('Criar uma nova tela? O desenho atual será substituído.')) return;
  textPanel?.commit();
  replaceDocument(createDocument());
  state.zoom = 1;
  state.autoFit = false;
  syncCanvasDisplay();
  setStatus('Novo documento criado');
  scheduleAutosave();
}
$('#new-button').addEventListener('click', newDocument);

function loadImage(file) {
  return new Promise((resolve,reject) => {
    const url = URL.createObjectURL(file), image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Formato de imagem inválido.')); };
    image.src = url;
  });
}

function importImageAsDocument(image, name) {
  textPanel?.commit();
  const imported = createDocumentFromImage(image, {name});
  replaceDocument(imported.document, imported.rasterSurfaces);
  return {width:imported.document.width,height:imported.document.height};
}

async function restoreAutosave() {
  const record = await projectStore.load();
  if (!record) return;
  try {
    const migrating = record.schemaVersion !== 2;
    const versionedRecord = migrating
      ? await migrateLegacyAutosave(record, {decodeBlob:loadImage})
      : record;
    const restored = await hydrateProject(versionedRecord, {decodeBlob:loadImage});
    replaceDocument(restored.document, restored.rasterSurfaces);
    state.zoom=1;
    state.autoFit=false;
    syncCanvasDisplay();
    updateHistory();

    if (migrating) {
      const upgraded = await projectStore.save(versionedRecord);
      setStatus(upgraded
        ? `Desenho antigo convertido para camadas · ${restored.document.width} × ${restored.document.height} px`
        : 'Desenho antigo recuperado; não foi possível atualizar o autosave local · exporte o PNG para guardar');
    } else {
      setStatus(`Desenho recuperado · ${restored.document.width} × ${restored.document.height} px`);
    }
  } catch (error) {
    setStatus(error?.message || 'Não foi possível recuperar o último desenho');
  }
}

$('#open-button').addEventListener('click', () => $('#image-input').click());
$('#image-input').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const image = await loadImage(file);
    const dimensions = importImageAsDocument(image, file.name.replace(/\.[^.]+$/, '') || 'Imagem importada');
    syncCanvasDisplay();
    fitToViewport();
    setStatus(`Imagem aberta · ${dimensions.width} × ${dimensions.height} px`);
    scheduleAutosave();
  } catch (error) { setStatus(error.message || 'Falha ao abrir imagem'); }
  finally { event.target.value=''; }
});

$('#export-button').addEventListener('click', async () => {
  textPanel?.commit();
  layerManager?.commitOpacityEdit();
  try {
    const blob = await exportProjectPNG(documentModel, rasterSurfaces);
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href=url; link.download=`${sanitizeFilename(state.projectName)}.png`; link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    setStatus('PNG exportado em resolução original');
  } catch (error) {
    setStatus(error?.message || 'Falha ao preparar o PNG');
  }
});

$('#zoom-in').addEventListener('click',()=>setZoom(state.zoom*1.2));
$('#zoom-out').addEventListener('click',()=>setZoom(state.zoom/1.2));
$('#zoom-value').addEventListener('click',fitToViewport);

viewport.addEventListener('wheel',event=>{
  if (event.ctrlKey||event.metaKey) {
    event.preventDefault();
    setZoom(state.zoom*(event.deltaY<0?1.08:1/1.08),event);
    return;
  }
  if (scrollViewportByWheel(viewport,event.deltaX,event.deltaY,event.deltaMode)) event.preventDefault();
},{passive:false});

window.addEventListener('keydown',event=>{
  const resumeTextEditing = event.target?.id === 'text-content' && state.tool === 'text';
  if (handleHistoryShortcut(event, {
    commitPending:() => textPanel?.commit(),
    undo:() => engine.undo(),
    redo:() => engine.redo(),
    onChange:() => {
      renderDocument();
      layerPanel?.render();
      textPanel?.render();
      updateHistory();
      scheduleAutosave();
    }
  })) {
    if (resumeTextEditing) textPanel?.beginEdit();
    return;
  }
  const target=event.target;
  const editing=target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement||target?.isContentEditable;
  if (editing) return;
  const command=event.ctrlKey||event.metaKey;
  if (event.code==='Space') {
    event.preventDefault(); state.spaceDown=true;
    if(state.activePointer===null)canvas.style.cursor='grab';
    return;
  }
  if (command&&event.key.toLowerCase()==='s') {event.preventDefault();saveNow();return;}
  if (command&&event.key.toLowerCase()==='n') {event.preventDefault();newDocument();return;}
  if (event.key==='+'||event.key==='=') setZoom(state.zoom*1.2);
  if (event.key==='-') setZoom(state.zoom/1.2);
  const tools={b:'brush',p:'pencil',m:'marker',c:'charcoal',e:'eraser',l:'line',r:'rectangle',o:'ellipse',i:'eyedropper',t:'text'};
  if(tools[event.key.toLowerCase()])setTool(tools[event.key.toLowerCase()]);
});

window.addEventListener('keyup',event=>{
  if(event.code==='Space'){state.spaceDown=false;if(!state.pan)canvas.style.cursor='crosshair';}
});

window.addEventListener('blur',()=>{
  state.spaceDown=false;
  if(state.activePointer!==null){
    const event = {pointerId:state.activePointer,type:'pointercancel'};
    finishPointer(event,true);
  }
  state.pan=null;
  canvas.style.cursor='crosshair';
});

function initializeDocumentView() {
  renderDocument();
  engine.setBrush({
    tool:state.tool,size:state.size,opacity:state.opacity,
    smoothing:state.smoothing,color:state.color,pressure:state.pressure
  });
  state.zoom=1;
  state.autoFit=false;
  syncCanvasDisplay();
  restoreAutosave();
}

initializeDocumentView();

if('ResizeObserver'in window){
  const observer=new ResizeObserver(()=>{if(state.autoFit)fitToViewport();else syncCanvasDisplay();});
  observer.observe(viewport);
}
if('serviceWorker'in navigator&&location.protocol.startsWith('http')){
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}
