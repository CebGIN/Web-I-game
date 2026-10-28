import { System } from './scheduler.js';

/** Acciones de input sobre teclado. Escucha eventos y mantiene sets: no consulta el DOM por frame. */
export class InputAPI {
  constructor() {
    this.map = {};
    this._codeToActions = new Map();
    this._keys = new Set();
    this._pressed = new Set();
    this._released = new Set();
    this._target = null;
    this._onKeyDown = (e) => { if (this._handles(e.code)) e.preventDefault(); this.keyDown(e.code, e.repeat); };
    this._onKeyUp = (e) => { if (this._handles(e.code)) e.preventDefault(); this.keyUp(e.code); };
    this._onReset = () => this.reset();
    this._onVisibility = () => { if (document.hidden) this.reset(); };
  }

  bind(map) {
    this.map = { ...this.map, ...map };
    this._codeToActions.clear();
    for (const [action, codes] of Object.entries(this.map)) {
      for (const code of codes) {
        if (!this._codeToActions.has(code)) this._codeToActions.set(code, []);
        this._codeToActions.get(code).push(action);
      }
    }
    return this;
  }

  attach(target = window) {
    if (this._target) return;
    this._target = target;
    target.addEventListener('keydown', this._onKeyDown);
    target.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onReset);
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  detach() {
    if (!this._target) return;
    this._target.removeEventListener('keydown', this._onKeyDown);
    this._target.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onReset);
    document.removeEventListener('visibilitychange', this._onVisibility);
    this._target = null;
    this.reset();
  }

  _handles(code) { return this._codeToActions.has(code); }

  /** Entrada programática (también la usan los tests). */
  keyDown(code, repeat = false) {
    if (repeat || this._keys.has(code)) return;
    const actions = this._codeToActions.get(code);
    if (!actions) return;
    for (const a of actions) if (!this.down(a)) this._pressed.add(a);
    this._keys.add(code);
  }

  keyUp(code) {
    const actions = this._codeToActions.get(code);
    if (!actions || !this._keys.has(code)) return;
    this._keys.delete(code);
    for (const a of actions) if (!this.down(a)) this._released.add(a);
  }

  down(action) {
    const codes = this.map[action];
    if (!codes) return false;
    for (const c of codes) if (this._keys.has(c)) return true;
    return false;
  }
  pressed(action) { return this._pressed.has(action); }
  released(action) { return this._released.has(action); }
  axis(neg, pos) { return (this.down(pos) ? 1 : 0) - (this.down(neg) ? 1 : 0); }

  vector(xNeg, xPos, yNeg, yPos, normalize = true) {
    let x = this.axis(xNeg, xPos), y = this.axis(yNeg, yPos);
    if (normalize && x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    return { x, y };
  }

  /** Limpia flancos; lo llama el mundo al final de cada paso fijo. */
  endStep() { this._pressed.clear(); this._released.clear(); }
  /** Evita teclas "pegadas" (blur / pestaña oculta). */
  reset() { this._keys.clear(); this._pressed.clear(); this._released.clear(); }
}

/** Activa la escucha de teclado de `world.input` (el mapa de acciones lo configura la capa de juego). */
export class InputSystem extends System {
  static name = 'input';
  stage = 'input';
  order = 0;
  init(world) { this._world = world; world.input.attach(window); }
  dispose() { this._world?.input.detach(); }
}
