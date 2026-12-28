export const DEFAULT_BRUSH = Object.freeze({
  tool: 'brush',
  size: 24,
  opacity: 0.9,
  smoothing: 0.18,
  color: '#20242c',
  pressure: true
});

const VALID_TOOLS = new Set(['brush', 'pencil', 'marker', 'charcoal', 'eraser']);
const HEX_COLOR = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;

function finiteNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeBrushSettings(settings = {}) {
  const input = settings && typeof settings === 'object' ? settings : {};
  const requestedTool = input.tool ?? DEFAULT_BRUSH.tool;
  const requestedColor = typeof input.color === 'string' && HEX_COLOR.test(input.color)
    ? input.color
    : DEFAULT_BRUSH.color;

  return {
    tool: VALID_TOOLS.has(requestedTool) ? requestedTool : DEFAULT_BRUSH.tool,
    size: clamp(finiteNumber(input.size, DEFAULT_BRUSH.size), 1, 200),
    opacity: clamp(finiteNumber(input.opacity, DEFAULT_BRUSH.opacity), 0, 1),
    smoothing: clamp(finiteNumber(input.smoothing, DEFAULT_BRUSH.smoothing), 0, 1),
    color: requestedColor,
    pressure: input.pressure !== false
  };
}

export function interpolateSegment(from, to, spacing = 4) {
  if (!from || !to || ![from.x, from.y, to.x, to.y].every(Number.isFinite)) return [];

  const startPressure = clamp(finiteNumber(from.pressure, 0.5), 0, 1);
  const endPressure = clamp(finiteNumber(to.pressure, 0.5), 0, 1);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);

  if (distance < 0.001) {
    return [{ x: to.x, y: to.y, pressure: endPressure }];
  }

  const safeSpacing = Math.max(0.5, finiteNumber(spacing, 4));
  const steps = Math.max(1, Math.ceil(distance / safeSpacing));
  return Array.from({ length: steps + 1 }, (_, index) => {
    const amount = index / steps;
    return {
      x: from.x + dx * amount,
      y: from.y + dy * amount,
      pressure: startPressure + (endPressure - startPressure) * amount
    };
  });
}

export function normalizeDocumentSize(width, height, maxDimension = 4096, maxPixels = 16_000_000) {
  const safeWidth = finiteNumber(width, 1400);
  const safeHeight = finiteNumber(height, 900);
  if (safeWidth <= 0 || safeHeight <= 0) return { width: 1400, height: 900 };

  const scale = Math.min(
    1,
    maxDimension / safeWidth,
    maxDimension / safeHeight,
    Math.sqrt(maxPixels / (safeWidth * safeHeight))
  );
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale))
  };
}

export class UndoHistory {
  constructor(limit = 40) {
    this.limit = Math.max(2, Math.floor(finiteNumber(limit, 40)));
    this.snapshots = [];
    this.index = -1;
  }

  reset(snapshot) {
    this.snapshots = snapshot === undefined ? [] : [snapshot];
    this.index = this.snapshots.length - 1;
  }

  push(snapshot) {
    if (snapshot === undefined) return;
    this.snapshots.splice(this.index + 1);
    this.snapshots.push(snapshot);
    if (this.snapshots.length > this.limit) this.snapshots.shift();
    this.index = this.snapshots.length - 1;
  }

  undo() {
    if (!this.canUndo) return null;
    this.index -= 1;
    return this.snapshots[this.index];
  }

  redo() {
    if (!this.canRedo) return null;
    this.index += 1;
    return this.snapshots[this.index];
  }

  get canUndo() {
    return this.index > 0;
  }

  get canRedo() {
    return this.index >= 0 && this.index < this.snapshots.length - 1;
  }
}

export function sanitizeFilename(value, fallback = 'drago-paint') {
  const cleaned = String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}
