export function handleHistoryShortcut(event, {
  commitPending = () => {},
  undo = () => false,
  redo = () => false,
  onChange = () => {}
} = {}) {
  if (!(event?.ctrlKey || event?.metaKey)) return false;

  const key = typeof event.key === 'string' ? event.key.toLowerCase() : '';
  let action = null;
  if (key === 'z') action = event.shiftKey ? 'redo' : 'undo';
  else if (key === 'y') action = 'redo';
  if (!action) return false;

  event.preventDefault?.();
  commitPending();
  const changed = action === 'undo' ? undo() : redo();
  if (changed) onChange();
  return true;
}
