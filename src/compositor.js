function validDocument(document) {
  return document && Number.isInteger(document.width) && Number.isInteger(document.height)
    && Array.isArray(document.layers);
}

export function composeDocument(document, rasterSurfaces, targetContext, renderTextLayer = null) {
  if (!validDocument(document)) throw new TypeError('A valid document is required for composition.');
  if (!(rasterSurfaces instanceof Map)) throw new TypeError('Raster surfaces must be provided as a Map.');
  if (!targetContext || typeof targetContext.clearRect !== 'function'
    || typeof targetContext.save !== 'function' || typeof targetContext.restore !== 'function') {
    throw new TypeError('A Canvas 2D target context is required.');
  }

  targetContext.clearRect(0, 0, document.width, document.height);
  for (const layer of document.layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    targetContext.save();
    try {
      targetContext.globalAlpha = layer.opacity;
      if (layer.type === 'raster') {
        const surface = rasterSurfaces.get(layer.id);
        if (surface?.canvas && typeof targetContext.drawImage === 'function') {
          targetContext.drawImage(surface.canvas, 0, 0);
        }
      } else if (layer.type === 'text' && typeof renderTextLayer === 'function') {
        renderTextLayer(layer, targetContext);
      }
    } finally {
      targetContext.restore();
    }
  }
}
