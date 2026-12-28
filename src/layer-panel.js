const TYPE_LABELS = Object.freeze({
  raster:'Raster',
  text:'Texto'
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[character]);
}

function actionButton(action, layer, label, symbol, { disabled = false, pressed = null } = {}) {
  const pressedAttribute = pressed === null ? '' : ' aria-pressed="' + String(Boolean(pressed)) + '"';
  return '<button class="layer-icon-button" type="button" data-layer-action="' + action
    + '" data-layer-id="' + escapeHtml(layer.id) + '" aria-label="' + escapeHtml(label)
    + '"' + pressedAttribute + (disabled ? ' disabled' : '') + '>' + symbol + '</button>';
}

function layerType(layer) {
  if (layer.type === 'text') return TYPE_LABELS.text;
  if (layer.role === 'image') return 'Imagem';
  return TYPE_LABELS.raster;
}

function layerRow(layer, document, index) {
  const selected = document.selectedLayerId === layer.id;
  const isBackground = layer.role === 'background' || index === 0;
  const atTop = index === document.layers.length - 1;
  const atBottom = index === 0;
  const type = layerType(layer);
  return '<article class="layer-row' + (selected ? ' is-selected' : '') + (layer.visible ? '' : ' is-hidden')
    + '" data-layer-row data-layer-id="' + escapeHtml(layer.id)
    + '" data-layer-role="' + escapeHtml(isBackground ? 'background' : (layer.role || 'content')) + '">'
    + '<button class="layer-select-button" type="button" data-layer-action="select" data-layer-id="'
    + escapeHtml(layer.id) + '" aria-pressed="' + String(selected) + '" aria-label="Selecionar '
    + escapeHtml(layer.name) + '">'
    + '<span class="layer-type-icon" data-layer-type="' + escapeHtml(layer.type) + '" aria-hidden="true">'
    + (layer.type === 'text' ? 'T' : layer.role === 'image' ? '▧' : '▤') + '</span>'
    + '<span class="layer-name-stack"><span class="layer-name">' + escapeHtml(layer.name)
    + '</span><small>' + type + '</small></span></button>'
    + '<div class="layer-row-actions">'
    + actionButton('toggle-visible', layer, layer.visible ? 'Ocultar camada' : 'Mostrar camada', layer.visible ? '◉' : '○', {pressed:layer.visible})
    + actionButton('toggle-lock', layer, layer.locked ? 'Desbloquear camada' : 'Bloquear camada', layer.locked ? '▣' : '▢', {disabled:isBackground,pressed:layer.locked})
    + actionButton('move-up', layer, 'Mover camada para cima', '↑', {disabled:atTop || atBottom})
    + actionButton('move-down', layer, 'Mover camada para baixo', '↓', {disabled:atBottom})
    + actionButton('duplicate', layer, 'Duplicar camada', '⧉', {disabled:isBackground})
    + actionButton('delete', layer, 'Excluir camada', '×', {disabled:isBackground})
    + '</div></article>';
}

export function createLayerPanel({
  root,
  getDocument,
  selectLayer,
  executeLayerCommand
} = {}) {
  if (!root || typeof root.addEventListener !== 'function') {
    throw new TypeError('Layer panel requires a root element.');
  }
  if (typeof getDocument !== 'function' || typeof selectLayer !== 'function'
    || typeof executeLayerCommand !== 'function') {
    throw new TypeError('Layer panel requires document, selection, and command callbacks.');
  }

  function selectedLayer() {
    const document = getDocument();
    return document.layers.find(layer => layer.id === document.selectedLayerId) ?? document.layers[0] ?? null;
  }

  function render() {
    const document = getDocument();
    if (!document || !Array.isArray(document.layers)) {
      root.innerHTML = '';
      return null;
    }
    const selected = selectedLayer();
    const selectedIndex = selected ? document.layers.findIndex(layer => layer.id === selected.id) : -1;
    const selectedIsBackground = Boolean(selected && (selected.role === 'background' || selectedIndex === 0));
    const rows = [...document.layers]
      .map((layer, index) => ({layer,index}))
      .reverse()
      .map(({layer,index}) => layerRow(layer, document, index))
      .join('');

    root.innerHTML = '<div class="layer-panel-shell">'
      + '<div class="layer-panel-heading"><span>CAMADAS</span><button class="layer-add-button" type="button" data-layer-action="add-raster">+ Nova camada</button></div>'
      + '<div class="layer-list" role="list" aria-label="Pilha de camadas">' + rows + '</div>'
      + (selected ? '<div class="layer-properties">'
        + '<label class="layer-property-label" for="layer-name-input">Nome</label>'
        + '<div class="layer-rename-row"><input id="layer-name-input" type="text" maxlength="80" value="' + escapeHtml(selected.name) + '"'
        + (selectedIsBackground ? ' disabled' : '') + '><button class="layer-rename-button" type="button" data-layer-action="rename" data-layer-id="'
        + escapeHtml(selected.id) + '"' + (selected.role === 'background' ? ' disabled' : '') + '>Renomear</button></div>'
        + '<label class="layer-property-label" for="layer-opacity"><span>Opacidade</span><output id="layer-opacity-value">' + Math.round(selected.opacity * 100) + '%</output></label>'
        + '<input id="layer-opacity" data-layer-opacity data-layer-id="' + escapeHtml(selected.id)
        + '" type="range" min="0" max="100" step="1" value="' + Math.round(selected.opacity * 100) + '" aria-label="Opacidade da camada">'
        + '</div>' : '')
      + '</div>';
    return selected;
  }

  root.addEventListener('click', event => {
    const control = event.target?.closest?.('[data-layer-action]');
    if (!control || control.disabled) return;
    const { layerAction:action, layerId } = control.dataset;
    if (action === 'select') {
      if (selectLayer(layerId)) render();
      return;
    }
    if (action === 'add-raster') {
      executeLayerCommand(action, {});
      render();
      return;
    }
    const args = {layerId};
    if (action === 'rename') {
      const input = root.querySelector('#layer-name-input');
      args.name = input?.value ?? '';
    }
    executeLayerCommand(action, args);
    render();
  });

  root.addEventListener('input', event => {
    const control = event.target?.closest?.('[data-layer-opacity]');
    if (!control) return;
    const opacity = Number(control.value) / 100;
    const output = root.querySelector('#layer-opacity-value');
    if (output) output.textContent = Math.round(opacity * 100) + '%';
    executeLayerCommand('preview-opacity', {layerId:control.dataset.layerId,opacity});
  });

  root.addEventListener('change', event => {
    const control = event.target?.closest?.('[data-layer-opacity]');
    if (!control) return;
    executeLayerCommand('commit-opacity', {layerId:control.dataset.layerId});
  });

  return { render };
}
