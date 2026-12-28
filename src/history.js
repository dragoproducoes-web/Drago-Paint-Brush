const DEFAULT_MAX_BYTES = 128 * 1024 * 1024;

export class DocumentHistory {
  constructor({ maxBytes = DEFAULT_MAX_BYTES, onChange = null } = {}) {
    if (!Number.isFinite(maxBytes) || maxBytes < 0) {
      throw new RangeError('History byte budget must be a non-negative finite number.');
    }
    if (onChange !== null && typeof onChange !== 'function') {
      throw new TypeError('onChange must be a function when provided.');
    }
    this.maxBytes = Math.floor(maxBytes);
    this.onChange = onChange;
    this.commands = [];
    this.cursor = 0;
    this.byteCount = 0;
  }

  push(command) {
    if (!command || typeof command !== 'object'
      || typeof command.undo !== 'function' || typeof command.redo !== 'function'
      || !Number.isFinite(command.byteSize ?? 0) || (command.byteSize ?? 0) < 0) {
      return false;
    }

    const byteSize = Math.floor(command.byteSize ?? 0);
    const label = typeof command.label === 'string' && command.label.trim()
      ? command.label.trim()
      : 'Alteração';

    if (this.cursor < this.commands.length) {
      const discarded = this.commands.splice(this.cursor);
      this.byteCount -= discarded.reduce((sum, entry) => sum + entry.byteSize, 0);
    }

    if (byteSize > this.maxBytes) {
      this.commands = [];
      this.cursor = 0;
      this.byteCount = 0;
      this.notify('push-rejected', label);
      return false;
    }

    const entry = { label, undo: command.undo, redo: command.redo, byteSize };
    this.commands.push(entry);
    this.cursor += 1;
    this.byteCount += byteSize;

    while (this.byteCount > this.maxBytes && this.commands.length > 1) {
      const removed = this.commands.shift();
      this.byteCount -= removed.byteSize;
      this.cursor = Math.max(0, this.cursor - 1);
    }

    this.notify('push', label);
    return true;
  }

  undo() {
    if (!this.canUndo) return false;
    const entry = this.commands[this.cursor - 1];
    entry.undo();
    this.cursor -= 1;
    this.notify('undo', entry.label);
    return true;
  }

  redo() {
    if (!this.canRedo) return false;
    const entry = this.commands[this.cursor];
    entry.redo();
    this.cursor += 1;
    this.notify('redo', entry.label);
    return true;
  }

  notify(type, label) {
    this.onChange?.({
      type,
      label,
      canUndo: this.canUndo,
      canRedo: this.canRedo,
      usedBytes: this.byteCount
    });
  }

  get canUndo() {
    return this.cursor > 0;
  }

  get canRedo() {
    return this.cursor < this.commands.length;
  }

  get usedBytes() {
    return this.byteCount;
  }
}

export const HISTORY_DEFAULT_MAX_BYTES = DEFAULT_MAX_BYTES;
