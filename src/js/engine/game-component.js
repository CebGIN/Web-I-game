import { emit } from './events.js';
import { resolveUse } from './fragments.js';
import { registerComponent } from '../registry.js';

export const camel = (s) => s.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

/** Convierte el valor de un atributo HTML al tipo declarado en el schema. */
export function parseAttr(val, def = {}) {
  const type = def.type ?? 'string';
  if (val === null || val === undefined) return def.default ?? (type === 'boolean' ? false : null);
  if (type === 'number') {
    const n = Number(val);
    return val !== '' && Number.isFinite(n) ? n : (def.default ?? null);
  }
  if (type === 'boolean') return val !== 'false';
  return val;
}

export function schemaDefaults(schema) {
  const out = {};
  for (const [name, def] of Object.entries(schema?.attributes ?? {})) out[camel(name)] = parseAttr(null, def);
  return out;
}

/**
 * Base de todos los componentes.
 * - Los datos de escena viven en atributos; `this._a` es su caché tipada (camelCase).
 * - `use` se resuelve antes de `onInit`; los atributos locales tienen prioridad.
 * - La inicialización es asíncrona: `connectedCallback` arranca `_init()` y cada componente
 *   expone `whenSettled()`. El pyrus-object espera a sus componentes; el mundo espera a sus objetos.
 */
export class GameComponent extends HTMLElement {
  static schema = { tag: '', category: 'misc', attributes: {}, data: {} };

  static get observedAttributes() { return Object.keys(this.schema?.attributes ?? {}); }

  constructor() {
    super();
    this._a = schemaDefaults(this.constructor.schema);
    this._owner = null;
    this._world = null;
    this._attached = false;
    this._state = 'idle';       // idle | loading | ready | error
    this._error = null;
    this._initPromise = null;
    this._localData = new Set();
  }

  attributeChangedCallback(name, _old, val) {
    const def = this.constructor.schema.attributes[name];
    if (!def) return;
    const key = camel(name);
    this._a[key] = parseAttr(val, def);
    this.onAttributeChanged?.(key, this._a[key]);
  }

  connectedCallback() {
    if (this._initPromise) return;
    const start = async () => {
      if (!this.isConnected) return { ok: false, error: new Error('componente desconectado') };
      this._attached = true;
      this._owner = this.closest('pyrus-object');
      this._world = this.closest('pyrus-world');
      this._owner?._register?.(this);
      this.onAttach?.();
      // El objeto resuelve su `use` antes de liberar a sus componentes.
      if (this._owner?._componentsGate) await this._owner._componentsGate;
      if (!this.isConnected) return { ok: false, error: new Error('componente desconectado') };
      this._state = 'loading';
      return this._init();
    };
    const owner = this.closest('pyrus-object');
    this._initPromise = owner && typeof owner._register !== 'function'
      ? customElements.whenDefined('pyrus-object').then(start)
      : start();
  }

  disconnectedCallback() {
    if (!this._attached) return;
    this._attached = false;
    this.onDetach?.();
    this._owner?._unregister?.(this);
  }

  async _init() {
    try {
      await this._resolveUse();
      await this.onInit?.();
      this._state = 'ready';
      if (this.isConnected) emit(this, 'component-ready', {});
      return { ok: true };
    } catch (error) {
      this._state = 'error';
      this._error = error;
      if (this.isConnected) emit(this, 'component-error', { error });
      return { ok: false, error };
    }
  }

  async _resolveUse() {
    const url = this.getAttribute('use');
    if (!url) return;
    const fragment = await resolveUse(url, 'game-component', [document.baseURI]);
    if (fragment.type && fragment.type !== this.localName) {
      throw new Error(`el fragmento declara <${fragment.type}> pero el elemento es <${this.localName}>`);
    }
    this.applyFragment(fragment);
  }

  /** Aplica las propiedades de un fragmento sin pisar los datos locales. */
  applyFragment(fragment, { local = false } = {}) {
    const attrs = this.constructor.schema?.attributes ?? {};
    const data = this.constructor.schema?.data ?? {};
    for (const [key, value] of Object.entries(fragment)) {
      if (key === 'type' || key === 'use' || key === 'format' || key === 'version' || key === 'name') continue;
      if (data[key]) {
        if (this._localData.has(key)) continue;
        this[key] = value;
        if (local) this._localData.add(key);
        continue;
      }
      if (attrs[key] && !this.hasAttribute(key)) this.setAttribute(key, String(value));
    }
  }

  /** Marca un campo de datos como definido localmente, para que `use` no lo pise. */
  markLocalData(name) { this._localData.add(name); }

  whenSettled() {
    return this._initPromise ?? Promise.resolve({ ok: this._state === 'ready' });
  }

  get ready() { return this._state === 'ready'; }
  get state() { return this._state; }
  get error() { return this._error; }

  get gameObject() { return this._owner ?? this.closest('pyrus-object'); }
  get entity() { return this.gameObject; }
  get world() { return this._world ?? this.closest('pyrus-world'); }

  onAttach() {}
  onDetach() {}
  onInit() {}
  fixedUpdate(dt) {}
  update(dt) {}
  lateUpdate(dt) {}
  dispose() {}

  emit(name, detail) { return emit(this, name, detail); }
}

/**
 * Registra un componente: genera accesores camelCase para los atributos del schema
 * (salvo los que la clase ya define o que colisionan con HTMLElement) y llama a customElements.define.
 */
export function defineComponent(Class) {
  const { tag, attributes } = Class.schema;
  for (const [name, def] of Object.entries(attributes)) {
    const key = camel(name);
    if (key in Class.prototype) continue;
    Object.defineProperty(Class.prototype, key, {
      configurable: true,
      get() { return this._a[key]; },
      set(v) {
        if (v === null || v === undefined) this.removeAttribute(name);
        else this.setAttribute(name, String(v));
      },
    });
  }
  if (!customElements.get(tag)) customElements.define(tag, Class);
  return registerComponent(Class);
}
