import { getTextHandleAtPoint, hitTestTextLayer } from './text-geometry.js';

export function resolveTextInteraction(point, layers, selectedLayerId, handleSize = 8) {
  if (!point || !Array.isArray(layers)) return null;

  const selected = layers.find(layer => layer.id === selectedLayerId) ?? null;
  if (selected?.type === 'text' && selected.visible !== false) {
    const handle = getTextHandleAtPoint(point, selected, handleSize);
    if (handle) return { layer:selected, handle };
  }

  const hit = [...layers].reverse().find(layer =>
    layer.type === 'text' && layer.visible !== false && hitTestTextLayer(point, layer)
  );
  return hit ? { layer:hit, handle:'move' } : null;
}
