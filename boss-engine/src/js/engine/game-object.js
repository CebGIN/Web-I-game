import { GameComponent } from './game-component.js';
import { emit } from './events.js';

const domOrder = (a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

/** `<game-object>`: entidad con transform. Mundo plano en v1 (§3.2). */
export class GameObject extends HTMLElement {
  static schema = {
    tag: 'game-object', category: 'core', description: 'Entidad del mundo con posición y componentes.',
    attributes: {
      id: { type: 'string' },
      x: { type: 'number', default: 0 },
      y: { type: 'number', default: 0 },
      rotation: { type: 'number', default: 0 },
      scale: { type: 'number', default: 1 },
      'z-index': { type: 'number', default: 0 },
      hidden: { type: 'boolean', default: false },
    },
  };
  static get observedAttributes() { return ['x', 'y', 'rotation', 'scale', 'z-index', 'hidden']; }

  constructor() {
    super();
    this._x = 0; this._y = 0; this._rotation = 0; this._scale = 1; this._z = 0;
    this._dirty = false;
    this._dying = false;
    this._set = new Set();
    this._list = null;
    this._idx = null;
    this._world = null;
  }

  attributeChangedCallback(name, _old, val) {
    const n = Number(val);
    switch (name) {
      case 'x': this._x = Number.isFinite(n) && val !== null ? n : 0; this._dirty = true; break;
      case 'y': this._y = Number.isFinite(n) && val !== null ? n : 0; this._dirty = true; break;
      case 'rotation': this._rotation = Number.isFinite(n) && val !== null ? n : 0; this._dirty = true; break;
      case 'scale': this._scale = Number.isFinite(n) && val !== null && val !== '' ? n : 1; this._dirty = true; break;
      case 'z-index': this._z = Number.isFinite(n) && val !== null ? n : 0; this.style.zIndex = this._z ? String(this._z) : ''; break;
      case 'hidden': this.style.display = val !== null && val !== 'false' ? 'none' : ''; break;
    }
  }

  connectedCallback() {
    this._world = this.closest('game-world');
    const s = this.style;
    s.position = 'absolute'; s.left = '0px'; s.top = '0px'; s.willChange = 'transform';
    this._applyTransform();
    for (const child of this.children) {
      this._checkChild(child);
      if (child instanceof GameComponent) this._register(child);
    }
    if (typeof MutationObserver !== 'undefined') {
      this._observer ??= new MutationObserver((records) => {
        for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) this._checkChild(n);
      });
      this._observer.observe(this, { childList: true });
    }
  }

  disconnectedCallback() { this._observer?.disconnect(); }

  _checkChild(node) {
    if (node instanceof GameComponent) return;
    if (node.localName === 'game-object') console.warn('[engine] un game-object no puede contener otro game-object (v1 plano):', this.id || this);
    else console.warn(`[engine] hijo no reconocido <${node.localName}> en game-object "${this.id}": se ignora`);
  }

  _register(c) {
    if (this._set.has(c)) return;
    this._set.add(c);
    this._list = null; this._idx = null;
    emit(this, 'component-added', { component: c });
  }

  _unregister(c) {
    if (!this._set.delete(c)) return;
    this._list = null; this._idx = null;
    emit(this, 'component-removed', { component: c });
  }

  // --- transform (propiedades de runtime; los atributos son el dato inicial) ---
  get x() { return this._x; }
  set x(v) { if (v !== this._x) { this._x = v; this._dirty = true; } }
  get y() { return this._y; }
  set y(v) { if (v !== this._y) { this._y = v; this._dirty = true; } }
  get rotation() { return this._rotation; }
  set rotation(v) { if (v !== this._rotation) { this._rotation = v; this._dirty = true; } }
  get scale() { return this._scale; }
  set scale(v) { if (v !== this._scale) { this._scale = v; this._dirty = true; } }
  get zIndex() { return this._z; }
  set zIndex(v) { this._z = v; this.style.zIndex = v ? String(v) : ''; }
  get worldX() { return this._x; }
  get worldY() { return this._y; }

  _applyTransform() {
    let t = `translate(${this._x}px, ${this._y}px)`;
    if (this._rotation) t += ` rotate(${this._rotation}deg)`;
    if (this._scale !== 1) t += ` scale(${this._scale})`;
    this.style.transform = t;
    this._dirty = false;
  }

  // --- componentes ---
  get components() {
    if (!this._list) this._list = [...this._set].sort(domOrder);
    return this._list;
  }
  _index() {
    if (!this._idx) {
      const idx = { body: null, sprite: null, health: null };
      for (const c of this.components) {
        if (!idx.body && c.bodyType && c.bodyType !== 'trigger') idx.body = c;
        if (!idx.sprite && c.isSprite) idx.sprite = c;
        if (!idx.health && c.isHealth) idx.health = c;
      }
      this._idx = idx;
    }
    return this._idx;
  }
  get body() { return this._index().body; }
  get sprite() { return this._index().sprite; }
  get health() { return this._index().health; }
  get world() { return this._world ?? this.closest('game-world'); }

  getComponent(name) {
    for (const c of this.components) if (c.localName === name || c.getAttribute('name') === name) return c;
    return null;
  }
  hasComponent(name) { return this.getComponent(name) !== null; }

  addComponent(tag, attrs = {}) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v === true ? '' : String(v));
    this.append(el);
    return el;
  }
  removeComponent(name) {
    const c = this.getComponent(name);
    if (!c) return false;
    c.remove();
    return true;
  }

  dispose() { for (const c of [...this._set]) { try { c.dispose(); } catch (e) { console.error(e); } } }
}

if (!customElements.get('game-object')) customElements.define('game-object', GameObject);
