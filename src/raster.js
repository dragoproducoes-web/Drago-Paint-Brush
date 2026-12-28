const MAX_DIMENSION = 4096;
const MAX_PIXELS = 16_000_000;

function validateSize(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Raster dimensions must be positive integers.');
  }
  if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
    throw new RangeError('Raster surface exceeds the 4096 px / 16 MP safety limit.');
  }
}

function defaultCanvasFactory() {
  if (!globalThis.document?.createElement) {
    throw new Error('A browser canvas or an explicit canvasFactory is required.');
  }
  return globalThis.document.createElement('canvas');
}

export function createRasterSurface(width, height, canvasFactory = defaultCanvasFactory) {
  validateSize(width, height);
  if (typeof canvasFactory !== 'function') throw new TypeError('canvasFactory must be a function.');
  const canvas = canvasFactory();
  if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('canvasFactory must return a canvas element.');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D context is unavailable.');
  return { canvas, context };
}

export function cloneRasterSurface(sourceSurface, canvasFactory = defaultCanvasFactory) {
  if (!sourceSurface?.canvas || !sourceSurface.context) {
    throw new TypeError('A raster surface with a canvas and context is required.');
  }
  const clone = createRasterSurface(sourceSurface.canvas.width, sourceSurface.canvas.height, canvasFactory);
  clone.context.drawImage(sourceSurface.canvas, 0, 0);
  return clone;
}

export function createDocumentRasterSurfaces(document, canvasFactory = defaultCanvasFactory) {
  if (!document || !Array.isArray(document.layers)) throw new TypeError('A document with layers is required.');
  const surfaces = new Map();
  for (const layer of document.layers) {
    if (layer.type !== 'raster') continue;
    const surface = createRasterSurface(document.width, document.height, canvasFactory);
    if (layer.role === 'background' && layer.backgroundColor) {
      surface.context.fillStyle = layer.backgroundColor;
      surface.context.fillRect(0, 0, document.width, document.height);
    }
    surfaces.set(layer.id, surface);
  }
  return surfaces;
}
