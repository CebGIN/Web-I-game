import { emit } from './events.js';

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
 * Base de todos los componentes (§4.3).
 * - Los datos de escena viven en atributos; `this._a` es su caché tipada (camelCase).
 * - Los hooks son no-ops: el mundo omite los que no se sobrescriben.
 * - Tolera `gameObject === null` (uso standalone) y un game-object aún sin upgrade.
 */
export class GameComponent extends HTMLElement {
  static schema = { tag: '', category: 'misc', attributes: {} };

  static get observedAttributes() { return Object.keys(this.schema?.attributes ?? {}); }

  constructor() {
    super();
    this._a = schemaDefaults(this.constructor.schema);
    this._owner = null;
    this._world = null;
    this._attached = false;
  }

  attributeChangedCallback(name, _old, val) {
    const def = this.constructor.schema.attributes[name];
    if (!def) return;
    const key = camel(name);
    this._a[key] = parseAttr(val, def);
    this.onAttributeChanged?.(key, this._a[key]);
  }

  connectedCallback() {
    const attach = () => {
      if (!this.isConnected || this._attached) return;
      this._attached = true;
      this._owner = this.closest('game-object');
      this._world = this.closest('game-world');
      this._owner?._register?.(this);
      this.onAttach?.();
    };
    const owner = this.closest('game-object');
    if (owner && typeof owner._register !== 'function') customElements.whenDefined('game-object').then(attach);
    else attach();
  }

  disconnectedCallback() {
    if (!this._attached) return;
    this._attached = false;
    this.onDetach?.();
    this._owner?._unregister?.(this);
  }

  get gameObject() { return this._owner ?? this.closest('game-object'); }
  get entity() { return this.gameObject; }
  get world() { return this._world ?? this.closest('game-world'); }

  onAttach() {}
  onDetach() {}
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
        else this.setAttribute(name, def.type === 'boolean' ? String(v) : String(v));
      },
    });
  }
  if (!customElements.get(tag)) customElements.define(tag, Class);
  return Class;
}
