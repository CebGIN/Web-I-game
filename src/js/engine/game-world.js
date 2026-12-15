import { GameObject } from './game-object.js';
import { GameComponent } from './game-component.js';
import { EventBus, emit } from './events.js';
import { InputAPI } from './input.js';
import { sortSystems, STAGE_METHOD, MAX_FRAME_DT, MAX_STEPS } from './scheduler.js';
import { loadScene, loadDocumentData, instantiate, worldToJSON } from './scene-loader.js';

const DEFAULTS = { worldWidth: 960, worldHeight: 540, gravity: 0, fixedHz: 60, viewWidth: 0, viewHeight: 0 };

/** `<pyrus-world>`: dueño del loop, los sistemas, el input y el estado de carga. */
export class GameWorld extends HTMLElement {
  static schema = {
    tag: 'pyrus-world', category: 'core', description: 'Contenedor del mundo y del loop de simulación.',
    attributes: {
      'world-width': { type: 'number', default: 960, min: 1 },
      'world-height': { type: 'number', default: 540, min: 1 },
      gravity: { type: 'number', default: 0 },
      'fixed-hz': { type: 'number', default: 60, min: 1 },
      'view-width': { type: 'number', default: 0, min: 0 },
      'view-height': { type: 'number', default: 0, min: 0 },
      paused: { type: 'boolean', default: false },
      debug: { type: 'boolean', default: false },
    },
  };
  static get observedAttributes() { return Object.keys(GameWorld.schema.attributes); }

  constructor() {
    super();
    this._cfg = { ...DEFAULTS };
    this._systems = [];
    this._seq = 0;
    this._events = new EventBus();
    this._input = new InputAPI();
    this._pending = new Set();
    this._entities = [];
    this._stepping = false;
    this._running = false;
    this._paused = false;
    this._debug = false;
    this._raf = 0;
    this._acc = 0;
    this._last = null;
    this._time = 0;
    this._frameCount = 0;
    this._measuredW = 0;
    this._measuredH = 0;
    this.camera = { x: 0, y: 0 };
    this.sceneURL = null;
    this.sceneId = null;
    this._state = 'loading';       // loading | ready | partial
    this._settled = null;
    this._loadErrors = [];
    this._onObjectError = (e) => { if (this._state === 'loading') this._loadErrors.push(e.detail?.error ?? e.detail); };
    this._tick = this._tick.bind(this);
    this._onVisibility = () => { if (!document.hidden) { this._last = null; this._acc = 0; } };
  }

  // --- atributos / propiedades ---
  attributeChangedCallback(name, _old, val) {
    switch (name) {
      case 'world-width': this._cfg.worldWidth = Number(val) > 0 ? Number(val) : DEFAULTS.worldWidth; this._layout(); break;
      case 'world-height': this._cfg.worldHeight = Number(val) > 0 ? Number(val) : DEFAULTS.worldHeight; this._layout(); break;
      case 'gravity': this._cfg.gravity = Number(val) || 0; break;
      case 'fixed-hz': this._cfg.fixedHz = Number(val) > 0 ? Number(val) : DEFAULTS.fixedHz; break;
      case 'view-width': this._cfg.viewWidth = Number(val) || 0; break;
      case 'view-height': this._cfg.viewHeight = Number(val) || 0; break;
      case 'paused': { const p = val !== null && val !== 'false'; if (p !== this._paused) (p ? this.pause() : this.resume()); break; }
      case 'debug': this._debug = val !== null && val !== 'false'; break;
    }
  }

  get worldWidth() { return this._cfg.worldWidth; }
  set worldWidth(v) { this.setAttribute('world-width', v); }
  get worldHeight() { return this._cfg.worldHeight; }
  set worldHeight(v) { this.setAttribute('world-height', v); }
  get gravity() { return this._cfg.gravity; }
  set gravity(v) { this.setAttribute('gravity', v); }
  get fixedHz() { return this._cfg.fixedHz; }
  set fixedHz(v) { this.setAttribute('fixed-hz', v); }
  get viewWidth() { return this._cfg.viewWidth > 0 ? this._cfg.viewWidth : (this._measuredW || this._cfg.worldWidth); }
  get viewHeight() { return this._cfg.viewHeight > 0 ? this._cfg.viewHeight : (this._measuredH || this._cfg.worldHeight); }
  get paused() { return this._paused; }
  set paused(v) { v ? this.pause() : this.resume(); }
  get debug() { return this._debug; }
  set debug(v) { this._debug = !!v; }
  get running() { return this._running; }
  get time() { return this._time; }
  get frame() { return this._frameCount; }
  get systems() { return [...this._systems]; }
  get input() { return this._input; }
  get events() { return this._events; }
  get fixedDt() { return 1 / this._cfg.fixedHz; }
  get entities() { return this._stepping ? this._entities : this._collect(); }
  /** Solo entidades listas: lo que deben procesar los sistemas. */
  get activeEntities() { return this.entities.filter((e) => e.ready); }
  get state() { return this._state; }
  get ready() { return this._state === 'ready' || this._state === 'partial'; }

  // --- ciclo de vida del elemento ---
  connectedCallback() {
    this._layout();
    this._measure();
    if (!this.hasAttribute('data-state')) this.setAttribute('data-state', this._state);
    this.addEventListener('object-error', this._onObjectError);
    if (typeof ResizeObserver !== 'undefined' && this.parentElement) {
      this._ro = new ResizeObserver(() => this._measure());
      this._ro.observe(this.parentElement);
    }
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  disconnectedCallback() {
    this.stop();
    this.removeEventListener('object-error', this._onObjectError);
    this._ro?.disconnect();
    document.removeEventListener('visibilitychange', this._onVisibility);
    for (const s of this._systems) { try { s.dispose(); } catch (e) { console.error(e); } }
    this._input.detach();
  }

  _layout() {
    const s = this.style;
    s.position = 'absolute'; s.left = '0px'; s.top = '0px'; s.transformOrigin = '0 0';
    s.width = `${this._cfg.worldWidth}px`; s.height = `${this._cfg.worldHeight}px`;
  }
  /** Mide el contenedor solo al cambiar su tamaño (nunca por frame). */
  _measure() {
    const p = this.parentElement;
    this._measuredW = p?.clientWidth || 0;
    this._measuredH = p?.clientHeight || 0;
  }

  // --- estado de carga ---
  _setState(state) {
    this._state = state;
    this.setAttribute('data-state', state);
  }

  /** Prepara el mundo para esperar una nueva tanda de objetos iniciales. */
  _resetReadiness() {
    this._settled = null;
    this._loadErrors = [];
    this._setState('loading');
  }

  /**
   * Espera a que todos los objetos iniciales terminen (ready o removidos por error).
   * La escena queda visible en `ready` o `partial`, y recién ahí se arranca.
   */
  whenSettled() {
    if (this._settled) return this._settled;
    this._settled = (async () => {
      await customElements.whenDefined('pyrus-object');
      const initial = this.entities;
      const results = await Promise.all(initial.map((e) => e.whenSettled()));
      const errors = [];
      const seen = new Set();
      const add = (error) => {
        const key = error?.object ?? error;
        if (seen.has(key)) return;
        seen.add(key);
        errors.push(error);
      };
      for (const error of this._loadErrors) add(error);
      for (const result of results) {
        if (!result.ok) add(result.error);
      }
      const ok = errors.length === 0;
      this._setState(ok ? 'ready' : 'partial');
      emit(this, ok ? 'scene-ready' : 'scene-partial', { errors, objects: initial });
      return { ok, errors, objects: initial };
    })();
    return this._settled;
  }

  async startWhenSettled() {
    const result = await this.whenSettled();
    this.start();
    return result;
  }

  // --- control del loop ---
  start() {
    if (this._running) return;
    this._running = true;
    this._last = null; this._acc = 0;
    emit(this, 'world-start');
    this._raf = requestAnimationFrame(this._tick);
  }

  stop() {
    if (!this._running) return;
    this._running = false;
    cancelAnimationFrame(this._raf);
    this._raf = 0;
    for (const s of this.querySelectorAll('pyrus-animated-sprite')) s.pause?.();
    emit(this, 'world-stop');
  }

  pause() {
    if (this._paused) return;
    this._paused = true;
    emit(this, 'world-paused');
  }

  resume() {
    if (!this._paused) return;
    this._paused = false;
    this._last = null; this._acc = 0;
    emit(this, 'world-resumed');
  }

  /** Un paso fijo manual (aunque esté pausado) + un render. */
  step(dt = this.fixedDt) {
    this._simulate(dt);
    this._renderFrame(dt);
  }

  _tick(ts) {
    this._raf = this._running ? requestAnimationFrame(this._tick) : 0;
    if (this._last === null) this._last = ts;
    const rawDt = Math.min((ts - this._last) / 1000, MAX_FRAME_DT);
    this._last = ts;
    if (document.hidden || this._paused) { this._renderFrame(rawDt); return; }
    const fixedDt = this.fixedDt;
    this._acc += rawDt;
    let steps = 0;
    while (this._acc >= fixedDt && steps < MAX_STEPS) {
      this._simulate(fixedDt);
      this._acc -= fixedDt;
      steps++;
    }
    if (steps === MAX_STEPS) this._acc = 0;
    this._renderFrame(rawDt);
  }

  _collect() {
    const out = [];
    for (const c of this.children) if (c instanceof GameObject) out.push(c);
    return out;
  }

  _simulate(dt) {
    this._stepping = true;
    this._entities = this._collect();
    try {
      this._runSystems('input', dt);
      this._runComponents('fixedUpdate', dt);
      this._runSystems('fixedUpdate', dt);
      this._runComponents('update', dt);
      this._runSystems('update', dt);
      this._runComponents('lateUpdate', dt);
      this._runSystems('lateUpdate', dt);
      this._flushDestroyed();
      this._input.endStep();
      this._frameCount++;
      this._time += dt;
    } finally {
      this._stepping = false;
    }
  }

  _renderFrame(dt) {
    for (const e of this._collect()) if (e._dirty) e._applyTransform();
    this._runSystems('render', dt);
    this._flushDestroyed();
  }

  _runComponents(method, dt) {
    const noop = GameComponent.prototype[method];
    for (const e of this._entities) {
      if (e._dying || !e.isConnected || !e.ready) continue;
      for (const c of e.components) {
        if (c[method] === noop) continue;
        try { c[method](dt); } catch (err) { console.error(`[engine] ${c.localName}.${method}:`, err); }
      }
    }
  }

  _runSystems(stage, dt) {
    const method = STAGE_METHOD[stage];
    const timing = this._debug;
    for (const s of this._systems) {
      if (s.stage !== stage || s._errorFrame === this._frameCount) continue;
      const t0 = timing ? performance.now() : 0;
      try {
        s[method]?.(this, dt);
      } catch (err) {
        console.error(`[engine] sistema "${s.constructor.name}" falló:`, err);
        s._errorFrame = this._frameCount;
        if (this._debug) throw err;
      }
      if (timing) s._ms = (s._ms ?? 0) * 0.9 + (performance.now() - t0) * 0.1;
    }
  }

  // --- sistemas ---
  use(system) {
    const name = system.constructor.name;
    const old = this.getSystem(name);
    if (old) {
      console.warn(`[engine] sistema "${name}" duplicado: se reemplaza`);
      this.removeSystem(name);
    }
    system._seq = this._seq++;
    this._systems.push(system);
    sortSystems(this._systems);
    system.init?.(this);
    return this;
  }
  removeSystem(name) {
    const i = this._systems.findIndex((s) => s.constructor.name === name);
    if (i < 0) return false;
    const [s] = this._systems.splice(i, 1);
    s.dispose?.();
    return true;
  }
  getSystem(name) { return this._systems.find((s) => s.constructor.name === name) ?? null; }

  // --- entidades ---
  destroy(entity, { immediate = false } = {}) {
    if (!entity || entity._dying && !immediate) return;
    if (immediate) { this._destroyNow(entity); return; }
    entity._dying = true;
    this._pending.add(entity);
  }

  _destroyNow(entity) {
    this._pending.delete(entity);
    entity._dying = true;
    entity.dispose();
    emit(this, 'entity-destroyed', { entity });
    entity.remove();
  }

  _flushDestroyed() {
    if (!this._pending.size) return;
    for (const e of [...this._pending]) this._destroyNow(e);
  }

  clear() {
    for (const e of this._collect()) { e.dispose(); e.remove(); }
    this._pending.clear();
    this._entities = [];
  }

  query(selector) { return [...this.querySelectorAll(selector)].filter((e) => e instanceof GameObject); }
  resolve(selector) { try { return this.querySelector(selector); } catch { return null; } }

  // --- escenas ---
  loadScene(url) { return loadScene(this, url); }
  loadDocumentData(json, baseURL, options) { return loadDocumentData(this, json, baseURL, options); }
  instantiate(url, overrides) { return instantiate(this, url, overrides); }
  toJSON(options) { return worldToJSON(this, options && typeof options === 'object' ? options : {}); }
}

if (!customElements.get('pyrus-world')) customElements.define('pyrus-world', GameWorld);
