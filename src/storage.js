export function createAutosaveRecord(blob, width, height, updatedAt = Date.now()) {
  if (!blob || typeof blob.size !== 'number' || typeof blob.type !== 'string') {
    throw new TypeError('Autosave requires a Blob.');
  }
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError('Autosave dimensions must be positive finite numbers.');
  }
  return {
    id: 'autosave',
    blob,
    width: Math.round(width),
    height: Math.round(height),
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now()
  };
}

function isBlobLike(value) {
  return Boolean(value && typeof value.size === 'number' && value.size >= 0
    && typeof value.type === 'string');
}

function validDimensions(width, height) {
  return Number.isInteger(width) && Number.isInteger(height)
    && width > 0 && height > 0 && width <= 4096 && height <= 4096
    && width * height <= 16_000_000;
}

function isLegacyAutosave(record) {
  return record?.id === 'autosave'
    && isBlobLike(record.blob)
    && validDimensions(record.width, record.height);
}

function isLayeredAutosave(record) {
  if (record?.id !== 'autosave' || record.schemaVersion !== 2) return false;
  const document = record.document;
  if (!document || document.schemaVersion !== 2
    || typeof document.id !== 'string' || !document.id
    || typeof document.name !== 'string' || !document.name.trim()
    || !validDimensions(document.width, document.height)
    || !Array.isArray(document.layers) || document.layers.length < 2
    || !record.rasterBlobs || typeof record.rasterBlobs !== 'object'
    || Array.isArray(record.rasterBlobs)) {
    return false;
  }

  const seen = new Set();
  const rasterIds = new Set();
  for (const layer of document.layers) {
    if (!layer || typeof layer.id !== 'string' || !layer.id || seen.has(layer.id)) return false;
    seen.add(layer.id);
    if (layer.type === 'raster') {
      rasterIds.add(layer.id);
    } else if (layer.type !== 'text') {
      return false;
    }
  }

  const bottom = document.layers[0];
  if (bottom.type !== 'raster' || !bottom.locked
    || !['background', 'image'].includes(bottom.role)) return false;

  const active = document.layers.find(layer => layer.id === document.activeRasterLayerId);
  if (!active || active.type !== 'raster' || active.locked) return false;
  if (!seen.has(document.selectedLayerId)) return false;

  const blobKeys = Object.keys(record.rasterBlobs);
  if (blobKeys.length !== rasterIds.size) return false;
  for (const id of rasterIds) {
    const blob = record.rasterBlobs[id];
    if (!isBlobLike(blob) || blob.type !== 'image/png') return false;
  }
  return blobKeys.every(id => rasterIds.has(id));
}

function validAutosave(record) {
  return isLegacyAutosave(record) || isLayeredAutosave(record);
}

export class ProjectStore {
  constructor({ indexedDBApi = globalThis.indexedDB, dbName = 'drago-paint-studio' } = {}) {
    this.indexedDBApi = indexedDBApi;
    this.dbName = dbName;
    this.databasePromise = null;
  }

  open() {
    if (!this.indexedDBApi) return Promise.reject(new Error('IndexedDB is unavailable.'));
    if (this.databasePromise) return this.databasePromise;
    this.databasePromise = new Promise((resolve, reject) => {
      let request;
      try {
        request = this.indexedDBApi.open(this.dbName, 1);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('projects')) {
          database.createObjectStore('projects', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open local project storage.'));
      request.onblocked = () => reject(new Error('Local project storage is blocked by another tab.'));
    });
    return this.databasePromise;
  }

  async save(record) {
    try {
      if (!validAutosave(record)) throw new TypeError('Invalid autosave project record.');
      const database = await this.open();
      return await new Promise((resolve, reject) => {
        let transaction;
        try {
          transaction = database.transaction('projects', 'readwrite');
          transaction.objectStore('projects').put(record);
        } catch (error) {
          reject(error);
          return;
        }
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => reject(transaction.error || new Error('Autosave failed.'));
        transaction.onabort = () => reject(transaction.error || new Error('Autosave was aborted.'));
      });
    } catch {
      return false;
    }
  }

  async load() {
    try {
      const database = await this.open();
      return await new Promise((resolve, reject) => {
        let transaction;
        let request;
        try {
          transaction = database.transaction('projects', 'readonly');
          request = transaction.objectStore('projects').get('autosave');
        } catch (error) {
          reject(error);
          return;
        }
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error('Could not load the local project.'));
        transaction.onabort = () => reject(transaction.error || new Error('Project read was aborted.'));
      });
    } catch {
      return null;
    }
  }
}
