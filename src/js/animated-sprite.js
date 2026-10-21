/**
 * <animated-sprite> — Web Component que anima un sprite sheet en un <canvas>.
 *
 * Recorta fotogramas de una grilla uniforme con drawImage y reproduce
 * animaciones nombradas. No conoce teclado, física ni escenario: quien lo usa
 * decide qué animación reproducir, hacia dónde mira y dónde se coloca.
 *
 * HTML:
 *   <animated-sprite src="./player.png" cell-width="32" cell-height="32"
 *     scale="3"></animated-sprite>
 *
 * JS:
 *   sprite.animations = { idle: { row: 0, from: 0, to: 3, fps: 6 } };
 *   await sprite.load();
 *   sprite.play('idle');
 *   sprite.flip = true;                       // espejar horizontalmente
 *
 * Atributos:   src, cell-width, cell-height, scale, flip
 * Propiedades: animations (solo escritura), animation (solo lectura)
 * Métodos:     load(), play(name)
 * Eventos:     animation-change  -> detail: { from, to }
 */

const DEFAULT_FPS = 12;
const MAX_DELTA = 100; // ms. Evita saltos de tiempo (p. ej. al volver de otra pestaña).

const STYLE = `
  :host { display: inline-block; line-height: 0; }
  .canvas { display: block; image-rendering: pixelated; }
`;

class AnimatedSprite extends HTMLElement {
  static get observedAttributes() {
    return ['src', 'cell-width', 'cell-height', 'scale', 'flip'];
  }

  constructor() {
    super();

    // Shadow DOM: <div class="stage"><canvas class="canvas"></canvas></div>
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLE}</style>
      <div class="stage"><canvas class="canvas"></canvas></div>`;
    this._canvas = root.querySelector('canvas');
    this._ctx = this._canvas.getContext('2d');

    this._sheet = null;    // imagen cargada (null = todavía no hay sprite sheet)
    this._load = null;     // { src, promise } de la carga en curso o terminada
    this._anims = {};      // animaciones normalizadas
    this._current = null;  // nombre de la animación en curso
    this._pos = 0;         // posición dentro de la animación (0..length-1)
    this._accum = 0;       // tiempo acumulado (ms) para avanzar de frame
    this._raf = null;
    this._last = undefined;

    this._tick = this._tick.bind(this);
    this._resize();
  }

  // ======================================================== Ciclo de vida

  connectedCallback() { this._start(); }

  disconnectedCallback() {
    cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  attributeChangedCallback(name, oldVal, value) {
    if (oldVal === value) return;
    if (name === 'src') {
      if (value) this.load().catch(() => {}); // el error ya llega a quien llame a load()
    } else if (name !== 'flip') {
      this._resize(); // cell-width, cell-height, scale. `flip` se lee en cada _draw.
    }
  }

  // ===================================================== Atributos / props

  _num(attr, def) {
    const n = Number(this.getAttribute(attr));
    return Number.isFinite(n) && n > 0 ? n : def;
  }

  get src() { return this.getAttribute('src'); }
  set src(v) { this.setAttribute('src', v); }

  get cellWidth() { return this._num('cell-width', 32); }
  get cellHeight() { return this._num('cell-height', 32); }
  get scale() { return this._num('scale', 1); }

  get flip() { return this.hasAttribute('flip'); }
  set flip(v) { this.toggleAttribute('flip', !!v); }

  /** Nombre de la animación en curso. */
  get animation() { return this._current; }

  /** Define las animaciones: { nombre: { row, from, to, fps, loop } }. */
  set animations(defs) {
    this._anims = {};
    for (const [name, d] of Object.entries(defs)) {
      if (typeof d?.row !== 'number' || typeof d.from !== 'number') {
        console.warn(`<animated-sprite>: descriptor inválido para "${name}" (requiere row y from).`);
        continue;
      }
      this._anims[name] = {
        row: d.row,
        from: d.from,
        length: (d.to ?? d.from) - d.from + 1,
        fps: d.fps > 0 ? d.fps : DEFAULT_FPS,
        loop: d.loop !== false,
      };
    }
    this._current = null;
    this._pos = 0;
  }

  // ============================================================== Métodos

  /** Carga el sprite sheet desde `src`. Idempotente para el mismo `src`. */
  load() {
    const src = this.src;
    if (!src) return Promise.reject(new Error('<animated-sprite>: falta el atributo "src".'));
    if (this._load?.src === src) return this._load.promise;

    const job = this._load = { src };
    const img = new Image();
    job.promise = new Promise((resolve, reject) => {
      img.onload = () => {
        if (this._load === job) this._setSheet(img); // ignora cargas obsoletas
        resolve();
      };
      img.onerror = () => {
        if (this._load === job) this._load = null;   // permite reintentar
        reject(new Error(`<animated-sprite>: no se pudo cargar "${src}".`));
      };
    });
    img.src = src;
    return job.promise;
  }

  /** Reproduce la animación `name`. Si ya es la actual, no hace nada. */
  play(name) {
    if (name === this._current) return this;
    if (!this._anims[name]) {
      console.warn(`<animated-sprite>: la animación "${name}" no está definida.`);
      return this;
    }
    const from = this._current;
    this._current = name;
    this._pos = 0;
    this._accum = 0;
    this.dispatchEvent(new CustomEvent('animation-change', {
      detail: { from, to: name }, bubbles: true, composed: true,
    }));
    return this;
  }

  // ============================================================ Internos

  _setSheet(img) {
    this._sheet = img;
    this._start();
  }

  _resize() {
    this._canvas.width = Math.round(this.cellWidth * this.scale);
    this._canvas.height = Math.round(this.cellHeight * this.scale);
  }

  /** Arranca el bucle si hay sprite sheet y el componente está en el DOM. */
  _start() {
    if (this._raf !== null || !this._sheet || !this.isConnected) return;
    this._last = undefined;
    this._raf = requestAnimationFrame(this._tick);
  }

  /** Bucle principal: avanza frames según el tiempo real (delta) y dibuja. */
  _tick(ts) {
    const delta = Math.min(ts - (this._last ?? ts), MAX_DELTA);
    this._last = ts;

    const a = this._anims[this._current];
    if (a) {
      this._accum += delta;
      const frameMs = 1000 / a.fps;
      while (this._accum >= frameMs) {
        this._accum -= frameMs;
        // Con loop vuelve al inicio; sin loop se queda en el último frame.
        this._pos = a.loop ? (this._pos + 1) % a.length
                           : Math.min(this._pos + 1, a.length - 1);
      }
    }

    this._draw();
    this._raf = requestAnimationFrame(this._tick);
  }

  _draw() {
    const { _ctx: ctx, _canvas: cv } = this;
    ctx.clearRect(0, 0, cv.width, cv.height);

    const a = this._anims[this._current];
    if (!a || !this._sheet) return;

    const w = this.cellWidth, h = this.cellHeight;
    ctx.imageSmoothingEnabled = false; // pixel art: sin suavizado al ampliar

    ctx.save();
    if (this.flip) {            // espejado: mover el origen y escalar x por -1
      ctx.translate(cv.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      this._sheet,
      (a.from + this._pos) * w, a.row * h, w, h, // recorte en el sprite sheet
      0, 0, cv.width, cv.height                  // destino en el canvas
    );
    ctx.restore();
  }
}

customElements.define('animated-sprite', AnimatedSprite);
export { AnimatedSprite };
