const RESIZE_HANDLES = new Set([
  'top-left', 'top', 'top-right', 'right',
  'bottom-right', 'bottom', 'bottom-left', 'left'
]);

function isPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

function normalizeAngle(angle) {
  let normalized = angle % (Math.PI * 2);
  if (normalized > Math.PI) normalized -= Math.PI * 2;
  if (normalized < -Math.PI) normalized += Math.PI * 2;
  return normalized;
}

function toLocal(point, layer) {
  const centerX = layer.x + layer.width / 2;
  const centerY = layer.y + layer.height / 2;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  const cos = Math.cos(layer.rotation || 0);
  const sin = Math.sin(layer.rotation || 0);
  return {
    x: dx * cos + dy * sin + layer.width / 2,
    y: -dx * sin + dy * cos + layer.height / 2
  };
}

function toWorld(localX, localY, layer, width = layer.width, height = layer.height) {
  const centerX = layer.x + layer.width / 2;
  const centerY = layer.y + layer.height / 2;
  const dx = localX - layer.width / 2;
  const dy = localY - layer.height / 2;
  const cos = Math.cos(layer.rotation || 0);
  const sin = Math.sin(layer.rotation || 0);
  return {
    x: centerX + dx * cos - dy * sin,
    y: centerY + dx * sin + dy * cos
  };
}

function rotatedCenterForAnchor(anchorWorld, anchorX, anchorY, width, height, rotation) {
  const dx = (anchorX - 0.5) * width;
  const dy = (anchorY - 0.5) * height;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: anchorWorld.x - (dx * cos - dy * sin),
    y: anchorWorld.y - (dx * sin + dy * cos)
  };
}

export function hitTestTextLayer(documentPoint, textLayer) {
  if (!isPoint(documentPoint) || !textLayer || textLayer.visible === false) return false;
  const local = toLocal(documentPoint, textLayer);
  return local.x >= 0 && local.y >= 0
    && local.x <= textLayer.width && local.y <= textLayer.height;
}

export function getTextHandleAtPoint(documentPoint, textLayer, handleSize = 8) {
  if (!isPoint(documentPoint) || !textLayer) return null;
  const radius = Number.isFinite(handleSize) ? Math.max(1, handleSize) : 8;
  const local = toLocal(documentPoint, textLayer);
  const middleX = textLayer.width / 2;
  const middleY = textLayer.height / 2;
  const candidates = [
    ['top-left', 0, 0],
    ['top', middleX, 0],
    ['top-right', textLayer.width, 0],
    ['right', textLayer.width, middleY],
    ['bottom-right', textLayer.width, textLayer.height],
    ['bottom', middleX, textLayer.height],
    ['bottom-left', 0, textLayer.height],
    ['left', 0, middleY],
    ['rotate', middleX, -28]
  ];
  let closest = null;
  let closestDistance = radius * radius;
  for (const [name, x, y] of candidates) {
    const dx = local.x - x;
    const dy = local.y - y;
    const distance = dx * dx + dy * dy;
    if (distance <= closestDistance) {
      closest = name;
      closestDistance = distance;
    }
  }
  return closest;
}

export function transformTextLayer(textLayer, transform, startPoint, currentPoint) {
  if (!textLayer || !isPoint(startPoint) || !isPoint(currentPoint)) return null;
  if (transform === 'move') {
    return {
      ...textLayer,
      x: textLayer.x + currentPoint.x - startPoint.x,
      y: textLayer.y + currentPoint.y - startPoint.y
    };
  }

  if (transform === 'rotate') {
    const centerX = textLayer.x + textLayer.width / 2;
    const centerY = textLayer.y + textLayer.height / 2;
    const startAngle = Math.atan2(startPoint.y - centerY, startPoint.x - centerX);
    const currentAngle = Math.atan2(currentPoint.y - centerY, currentPoint.x - centerX);
    return { ...textLayer, rotation: normalizeAngle(textLayer.rotation + currentAngle - startAngle) };
  }

  if (RESIZE_HANDLES.has(transform)) {
    const start = toLocal(startPoint, textLayer);
    const current = toLocal(currentPoint, textLayer);
    const rotation = textLayer.rotation || 0;

    if (transform === 'left' || transform === 'right') {
      const anchorX = transform === 'left' ? 1 : 0;
      const anchorWorld = toWorld(anchorX * textLayer.width, textLayer.height / 2, textLayer);
      const delta = current.x - start.x;
      const width = Math.max(1, textLayer.width + (transform === 'left' ? -delta : delta));
      const center = rotatedCenterForAnchor(anchorWorld, anchorX, 0.5, width, textLayer.height, rotation);
      return {
        ...textLayer,
        x: center.x - width / 2,
        y: center.y - textLayer.height / 2,
        width
      };
    }

    if (transform === 'top' || transform === 'bottom') {
      const anchorY = transform === 'top' ? 1 : 0;
      const anchorWorld = toWorld(textLayer.width / 2, anchorY * textLayer.height, textLayer);
      const delta = current.y - start.y;
      const height = Math.max(1, textLayer.height + (transform === 'top' ? -delta : delta));
      const center = rotatedCenterForAnchor(anchorWorld, 0.5, anchorY, textLayer.width, height, rotation);
      return {
        ...textLayer,
        x: center.x - textLayer.width / 2,
        y: center.y - height / 2,
        height
      };
    }

    const cornerAnchors = {
      'top-left': [1, 1],
      'top-right': [0, 1],
      'bottom-right': [0, 0],
      'bottom-left': [1, 0]
    };
    const anchor = cornerAnchors[transform];
    const anchorWorld = toWorld(anchor[0] * textLayer.width, anchor[1] * textLayer.height, textLayer);
    const initialDistance = Math.hypot(start.x - anchor[0] * textLayer.width, start.y - anchor[1] * textLayer.height);
    const currentDistance = Math.hypot(current.x - anchor[0] * textLayer.width, current.y - anchor[1] * textLayer.height);
    if (initialDistance < 0.001 || !Number.isFinite(currentDistance)) return null;
    const scale = Math.max(0.01, currentDistance / initialDistance);
    const width = Math.max(1, textLayer.width * scale);
    const height = Math.max(1, textLayer.height * scale);
    const center = rotatedCenterForAnchor(anchorWorld, anchor[0], anchor[1], width, height, rotation);
    return {
      ...textLayer,
      x: center.x - width / 2,
      y: center.y - height / 2,
      width,
      height,
      fontSize: Math.max(1, textLayer.fontSize * scale)
    };
  }

  return null;
}
