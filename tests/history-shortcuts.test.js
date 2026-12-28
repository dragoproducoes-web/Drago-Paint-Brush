import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHistory } from '../src/history.js';
import { handleHistoryShortcut } from '../src/history-shortcuts.js';

function shortcut(key, {ctrlKey=true,metaKey=false,shiftKey=false,target=null}={}) {
  let prevented = false;
  return {
    event:{key,ctrlKey,metaKey,shiftKey,target,preventDefault(){prevented=true;}},
    wasPrevented:() => prevented
  };
}

test('Ctrl+Z commits a pending text edit once and undoes it through document history', () => {
  const history = new DocumentHistory();
  let value = 'Texto criado';
  let pending = true;
  let changes = 0;
  history.push({
    label:'Criar texto',
    undo:() => { value = ''; },
    redo:() => { value = 'Texto criado'; }
  });
  value = 'Texto editado';
  const key = shortcut('z', {target:{tagName:'TEXTAREA'}});
  const handled = handleHistoryShortcut(key.event, {
    commitPending:() => {
      if (!pending) return;
      pending = false;
      history.push({
        label:'Editar texto',
        undo:() => { value = 'Texto criado'; },
        redo:() => { value = 'Texto editado'; }
      });
    },
    undo:() => history.undo(),
    redo:() => history.redo(),
    onChange:() => { changes += 1; }
  });
  assert.equal(handled, true);
  assert.equal(key.wasPrevented(), true);
  assert.equal(value, 'Texto criado');
  assert.equal(pending, false);
  assert.equal(changes, 1);
  assert.equal(history.canRedo, true);
});

test('Ctrl+Z with an unchanged text editor still undoes the previous document action', () => {
  const history = new DocumentHistory();
  let value = 'created';
  history.push({label:'Criar texto',undo:() => {value='';},redo:() => {value='created';}});
  const key = shortcut('z', {target:{tagName:'INPUT'}});
  const handled = handleHistoryShortcut(key.event, {
    commitPending:() => false,
    undo:() => history.undo(),
    redo:() => history.redo()
  });
  assert.equal(handled, true);
  assert.equal(key.wasPrevented(), true);
  assert.equal(value, '');
});

test('Ctrl+Y and Ctrl+Shift+Z redo the next global history action', () => {
  for (const keySpec of [shortcut('y'), shortcut('z', {shiftKey:true})]) {
    const history = new DocumentHistory();
    let value = 'before';
    history.push({label:'Transformar texto',undo:() => {value='before';},redo:() => {value='after';}});
    history.undo();
    const handled = handleHistoryShortcut(keySpec.event, {
      commitPending:() => {},
      undo:() => history.undo(),
      redo:() => history.redo()
    });
    assert.equal(handled, true);
    assert.equal(keySpec.wasPrevented(), true);
    assert.equal(value, 'after');
  }
});

test('Cmd+Z and Cmd+Shift+Z use the same global history on macOS', () => {
  const history = new DocumentHistory();
  let value = 1;
  history.push({label:'Desenho',undo:() => {value=0;},redo:() => {value=1;}});
  const undo = shortcut('z', {ctrlKey:false,metaKey:true});
  handleHistoryShortcut(undo.event, {undo:() => history.undo(),redo:() => history.redo()});
  assert.equal(value, 0);
  const redo = shortcut('z', {ctrlKey:false,metaKey:true,shiftKey:true});
  handleHistoryShortcut(redo.event, {undo:() => history.undo(),redo:() => history.redo()});
  assert.equal(value, 1);
});

test('unrelated keystrokes are not intercepted and do not commit a pending edit', () => {
  let commits = 0;
  const key = shortcut('b', {target:{tagName:'TEXTAREA'}});
  assert.equal(handleHistoryShortcut(key.event, {
    commitPending:() => { commits += 1; },
    undo:() => false,
    redo:() => false
  }), false);
  assert.equal(key.wasPrevented(), false);
  assert.equal(commits, 0);
});
