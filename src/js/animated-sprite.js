/**
 * <animated-sprite> — Web Component de sprite animado en Canvas.
 *
 * Dibuja fotogramas de un sprite sheet (grilla uniforme) en un <canvas>
 * dentro de su Shadow DOM.
 */

const STYLE = /* css */ `
  :host { display: inline-block; line-height: 0; }
  :host([hidden]) { display: none; }
  .canvas {
    display: block;
    image-rendering: pixelated;
  }
  .canvas.smooth { image-rendering: auto; }
`;

class AnimatedSprite extends HTMLElement {
  static get observedAttributes() {
    return ['src', 'cell-width', 'cell-height', 'scale', 'pixelated'];
  }

  constructor() {
    super();

    // --- Shadow DOM: <div class="stage"><canvas class="canvas"></canvas></div>
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLE}</style>
      <div class="stage"><canvas class="canvas"></canvas></div>`;
    this._canvas = root.querySelector('canvas');
    this._ctx = this._canvas.getContext('2d');

    this._sheet = null;
    this._ready = false;
    this._loadPromise = null;
    this._loadSrc = null;
    this._loadToken = 0;

    this._dirty = true;

    this._resize();
  }

  // ======================================================== Ciclo de vida

  connectedCallback() {
    if (this.src && !this._loadPromise && !this._ready) this.load().catch(() => {});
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

  get scale() { return this._num('scale', 1); }
  set scale(v) { this.setAttribute('scale', v); }

  get pixelated() { return this._bool('pixelated', true); }
  set pixelated(v) { this._setBool('pixelated', v, true); }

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
        if (token === this._loadToken) this._setSheet(img);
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

  // ============================================================ Internos

  _emit(name, detail = {}) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  _setSheet(img) {
    this._sheet = img;
    this._ready = true;
    this._emit('sprite-load');
    this._invalidate();
  }

  _resize() {
    this._canvas.width = Math.round(this.cellWidth * this.scale);
    this._canvas.height = Math.round(this.cellHeight * this.scale);
    this._canvas.classList.toggle('smooth', !this.pixelated);
    this._invalidate();
  }

  /** Marca para redibujar. */
  _invalidate() {
    this._dirty = true;
  }
}

customElements.define('animated-sprite', AnimatedSprite);
export { AnimatedSprite };
