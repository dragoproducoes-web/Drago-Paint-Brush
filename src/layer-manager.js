import {
  createRasterLayer,
  createTextLayer,
  findLayer,
  moveLayer,
  removeLayer,
  updateLayer
} from './document.js';
import { createRasterSurface, cloneRasterSurface } from './raster.js';

let fallbackId = 0;
function defaultIdFactory() {
  fallbackId += 1;
  return 'layer-' + Date.now().toString(36) + '-' + fallbackId.toString(36);
}

function cloneLayer(layer) {
  return { ...layer };
}

function layerStateBytes(state) {
  return JSON.stringify({
    layers:state.layers,
    selectedLayerId:state.selectedLayerId,
    activeRasterLayerId:state.activeRasterLayerId
  }).length * 2;
}

function retainedSurfaceBytes(before, after) {
  const addedOrRemoved = new Set();
  for (const id of before.rasterSurfaces.keys()) {
    if (!after.rasterSurfaces.has(id)) addedOrRemoved.add(id);
  }
  for (const id of after.rasterSurfaces.keys()) {
    if (!before.rasterSurfaces.has(id)) addedOrRemoved.add(id);
  }
  let bytes = 0;
  for (const id of addedOrRemoved) {
    const surface = after.rasterSurfaces.get(id) ?? before.rasterSurfaces.get(id);
    if (surface?.canvas) bytes += surface.canvas.width * surface.canvas.height * 4;
  }
  return bytes;
}

export class LayerManager {
  constructor({
    getDocument,
    getRasterSurfaces,
    history,
    canvasFactory,
    idFactory = defaultIdFactory,
    onChange = () => {},
    onPreview = null
  } = {}) {
    if (typeof getDocument !== 'function' || typeof getRasterSurfaces !== 'function') {
      throw new TypeError('LayerManager requires document and raster surface providers.');
    }
    if (!history || typeof history.push !== 'function') {
      throw new TypeError('LayerManager requires the shared document history.');
    }
    if (idFactory !== undefined && typeof idFactory !== 'function') {
      throw new TypeError('idFactory must be a function.');
    }
    if (typeof onChange !== 'function') throw new TypeError('onChange must be a function.');
    this.getDocument = getDocument;
    this.getRasterSurfaces = getRasterSurfaces;
    this.history = history;
    this.canvasFactory = canvasFactory;
    this.idFactory = idFactory;
    this.onChange = onChange;
    this.onPreview = typeof onPreview === 'function' ? onPreview : onChange;
    this.opacityEdit = null;
  }

  snapshot() {
    const document = this.getDocument();
    const surfaces = this.getRasterSurfaces();
    return {
      layers:document.layers.map(cloneLayer),
      selectedLayerId:document.selectedLayerId,
      activeRasterLayerId:document.activeRasterLayerId,
      rasterSurfaces:new Map(surfaces)
    };
  }

  restore(snapshot) {
    const document = this.getDocument();
    const surfaces = this.getRasterSurfaces();
    document.layers = snapshot.layers.map(cloneLayer);
    document.selectedLayerId = snapshot.selectedLayerId;
    document.activeRasterLayerId = snapshot.activeRasterLayerId;
    surfaces.clear();
    for (const [id, surface] of snapshot.rasterSurfaces) surfaces.set(id, surface);
    this.onChange();
  }

  commitMutation(label, mutate) {
    if (this.opacityEdit) this.commitOpacityEdit();
    const before = this.snapshot();
    let result = false;
    try {
      result = mutate();
    } catch {
      this.restore(before);
      return false;
    }
    if (!result) {
      this.restore(before);
      return false;
    }

    const after = this.snapshot();
    const byteSize = layerStateBytes(before) + layerStateBytes(after)
      + retainedSurfaceBytes(before, after);
    if (byteSize > (this.history.maxBytes ?? 128 * 1024 * 1024)) {
      this.restore(before);
      return false;
    }

    const accepted = this.history.push({
      label,
      byteSize,
      undo:() => this.restore(before),
      redo:() => this.restore(after)
    });
    if (!accepted) {
      this.restore(before);
      return false;
    }
    this.onChange();
    return result;
  }

  newLayerName() {
    const document = this.getDocument();
    let number = document.layers.filter(layer => layer.type === 'raster' && layer.role !== 'background').length + 1;
    let name = 'Camada ' + number;
    while (document.layers.some(layer => layer.name === name)) {
      number += 1;
      name = 'Camada ' + number;
    }
    return name;
  }

  makeRasterLayer({ name = this.newLayerName(), id = this.idFactory() } = {}) {
    const document = this.getDocument();
    if (document.layers.some(layer => layer.id === id)) return null;
    const layer = createRasterLayer({ id, name, role:'content' });
    const surface = createRasterSurface(document.width, document.height, this.canvasFactory);
    this.getRasterSurfaces().set(layer.id, surface);
    return { layer, surface };
  }

  ensureActiveRaster() {
    const document = this.getDocument();
    const surfaces = this.getRasterSurfaces();
    const eligible = [...document.layers].reverse().find(layer =>
      layer.type === 'raster' && !layer.locked && surfaces.has(layer.id)
    );
    if (eligible) {
      document.activeRasterLayerId = eligible.id;
      return eligible;
    }
    const created = this.makeRasterLayer();
    if (!created) return null;
    document.layers.push(created.layer);
    document.selectedLayerId = created.layer.id;
    document.activeRasterLayerId = created.layer.id;
    return created.layer;
  }

  selectLayer(layerId) {
    if (this.opacityEdit) this.commitOpacityEdit();
    const document = this.getDocument();
    const layer = findLayer(document, layerId);
    if (!layer) return false;
    document.selectedLayerId = layerId;
    if (layer.type === 'raster' && !layer.locked && this.getRasterSurfaces().has(layerId)) {
      document.activeRasterLayerId = layerId;
    }
    this.onChange();
    return true;
  }

  addRaster() {
    let created = null;
    const committed = this.commitMutation('Criar camada', () => {
      created = this.makeRasterLayer();
      if (!created) return false;
      const document = this.getDocument();
      const selectedIndex = document.layers.findIndex(layer => layer.id === document.selectedLayerId);
      document.layers.splice(selectedIndex >= 0 ? selectedIndex + 1 : document.layers.length, 0, created.layer);
      document.selectedLayerId = created.layer.id;
      document.activeRasterLayerId = created.layer.id;
      return true;
    });
    return committed ? findLayer(this.getDocument(), created.layer.id) : null;
  }

  duplicate(layerId) {
    let duplicate = null;
    const committed = this.commitMutation('Duplicar camada', () => {
      const document = this.getDocument();
      const source = findLayer(document, layerId);
      if (!source || source.role === 'background') return false;
      const id = this.idFactory();
      if (document.layers.some(layer => layer.id === id)) return false;
      const name = source.name + ' cópia';

      if (source.type === 'text') {
        duplicate = createTextLayer({ ...source, id, name });
      } else if (source.type === 'raster') {
        const sourceSurface = this.getRasterSurfaces().get(source.id);
        if (!sourceSurface) return false;
        duplicate = createRasterLayer({ ...source, id, name });
        const copy = cloneRasterSurface(sourceSurface, this.canvasFactory);
        this.getRasterSurfaces().set(id, copy);
      } else {
        return false;
      }

      const index = document.layers.findIndex(layer => layer.id === source.id);
      document.layers.splice(index + 1, 0, duplicate);
      document.selectedLayerId = duplicate.id;
      if (duplicate.type === 'raster' && !duplicate.locked) {
        document.activeRasterLayerId = duplicate.id;
      }
      return true;
    });
    return committed ? findLayer(this.getDocument(), duplicate.id) : null;
  }

  rename(layerId, name) {
    if (typeof name !== 'string' || !name.trim()) return false;
    const document = this.getDocument();
    const layer = findLayer(document, layerId);
    if (!layer || layer.role === 'background' || layer.name === name.trim()) return false;
    return this.commitMutation('Renomear camada', () => updateLayer(document, layerId, { name:name.trim() }));
  }

  move(layerId, direction) {
    const document = this.getDocument();
    const index = document.layers.findIndex(layer => layer.id === layerId);
    if (index <= 0) return false;
    let targetIndex;
    if (direction === 'up') targetIndex = index + 1;
    else if (direction === 'down') targetIndex = index - 1;
    else return false;
    if (targetIndex >= document.layers.length || targetIndex < 1) return false;
    return this.commitMutation('Reordenar camada', () => moveLayer(document, layerId, targetIndex));
  }

  setVisible(layerId, visible) {
    const layer = findLayer(this.getDocument(), layerId);
    if (!layer || typeof visible !== 'boolean' || layer.visible === visible) return false;
    return this.commitMutation('Alterar visibilidade da camada', () =>
      updateLayer(this.getDocument(), layerId, { visible })
    );
  }

  toggleVisible(layerId) {
    const layer = findLayer(this.getDocument(), layerId);
    return layer ? this.setVisible(layerId, !layer.visible) : false;
  }

  setLocked(layerId, locked) {
    const document = this.getDocument();
    const layer = findLayer(document, layerId);
    if (!layer || layer.role === 'background' || typeof locked !== 'boolean' || layer.locked === locked) return false;
    return this.commitMutation('Bloquear camada', () => {
      const changed = updateLayer(document, layerId, { locked });
      if (!changed) return false;
      if (layer.type === 'raster' && document.activeRasterLayerId === layerId && layer.locked) {
        this.ensureActiveRaster();
      }
      if (document.selectedLayerId === layerId && layer.locked) {
        const candidate = [...document.layers].reverse().find(item =>
          item.type === 'raster' && !item.locked && this.getRasterSurfaces().has(item.id)
        );
        if (candidate) document.activeRasterLayerId = candidate.id;
      }
      return true;
    });
  }

  toggleLock(layerId) {
    const layer = findLayer(this.getDocument(), layerId);
    return layer ? this.setLocked(layerId, !layer.locked) : false;
  }

  beginOpacityEdit(layerId) {
    if (this.opacityEdit?.layerId === layerId) return true;
    if (this.opacityEdit) this.commitOpacityEdit();
    const layer = findLayer(this.getDocument(), layerId);
    if (!layer) return false;
    this.opacityEdit = {layerId,before:this.snapshot()};
    return true;
  }

  previewOpacity(layerId, opacity) {
    if (!Number.isFinite(opacity)) return false;
    if (!this.beginOpacityEdit(layerId)) return false;
    const value = Math.min(1, Math.max(0, opacity));
    const changed = updateLayer(this.getDocument(), layerId, { opacity:value });
    if (changed) this.onPreview();
    return changed;
  }

  commitOpacityEdit(layerId = this.opacityEdit?.layerId) {
    const session = this.opacityEdit;
    if (!session || (layerId && session.layerId !== layerId)) return false;
    this.opacityEdit = null;
    const after = this.snapshot();
    if (JSON.stringify(session.before.layers) === JSON.stringify(after.layers)) return false;
    const byteSize = layerStateBytes(session.before) + layerStateBytes(after);
    const accepted = this.history.push({
      label:'Alterar opacidade da camada',
      byteSize,
      undo:() => this.restore(session.before),
      redo:() => this.restore(after)
    });
    if (!accepted) {
      this.restore(session.before);
      return false;
    }
    this.onChange();
    return true;
  }

  cancelOpacityEdit() {
    if (!this.opacityEdit) return false;
    const session = this.opacityEdit;
    this.opacityEdit = null;
    this.restore(session.before);
    return true;
  }

  setOpacity(layerId, opacity) {
    if (!Number.isFinite(opacity)) return false;
    const value = Math.min(1, Math.max(0, opacity));
    const layer = findLayer(this.getDocument(), layerId);
    if (!layer || Math.abs(layer.opacity - value) < 0.005) return false;
    if (!this.beginOpacityEdit(layerId)) return false;
    if (!this.previewOpacity(layerId, value)) return false;
    return this.commitOpacityEdit(layerId);
  }

  delete(layerId) {
    const document = this.getDocument();
    const layer = findLayer(document, layerId);
    if (!layer || layer.role === 'background') return false;
    return this.commitMutation('Excluir camada', () => {
      const removed = removeLayer(document, layerId);
      if (!removed) return false;
      if (removed.type === 'raster') this.getRasterSurfaces().delete(layerId);
      const active = findLayer(document, document.activeRasterLayerId);
      if (!active || active.type !== 'raster' || active.locked || !this.getRasterSurfaces().has(active.id)) {
        this.ensureActiveRaster();
      }
      return true;
    });
  }
}
