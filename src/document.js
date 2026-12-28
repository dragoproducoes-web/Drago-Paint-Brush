const DEFAULT_WIDTH = 1400;
const DEFAULT_HEIGHT = 900;
const MAX_DIMENSION = 4096;
const MAX_PIXELS = 16_000_000;
const VALID_ALIGNMENTS = new Set(['left', 'center', 'right']);
const LAYER_TYPES = new Set(['raster', 'text']);

let generatedId = 0;

function createId() {
  generatedId += 1;
  return `layer-${Date.now().toString(36)}-${generatedId.toString(36)}`;
}

function requireId(id) {
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new TypeError('Layer ID must be a non-empty string.');
  }
  return id;
}

function validateOpacity(opacity) {
  if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
    throw new RangeError('Layer opacity must be between 0 and 1.');
  }
  return opacity;
}

function validateDocumentDimensions(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Document dimensions must be positive integers.');
  }
  if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
    throw new RangeError('Document exceeds the 4096 px / 16 MP safety limit.');
  }
  return { width, height };
}

function validateTextGeometry(value, name, minimum = 0) {
  if (!Number.isFinite(value) || value < minimum) {
    throw new RangeError(`Text layer ${name} is outside its valid range.`);
  }
  return value;
}

function commonLayer({ id, name, type, visible = true, opacity = 1, locked = false }) {
  const layerId = requireId(id);
  if (typeof visible !== 'boolean' || typeof locked !== 'boolean') {
    throw new TypeError('Layer visibility and lock state must be boolean.');
  }
  return {
    id: layerId,
    name: typeof name === 'string' && name.trim() ? name.trim() : 'Camada',
    type,
    visible,
    opacity: validateOpacity(opacity),
    locked
  };
}

export function createRasterLayer({
  id,
  name = 'Camada',
  visible = true,
  opacity = 1,
  locked = false,
  role = 'content',
  backgroundColor
} = {}) {
  if (role !== 'content' && role !== 'background' && role !== 'image') {
    throw new TypeError('Unsupported raster layer role.');
  }
  const layer = commonLayer({ id, name, type: 'raster', visible, opacity, locked });
  layer.role = role;
  if (backgroundColor !== undefined) {
    if (typeof backgroundColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(backgroundColor)) {
      throw new TypeError('Background color must be a six-digit HEX color.');
    }
    layer.backgroundColor = backgroundColor.toLowerCase();
  }
  return layer;
}

export function createTextLayer({
  id,
  name = 'Texto',
  text = 'Texto',
  x = 0,
  y = 0,
  width = 480,
  height = 160,
  rotation = 0,
  fontFamily = 'Arial, sans-serif',
  fontSize = 48,
  fontWeight = 400,
  italic = false,
  color = '#20242c',
  align = 'left',
  lineHeight = 1.2,
  letterSpacing = 0,
  visible = true,
  opacity = 1,
  locked = false
} = {}) {
  const layer = commonLayer({ id, name, type: 'text', visible, opacity, locked });
  if (typeof text !== 'string') throw new TypeError('Text content must be a string.');
  if (typeof fontFamily !== 'string' || !fontFamily.trim()) throw new TypeError('Font family must be a non-empty string.');
  if (typeof italic !== 'boolean') throw new TypeError('Italic must be boolean.');
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw new TypeError('Text color must be a six-digit HEX color.');
  if (!VALID_ALIGNMENTS.has(align)) throw new TypeError('Text alignment must be left, center, or right.');
  if (!Number.isInteger(fontWeight) || fontWeight < 100 || fontWeight > 900) throw new RangeError('Font weight must be between 100 and 900.');
  layer.text = text;
  layer.x = validateTextGeometry(x, 'x');
  layer.y = validateTextGeometry(y, 'y');
  layer.width = validateTextGeometry(width, 'width', 1);
  layer.height = validateTextGeometry(height, 'height', 1);
  layer.rotation = Number.isFinite(rotation) ? rotation : (() => { throw new RangeError('Text rotation must be finite.'); })();
  layer.fontFamily = fontFamily.trim();
  layer.fontSize = validateTextGeometry(fontSize, 'fontSize', 1);
  layer.fontWeight = fontWeight;
  layer.italic = italic;
  layer.color = color.toLowerCase();
  layer.align = align;
  layer.lineHeight = validateTextGeometry(lineHeight, 'lineHeight', 0.5);
  layer.letterSpacing = Number.isFinite(letterSpacing) ? letterSpacing : (() => { throw new RangeError('Text letter spacing must be finite.'); })();
  return layer;
}

export function createDocument({
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  name = 'Sem título',
  idFactory = createId
} = {}) {
  const dimensions = validateDocumentDimensions(width, height);
  if (typeof idFactory !== 'function') throw new TypeError('idFactory must be a function.');
  if (typeof name !== 'string' || !name.trim()) throw new TypeError('Document name must be a non-empty string.');

  const paperId = requireId(idFactory());
  const paintId = requireId(idFactory());
  const paper = createRasterLayer({
    id: paperId,
    name: 'Papel',
    role: 'background',
    backgroundColor: '#ffffff',
    locked: true
  });
  const paint = createRasterLayer({
    id: paintId,
    name: 'Camada 1',
    role: 'content'
  });

  return {
    schemaVersion: 2,
    id: `document-${Date.now().toString(36)}`,
    name: name.trim(),
    ...dimensions,
    layers: [paper, paint],
    selectedLayerId: paint.id,
    activeRasterLayerId: paint.id
  };
}

export function findLayer(document, layerId) {
  return document?.layers?.find(layer => layer.id === layerId) ?? null;
}

export function moveLayer(document, layerId, targetIndex) {
  if (!document || !Array.isArray(document.layers) || !Number.isInteger(targetIndex)) return false;
  const currentIndex = document.layers.findIndex(layer => layer.id === layerId);
  if (currentIndex < 0 || currentIndex === 0 || targetIndex < 1 || targetIndex >= document.layers.length) return false;
  const [layer] = document.layers.splice(currentIndex, 1);
  document.layers.splice(targetIndex, 0, layer);
  return true;
}

export function removeLayer(document, layerId) {
  if (!document || !Array.isArray(document.layers) || document.layers.length <= 1) return null;
  const index = document.layers.findIndex(layer => layer.id === layerId);
  if (index <= 0) return null;
  const [removed] = document.layers.splice(index, 1);
  if (document.selectedLayerId === layerId) {
    const replacement = document.layers[Math.min(index - 1, document.layers.length - 1)];
    document.selectedLayerId = replacement.id;
  }
  if (document.activeRasterLayerId === layerId) {
    const fallback = [...document.layers].reverse().find(layer => layer.type === 'raster' && !layer.locked)
      ?? document.layers[0];
    document.activeRasterLayerId = fallback.id;
  }
  return removed;
}

export function updateLayer(document, layerId, patch) {
  const layer = findLayer(document, layerId);
  if (!layer || !patch || typeof patch !== 'object' || Array.isArray(patch)) return false;
  const immutable = new Set(['id', 'type', 'role', 'backgroundColor']);
  if (Object.keys(patch).some(key => immutable.has(key) || !['name', 'visible', 'locked', 'opacity', 'text', 'x', 'y', 'width', 'height', 'rotation', 'fontFamily', 'fontSize', 'fontWeight', 'italic', 'color', 'align', 'lineHeight', 'letterSpacing'].includes(key))) return false;
  const next = { ...layer, ...patch };
  try {
    if (typeof next.name !== 'string' || !next.name.trim()) return false;
    validateOpacity(next.opacity);
    if (typeof next.visible !== 'boolean' || typeof next.locked !== 'boolean') return false;
    if (layer.type === 'text') {
      createTextLayer(next);
    }
  } catch {
    return false;
  }
  Object.assign(layer, patch);
  if (patch.name !== undefined) layer.name = patch.name.trim();
  return true;
}

export const DOCUMENT_LIMITS = Object.freeze({
  maxDimension: MAX_DIMENSION,
  maxPixels: MAX_PIXELS
});

void LAYER_TYPES;
