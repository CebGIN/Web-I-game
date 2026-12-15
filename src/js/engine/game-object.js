import { GameComponent } from './game-component.js';
import { emit } from './events.js';
import { resolveUse } from './fragments.js';

const domOrder = (a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

/** `<pyrus-object>`: entidad con transform. Mundo plano en v1. */
export class GameObject extends HTMLElement {
  static schema = {
    tag: 'pyrus-object', category: 'core', description: 'Entidad del mundo con posición y componentes.',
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
    this._state = 'idle';       // idle | loading | ready | error
    this._error = null;
    this._settled = null;
    this._initPromise = null;
    this._removedComponents = new Set();
    this._componentsGate = new Promise((resolve) => { this._releaseComponents = resolve; });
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
    this._world = this.closest('pyrus-world');
    const s = this.style;
    s.position = 'absolute'; s.left = '0px'; s.top = '0px';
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
    this._initPromise ??= this._init();
  }

  disconnectedCallback() { this._observer?.disconnect(); }

  _checkChild(node) {
    if (node instanceof GameComponent) return;
    if (node.localName === 'pyrus-object') console.warn('[engine] un pyrus-object no puede contener otro pyrus-object (v1 plano):', this.id || this);
    else console.warn(`[engine] hijo no reconocido <${node.localName}> en pyrus-object "${this.id}": se ignora`);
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

  async _init() {
    try {
      await this._resolveUse();
      await this._whenChildrenDefined();
      this._releaseComponents();
      const failures = [];
      await Promise.all(this.components.map(async (c) => {
        const result = await c.whenSettled();
        if (!result.ok) failures.push({ component: c.localName, use: c.getAttribute('use'), error: result.error });
      }));
      if (failures.length) {
        const error = new Error(`${failures.length} componente(s) no se pudieron inicializar`);
        error.failures = failures;
        throw error;
      }
      this._state = 'ready';
      // Solo las entidades que se mueven necesitan su propia capa de
      // composición; las plataformas/fondos estáticos pueden compartir la capa
      // del mundo y ahorrar memoria de GPU.
      if (this.body?.movable) this.style.willChange = 'transform';
      this._settled = Promise.resolve({ ok: true });
      if (this.isConnected) emit(this, 'object-ready', {});
      return { ok: true };
    } catch (error) {
      this._state = 'error';
      this._error = error;
      this._settled = Promise.resolve({ ok: false, error });
      this._releaseComponents();
      this._fail(error);
      return { ok: false, error };
    }
  }

  _fail(error) {
    const name = this.id || '(sin id)';
    if (error && typeof error === 'object') error.object = name;
    if (error.failures) {
      for (const f of error.failures) {
        console.error(`[scene] object "${name}" failed: <${f.component}>${f.use ? ` (use="${f.use}")` : ''}:`, f.error);
      }
    } else {
      console.error(`[scene] object "${name}" failed:`, error);
    }
    if (this.isConnected) emit(this, 'object-error', { error, object: this });
    this.dispose();
    this.remove();
  }

  async _resolveUse() {
    const url = this.getAttribute('use');
    if (!url) return;
    const fragment = await resolveUse(url, 'game-object', [document.baseURI]);
    for (const [key, value] of Object.entries(fragment)) {
      if (key === 'name' || key === 'components' || key === 'use' || key === 'format' || key === 'version') continue;
      if (!this.hasAttribute(key)) this.setAttribute(key, String(value));
    }
    if (!this.id && fragment.name) this.setAttribute('id', fragment.name);
    for (const [name, comp] of Object.entries(fragment.components ?? {})) {
      if (this._removedComponents.has(name)) continue;
      let el = this._componentByName(name);
      if (el) {
        if (comp.type && el.localName !== comp.type) {
          throw new Error(`el componente "${name}" es <${el.localName}> pero el fragmento declara <${comp.type}>`);
        }
        el.applyFragment(comp, { local: true });
        if (comp.use && !el.hasAttribute('use')) el.setAttribute('use', comp.use);
        continue;
      }
      el = document.createElement(comp.type);
      el.setAttribute('name', name);
      el.applyFragment(comp, { local: true });
      if (comp.use) el.setAttribute('use', comp.use);
      this.append(el);
    }
  }

  async _whenChildrenDefined() {
    for (const child of [...this.children]) {
      if (customElements.get(child.localName)) {
        customElements.upgrade(child);
      } else {
        await customElements.whenDefined(child.localName);
        customElements.upgrade(child);
      }
    }
    await Promise.resolve();
  }

  _componentByName(name) {
    for (const child of this.children) if (child.getAttribute?.('name') === name) return child;
    return null;
  }

  whenSettled() {
    if (this._settled) return this._settled;
    if (this._initPromise) return this._initPromise.then(() => this._settled);
    return Promise.resolve({ ok: this._state === 'ready' });
  }

  get ready() { return this._state === 'ready'; }
  get state() { return this._state; }
  get error() { return this._error; }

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
      const idx = { body: null, sprite: null };
      for (const c of this.components) {
        if (!idx.body && c.bodyType && c.bodyType !== 'trigger') idx.body = c;
        if (!idx.sprite && c.isSprite) idx.sprite = c;
      }
      this._idx = idx;
    }
    return this._idx;
  }
  get body() { return this._index().body; }
  get sprite() { return this._index().sprite; }
  get world() { return this._world ?? this.closest('pyrus-world'); }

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

if (!customElements.get('pyrus-object')) customElements.define('pyrus-object', GameObject);
