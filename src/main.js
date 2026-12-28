import { DrawingEngine } from './engine.js';
import { sanitizeFilename } from './core.js';
import { clampZoom, pointerToCanvasPoint, zoomScrollOffset, canvasStageSize, scrollViewportByWheel } from './viewport.js';
import { createAutosaveRecord, ProjectStore } from './storage.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const canvas = $('#drawing-canvas');
const viewport = $('#canvas-viewport');
const paperFrame = $('#paper-frame');
const previewCanvas = $('#drawing-preview');
const stageInner = $('.stage-inner');
const engine = new DrawingEngine(canvas, { previewCanvas });
const projectStore = new ProjectStore();
const toolLabels = { brush:'Pincel', pencil:'Lápis', marker:'Marcador', charcoal:'Carvão', eraser:'Borracha', line:'Linha', eyedropper:'Conta-gotas' };
const state = {
  tool:'brush', lastPaintTool:'brush', size:24, opacity:.9, smoothing:.18,
  color:'#20242c', pressure:true, zoom:1, spaceDown:false, activePointer:null,
  pan:null, projectName:'Sem título', autoFit:false, autosaveTimer:null, saving:false, saveAgain:false
};

function setStatus(message) { $('#status-message').textContent = message; }
function updateInfo() {
  $('#document-title').textContent = state.projectName;
  $('#canvas-context-title').textContent = state.projectName === 'Sem título' ? 'Untitled canvas' : state.projectName;
  $('#document-dimensions').textContent = `${canvas.width.toLocaleString('pt-BR')} × ${canvas.height.toLocaleString('pt-BR')} px`;
  $('#active-tool-status').textContent = toolLabels[state.tool] || 'Pincel';
  $('#active-tool-name').textContent = `01 / ${(toolLabels[state.tool] || 'Pincel').toLocaleUpperCase('pt-BR')}`;
}
function updateHistory() {
  $('#undo-button').disabled = !engine.history.canUndo;
  $('#redo-button').disabled = !engine.history.canRedo;
}
function syncCanvasDisplay() {
  const width = Math.round(canvas.width * state.zoom);
  const height = Math.round(canvas.height * state.zoom);
  paperFrame.style.width = `${width}px`;
  paperFrame.style.height = `${height}px`;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  previewCanvas.style.width = `${width}px`;
  previewCanvas.style.height = `${height}px`;
  const stageSize = canvasStageSize(width, height, viewport.clientWidth, viewport.clientHeight);
  stageInner.style.width = `${stageSize.width}px`;
  stageInner.style.height = `${stageSize.height}px`;
  $('#zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
  updateInfo();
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
    tool:state.tool === 'eyedropper' || state.tool === 'line' ? state.lastPaintTool : state.tool,
    size:state.size, opacity:state.opacity, smoothing:state.smoothing,
    color:state.color, pressure:state.pressure
  });
}
function setTool(tool) {
  if (!toolLabels[tool]) return;
  state.tool = tool;
  if (tool !== 'eyedropper' && tool !== 'line') state.lastPaintTool = tool;
  if (tool !== 'eyedropper') applyBrush();
  $$('[data-tool]').forEach(button => button.classList.toggle('is-active', button.dataset.tool === tool));
  $$('[data-preset]').forEach(button => button.classList.toggle('is-active', button.dataset.preset === tool));
  updateInfo(); setStatus(`${toolLabels[tool]} selecionado`);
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
  clearTimeout(state.autosaveTimer);
  if (state.saving) { state.saveAgain = true; return; }
  state.saving = true;
  try {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) { setStatus('Não foi possível preparar o salvamento local'); return; }
    const record = createAutosaveRecord(blob, canvas.width, canvas.height);
    const saved = await projectStore.save(record);
    setStatus(saved ? `Salvo neste dispositivo · ${new Date(record.updatedAt).toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit'})}` : 'Armazenamento local indisponível · exporte o PNG para guardar');
  } catch { setStatus('Falha no salvamento local · exporte o PNG para guardar'); }
  finally {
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
    const [r,g,b] = engine.context.getImageData(x,y,1,1).data;
    setColor('#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join(''));
    setTool(state.lastPaintTool); setStatus('Cor capturada da tela');
  } catch { setStatus('Não foi possível capturar essa cor'); }
}
function finishPointer(event) {
  if (state.pan?.pointerId === event.pointerId) {
    state.pan = null;
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    canvas.style.cursor = 'crosshair'; return;
  }
  if (state.activePointer !== event.pointerId) return;
  const point = canvasPoint(event);
  if (state.tool === 'line') engine.endLine(point);
  else engine.endStroke();
  state.activePointer = null;
  if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  updateHistory(); setStatus('Traço concluído'); scheduleAutosave();
}
canvas.addEventListener('pointerdown', event => {
  if (state.spaceDown || event.button === 1) {
    event.preventDefault();
    state.pan = {pointerId:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    canvas.setPointerCapture?.(event.pointerId); canvas.style.cursor = 'grabbing'; return;
  }
  if (event.button !== 0) return;
  const point = canvasPoint(event); if (!point) return;
  if (state.tool === 'eyedropper') { pickColor(point); return; }
  event.preventDefault(); applyBrush();
  const started = state.tool === 'line' ? engine.beginLine(point) : engine.beginStroke(point);
  if (started) {
    state.activePointer = event.pointerId;
    canvas.setPointerCapture?.(event.pointerId); updateHistory();
  }
});
canvas.addEventListener('pointermove', event => {
  const point = canvasPoint(event);
  if (point) $('#cursor-position').textContent = `${Math.round(point.x)}, ${Math.round(point.y)}`;
  if (state.pan?.pointerId === event.pointerId) {
    viewport.scrollLeft = state.pan.left - (event.clientX - state.pan.x);
    viewport.scrollTop = state.pan.top - (event.clientY - state.pan.y); return;
  }
  if (state.activePointer === event.pointerId && point) {
    if (state.tool === 'line') engine.updateLine(point);
    else engine.extendStroke(point);
  }
});
canvas.addEventListener('pointerup', finishPointer);
canvas.addEventListener('pointercancel', finishPointer);
canvas.addEventListener('lostpointercapture', event => {
  if (state.activePointer === event.pointerId) {
    engine.endStroke(); state.activePointer = null; updateHistory(); scheduleAutosave();
  }
});
canvas.addEventListener('contextmenu', event => event.preventDefault());

$('#tool-rail').addEventListener('click', event => {
  const button = event.target.closest('[data-tool]'); if (button) setTool(button.dataset.tool);
});
$('#brush-presets').addEventListener('click', event => {
  const button = event.target.closest('[data-preset]'); if (button) setTool(button.dataset.preset);
});
$('#brush-size').addEventListener('input', event => {
  state.size = Number(event.target.value); $('#brush-size-value').textContent = `${state.size} px`; applyBrush();
});
$('#brush-opacity').addEventListener('input', event => {
  state.opacity = Number(event.target.value) / 100; $('#brush-opacity-value').textContent = `${event.target.value}%`; applyBrush();
});
$('#brush-stabilization').addEventListener('input', event => {
  state.smoothing = Number(event.target.value) / 100; $('#brush-stabilization-value').textContent = `${event.target.value}%`; applyBrush();
});
$('#pressure-toggle').addEventListener('change', event => { state.pressure = event.target.checked; applyBrush(); });
$('#color-picker').addEventListener('input', event => setColor(event.target.value));
$('#quick-palette').addEventListener('click', event => {
  const swatch = event.target.closest('[data-color]'); if (swatch) setColor(swatch.dataset.color);
});
$('#undo-button').addEventListener('click', () => {
  if (engine.undo()) { updateHistory(); setStatus('Última ação desfeita'); scheduleAutosave(); }
});
$('#redo-button').addEventListener('click', () => {
  if (engine.redo()) { updateHistory(); setStatus('Ação refeita'); scheduleAutosave(); }
});
$('#clear-button').addEventListener('click', () => {
  engine.clear(); updateHistory(); setStatus('Tela limpa'); scheduleAutosave();
});
function newDocument() {
  if (!window.confirm('Criar uma nova tela? O desenho atual será substituído.')) return;
  engine.setDocumentSize(1400,900); state.projectName='Sem título';
  updateHistory(); state.zoom=1; state.autoFit=false; syncCanvasDisplay(); setStatus('Novo documento criado'); scheduleAutosave();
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
async function restoreAutosave() {
  const record = await projectStore.load();
  if (!record?.blob) return;
  try {
    const image = await loadImage(record.blob), dimensions = engine.drawImage(image);
    state.projectName='Recuperado'; state.zoom=1; state.autoFit=false; syncCanvasDisplay(); updateHistory();
    setStatus(`Desenho recuperado · ${dimensions.width} × ${dimensions.height} px`);
  } catch { setStatus('Não foi possível recuperar o último desenho'); }
}
$('#open-button').addEventListener('click', () => $('#image-input').click());
$('#image-input').addEventListener('change', async event => {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    const image = await loadImage(file), dimensions = engine.drawImage(image);
    state.projectName = file.name.replace(/\.[^.]+$/, '') || 'Imagem importada';
    updateHistory(); syncCanvasDisplay(); fitToViewport();
    setStatus(`Imagem aberta · ${dimensions.width} × ${dimensions.height} px`); scheduleAutosave();
  } catch (error) { setStatus(error.message || 'Falha ao abrir imagem'); }
  finally { event.target.value=''; }
});
$('#export-button').addEventListener('click', () => {
  canvas.toBlob(blob => {
    if (!blob) { setStatus('Falha ao preparar o PNG'); return; }
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href=url; link.download=`${sanitizeFilename(state.projectName)}.png`; link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000); setStatus('PNG exportado');
  },'image/png');
});
$('#zoom-in').addEventListener('click',()=>setZoom(state.zoom*1.2));
$('#zoom-out').addEventListener('click',()=>setZoom(state.zoom/1.2));
$('#zoom-value').addEventListener('click',fitToViewport);
viewport.addEventListener('wheel',event=>{
  if (event.ctrlKey||event.metaKey) {
    event.preventDefault(); setZoom(state.zoom*(event.deltaY<0?1.08:1/1.08),event); return;
  }
  if (scrollViewportByWheel(viewport,event.deltaX,event.deltaY,event.deltaMode)) event.preventDefault();
},{passive:false});
window.addEventListener('keydown',event=>{
  const target=event.target, editing=target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement||target?.isContentEditable;
  const command=event.ctrlKey||event.metaKey;
  if (command&&event.key.toLowerCase()==='z') {
    event.preventDefault(); if(event.shiftKey)engine.redo();else engine.undo();updateHistory();scheduleAutosave();return;
  }
  if (command&&event.key.toLowerCase()==='y') {event.preventDefault();engine.redo();updateHistory();scheduleAutosave();return;}
  if (editing) return;
  if (event.code==='Space') {event.preventDefault();state.spaceDown=true;if(state.activePointer===null)canvas.style.cursor='grab';return;}
  if (command&&event.key.toLowerCase()==='s') {event.preventDefault();saveNow();return;}
  if (command&&event.key.toLowerCase()==='n') {event.preventDefault();newDocument();return;}
  if (event.key==='+'||event.key==='=') setZoom(state.zoom*1.2);
  if (event.key==='-') setZoom(state.zoom/1.2);
  const tools={b:'brush',p:'pencil',m:'marker',c:'charcoal',e:'eraser',l:'line',i:'eyedropper'};
  if(tools[event.key.toLowerCase()])setTool(tools[event.key.toLowerCase()]);
});
window.addEventListener('keyup',event=>{
  if(event.code==='Space'){state.spaceDown=false;if(!state.pan)canvas.style.cursor='crosshair';}
});
window.addEventListener('blur',()=>{
  state.spaceDown=false;
  if(state.activePointer!==null){engine.endStroke();state.activePointer=null;updateHistory();scheduleAutosave();}
  state.pan=null;canvas.style.cursor='crosshair';
});
engine.setBrush({tool:state.tool,size:state.size,opacity:state.opacity,smoothing:state.smoothing,color:state.color,pressure:state.pressure});
state.zoom=1; state.autoFit=false; syncCanvasDisplay(); restoreAutosave();
if('ResizeObserver'in window){
  const observer=new ResizeObserver(()=>{if(state.autoFit)fitToViewport();else syncCanvasDisplay();});observer.observe(viewport);
}
if('serviceWorker'in navigator&&location.protocol.startsWith('http')){
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}
