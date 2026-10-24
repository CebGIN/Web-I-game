import { GameComponent } from '../../engine/game-component.js';
import { emit } from '../../engine/events.js';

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
    style.textContent = ':host{display:block;pointer-events:none;will-change:transform}canvas{display:block}';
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
