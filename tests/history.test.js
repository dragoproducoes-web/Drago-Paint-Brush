import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHistory } from '../src/history.js';

function command(label, state, byteSize) {
  return {
    label,
    byteSize,
    undo() { state.pop(); },
    redo() { state.push(label); }
  };
}

test('undo and redo follow the chronological order across command types', () => {
  const state = ['stroke'];
  const history = new DocumentHistory();
  history.push(command('stroke', state, 4));
  state.push('text-move');
  history.push(command('text-move', state, 8));

  assert.equal(history.undo(), true);
  assert.deepEqual(state, ['stroke']);
  assert.equal(history.undo(), true);
  assert.deepEqual(state, []);
  assert.equal(history.undo(), false);
  assert.equal(history.redo(), true);
  assert.deepEqual(state, ['stroke']);
  assert.equal(history.redo(), true);
  assert.deepEqual(state, ['stroke', 'text-move']);
});

test('a new command after undo truncates the redo branch and releases its memory', () => {
  const state = ['one', 'two'];
  const history = new DocumentHistory();
  history.push(command('one', state, 5));
  history.push(command('two', state, 7));
  assert.equal(history.undo(), true);
  state.push('three');
  assert.equal(history.push(command('three', state, 3)), true);
  assert.equal(history.canRedo, false);
  assert.equal(history.usedBytes, 8);
  assert.equal(history.undo(), true);
  assert.deepEqual(state, ['one']);
});

test('evicts oldest commands while retaining the newest within the byte budget', () => {
  const state = ['a', 'b', 'c'];
  const history = new DocumentHistory({ maxBytes: 10 });
  history.push(command('a', state, 4));
  history.push(command('b', state, 4));
  history.push(command('c', state, 4));
  assert.equal(history.usedBytes, 8);
  assert.equal(history.undo(), true);
  assert.deepEqual(state, ['a', 'b']);
  assert.equal(history.undo(), true);
  assert.deepEqual(state, ['a']);
  assert.equal(history.undo(), false);
});

test('rejects a command larger than the entire budget and clears unusable history', () => {
  const state = ['small', 'huge'];
  const history = new DocumentHistory({ maxBytes: 10 });
  history.push(command('small', state, 4));
  assert.equal(history.push(command('huge', state, 11)), false);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  assert.equal(history.usedBytes, 0);
  assert.deepEqual(state, ['small', 'huge']);
});

test('keeps zero-byte metadata commands undoable', () => {
  const state = ['renamed'];
  const history = new DocumentHistory({ maxBytes: 1 });
  history.push(command('rename', state, 0));
  assert.equal(history.usedBytes, 0);
  assert.equal(history.canUndo, true);
  assert.equal(history.undo(), true);
  assert.deepEqual(state, []);
});

test('notifies consumers after successful push, undo, and redo', () => {
  const state = ['paint'];
  const events = [];
  const history = new DocumentHistory({ onChange: event => events.push(event) });
  history.push(command('paint', state, 2));
  history.undo();
  history.redo();
  assert.deepEqual(events.map(event => [event.type, event.label]), [
    ['push', 'paint'],
    ['undo', 'paint'],
    ['redo', 'paint']
  ]);
});

test('rejects malformed commands without changing the current timeline', () => {
  const history = new DocumentHistory();
  assert.equal(history.push({ label: 'bad', byteSize: -1, undo() {}, redo() {} }), false);
  assert.equal(history.push({ label: 'bad', byteSize: 0, undo() {} }), false);
  assert.equal(history.usedBytes, 0);
  assert.equal(history.canUndo, false);
});
