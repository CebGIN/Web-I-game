import { GameComponent, defineComponent } from '../engine/game-component.js';
import { emit } from '../engine/events.js';

export const SPRITE_ATTRS = {
  src: { type: 'string', url: true, description: 'URL del sprite sheet.' },
  'cell-width': { type: 'number', default: 32, min: 1 },
  'cell-height': { type: 'number', default: 32, min: 1 },
  scale: { type: 'number', default: 1, min: 0.01 },
  flip: { type: 'boolean', default: false },
  pixelated: { type: 'boolean', default: true },
  'offset-x': { type: 'number', default: 0 },
  'offset-y': { type: 'number', default: 0 },
};

/**
 * Base de los sprites (no se registra): carga el sheet, dimensiona el canvas, recorta y dibuja una celda.
 * No conoce animaciones ni requestAnimationFrame.
 */
export class SpriteSheetElement extends GameComponent {
  static schema = { tag: '', category: 'sprite', attributes: SPRITE_ATTRS, data: {} };

  isSprite = true;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = ':host{display:block;pointer-events:none}canvas{display:block}';
    this._canvas = document.createElement('canvas');
    root.append(style, this._canvas);
    this._ctx = this._canvas.getContext?.('2d') ?? null;
    this.sheet = null;
    this.sheetReady = false;
    this._flip = false;
    this._cw = 32; this._ch = 32;
    this._token = 0;
    this._culled = false;
  }

  get frameSize() { return { width: this._cw, height: this._ch }; }
  /** Tamaño visual en píxeles (celda × escala). */
  get displaySize() { return { width: this._cw * this._a.scale, height: this._ch * this._a.scale }; }

  get flip() { return this._flip; }
  set flip(v) { this.toggleAttribute('flip', !!v); }

  onAttributeChanged(key, value) {
    switch (key) {
      case 'flip': this._flip = !!value; this._applyFlip(); break;
      case 'offsetX': case 'offsetY': this._applyOffset(); break;
      case 'scale': case 'pixelated': this._resize(); this._redraw(); break;
      case 'src': case 'cellWidth': case 'cellHeight':
        if (this._attached && this._state !== 'loading') this._scheduleReload();
        break;
    }
  }

  onAttach() {
    if (this.gameObject) { this.style.position = 'absolute'; this.style.left = '0px'; this.style.top = '0px'; }
    this._applyOffset();
    this._applyFlip();
    this._resize();
  }

  async onInit() {
    this._resolveConfig();
    await this.load();
  }

  onDetach() { this._token++; }

  _scheduleReload() {
    if (this._reloadQueued) return;
    this._reloadQueued = true;
    queueMicrotask(() => {
      this._reloadQueued = false;
      if (this._attached && this._state !== 'loading') { this._resolveConfig(); this.load().catch(() => {}); }
    });
  }

  /** Resuelve src y tamaño de celda desde los atributos. */
  _resolveConfig() {
    this._src = this._a.src ? new URL(this._a.src, document.baseURI).href : null;
    this._cw = this._a.cellWidth;
    this._ch = this._a.cellHeight;
    this._resize();
  }

  async load() {
    const token = ++this._token;
    if (!this._src) return;
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error(`no se pudo cargar la imagen ${this._src}`));
        i.src = this._src;
      });
      if (token !== this._token) return;
      this.sheet = img;
      this.sheetReady = true;
      this._resize();
      this.onSheetReady?.();
      this._redraw();
      emit(this, 'sprite-load', {});
    } catch (error) {
      if (token !== this._token) return;
      this.sheetReady = false;
      emit(this, 'sprite-error', { error });
      throw error;
    }
  }

  _resize() {
    const w = Math.max(1, Math.round(this._cw * this._a.scale)), h = Math.max(1, Math.round(this._ch * this._a.scale));
    if (this._canvas.width !== w) this._canvas.width = w;
    if (this._canvas.height !== h) this._canvas.height = h;
    this._canvas.style.imageRendering = this._a.pixelated ? 'pixelated' : 'auto';
  }

  _applyOffset() { this.style.transform = `translate(${this._a.offsetX}px, ${this._a.offsetY}px)`; }
  _applyFlip() { this._canvas.style.transform = this._flip ? 'scaleX(-1)' : ''; }

  /** Dibuja una celda del sheet (columna, fila). */
  _drawCell(col, row) {
    const ctx = this._ctx;
    if (!ctx || !this.sheet) return;
    ctx.imageSmoothingEnabled = !this._a.pixelated;
    ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
    ctx.drawImage(this.sheet, col * this._cw, row * this._ch, this._cw, this._ch, 0, 0, this._canvas.width, this._canvas.height);
  }
  _redraw() {}

  toDataURL() { return this._canvas.toDataURL(); }
}

/** `<pyrus-static-sprite>`: una sola celda del sheet. No usa requestAnimationFrame. */
export class StaticSprite extends SpriteSheetElement {
  static schema = {
    tag: 'pyrus-static-sprite', category: 'sprite', description: 'Dibuja una celda fija de un sprite sheet.',
    attributes: {
      ...SPRITE_ATTRS,
      row: { type: 'number', default: 0, min: 0 },
      column: { type: 'number', default: 0, min: 0 },
    },
  };

  onAttributeChanged(key, value) {
    super.onAttributeChanged(key, value);
    if (key === 'row' || key === 'column') this._redraw();
  }
  _redraw() { if (this.sheetReady) this._drawCell(this._a.column, this._a.row); }
}
defineComponent(StaticSprite);

const MAX_DELTA = 100; // ms: tope de avance por frame de animación

/**
 * `<pyrus-animated-sprite>`: recorta frames según un mapa de animaciones.
 * Es el único componente con requestAnimationFrame propio y puede pausarse desde afuera.
 * Descriptor: { row, from, to, fps, loop = true, hold = 0 }
 */
export class AnimatedSprite extends SpriteSheetElement {
  static schema = {
    tag: 'pyrus-animated-sprite', category: 'sprite', description: 'Sprite animado desde un sprite sheet.',
    attributes: {
      ...SPRITE_ATTRS,
      animation: { type: 'string', description: 'Animación inicial.' },
      autoplay: { type: 'boolean', default: true },
      paused: { type: 'boolean', default: false },
    },
    data: {
      animations: { type: 'object', description: 'Mapa de animaciones nombradas.' },
    },
  };

  constructor() {
    super();
    this._anims = {};
    this._ownAnims = false;
    this._anim = null;
    this._frame = 0;
    this._elapsed = 0;
    this._hold = 0;
    this._holding = false;
    this._playing = false;
    this._paused = false;
    this._completed = false;
    this._raf = 0;
    this._lastTs = 0;
    this._tick = this._tick.bind(this);
  }

  get animations() { return this._anims; }
  set animations(v) { this._anims = v ?? {}; this._ownAnims = true; }
  get animation() { return this._anim; }
  set animation(name) { if (name === null || name === undefined) this.removeAttribute('animation'); else this.setAttribute('animation', name); }
  get currentFrame() { return this._frame; }
  get isPlaying() { return this._playing && !this._paused; }
  get paused() { return this._paused; }
  set paused(v) { v ? this.pause() : this.resume(); }

  onAttributeChanged(key, value) {
    super.onAttributeChanged(key, value);
    if (key === 'animation' && value && this._attached && this._state !== 'loading') this.play(value);
    if (key === 'paused') (value ? this.pause() : this.resume());
  }

  onAttach() {
    super.onAttach();
    if (this._a.paused) this._paused = true;
  }

  async onInit() {
    await super.onInit();
    const name = this._a.animation;
    if (name && this._anims[name]) {
      this.play(name);
      if (!this._a.autoplay) { this._playing = false; this._cancel(); }
    }
  }

  onDetach() { super.onDetach(); this._cancel(); }
  onSheetReady() { this._redraw(); }
  _redraw() {
    if (!this.sheetReady) return;
    const active = this._anims[this._anim];
    if (active) { this._drawCell(this._frame, active.row); return; }
    const first = Object.values(this._anims)[0];
    if (first) { this._drawCell(first.from ?? 0, first.row ?? 0); return; }
    this._drawCell(0, 0);
  }

  _drawFrame() {
    this._redraw();
  }

  play(name, { restart = false, ignoreIfSame = true } = {}) {
    const a = this._anims[name];
    if (!a) { console.warn(`[pyrus-animated-sprite] la animación "${name}" no existe`); return this; }
    // Una animación no cíclica ya terminada no debe reiniciarse al volver a llamar
    // play() (comportamiento A2); para repetirla hay que pasar restart: true.
    if (this._anim === name && ignoreIfSame && !restart && (this._playing || this._completed)) return this;
    const from = this._anim;
    this._anim = name;
    this._frame = a.from;
    this._elapsed = 0; this._hold = 0;
    this._playing = true;
    this._completed = false;
    if (from !== name) emit(this, 'animation-change', { from, to: name });
    this._drawFrame();
    this._schedule();
    return this;
  }

  stop() { this._playing = false; this._completed = false; this._cancel(); return this; }
  pause() { this._paused = true; this._cancel(); return this; }
  resume() { this._paused = false; this._schedule(); return this; }
  setFrame(i) { this._frame = i; this._drawFrame(); return this; }

  _schedule() {
    if (this._raf || !this._playing || this._paused || !this._attached) return;
    this._lastTs = 0;
    this._raf = requestAnimationFrame(this._tick);
  }
  _cancel() { if (this._raf) cancelAnimationFrame(this._raf); this._raf = 0; }

  _tick(ts) {
    this._raf = 0;
    if (!this._playing || this._paused) return;
    const dt = this._lastTs ? Math.min(ts - this._lastTs, MAX_DELTA) : 0;
    this._lastTs = ts;
    this._advance(dt);
    if (this._playing && !this._paused) this._raf = requestAnimationFrame(this._tick);
  }

  _advance(ms) {
    const a = this._anims[this._anim];
    if (!a) return;
    const to = a.to ?? a.from;
    const step = 1000 / (a.fps > 0 ? a.fps : 12);
    if (this._holding) {
      this._hold += ms;
      if (this._hold >= (a.hold ?? 0)) this._finish(a);
      return;
    }
    this._elapsed += ms;
    let changed = false;
    while (this._elapsed >= step) {
      this._elapsed -= step;
      if (this._frame < to) { this._frame++; changed = true; }
      else if (a.loop !== false) {
        this._frame = a.from; changed = true;
        emit(this, 'animation-loop', { name: this._anim }, { bubbles: false });
      } else {
        this._holding = true; this._hold = 0;
        if (!(a.hold > 0)) this._finish(a);
        break;
      }
    }
    if (changed) {
      this._drawFrame();
      emit(this, 'frame', { name: this._anim, frame: this._frame }, { bubbles: false });
    }
  }

  _finish(a) {
    this._holding = false;
    this._playing = false;
    this._completed = true;
    this._cancel();
    emit(this, 'animation-complete', { name: this._anim });
  }
}

defineComponent(AnimatedSprite);
