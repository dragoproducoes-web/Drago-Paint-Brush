import { DEFAULT_BRUSH, UndoHistory, interpolateSegment, normalizeBrushSettings, normalizeDocumentSize } from './core.js';

const PAPER = '#ffffff';

function isValidPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

export class DrawingEngine {
  constructor(canvas, { historyLimit = 40, previewCanvas = null } = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new TypeError('DrawingEngine requires a canvas element.');
    }
    this.canvas = canvas;
    this.context = canvas.getContext('2d', { willReadFrequently: true });
    if (!this.context) throw new Error('Canvas 2D context is unavailable.');

    this.previewCanvas = previewCanvas;
    this.previewContext = previewCanvas?.getContext?.('2d') ?? null;
    if (this.previewCanvas) {
      this.previewCanvas.width = canvas.width;
      this.previewCanvas.height = canvas.height;
    }

    this.brush = normalizeBrushSettings(DEFAULT_BRUSH);
    this.requestedHistoryLimit = historyLimit;
    this.history = new UndoHistory(this.historyLimitForDocument());
    this.isDrawing = false;
    this.lastPoint = null;
    this.rawLastPoint = null;
    this.lineState = null;
    this.paintPaper();
    this.history.reset(this.snapshot());
  }

  historyLimitForDocument() {
    const snapshotBytes = Math.max(1, this.canvas.width * this.canvas.height * 4);
    const memoryBound = Math.max(2, Math.floor((128 * 1024 * 1024) / snapshotBytes));
    return Math.min(this.requestedHistoryLimit, memoryBound);
  }

  setBrush(settings = {}) {
    this.brush = normalizeBrushSettings({ ...this.brush, ...settings });
    return this.brush;
  }

  beginStroke(point) {
    if (!isValidPoint(point) || this.isDrawing) return false;
    this.isDrawing = true;
    this.lastPoint = { x: point.x, y: point.y, pressure: point.pressure ?? 1 };
    this.rawLastPoint = this.lastPoint;
    this.configureContext(this.lastPoint.pressure);
    this.context.beginPath();
    this.context.moveTo(point.x, point.y);
    this.context.lineTo(point.x + 0.01, point.y);
    this.context.stroke();
    return true;
  }

  extendStroke(point) {
    if (!this.isDrawing || this.lineState || !isValidPoint(point)) return false;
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
      this.configureContext(sample.pressure);
      this.context.beginPath();
      this.context.moveTo(this.lastPoint.x, this.lastPoint.y);
      this.context.lineTo(sample.x, sample.y);
      this.context.stroke();
      this.lastPoint = sample;
    }
    this.rawLastPoint = raw;
    return true;
  }

  beginLine(point) {
    if (!isValidPoint(point) || this.isDrawing) return false;
    const start = { x: point.x, y: point.y, pressure: point.pressure ?? 1 };
    this.isDrawing = true;
    this.lineState = { start, end: start };
    this.renderLinePreview();
    return true;
  }

  updateLine(point) {
    if (!this.lineState || !isValidPoint(point)) return false;
    this.lineState.end = { x: point.x, y: point.y, pressure: point.pressure ?? 1 };
    this.renderLinePreview();
    return true;
  }

  renderLinePreview() {
    if (!this.previewContext || !this.lineState) return;
    const { start, end } = this.lineState;
    const context = this.previewContext;
    context.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height);
    this.configureContext(start.pressure, context);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x === start.x && end.y === start.y ? end.x + 0.01 : end.x, end.y);
    context.stroke();
    this.resetContextState(context);
  }

  endLine(point = null) {
    if (!this.lineState) return false;
    if (isValidPoint(point)) this.updateLine(point);
    const { start, end } = this.lineState;
    if (this.previewContext) {
      this.previewContext.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height);
    }
    this.configureContext(start.pressure);
    this.context.beginPath();
    this.context.moveTo(start.x, start.y);
    this.context.lineTo(end.x === start.x && end.y === start.y ? end.x + 0.01 : end.x, end.y);
    this.context.stroke();
    this.resetContextState();

    this.isDrawing = false;
    this.lineState = null;
    this.lastPoint = null;
    this.rawLastPoint = null;
    this.history.push(this.snapshot());
    return true;
  }

  endStroke() {
    if (this.lineState) return this.endLine();
    if (!this.isDrawing) return false;
    if (this.rawLastPoint && this.lastPoint && (this.rawLastPoint.x !== this.lastPoint.x || this.rawLastPoint.y !== this.lastPoint.y)) {
      this.configureContext(this.rawLastPoint.pressure);
      this.context.beginPath();
      this.context.moveTo(this.lastPoint.x, this.lastPoint.y);
      this.context.lineTo(this.rawLastPoint.x, this.rawLastPoint.y);
      this.context.stroke();
    }
    this.isDrawing = false;
    this.lastPoint = null;
    this.rawLastPoint = null;
    this.resetContextState();
    this.history.push(this.snapshot());
    return true;
  }

  undo() {
    if (this.isDrawing) this.endStroke();
    const snapshot = this.history.undo();
    if (!snapshot) return false;
    this.context.putImageData(snapshot, 0, 0);
    return true;
  }

  redo() {
    if (this.isDrawing) this.endStroke();
    const snapshot = this.history.redo();
    if (!snapshot) return false;
    this.context.putImageData(snapshot, 0, 0);
    return true;
  }

  clear() {
    if (this.isDrawing) this.endStroke();
    this.paintPaper();
    this.history.push(this.snapshot());
    return true;
  }

  setDocumentSize(width, height) {
    const dimensions = normalizeDocumentSize(width, height);
    this.canvas.width = dimensions.width;
    this.canvas.height = dimensions.height;
    if (this.previewCanvas) {
      this.previewCanvas.width = dimensions.width;
      this.previewCanvas.height = dimensions.height;
    }
    this.history = new UndoHistory(this.historyLimitForDocument());
    this.paintPaper();
    this.history.reset(this.snapshot());
    return dimensions;
  }

  drawImage(image) {
    const sourceWidth = image?.naturalWidth || image?.videoWidth || image?.width;
    const sourceHeight = image?.naturalHeight || image?.videoHeight || image?.height;
    const dimensions = this.setDocumentSize(sourceWidth, sourceHeight);
    this.context.drawImage(image, 0, 0, dimensions.width, dimensions.height);
    this.history.reset(this.snapshot());
    return dimensions;
  }

  snapshot() {
    return this.context.getImageData(0, 0, this.canvas.width, this.canvas.height);
  }

  paintPaper() {
    this.context.save?.();
    this.context.globalCompositeOperation = 'source-over';
    this.context.globalAlpha = 1;
    this.context.fillStyle = PAPER;
    this.context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.context.restore?.();
  }

  configureContext(pressure = 1, context = this.context) {
    const tool = this.brush.tool;
    const pressureFactor = this.brush.pressure ? Math.min(1, Math.max(0.08, Number.isFinite(pressure) ? pressure : 1)) : 1;
    const styles = {
      brush: { width: 1, alpha: 1, composite: 'source-over', cap: 'round' },
      pencil: { width: 0.48, alpha: 0.76, composite: 'source-over', cap: 'round' },
      marker: { width: 1.5, alpha: 0.82, composite: 'multiply', cap: 'round' },
      charcoal: { width: 0.86, alpha: 0.48, composite: 'multiply', cap: 'round' },
      eraser: { width: 1.25, alpha: 1, composite: 'source-over', cap: 'round' }
    };
    const style = styles[tool] || styles.brush;
    context.lineWidth = Math.max(0.5, this.brush.size * style.width * pressureFactor);
    context.globalAlpha = tool === 'eraser' ? 1 : this.brush.opacity * style.alpha;
    context.strokeStyle = tool === 'eraser' ? PAPER : this.brush.color;
    context.globalCompositeOperation = style.composite;
    context.lineCap = style.cap;
    context.lineJoin = 'round';
    context.shadowColor = tool === 'charcoal' ? this.brush.color : 'transparent';
    context.shadowBlur = tool === 'charcoal' ? Math.min(3, this.brush.size * 0.08) : 0;
  }

  resetContextState(context = this.context) {
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    context.shadowBlur = 0;
  }
}
