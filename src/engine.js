import { DEFAULT_BRUSH, interpolateSegment, normalizeBrushSettings, normalizeDocumentSize } from './core.js';
import { DocumentHistory } from './history.js';

const PAPER = '#ffffff';

function isValidPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

function getSnapshotByteSize(snapshot) {
  if (Number.isFinite(snapshot?.data?.byteLength)) return snapshot.data.byteLength;
  if (Number.isFinite(snapshot?.byteLength)) return snapshot.byteLength;
  return 0;
}

export class DrawingEngine {
  constructor(configuration, options = {}) {
    this.legacyCanvasMode = Boolean(configuration && typeof configuration.getContext === 'function');
    this.canvas = null;
    this.context = null;
    this.getActiveRasterLayer = null;
    this.onDocumentDirty = typeof options.onDocumentDirty === 'function' ? options.onDocumentDirty : () => {};

    if (this.legacyCanvasMode) {
      const canvas = configuration;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Canvas 2D context is unavailable.');
      this.canvas = canvas;
      this.context = context;
      this.getActiveRasterLayer = () => ({
        id: 'legacy-canvas-layer',
        canvas: this.canvas,
        context: this.context,
        locked: false
      });
      this.previewCanvas = options.previewCanvas ?? null;
      this.history = options.history ?? new DocumentHistory({ maxBytes: 128 * 1024 * 1024 });
      this.brush = normalizeBrushSettings(DEFAULT_BRUSH);
      this.isDrawing = false;
      this.lastPoint = null;
      this.rawLastPoint = null;
      this.lineState = null;
      this.gestureLayer = null;
      this.gestureBefore = null;
      this.previewContext = this.previewCanvas?.getContext?.('2d') ?? null;
      if (this.previewCanvas) {
        this.previewCanvas.width = canvas.width;
        this.previewCanvas.height = canvas.height;
      }
      this.paintPaper();
      return;
    }

    if (!configuration || typeof configuration.getActiveRasterLayer !== 'function') {
      throw new TypeError('DrawingEngine requires getActiveRasterLayer().');
    }
    this.getActiveRasterLayer = configuration.getActiveRasterLayer;
    this.history = configuration.history ?? new DocumentHistory({ maxBytes: 128 * 1024 * 1024 });
    if (typeof this.history.push !== 'function'
      || typeof this.history.undo !== 'function'
      || typeof this.history.redo !== 'function') {
      throw new TypeError('DrawingEngine requires a document history implementation.');
    }
    this.previewCanvas = configuration.previewCanvas ?? null;
    this.previewContext = this.previewCanvas?.getContext?.('2d') ?? null;
    this.onDocumentDirty = typeof configuration.onDocumentDirty === 'function'
      ? configuration.onDocumentDirty
      : () => {};
    this.brush = normalizeBrushSettings(DEFAULT_BRUSH);
    this.isDrawing = false;
    this.lastPoint = null;
    this.rawLastPoint = null;
    this.lineState = null;
    this.gestureLayer = null;
    this.gestureBefore = null;
    const active = this.resolveActiveRasterLayer();
    this.canvas = active?.canvas ?? null;
    this.context = active?.context ?? null;
    if (this.previewCanvas && this.canvas) {
      this.previewCanvas.width = this.canvas.width;
      this.previewCanvas.height = this.canvas.height;
    }
  }

  resolveActiveRasterLayer() {
    const layer = this.getActiveRasterLayer?.() ?? null;
    if (!layer || typeof layer.id !== 'string' || !layer.id
      || !layer.canvas || typeof layer.canvas.getContext !== 'function'
      || !layer.context || layer.locked === true) {
      return null;
    }
    return layer;
  }

  captureGestureLayer() {
    const layer = this.resolveActiveRasterLayer();
    if (!layer) return false;
    const width = layer.canvas.width;
    const height = layer.canvas.height;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
      || typeof layer.context.getImageData !== 'function'
      || typeof layer.context.putImageData !== 'function') {
      return false;
    }
    this.gestureLayer = layer;
    this.gestureBefore = layer.context.getImageData(0, 0, width, height);
    this.canvas = layer.canvas;
    this.context = layer.context;
    return true;
  }

  finishGesture(label) {
    const layer = this.gestureLayer;
    const before = this.gestureBefore;
    if (!layer || !before) return false;
    const after = layer.context.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
    const byteSize = getSnapshotByteSize(before) + getSnapshotByteSize(after);
    const context = layer.context;
    const command = {
      label,
      byteSize,
      undo: () => context.putImageData(before, 0, 0),
      redo: () => context.putImageData(after, 0, 0)
    };
    const accepted = this.history.push(command);
    this.gestureLayer = null;
    this.gestureBefore = null;
    this.onDocumentDirty('commit');
    return accepted;
  }

  setBrush(settings = {}) {
    this.brush = normalizeBrushSettings({ ...this.brush, ...settings });
    return this.brush;
  }

  beginStroke(point) {
    if (!isValidPoint(point) || this.isDrawing || !this.captureGestureLayer()) return false;
    this.isDrawing = true;
    this.lastPoint = { x: point.x, y: point.y, pressure: point.pressure ?? 1 };
    this.rawLastPoint = this.lastPoint;
    this.configureContext(this.lastPoint.pressure, this.gestureLayer.context);
    this.gestureLayer.context.beginPath();
    this.gestureLayer.context.moveTo(point.x, point.y);
    this.gestureLayer.context.lineTo(point.x + 0.01, point.y);
    this.gestureLayer.context.stroke();
    this.resetContextState(this.gestureLayer.context);
    this.onDocumentDirty('preview');
    return true;
  }

  extendStroke(point) {
    if (!this.isDrawing || this.lineState || !isValidPoint(point) || !this.gestureLayer) return false;
    const context = this.gestureLayer.context;
    const raw = { x: point.x, y: point.y, pressure: point.pressure ?? 1 };
    const smoothing = this.brush.smoothing;
    const amount = 1 - smoothing * 0.35;
    const target = {
      x: this.lastPoint.x + (raw.x - this.lastPoint.x) * amount,
      y: this.lastPoint.y + (raw.y - this.lastPoint.y) * amount,
      pressure: raw.pressure
    };
    const spacing = Math.max(0.75, this.brush.size * (0.14 - smoothing * 0.07));
    const samples = interpolateSegment(this.lastPoint, target, spacing);
    for (const sample of samples.slice(1)) {
      this.configureContext(sample.pressure, context);
      context.beginPath();
      context.moveTo(this.lastPoint.x, this.lastPoint.y);
      context.lineTo(sample.x, sample.y);
      context.stroke();
      this.lastPoint = sample;
    }
    this.rawLastPoint = raw;
    this.resetContextState(context);
    this.onDocumentDirty('preview');
    return true;
  }

  beginLine(point) {
    if (!isValidPoint(point) || this.isDrawing || !this.captureGestureLayer()) return false;
    const start = { x: point.x, y: point.y, pressure: point.pressure ?? 1 };
    this.isDrawing = true;
    this.lineState = { start, end: start };
    this.renderLinePreview();
    this.onDocumentDirty('preview');
    return true;
  }

  updateLine(point) {
    if (!this.lineState || !isValidPoint(point)) return false;
    this.lineState.end = { x: point.x, y: point.y, pressure: point.pressure ?? 1 };
    this.renderLinePreview();
    this.onDocumentDirty('preview');
    return true;
  }

  renderLinePreview() {
    if (!this.lineState) return;
    const { start, end } = this.lineState;
    const context = this.previewContext;
    if (!context) return;
    context.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height);
    this.configureContext(start.pressure, context);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x === start.x && end.y === start.y ? end.x + 0.01 : end.x, end.y);
    context.stroke();
    this.resetContextState(context);
  }

  endLine(point = null) {
    if (!this.lineState || !this.gestureLayer) return false;
    if (isValidPoint(point)) this.updateLine(point);
    const { start, end } = this.lineState;
    if (this.previewContext) {
      this.previewContext.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height);
    }
    const context = this.gestureLayer.context;
    this.configureContext(start.pressure, context);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x === start.x && end.y === start.y ? end.x + 0.01 : end.x, end.y);
    context.stroke();
    this.resetContextState(context);

    this.isDrawing = false;
    this.lineState = null;
    this.lastPoint = null;
    this.rawLastPoint = null;
    this.finishGesture('Linha');
    return true;
  }

  endStroke() {
    if (this.lineState) return this.endLine();
    if (!this.isDrawing || !this.gestureLayer) return false;
    const context = this.gestureLayer.context;
    if (this.rawLastPoint && this.lastPoint
      && (this.rawLastPoint.x !== this.lastPoint.x || this.rawLastPoint.y !== this.lastPoint.y)) {
      this.configureContext(this.rawLastPoint.pressure, context);
      context.beginPath();
      context.moveTo(this.lastPoint.x, this.lastPoint.y);
      context.lineTo(this.rawLastPoint.x, this.rawLastPoint.y);
      context.stroke();
    }
    this.isDrawing = false;
    this.lastPoint = null;
    this.rawLastPoint = null;
    this.resetContextState(context);
    this.finishGesture('Traço');
    return true;
  }

  undo() {
    if (this.isDrawing) this.endStroke();
    return this.history.undo();
  }

  redo() {
    if (this.isDrawing) this.endStroke();
    return this.history.redo();
  }

  clear() {
    const layer = this.resolveActiveRasterLayer();
    if (!layer || this.isDrawing) return false;
    const before = layer.context.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
    layer.context.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
    const after = layer.context.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
    this.history.push({
      label: 'Limpar camada',
      byteSize: getSnapshotByteSize(before) + getSnapshotByteSize(after),
      undo: () => layer.context.putImageData(before, 0, 0),
      redo: () => layer.context.putImageData(after, 0, 0)
    });
    this.onDocumentDirty('commit');
    return true;
  }

  setDocumentSize(width, height) {
    if (!this.legacyCanvasMode) throw new Error('Document dimensions are owned by the document model.');
    const dimensions = normalizeDocumentSize(width, height);
    this.canvas.width = dimensions.width;
    this.canvas.height = dimensions.height;
    if (this.previewCanvas) {
      this.previewCanvas.width = dimensions.width;
      this.previewCanvas.height = dimensions.height;
    }
    this.paintPaper();
    this.history = new DocumentHistory({ maxBytes: 128 * 1024 * 1024 });
    return dimensions;
  }

  drawImage(image) {
    if (!this.legacyCanvasMode) throw new Error('Image import is owned by the document model.');
    const sourceWidth = image?.naturalWidth || image?.videoWidth || image?.width;
    const sourceHeight = image?.naturalHeight || image?.videoHeight || image?.height;
    const dimensions = this.setDocumentSize(sourceWidth, sourceHeight);
    this.context.drawImage(image, 0, 0, dimensions.width, dimensions.height);
    this.onDocumentDirty('commit');
    return dimensions;
  }

  snapshot() {
    const layer = this.resolveActiveRasterLayer();
    if (!layer) return null;
    return layer.context.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
  }

  paintPaper() {
    if (!this.legacyCanvasMode || !this.context) return;
    this.context.save?.();
    this.context.globalCompositeOperation = 'source-over';
    this.context.globalAlpha = 1;
    this.context.fillStyle = PAPER;
    this.context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.context.restore?.();
  }

  configureContext(pressure = 1, context = this.gestureLayer?.context ?? this.context) {
    const tool = this.brush.tool;
    const pressureFactor = this.brush.pressure ? Math.min(1, Math.max(0.08, Number.isFinite(pressure) ? pressure : 1)) : 1;
    const styles = {
      brush: { width: 1, alpha: 1, composite: 'source-over', cap: 'round' },
      pencil: { width: 0.48, alpha: 0.76, composite: 'source-over', cap: 'round' },
      marker: { width: 1.5, alpha: 0.82, composite: 'multiply', cap: 'round' },
      charcoal: { width: 0.86, alpha: 0.48, composite: 'multiply', cap: 'round' },
      eraser: { width: 1.25, alpha: 1, composite: 'destination-out', cap: 'round' }
    };
    const style = styles[tool] || styles.brush;
    context.lineWidth = Math.max(0.5, this.brush.size * style.width * pressureFactor);
    context.globalAlpha = tool === 'eraser' ? 1 : this.brush.opacity * style.alpha;
    context.strokeStyle = tool === 'eraser' ? '#000000' : this.brush.color;
    context.globalCompositeOperation = style.composite;
    context.lineCap = style.cap;
    context.lineJoin = 'round';
    context.shadowColor = tool === 'charcoal' ? this.brush.color : 'transparent';
    context.shadowBlur = tool === 'charcoal' ? Math.min(3, this.brush.size * 0.08) : 0;
  }

  resetContextState(context = this.gestureLayer?.context ?? this.context) {
    if (!context) return;
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    context.shadowBlur = 0;
  }
}
