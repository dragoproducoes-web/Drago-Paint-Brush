export function pointerToCanvasPoint(clientX, clientY, rect, canvasWidth, canvasHeight) {
  if (!rect || !Number.isFinite(rect.left) || !Number.isFinite(rect.top) ||
      !Number.isFinite(rect.width) || !Number.isFinite(rect.height) ||
      rect.width <= 0 || rect.height <= 0 ||
      !Number.isFinite(clientX) || !Number.isFinite(clientY) ||
      !Number.isFinite(canvasWidth) || !Number.isFinite(canvasHeight) ||
      canvasWidth <= 0 || canvasHeight <= 0) return null;
  const x = ((clientX - rect.left) / rect.width) * canvasWidth;
  const y = ((clientY - rect.top) / rect.height) * canvasHeight;
  return { x:Math.min(canvasWidth,Math.max(0,x)), y:Math.min(canvasHeight,Math.max(0,y)) };
}
export function zoomScrollOffset(scrollOffset,pointerOffset,oldZoom,newZoom) {
  if (![scrollOffset,pointerOffset,oldZoom,newZoom].every(Number.isFinite)||oldZoom<=0||newZoom<=0)
    return Math.max(0,Number.isFinite(scrollOffset)?scrollOffset:0);
  return Math.max(0,((scrollOffset+pointerOffset)*newZoom/oldZoom)-pointerOffset);
}
export function clampZoom(value) {
  const zoom=Number(value);
  if(!Number.isFinite(zoom))return 1;
  return Math.min(4,Math.max(.15,zoom));
}

export function canvasStageSize(contentWidth, contentHeight, viewportWidth, viewportHeight, margin = 46) {
  const safe = (value, fallback) => Number.isFinite(value) && value > 0 ? value : fallback;
  const width = safe(contentWidth, 1);
  const height = safe(contentHeight, 1);
  const viewWidth = safe(viewportWidth, 1);
  const viewHeight = safe(viewportHeight, 1);
  const safeMargin = Number.isFinite(margin) ? Math.max(0, margin) : 46;

  return {
    width: Math.max(viewWidth, Math.ceil(width + safeMargin * 2)),
    height: Math.max(viewHeight, Math.ceil(height + safeMargin * 2))
  };
}

export function scrollViewportByWheel(viewport, deltaX, deltaY, deltaMode = 0, lineHeight = 16) {
  if (!viewport || ![viewport.scrollLeft, viewport.scrollTop, viewport.scrollWidth, viewport.scrollHeight,
    viewport.clientWidth, viewport.clientHeight].every(Number.isFinite)) return false;

  const mode = Number.isInteger(deltaMode) ? deltaMode : 0;
  const toPixels = (delta, extent) => {
    if (!Number.isFinite(delta)) return 0;
    if (mode === 1) return delta * Math.max(1, lineHeight);
    if (mode === 2) return delta * Math.max(1, extent);
    return delta;
  };

  const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  const nextLeft = Math.min(maxLeft, Math.max(0, viewport.scrollLeft + toPixels(deltaX, viewport.clientWidth)));
  const nextTop = Math.min(maxTop, Math.max(0, viewport.scrollTop + toPixels(deltaY, viewport.clientHeight)));

  if (nextLeft === viewport.scrollLeft && nextTop === viewport.scrollTop) return false;
  viewport.scrollLeft = nextLeft;
  viewport.scrollTop = nextTop;
  return true;
}
