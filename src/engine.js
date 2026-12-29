import { DEFAULT_BRUSH, interpolateSegment, normalizeBrushSettings } from './core.js';
import { DocumentHistory } from './history.js';

function isValidPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

function getSnapshotByteSize(snapshot) {
  if (Number.isFinite(snapshot?.data?.byteLength)) return snapshot.data.byteLength;
  if (Number.isFinite(snapshot?.byteLength)) return snapshot.byteLength;
  return 0;
}

export class DrawingEngine {
  constructor(configuration) {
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
    this.shapeState = null;
    this.gestureLayer = null;
    this.gestureBefore = null;
    this.canvas = null;
    this.context = null;
    this.syncActiveRasterLayer();
  }

  resolveActiveRasterLayer() {
    const layer = this.getActiveRasterLayer();
    if (!layer?.canvas) return null;
    const context = layer.context ?? layer.canvas.getContext?.('2d', {willReadFrequently:true});
    if (!context) return null;
    return {
      ...layer,
      id:layer.id || 'active-raster',
      canvas:layer.canvas,
      context,
      locked:Boolean(layer.locked)
    };
  }

  syncActiveRasterLayer() {
    const layer = this.resolveActiveRasterLayer();
    this.canvas = layer?.canvas ?? null;
    this.context = layer?.context ?? null;
    if (this.previewCanvas && layer) {
      if (this.previewCanvas.width !== layer.canvas.width) this.previewCanvas.width = layer.canvas.width;
      if (this.previewCanvas.height !== layer.canvas.height) this.previewCanvas.height = layer.canvas.height;
      this.previewContext = this.previewCanvas.getContext?.('2d') ?? null;
    }
    return layer;
  }

  captureGestureLayer() {
    const layer = this.syncActiveRasterLayer();
    if (!layer || layer.locked) return false;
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
    if (!this.isDrawing || this.lineState || this.shapeState || !isValidPoint(point) || !this.gestureLayer) return false;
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

  beginShape(type, point) {
    if (!['rectangle', 'ellipse'].includes(type) || !isValidPoint(point)
      || this.isDrawing || !this.captureGestureLayer()) return false;
    const start = {x:point.x, y:point.y, pressure:point.pressure ?? 1};
    this.isDrawing = true;
    this.shapeState = {type, start, end:start, constrain:false};
    this.renderShapePreview();
    this.onDocumentDirty('preview');
    return true;
  }

  updateShape(point, {constrain = false} = {}) {
    if (!this.shapeState || !isValidPoint(point)) return false;
    this.shapeState.end = {x:point.x, y:point.y, pressure:point.pressure ?? 1};
    this.shapeState.constrain = Boolean(constrain);
    this.renderShapePreview();
    this.onDocumentDirty('preview');
    return true;
  }

  getShapeGeometry() {
    if (!this.shapeState) return null;
    const {start, end, constrain, type} = this.shapeState;
    let dx = end.x - start.x;
    let dy = end.y - start.y;
    if (constrain) {
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      dx = Math.sign(dx || 1) * size;
      dy = Math.sign(dy || 1) * size;
    }
    const x = Math.min(start.x, start.x + dx);
    const y = Math.min(start.y, start.y + dy);
    const width = Math.abs(dx);
    const height = Math.abs(dy);
    if (width < 1 || height < 1) return null;
    return type === 'rectangle'
      ? {type, x, y, width, height}
      : {type, centerX:x + width / 2, centerY:y + height / 2, radiusX:width / 2, radiusY:height / 2};
  }

  drawShape(context, geometry, pressure = 1) {
    if (!geometry) return false;
    this.configureContext(pressure, context);
    context.beginPath();
    if (geometry.type === 'rectangle') {
      context.rect(geometry.x, geometry.y, geometry.width, geometry.height);
    } else {
      context.ellipse(geometry.centerX, geometry.centerY, geometry.radiusX, geometry.radiusY, 0, 0, Math.PI * 2);
    }
    context.stroke();
    this.resetContextState(context);
    return true;
  }

  renderShapePreview() {
    if (!this.shapeState || !this.previewContext) return;
    this.previewContext.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height);
    this.drawShape(this.previewContext, this.getShapeGeometry(), this.shapeState.start.pressure);
  }

  endShape(point = null, {constrain = false} = {}) {
    if (!this.shapeState || !this.gestureLayer) return false;
    if (isValidPoint(point)) this.updateShape(point, {constrain});
    const geometry = this.getShapeGeometry();
    this.previewContext?.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height);
    if (!geometry) {
      this.cancelShape();
      return false;
    }
    const {type, start} = this.shapeState;
    this.drawShape(this.gestureLayer.context, geometry, start.pressure);
    this.isDrawing = false;
    this.shapeState = null;
    this.lastPoint = null;
    this.rawLastPoint = null;
    this.finishGesture(type === 'rectangle' ? 'Retângulo' : 'Elipse');
    return true;
  }

  cancelShape() {
    if (!this.shapeState) return false;
    this.previewContext?.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height);
    this.shapeState = null;
    this.isDrawing = false;
    this.lastPoint = null;
    this.rawLastPoint = null;
    this.gestureLayer = null;
    this.gestureBefore = null;
    this.resetContextState(this.context);
    this.onDocumentDirty('preview');
    return true;
  }

  endStroke() {
    if (this.shapeState) return false;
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
    if (this.shapeState) this.cancelShape();
    else if (this.isDrawing) this.endStroke();
    return this.history.undo();
  }

  redo() {
    if (this.shapeState) this.cancelShape();
    else if (this.isDrawing) this.endStroke();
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

  snapshot() {
    const layer = this.resolveActiveRasterLayer();
    if (!layer) return null;
    return layer.context.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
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
