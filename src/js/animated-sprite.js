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
    return ['cell-width', 'cell-height', 'scale', 'pixelated'];
  }

  constructor() {
    super();

    // --- Shadow DOM: <div class="stage"><canvas class="canvas"></canvas></div>
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLE}</style>
      <div class="stage"><canvas class="canvas"></canvas></div>`;
    this._canvas = root.querySelector('canvas');
    this._ctx = this._canvas.getContext('2d');

    this._dirty = true;

    this._resize();
  }

  // ======================================================== Ciclo de vida

  attributeChangedCallback(name, oldVal, value) {
    if (oldVal === value) return;
    switch (name) {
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

  get cellWidth() { return this._num('cell-width', 32); }
  set cellWidth(v) { this.setAttribute('cell-width', v); }
  get cellHeight() { return this._num('cell-height', 32); }
  set cellHeight(v) { this.setAttribute('cell-height', v); }

  get scale() { return this._num('scale', 1); }
  set scale(v) { this.setAttribute('scale', v); }

  get pixelated() { return this._bool('pixelated', true); }
  set pixelated(v) { this._setBool('pixelated', v, true); }

  // ============================================================ Internos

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
