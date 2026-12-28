const CONTROL_DEFINITIONS = Object.freeze([
  { selector:'#text-content', key:'text', events:['input'] },
  { selector:'#text-font-family', key:'fontFamily', events:['input','change'] },
  { selector:'#text-font-size', key:'fontSize', events:['input','change'] },
  { selector:'#text-font-weight', key:'fontWeight', events:['change'] },
  { selector:'#text-italic', key:'italic', events:['change'] },
  { selector:'#text-color', key:'color', events:['input','change'] },
  { selector:'#text-align', key:'align', events:['change'] },
  { selector:'#text-line-height', key:'lineHeight', events:['input','change'] },
  { selector:'#text-letter-spacing', key:'letterSpacing', events:['input','change'] }
]);

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function readValue(key, control, layer) {
  if (key === 'text') return String(control.value ?? '').slice(0, 100_000);
  if (key === 'fontFamily') {
    const value = String(control.value ?? '').trim();
    return value.slice(0, 128) || 'Arial, sans-serif';
  }
  if (key === 'fontSize') {
    const value = Number.parseFloat(control.value);
    return clamp(Number.isFinite(value) ? value : layer.fontSize, 1, 2048);
  }
  if (key === 'fontWeight') {
    const value = Number.parseInt(control.value, 10);
    return Number.isInteger(value) && value >= 100 && value <= 900 ? value : 400;
  }
  if (key === 'italic') return Boolean(control.checked);
  if (key === 'color') {
    const value = String(control.value ?? '');
    return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : layer.color;
  }
  if (key === 'align') {
    const value = String(control.value ?? '');
    return ['left', 'center', 'right'].includes(value) ? value : 'left';
  }
  if (key === 'lineHeight') {
    const value = Number.parseFloat(control.value);
    return clamp(Number.isFinite(value) ? value : layer.lineHeight, 0.5, 4);
  }
  if (key === 'letterSpacing') {
    const value = Number.parseFloat(control.value);
    return clamp(Number.isFinite(value) ? value : layer.letterSpacing, -50, 200);
  }
  return undefined;
}

export function createTextPanel({
  root,
  getSelectedTextLayer,
  updateTextLayer,
  commitEdit,
  onDirty = () => {}
} = {}) {
  if (!root || typeof root.querySelector !== 'function') {
    throw new TypeError('Text panel requires a root element.');
  }
  if (typeof getSelectedTextLayer !== 'function'
    || typeof updateTextLayer !== 'function'
    || typeof commitEdit !== 'function') {
    throw new TypeError('Text panel requires selection, update, and commit callbacks.');
  }

  const controls = new Map(CONTROL_DEFINITIONS.map(definition => [
    definition.key,
    root.querySelector(definition.selector)
  ]));
  const commitButton = root.querySelector('#text-commit');
  const cancelButton = root.querySelector('#text-cancel');
  const contentControl = controls.get('text');
  let editSession = null;
  let isTextEditing = false;

  function selectedLayer() {
    const layer = getSelectedTextLayer();
    return layer?.type === 'text' ? layer : null;
  }

  function populate(layer) {
    root.hidden = !layer;
    root.dataset.editing = isTextEditing && layer ? 'true' : 'false';
    if (!layer) return;
    for (const [key, control] of controls) {
      if (!control) continue;
      if (key === 'italic') control.checked = Boolean(layer.italic);
      else if (layer[key] !== undefined) control.value = String(layer[key]);
    }
  }

  function beginEdit() {
    const layer = selectedLayer();
    if (!layer) return false;
    if (editSession?.layerId === layer.id) return true;
    if (editSession) commit();
    editSession = {
      layerId:layer.id,
      layer,
      before:{...layer}
    };
    return true;
  }

  function commit() {
    if (!editSession) return false;
    const session = editSession;
    const after = {...session.layer};
    editSession = null;
    isTextEditing = false;
    root.dataset.editing = 'false';
    populate(selectedLayer());
    if (JSON.stringify(session.before) !== JSON.stringify(after)) {
      commitEdit(session.before, after);
      onDirty();
      return true;
    }
    return false;
  }

  function cancel() {
    if (!editSession) return false;
    const session = editSession;
    editSession = null;
    isTextEditing = false;
    root.dataset.editing = 'false';
    updateTextLayer(session.layerId, session.before);
    Object.assign(session.layer, session.before);
    populate(selectedLayer());
    onDirty();
    return true;
  }

  function handleControl(key, control) {
    const layer = selectedLayer();
    if (!layer || !beginEdit()) return;
    const patch = {[key]:readValue(key, control, layer)};
    if (updateTextLayer(layer.id, patch)) {
      onDirty();
    }
  }

  for (const definition of CONTROL_DEFINITIONS) {
    const control = controls.get(definition.key);
    if (!control) continue;
    for (const eventName of definition.events) {
      control.addEventListener(eventName, () => handleControl(definition.key, control));
    }
  }

  commitButton?.addEventListener('click', event => {
    event.preventDefault?.();
    commit();
    populate(selectedLayer());
  });
  cancelButton?.addEventListener('click', event => {
    event.preventDefault?.();
    cancel();
  });

  root.addEventListener?.('focusout', event => {
    const nextTarget = event.relatedTarget;
    if (!nextTarget || !root.contains?.(nextTarget)) {
      commit();
      populate(selectedLayer());
    }
  });

  function render() {
    const layer = selectedLayer();
    if (editSession && editSession.layerId !== layer?.id) commit();
    populate(layer);
    return layer;
  }

  return {
    render,
    beginEdit() {
      const started = beginEdit();
      if (started) {
        isTextEditing = true;
        root.hidden = false;
        root.dataset.editing = 'true';
        contentControl?.focus?.();
      }
      return started;
    },
    commit,
    cancel
  };
}
