/**
 * <animated-sprite> — Web Component de sprite animado en Canvas.
 *
 * Dibuja fotogramas de un sprite sheet (grilla uniforme) en un <canvas> dentro
 * de su Shadow DOM. Reproduce animaciones nombradas, con transiciones, flip,
 * escalado pixelado y eventos. Es agnostico al juego: no conoce teclado,
 * fisica ni escenario.
 *
 * HTML:
 *   <animated-sprite src="./sprites/player.png" cell-width="32"
 *     cell-height="32" columns="6" rows="3" scale="3" pixelated></animated-sprite>
 *
 * JS:
 *   await sprite.load();
 *   sprite.animations = { idle: { row:0, from:0, to:3, fps:6 }, ... };
 *   sprite.play('idle');
 *
 * Atributos:   src, cell-width, cell-height, columns, rows, scale, pixelated,
 *              flip, animation, autoplay, paused, animations (JSON)
 * Propiedades: sheet, frameSize, grid, animations, currentAnimation,
 *              currentFrame, isPlaying, ready
 * Metodos:     load(), play(name, opts), stop(), pause(), resume(),
 *              setFrame(i), setAnimations(defs), setFlip(v), setPosition(x,y),
 *              toDataURL(), destroy()
 * Eventos:     sprite-load, sprite-error, animation-change, frame,
 *              animation-loop, animation-complete
 * Tema:        variables CSS --sprite-image-rendering, --sprite-background,
 *              --sprite-width, --sprite-height;
 *              Partes: ::part(stage), ::part(canvas)
 */

const DEFAULT_FPS = 12;
const MAX_DELTA = 100; // ms. Limita saltos de tiempo (p. ej. al volver de otra pestaña).

const STYLE = /* css */ `
  :host { display: inline-block; line-height: 0; }
  :host([hidden]) { display: none; }
  .stage { background: var(--sprite-background, transparent); }
  .canvas {
    display: block;
    width: var(--sprite-width, auto);
    height: var(--sprite-height, auto);
    image-rendering: var(--sprite-image-rendering, pixelated);
  }
  .canvas.smooth { image-rendering: auto; }
`;

/** Lista de columnas [from..to] (inclusive); admite rangos descendentes. */
function range(from, to) {
  const step = from <= to ? 1 : -1;
  const out = [];
  for (let i = from; i !== to + step; i += step) out.push(i);
  return out;
}

class AnimatedSprite extends HTMLElement {
  static get observedAttributes() {
    return ['src', 'cell-width', 'cell-height', 'columns', 'rows', 'scale',
            'pixelated', 'flip', 'animation', 'autoplay', 'paused', 'animations'];
  }

  constructor() {
    super();

    // --- Shadow DOM: <div class="stage"><canvas class="canvas"></canvas></div>
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLE}</style>
      <div class="stage" part="stage"><canvas class="canvas" part="canvas"></canvas></div>`;
    this._canvas = root.querySelector('canvas');
    this._ctx = this._canvas.getContext('2d');

    // --- Estado interno (los atributos son la fuente de verdad de la configuracion)
    this._sheet = null;
    this._ready = false;
    this._loadPromise = null;
    this._loadSrc = null;
    this._loadToken = 0;

    this._defs = {};          // descriptor tal como lo dio el usuario
    this._anims = {};         // descriptor normalizado (con secuencia de frames)
    this._current = null;     // nombre de la animacion en curso
    this._pos = 0;            // posicion dentro de la secuencia de la animacion
    this._accum = 0;          // acumulador de tiempo (ms)
    this._playing = false;
    this._completed = false;  // animacion sin loop ya terminada
    this._fade = null;        // { cell, flip, start, dur } para transiciones
    this._dirty = true;

    this._raf = null;
    this._last = undefined;
    this._destroyed = false;
    this._reflecting = false;

    this._tick = this._tick.bind(this);
    this._onVisibility = () => this._updateLoop();

    this._resize();
  }

  // ======================================================== Ciclo de vida

  connectedCallback() {
    if (this._destroyed) return;
    document.addEventListener('visibilitychange', this._onVisibility);
    if (this.src && !this._loadPromise && !this._ready) this.load().catch(() => {});
    this._updateLoop();
  }

  disconnectedCallback() {
    document.removeEventListener('visibilitychange', this._onVisibility);
    this._updateLoop(); // cancela el rAF (isConnected ya es false)
  }

  attributeChangedCallback(name, oldVal, value) {
    if (oldVal === value) return;
    switch (name) {
      case 'src':
        if (this.isConnected && value) this.load().catch(() => {});
        break;
      case 'cell-width': case 'cell-height': case 'scale':
        this._resize();
        break;
      case 'pixelated':
        this._canvas.classList.toggle('smooth', !this.pixelated);
        this._invalidate();
        break;
      case 'columns': case 'rows': case 'flip':
        this._invalidate();
        break;
      case 'animation':
        if (!this._reflecting && value && this._ready) this.play(value);
        break;
      case 'paused':
        this._updateLoop();
        break;
      case 'animations':
        this._parseAnimationsAttr(value);
        break;
    }
  }

  // ===================================================== Atributos / props

  _num(attr, def) {
    const n = Number(this.getAttribute(attr));
    return Number.isFinite(n) && n > 0 ? n : def;
  }
  _bool(attr, def) {
    const v = this.getAttribute(attr);
    return v === null ? def : v !== 'false';
  }
  _setBool(attr, value, def) {
    if (def) this.setAttribute(attr, value ? '' : 'false');
    else if (value) this.setAttribute(attr, '');
    else this.removeAttribute(attr);
  }

  get src() { return this.getAttribute('src'); }
  set src(v) { v == null ? this.removeAttribute('src') : this.setAttribute('src', v); }

  get cellWidth() { return this._num('cell-width', 32); }
  set cellWidth(v) { this.setAttribute('cell-width', v); }
  get cellHeight() { return this._num('cell-height', 32); }
  set cellHeight(v) { this.setAttribute('cell-height', v); }

  get frameSize() { return { width: this.cellWidth, height: this.cellHeight }; }
  set frameSize({ width, height }) { this.cellWidth = width; this.cellHeight = height; }

  /** Columnas / filas: del atributo o, si falta, inferidas del tamano de la imagen. */
  get columns() {
    const inferred = this._sheet ? Math.floor(this._imgW() / this.cellWidth) : 0;
    return this._num('columns', inferred);
  }
  set columns(v) { this.setAttribute('columns', v); }
  get rows() {
    const inferred = this._sheet ? Math.floor(this._imgH() / this.cellHeight) : 0;
    return this._num('rows', inferred);
  }
  set rows(v) { this.setAttribute('rows', v); }
  get grid() { return { columns: this.columns, rows: this.rows }; }
  set grid({ columns, rows }) { this.columns = columns; this.rows = rows; }

  get scale() { return this._num('scale', 1); }
  set scale(v) { this.setAttribute('scale', v); }

  get pixelated() { return this._bool('pixelated', true); }
  set pixelated(v) { this._setBool('pixelated', v, true); }
  get flip() { return this._bool('flip', false); }
  set flip(v) { this._setBool('flip', v, false); }
  get autoplay() { return this._bool('autoplay', true); }
  set autoplay(v) { this._setBool('autoplay', v, true); }
  get paused() { return this._bool('paused', false); }
  set paused(v) { this._setBool('paused', v, false); }

  get animation() { return this._current; }
  set animation(name) { this.play(name); }

  get animations() { return { ...this._defs }; }
  set animations(defs) { this._defs = {}; this.setAnimations(defs); }

  get sheet() { return this._sheet; }
  set sheet(img) {
    this._loadToken++;           // invalida cargas por `src` en curso
    this._loadPromise = null;
    if (!img) { this._sheet = null; this._ready = false; this._invalidate(); return; }
    if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement && !img.complete) {
      img.addEventListener('load', () => this._setSheet(img), { once: true });
      return;
    }
    this._setSheet(img);
  }

  get currentAnimation() { return this._current; }
  /** Posicion del frame dentro de la secuencia de la animacion (incluye `hold`). */
  get currentFrame() { return this._pos; }
  get isPlaying() { return this._playing && !this.paused && !this._completed; }
  get ready() { return this._ready; }

  // ============================================================== Metodos

  /** Carga el sprite sheet desde `src`. Idempotente para el mismo `src`. */
  load() {
    const src = this.src;
    if (!src) {
      return this._sheet ? Promise.resolve()
        : Promise.reject(new Error('<animated-sprite>: falta el atributo "src".'));
    }
    if (this._loadPromise && this._loadSrc === src) return this._loadPromise;

    this._loadSrc = src;
    const token = ++this._loadToken;
    this._ready = false;
    this._loadPromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if (token === this._loadToken && !this._destroyed) this._setSheet(img);
        resolve();
      };
      img.onerror = () => {
        const error = new Error(`<animated-sprite>: no se pudo cargar "${src}".`);
        if (token === this._loadToken) {
          this._loadPromise = null; // permite reintentar
          this._emit('sprite-error', { error });
        }
        reject(error);
      };
      img.src = src;
    });
    return this._loadPromise;
  }

  /** Reproduce la animacion `name`. options: { restart = false, ignoreIfSame = true } */
  play(name, { restart = false, ignoreIfSame = true } = {}) {
    if (!this._anims[name]) {
      console.warn(`<animated-sprite>: la animacion "${name}" no esta definida.`);
      return this;
    }
    if (name === this._current && ignoreIfSame && !restart) {
      this._playing = true;      // por si estaba detenida con stop()
      this._updateLoop();
      return this;
    }
    return this._select(name, true);
  }

  /** Detiene el bucle y deja el frame actual. */
  stop() { this._playing = false; this._updateLoop(); return this; }
  /** Pausa el bucle conservando el frame (equivale al atributo `paused`). */
  pause() { this.paused = true; return this; }
  /** Reanuda el bucle. */
  resume() {
    if (this._current) this._playing = true;
    this.paused = false;
    this._updateLoop();
    return this;
  }

  /** Fija manualmente un frame de la animacion actual (depuracion). */
  setFrame(index) {
    const a = this._anims[this._current];
    if (!a) return this;
    this._pos = Math.min(Math.max(0, index | 0), a._seq.length - 1);
    this._accum = 0;
    this._invalidate();
    return this;
  }

  /** Reemplaza/agrega animaciones al descriptor. */
  setAnimations(defs = {}) {
    this._defs = { ...this._defs, ...defs };
    this._anims = this._normalize(this._defs);
    if (this._current && !this._anims[this._current]) this._current = null;
    const a = this._anims[this._current];
    if (a) this._pos = Math.min(this._pos, a._seq.length - 1);
    this._applyDeclared();
    this._invalidate();
    return this;
  }

  setFlip(value) { this.flip = !!value; return this; }

  /** Posiciona el componente con translate(x, y) (el host debe estar posicionado). */
  setPosition(x, y) {
    this.style.transform = `translate(${x}px, ${y}px)`;
    return this;
  }

  toDataURL() { return this._canvas.toDataURL('image/png'); }

  /** Detiene el bucle, libera listeners y recursos. El componente queda inutilizable. */
  destroy() {
    this._destroyed = true;
    this._loadToken++;
    this._loadPromise = null;
    this._playing = false;
    this._fade = null;
    document.removeEventListener('visibilitychange', this._onVisibility);
    this._updateLoop();
    this._sheet = null;
    this._ready = false;
    this._ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
  }

  // ============================================================ Internos

  _emit(name, detail = {}) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  _imgW() { return this._sheet.naturalWidth || this._sheet.width; }
  _imgH() { return this._sheet.naturalHeight || this._sheet.height; }

  _setSheet(img) {
    this._sheet = img;
    this._ready = true;
    this._resize();
    this._emit('sprite-load');   // primero "listo"; despues la animacion declarada
    this._applyDeclared();
    this._updateLoop();
    this._invalidate();
  }

  _normalize(defs) {
    const out = {};
    for (const [name, d] of Object.entries(defs)) {
      const hasFrames = Array.isArray(d?.frames) && d.frames.length > 0;
      if (!d || typeof d.row !== 'number' || (!hasFrames && typeof d.from !== 'number')) {
        console.warn(`<animated-sprite>: descriptor invalido para "${name}" (requiere row + from/to o frames).`);
        continue;
      }
      const list = hasFrames ? d.frames.slice() : range(d.from, typeof d.to === 'number' ? d.to : d.from);
      const loop = d.loop !== false;
      const hold = loop ? 0 : Math.max(0, d.hold | 0);
      const seq = list.concat(Array(hold).fill(list[list.length - 1]));
      out[name] = {
        ...d,
        fps: d.fps > 0 ? d.fps : DEFAULT_FPS,
        loop,
        hold,
        transition: Math.max(0, d.transition || 0),
        _seq: seq,
      };
    }
    return out;
  }

  _parseAnimationsAttr(value) {
    if (!value) return;
    try { this.animations = JSON.parse(value); }
    catch (e) { console.warn('<animated-sprite>: el atributo "animations" no es JSON valido.', e); }
  }

  /** Aplica la animacion declarada por atributo cuando ya hay sheet y descriptor. */
  _applyDeclared() {
    if (!this._ready || this._current) return;
    const name = this.getAttribute('animation');
    if (name && this._anims[name]) this._select(name, this.autoplay);
  }

  _select(name, playing) {
    const def = this._anims[name];
    const from = this._current;
    const changed = name !== from;

    this._fade = (changed && def.transition > 0 && from && this._ready && !this.paused)
      ? { cell: this._cell(), flip: this.flip, start: performance.now(), dur: def.transition }
      : null;

    this._current = name;
    this._pos = 0;
    this._accum = 0;
    this._completed = false;
    this._playing = playing;

    if (changed) {
      this._reflecting = true;
      this.setAttribute('animation', name);
      this._reflecting = false;
    }
    this._updateLoop();
    this._invalidate();
    if (changed) this._emit('animation-change', { from: from ?? null, to: name });
    return this;
  }

  _cell() {
    const a = this._anims[this._current];
    return a ? { col: a._seq[this._pos], row: a.row } : null;
  }

  _shouldRun() {
    return this.isConnected && !this._destroyed && this._ready && this._playing
      && !this.paused && !document.hidden;
  }

  /** Arranca o cancela el rAF segun el estado actual. */
  _updateLoop() {
    if (this._shouldRun()) {
      if (this._raf === null) {
        this._last = undefined;
        this._raf = requestAnimationFrame(this._tick);
      }
    } else if (this._raf !== null) {
      cancelAnimationFrame(this._raf);
      this._raf = null;
      this._fade = null; // una transicion congelada no tiene sentido al reanudar
    }
  }

  /** Bucle principal: avanza frames segun tiempo real (deltaTime). */
  _tick(ts) {
    this._raf = null;
    if (!this._shouldRun()) return;

    const delta = Math.min(ts - (this._last ?? ts), MAX_DELTA);
    this._last = ts;

    const anim = this._anims[this._current];
    if (anim && !this._completed) {
      this._accum += delta;
      const frameDuration = 1000 / anim.fps;
      while (this._accum >= frameDuration) {
        this._accum -= frameDuration;
        this._advanceFrame();
        if (this._completed) break;
      }
    }

    if (this._dirty || this._fade) this._draw(ts);
    if (this._shouldRun() && this._raf === null) this._raf = requestAnimationFrame(this._tick);
  }

  _advanceFrame() {
    const name = this._current;
    const a = this._anims[name];
    const last = a._seq.length - 1;

    if (this._pos < last) {
      this._pos++;
      this._dirty = true;
      this._emit('frame', { name, index: this._pos });
    } else if (a.loop) {
      this._pos = 0;
      this._dirty = true;
      this._emit('animation-loop', { name });
      if (last > 0 && this._current === name) this._emit('frame', { name, index: 0 });
    } else if (!this._completed) {
      this._completed = true;
      this._emit('animation-complete', { name });
    }
  }

  _resize() {
    this._canvas.width = Math.round(this.cellWidth * this.scale);
    this._canvas.height = Math.round(this.cellHeight * this.scale);
    this._canvas.classList.toggle('smooth', !this.pixelated);
    this._invalidate();
  }

  /** Marca para redibujar; si el bucle no corre, dibuja de inmediato. */
  _invalidate() {
    this._dirty = true;
    if (this._raf === null) this._draw();
  }

  _draw(now = performance.now()) {
    const { _ctx: ctx, _canvas: cv } = this;
    ctx.clearRect(0, 0, cv.width, cv.height);
    this._dirty = false;
    const cell = this._ready ? this._cell() : null;
    if (!cell) return;

    ctx.imageSmoothingEnabled = !this.pixelated;
    this._blit(cell, 1, this.flip);

    // Transicion: ultimo frame anterior con alpha decreciente.
    if (this._fade) {
      const t = (now - this._fade.start) / this._fade.dur;
      if (t >= 1) this._fade = null;
      else this._blit(this._fade.cell, 1 - t, this._fade.flip);
    }
  }

  /** drawImage de una celda de la grilla, con alpha y espejado opcionales. */
  _blit({ col, row }, alpha, flip) {
    const { _ctx: ctx, _canvas: cv } = this;
    const sw = this.cellWidth, sh = this.cellHeight;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(flip ? cv.width : 0, 0);
    ctx.scale(flip ? -1 : 1, 1);
    ctx.drawImage(this._sheet, col * sw, row * sh, sw, sh, 0, 0, cv.width, cv.height);
    ctx.restore();
  }
}

customElements.define('animated-sprite', AnimatedSprite);
export { AnimatedSprite };
