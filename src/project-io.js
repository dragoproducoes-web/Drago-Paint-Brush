import {
  createDocument,
  createRasterLayer,
  createTextLayer
} from './document.js';
import { createDocumentRasterSurfaces } from './raster.js';
import { composeDocument } from './compositor.js';
import { drawTextLayer } from './text.js';
import { normalizeDocumentSize } from './core.js';

const SCHEMA_VERSION = 2;
const MAX_DIMENSION = 4096;
const MAX_PIXELS = 16_000_000;

export class ProjectRestoreError extends Error {
  constructor(message, options = {}) {
    super(message, options);
    this.name = 'ProjectRestoreError';
  }
}

function isBlob(value) {
  return value && typeof value.size === 'number' && value.size >= 0
    && typeof value.type === 'string';
}

function validateDimensions(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new ProjectRestoreError('As dimensões do documento são inválidas.');
  }
  if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
    throw new ProjectRestoreError('O documento ultrapassa o limite seguro de 16 megapixels.');
  }
}

function cloneLayerDescriptor(layer) {
  if (layer?.type === 'raster') return createRasterLayer({ ...layer });
  if (layer?.type === 'text') return createTextLayer({ ...layer });
  throw new ProjectRestoreError('O documento contém um tipo de camada não suportado.');
}

function cloneDocumentDescriptor(document) {
  if (!document || typeof document !== 'object' || document.schemaVersion !== SCHEMA_VERSION) {
    throw new ProjectRestoreError('A versão dos dados do documento não é compatível.');
  }
  validateDimensions(document.width, document.height);
  if (typeof document.name !== 'string' || !document.name.trim()
    || typeof document.id !== 'string' || !document.id
    || !Array.isArray(document.layers) || document.layers.length < 2) {
    throw new ProjectRestoreError('Os metadados do documento estão incompletos.');
  }

  const ids = new Set();
  const layers = document.layers.map(layer => {
    const descriptor = cloneLayerDescriptor(layer);
    if (ids.has(descriptor.id)) throw new ProjectRestoreError('O documento contém IDs de camada repetidos.');
    ids.add(descriptor.id);
    return descriptor;
  });

  const bottom = layers[0];
  if (bottom.type !== 'raster' || !['background', 'image'].includes(bottom.role) || !bottom.locked) {
    throw new ProjectRestoreError('A camada-base obrigatória está ausente ou desprotegida.');
  }

  const selectedLayerId = ids.has(document.selectedLayerId) ? document.selectedLayerId : layers.at(-1).id;
  const activeRaster = layers.find(layer => layer.id === document.activeRasterLayerId);
  const activeRasterLayerId = activeRaster?.type === 'raster' && !activeRaster.locked
    ? activeRaster.id
    : [...layers].reverse().find(layer => layer.type === 'raster' && !layer.locked)?.id;

  if (!activeRasterLayerId) throw new ProjectRestoreError('O documento não possui uma camada raster editável.');

  return {
    schemaVersion: SCHEMA_VERSION,
    id: document.id,
    name: document.name.trim(),
    width: document.width,
    height: document.height,
    layers,
    selectedLayerId,
    activeRasterLayerId
  };
}

function defaultCanvasToBlob(canvas) {
  if (!canvas) return Promise.reject(new TypeError('A raster canvas is required.'));
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type: 'image/png' });
  if (typeof canvas.toBlob !== 'function') return Promise.reject(new TypeError('Canvas PNG encoding is unavailable.'));
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Canvas PNG encoding failed.')), 'image/png');
    } catch (error) {
      reject(error);
    }
  });
}

function makeProjectRecord(document, rasterBlobs, updatedAt) {
  return {
    id: 'autosave',
    schemaVersion: SCHEMA_VERSION,
    document,
    rasterBlobs,
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now()
  };
}

function validateRasterBlobs(document, rasterBlobs) {
  if (!rasterBlobs || typeof rasterBlobs !== 'object' || Array.isArray(rasterBlobs)) {
    throw new ProjectRestoreError('Os dados das camadas raster estão ausentes.');
  }
  const rasterLayers = document.layers.filter(layer => layer.type === 'raster');
  for (const layer of rasterLayers) {
    const blob = rasterBlobs[layer.id];
    if (!isBlob(blob) || blob.type !== 'image/png') {
      throw new ProjectRestoreError('A imagem PNG da camada "' + layer.name + '" está ausente ou inválida.');
    }
  }
  const validIds = new Set(rasterLayers.map(layer => layer.id));
  if (Object.keys(rasterBlobs).some(id => !validIds.has(id))) {
    throw new ProjectRestoreError('O projeto contém dados de uma camada inexistente.');
  }
}

export async function serializeProject(
  documentModel,
  rasterSurfaces,
  canvasToBlob = defaultCanvasToBlob,
  updatedAt = Date.now()
) {
  if (typeof canvasToBlob !== 'function') throw new TypeError('A Canvas-to-Blob encoder is required.');
  if (!(rasterSurfaces instanceof Map)) throw new TypeError('Raster surfaces must be a Map.');
  const document = cloneDocumentDescriptor(documentModel);
  const rasterBlobs = {};

  for (const layer of document.layers) {
    if (layer.type !== 'raster') continue;
    const surface = rasterSurfaces.get(layer.id);
    if (!surface?.canvas || surface.canvas.width !== document.width || surface.canvas.height !== document.height) {
      throw new ProjectRestoreError('A superfície raster da camada "' + layer.name + '" não está disponível.');
    }
    let blob;
    try {
      blob = await canvasToBlob(surface.canvas, 'image/png');
    } catch (error) {
      throw new ProjectRestoreError('Não foi possível salvar a camada "' + layer.name + '".', { cause: error });
    }
    if (!isBlob(blob) || blob.type !== 'image/png') {
      throw new ProjectRestoreError('A camada "' + layer.name + '" não foi codificada como PNG.');
    }
    rasterBlobs[layer.id] = blob;
  }

  validateRasterBlobs(document, rasterBlobs);
  return makeProjectRecord(document, rasterBlobs, updatedAt);
}

export async function migrateLegacyAutosave(
  legacyRecord,
  {
    decodeBlob,
    canvasFactory,
    idFactory,
    canvasToBlob = defaultCanvasToBlob
  } = {}
) {
  if (!legacyRecord?.blob || !isBlob(legacyRecord.blob) || typeof decodeBlob !== 'function') {
    throw new ProjectRestoreError('O autosave antigo não possui uma imagem recuperável.');
  }
  validateDimensions(legacyRecord.width, legacyRecord.height);

  let image;
  try {
    image = await decodeBlob(legacyRecord.blob);
  } catch (error) {
    throw new ProjectRestoreError('Não foi possível abrir a imagem do autosave antigo.', { cause: error });
  }
  const imageWidth = image?.naturalWidth || image?.videoWidth || image?.width;
  const imageHeight = image?.naturalHeight || image?.videoHeight || image?.height;
  if (!Number.isFinite(imageWidth) || !Number.isFinite(imageHeight) || imageWidth < 1 || imageHeight < 1) {
    throw new ProjectRestoreError('A imagem do autosave antigo não possui dimensões válidas.');
  }

  let document;
  let rasterSurfaces;
  try {
    document = createDocument({
      width: legacyRecord.width,
      height: legacyRecord.height,
      name: 'Recuperado',
      ...(typeof idFactory === 'function' ? { idFactory } : {})
    });
    const imageLayer = document.layers[0];
    imageLayer.name = 'Imagem recuperada';
    imageLayer.role = 'image';
    imageLayer.locked = true;
    delete imageLayer.backgroundColor;
    rasterSurfaces = createDocumentRasterSurfaces(document, canvasFactory);
    rasterSurfaces.get(imageLayer.id).context.drawImage(image, 0, 0, document.width, document.height);
  } catch (error) {
    throw new ProjectRestoreError('Não foi possível converter o autosave antigo para camadas.', { cause: error });
  }

  const rasterBlobs = {};
  for (const layer of document.layers) {
    const surface = rasterSurfaces.get(layer.id);
    try {
      const blob = await canvasToBlob(surface.canvas, 'image/png');
      if (!isBlob(blob) || blob.type !== 'image/png') throw new Error('A camada migrada não foi codificada como PNG.');
      rasterBlobs[layer.id] = blob;
    } catch (error) {
      throw new ProjectRestoreError('Não foi possível preservar a camada migrada "' + layer.name + '".', { cause: error });
    }
  }

  return makeProjectRecord(document, rasterBlobs, legacyRecord.updatedAt);
}

export async function hydrateProject(projectRecord, { decodeBlob, canvasFactory } = {}) {
  if (!projectRecord || projectRecord.id !== 'autosave' || projectRecord.schemaVersion !== SCHEMA_VERSION) {
    throw new ProjectRestoreError('A versão do arquivo de projeto não é suportada.');
  }
  const document = cloneDocumentDescriptor(projectRecord.document);
  validateRasterBlobs(document, projectRecord.rasterBlobs);
  if (typeof decodeBlob !== 'function') throw new TypeError('A project image decoder is required.');
  const rasterSurfaces = createDocumentRasterSurfaces(document, canvasFactory);

  for (const layer of document.layers) {
    if (layer.type !== 'raster') continue;
    const surface = rasterSurfaces.get(layer.id);
    let image;
    try {
      image = await decodeBlob(projectRecord.rasterBlobs[layer.id]);
      if (!image) throw new Error('Decoder returned an empty image.');
      surface.context.drawImage(image, 0, 0, document.width, document.height);
    } catch (error) {
      throw new ProjectRestoreError('Não foi possível recuperar a camada "' + layer.name + '".', { cause: error });
    } finally {
      if (typeof image?.close === 'function') image.close();
    }
  }

  return { document, rasterSurfaces };
}


function defaultCanvasFactory() {
  if (!globalThis.document?.createElement) {
    throw new Error('A browser canvas or an explicit canvasFactory is required.');
  }
  return globalThis.document.createElement('canvas');
}

export function createDocumentFromImage(image, {
  name = 'Imagem importada',
  canvasFactory = defaultCanvasFactory,
  idFactory
} = {}) {
  const sourceWidth = image?.naturalWidth || image?.videoWidth || image?.width;
  const sourceHeight = image?.naturalHeight || image?.videoHeight || image?.height;
  if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth < 1 || sourceHeight < 1) {
    throw new ProjectRestoreError('A imagem importada não possui dimensões válidas.');
  }
  const dimensions = normalizeDocumentSize(sourceWidth, sourceHeight);
  validateDimensions(dimensions.width, dimensions.height);
  const document = createDocument({
    ...dimensions,
    name:typeof name === 'string' && name.trim() ? name.trim() : 'Imagem importada',
    ...(typeof idFactory === 'function' ? {idFactory} : {})
  });
  const imageLayer = document.layers[0];
  imageLayer.name = 'Imagem';
  imageLayer.role = 'image';
  imageLayer.locked = true;
  delete imageLayer.backgroundColor;
  const rasterSurfaces = createDocumentRasterSurfaces(document, canvasFactory);
  rasterSurfaces.get(imageLayer.id).context.drawImage(
    image, 0, 0, document.width, document.height
  );
  return {document,rasterSurfaces};
}

export function createCompositeCanvas(
  documentModel,
  rasterSurfaces,
  canvasFactory = defaultCanvasFactory
) {
  const document = cloneDocumentDescriptor(documentModel);
  if (!(rasterSurfaces instanceof Map)) {
    throw new TypeError('Raster surfaces must be a Map.');
  }
  if (typeof canvasFactory !== 'function') {
    throw new TypeError('canvasFactory must be a function.');
  }
  const canvas = canvasFactory();
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new TypeError('canvasFactory must return a canvas element.');
  }
  canvas.width = document.width;
  canvas.height = document.height;
  const context = canvas.getContext('2d');
  if (!context) throw new ProjectRestoreError('Não foi possível criar a tela de composição.');
  for (const layer of document.layers) {
    if (layer.type !== 'raster') continue;
    const surface = rasterSurfaces.get(layer.id);
    if (!surface?.canvas || surface.canvas.width !== document.width || surface.canvas.height !== document.height) {
      throw new ProjectRestoreError('A superfície raster da camada "' + layer.name + '" não está disponível para exportação.');
    }
  }
  composeDocument(document, rasterSurfaces, context, (layer, targetContext) =>
    drawTextLayer(targetContext, layer, {applyOpacity:false})
  );
  return canvas;
}

export async function exportProjectPNG(
  documentModel,
  rasterSurfaces,
  canvasFactory = defaultCanvasFactory,
  canvasToBlob = defaultCanvasToBlob
) {
  if (typeof canvasToBlob !== 'function') throw new TypeError('A Canvas-to-Blob encoder is required.');
  const canvas = createCompositeCanvas(documentModel, rasterSurfaces, canvasFactory);
  let blob;
  try {
    blob = await canvasToBlob(canvas, 'image/png');
  } catch (error) {
    throw new ProjectRestoreError('Não foi possível exportar a composição do documento.', {cause:error});
  }
  if (!isBlob(blob) || blob.type !== 'image/png') {
    throw new ProjectRestoreError('A composição não foi exportada como PNG.');
  }
  return blob;
}
