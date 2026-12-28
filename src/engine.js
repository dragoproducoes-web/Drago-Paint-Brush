import { DEFAULT_BRUSH, UndoHistory, interpolateSegment, normalizeBrushSettings, normalizeDocumentSize } from './core.js';

const PAPER = '#ffffff';

function isValidPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

export class DrawingEngine {
  constructor(canvas, { historyLimit = 40 } = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new TypeError('DrawingEngine requires a canvas element.');
    }
    this.canvas = canvas;
    this.context = canvas.getContext('2d', { willReadFrequently: true });
    if (!this.context) throw new Error('Canvas 2D context is unavailable.');
    this.brush = normalizeBrushSettings(DEFAULT_BRUSH);
    this.requestedHistoryLimit = historyLimit;
    this.history = new UndoHistory(this.historyLimitForDocument());
    this.isDrawing = false;
    this.lastPoint = null;
    this.rawLastPoint = null;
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
    if (!this.isDrawing || !isValidPoint(point)) return false;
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

  endStroke() {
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

  configureContext(pressure = 1) {
    const tool = this.brush.tool;
    const pressureFactor = this.brush.pressure ? Math.min(1, Math.max(0.08, Number.isFinite(pressure) ? pressure : 1)) : 1;
    const styles = {
      brush: { width: 1, alpha: 1, composite: 'source-over', cap: 'round' },
      pencil: { width: 0.48, alpha: 0.76, composite: 'source-over', cap: 'round' },
      marker: { width: 1.18, alpha: 0.58, composite: 'multiply', cap: 'round' },
      charcoal: { width: 0.86, alpha: 0.48, composite: 'multiply', cap: 'round' },
      eraser: { width: 1.25, alpha: 1, composite: 'source-over', cap: 'round' }
    };
    const style = styles[tool] || styles.brush;
    this.context.lineWidth = Math.max(0.5, this.brush.size * style.width * pressureFactor);
    this.context.globalAlpha = this.brush.opacity * style.alpha;
    this.context.strokeStyle = tool === 'eraser' ? PAPER : this.brush.color;
    this.context.globalCompositeOperation = style.composite;
    this.context.lineCap = style.cap;
    this.context.lineJoin = 'round';
    this.context.shadowColor = tool === 'charcoal' ? this.brush.color : 'transparent';
    this.context.shadowBlur = tool === 'charcoal' ? Math.min(3, this.brush.size * 0.08) : 0;
  }

  resetContextState() {
    this.context.globalAlpha = 1;
    this.context.globalCompositeOperation = 'source-over';
    this.context.shadowBlur = 0;
  }
}
