import { GameComponent } from '../../engine/game-component.js';
import { emit } from '../../engine/events.js';

export const SPRITE_ATTRS = {
  src: { type: 'string', description: 'URL del sprite sheet (modo directo).' },
  resource: { type: 'string', description: 'Id de un sprite-resource; tiene prioridad sobre src.' },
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
  static schema = { tag: '', category: 'sprite', attributes: SPRITE_ATTRS };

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
    this.ready = false;
    this._flip = false;
    this._cw = 32; this._ch = 32;
    this._token = 0;
    this._culled = false;
  }

  get frameSize() { return { width: this._cw, height: this._ch }; }
  /** Tamaño visual en píxeles (celda × escala). */
  get displaySize() { return { width: this._cw * this._a.scale, height: this._ch * this._a.scale }; }

  get flip() { return this._flip; }
  set flip(v) {
    // Reflejar el atributo conserva la API/observabilidad de la A2.
    this.toggleAttribute('flip', !!v);
  }

  onAttributeChanged(key, value) {
    switch (key) {
      case 'flip': this._flip = !!value; this._applyFlip(); break;
      case 'offsetX': case 'offsetY': this._applyOffset(); break;
      case 'scale': case 'pixelated': this._resize(); this._redraw(); break;
      case 'src': case 'resource': case 'cellWidth': case 'cellHeight':
        if (this._attached) this._scheduleReload();
        break;
    }
  }

  onAttach() {
    if (this.gameObject) { this.style.position = 'absolute'; this.style.left = '0px'; this.style.top = '0px'; }
    this._applyOffset();
    this._applyFlip();
    this._resolveConfig();
    this.load();
  }

  onDetach() { this._token++; }

  _scheduleReload() {
    if (this._reloadQueued) return;
    this._reloadQueued = true;
    queueMicrotask(() => { this._reloadQueued = false; if (this._attached) { this._resolveConfig(); this.load(); } });
  }

  /** Resuelve src / celdas / animaciones desde el recurso (si existe) o desde los atributos. */
  _resolveConfig() {
    let src = this._a.src ? new URL(this._a.src, document.baseURI).href : null;
    let cw = this._a.cellWidth, ch = this._a.cellHeight, anims = null;
    if (this._a.resource) {
      const res = this.world?.resources.get(this._a.resource);
      if (res) { src = res.src; cw = res.cellWidth; ch = res.cellHeight; anims = res.animations; }
      else console.warn(`[sprite] recurso "${this._a.resource}" no disponible: se usan los atributos directos`);
    }
    this._src = src; this._cw = cw; this._ch = ch;
    this.onConfig?.(anims);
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
      this.ready = true;
      this._resize();
      this.onSheetReady?.();
      this._redraw();
      emit(this, 'sprite-load', {});
    } catch (error) {
      if (token !== this._token) return;
      this.ready = false;
      console.warn(`[sprite] ${error.message}`);
      emit(this, 'sprite-error', { error });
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
