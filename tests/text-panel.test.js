import test from 'node:test';
import assert from 'node:assert/strict';
import { createTextLayer } from '../src/document.js';
import { createTextPanel } from '../src/text-panel.js';

class FakeControl {
  constructor(value = '', checked = false) {
    this.value = value;
    this.checked = checked;
    this.hidden = false;
    this.listeners = new Map();
    this.focusCount = 0;
  }
  addEventListener(type, callback) {
    const list = this.listeners.get(type) ?? [];
    list.push(callback);
    this.listeners.set(type, list);
  }
  dispatch(type, extra = {}) {
    for (const callback of this.listeners.get(type) ?? []) {
      callback({ target:this, preventDefault() {}, ...extra });
    }
  }
  focus() { this.focusCount += 1; }
}

class FakeRoot extends FakeControl {
  constructor() {
    super();
    this.dataset = {};
    this.controls = new Map([
      ['#text-content', new FakeControl()],
      ['#text-font-family', new FakeControl()],
      ['#text-font-size', new FakeControl()],
      ['#text-font-weight', new FakeControl()],
      ['#text-italic', new FakeControl('', false)],
      ['#text-color', new FakeControl()],
      ['#text-align', new FakeControl()],
      ['#text-line-height', new FakeControl()],
      ['#text-letter-spacing', new FakeControl()],
      ['#text-commit', new FakeControl()],
      ['#text-cancel', new FakeControl()]
    ]);
  }
  querySelector(selector) { return this.controls.get(selector) ?? null; }
  contains(target) { return [...this.controls.values()].includes(target); }
  control(id) { return this.controls.get('#' + id); }
}

function sampleText(overrides = {}) {
  return createTextLayer({
    id:'text-panel-1',
    name:'Título',
    text:'Texto inicial',
    x:10,y:20,width:300,height:120,
    fontFamily:'Georgia',fontSize:42,fontWeight:700,italic:true,
    color:'#aa22cc',align:'center',lineHeight:1.4,letterSpacing:2,
    ...overrides
  });
}

function createHarness(layer = sampleText()) {
  const root = new FakeRoot();
  const events = [];
  let selected = layer;
  const panel = createTextPanel({
    root,
    getSelectedTextLayer:() => selected,
    updateTextLayer:(id, patch) => {
      if (selected?.id !== id) return false;
      Object.assign(selected, patch);
      events.push(['preview', id, { ...patch }]);
      return true;
    },
    commitEdit:(before, after) => events.push(['commit', before.id, { ...before }, { ...after }]),
    onDirty:() => events.push(['dirty'])
  });
  return { root,panel,events,layer,select(next) { selected = next; } };
}

test('renders all editable typography values into the inspector controls', () => {
  const { root,panel,layer } = createHarness();
  panel.render();
  assert.equal(root.hidden, false);
  assert.equal(root.control('text-content').value, layer.text);
  assert.equal(root.control('text-font-family').value, 'Georgia');
  assert.equal(root.control('text-font-size').value, '42');
  assert.equal(root.control('text-font-weight').value, '700');
  assert.equal(root.control('text-italic').checked, true);
  assert.equal(root.control('text-color').value, '#aa22cc');
  assert.equal(root.control('text-align').value, 'center');
  assert.equal(root.control('text-line-height').value, '1.4');
  assert.equal(root.control('text-letter-spacing').value, '2');
});

test('updates multiline text live without committing each keystroke', () => {
  const { root,panel,events,layer } = createHarness();
  panel.render();
  const content = root.control('text-content');
  content.value = 'Primeira linha\nSegunda linha';
  content.dispatch('input');
  assert.equal(layer.text, 'Primeira linha\nSegunda linha');
  assert.equal(events.filter(event => event[0] === 'preview').length, 1);
  assert.equal(events.filter(event => event[0] === 'commit').length, 0);
  assert.ok(events.some(event => event[0] === 'dirty'));
});

test('a sequence of typography changes creates exactly one before/after history command', () => {
  const { root,panel,events,layer } = createHarness();
  const original = { ...layer };
  panel.render();
  root.control('text-font-size').value = '68';
  root.control('text-font-size').dispatch('input');
  root.control('text-color').value = '#123abc';
  root.control('text-color').dispatch('input');
  root.control('text-align').value = 'right';
  root.control('text-align').dispatch('change');
  root.control('text-italic').checked = false;
  root.control('text-italic').dispatch('change');
  panel.commit();

  const commits = events.filter(event => event[0] === 'commit');
  assert.equal(commits.length, 1);
  assert.deepEqual(commits[0][2], original);
  assert.equal(commits[0][3].fontSize, 68);
  assert.equal(commits[0][3].color, '#123abc');
  assert.equal(commits[0][3].align, 'right');
  assert.equal(commits[0][3].italic, false);
  assert.equal(layer.fontSize, 68);
  panel.commit();
  assert.equal(events.filter(event => event[0] === 'commit').length, 1);
});

test('cancel restores the original text and typography without adding history', () => {
  const { root,panel,events,layer } = createHarness();
  const original = { ...layer };
  panel.render();
  root.control('text-content').value = 'Alteração temporária';
  root.control('text-content').dispatch('input');
  root.control('text-font-size').value = '90';
  root.control('text-font-size').dispatch('input');
  panel.cancel();
  assert.deepEqual(layer, original);
  assert.equal(events.filter(event => event[0] === 'commit').length, 0);
  assert.equal(root.control('text-content').value, original.text);
  assert.equal(root.control('text-font-size').value, String(original.fontSize));
});

test('beginEdit focuses multiline content for double-click editing', () => {
  const { root,panel } = createHarness();
  panel.render();
  assert.equal(panel.beginEdit(), true);
  assert.equal(root.control('text-content').focusCount, 1);
  assert.equal(panel.beginEdit(), true);
  assert.equal(root.control('text-content').focusCount, 2);
});

test('changing selected text commits the previous edit and populates the new object', () => {
  const { root,panel,events,layer,select } = createHarness();
  panel.render();
  root.control('text-content').value = 'Editado';
  root.control('text-content').dispatch('input');
  const next = sampleText({ id:'text-panel-2', text:'Outro texto', fontSize:24 });
  select(next);
  panel.render();
  assert.equal(events.filter(event => event[0] === 'commit').length, 1);
  assert.equal(root.control('text-content').value, 'Outro texto');
  assert.equal(root.control('text-font-size').value, '24');
});

test('numeric controls are clamped and malformed values fall back safely', () => {
  const { root,panel,layer } = createHarness();
  panel.render();
  root.control('text-font-size').value = '99999';
  root.control('text-font-size').dispatch('input');
  assert.equal(layer.fontSize, 2048);
  root.control('text-line-height').value = '0';
  root.control('text-line-height').dispatch('input');
  assert.equal(layer.lineHeight, 0.5);
  root.control('text-letter-spacing').value = '-999';
  root.control('text-letter-spacing').dispatch('input');
  assert.equal(layer.letterSpacing, -50);
  root.control('text-font-weight').value = '999';
  root.control('text-font-weight').dispatch('change');
  assert.equal(layer.fontWeight, 400);
});

test('hides the inspector when no text layer is selected', () => {
  const { root,panel,select } = createHarness();
  panel.render();
  select(null);
  panel.render();
  assert.equal(root.hidden, true);
});


test('leaving the text inspector commits one pending edit session', () => {
  const { root,panel:editor,events,layer } = createHarness();
  root.control('text-content').value = 'Alterado antes de sair';
  root.control('text-content').dispatch('input');
  root.dispatch('focusout', { relatedTarget:null });
  assert.equal(events.filter(event => event[0] === 'commit').length, 1);
  assert.equal(events.find(event => event[0] === 'commit')[3].text, 'Alterado antes de sair');
  assert.equal(editor.commit(), false);
  assert.equal(events.filter(event => event[0] === 'commit').length, 1);
});


test('keeps the content editor closed in object mode and opens it only on explicit edit', () => {
  const { root,panel } = createHarness();
  panel.render();
  assert.equal(root.dataset.editing, 'false');
  panel.beginEdit();
  assert.equal(root.dataset.editing, 'true');
  panel.commit();
  assert.equal(root.dataset.editing, 'false');
});


test('cancel closes the content editor without creating a history command', () => {
  const { root,panel } = createHarness();
  panel.render();
  panel.beginEdit();
  assert.equal(root.dataset.editing, 'true');
  panel.cancel();
  assert.equal(root.dataset.editing, 'false');
});
