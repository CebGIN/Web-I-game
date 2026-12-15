// Historial de snapshots por documento. Simple, robusto y suficiente para el editor.

export class History {
  constructor(initial) {
    this._past = [];
    this._future = [];
    this._current = structuredClone(initial);
  }

  get current() { return this._current; }
  get canUndo() { return this._past.length > 0; }
  get canRedo() { return this._future.length > 0; }

  push(next) {
    this._past.push(this._current);
    this._current = structuredClone(next);
    this._future = [];
    if (this._past.length > 200) this._past.shift();
  }

  replace(next) {
    this._current = structuredClone(next);
  }

  undo() {
    if (!this._past.length) return null;
    this._future.push(this._current);
    this._current = this._past.pop();
    return this._current;
  }

  redo() {
    if (!this._future.length) return null;
    this._past.push(this._current);
    this._current = this._future.pop();
    return this._current;
  }
}
