import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';

// Props con movimiento decorativo. Por ahora la leche: sube y baja despacio
// sobre su eje Y para que no quede como un objeto estático.

export class GameFloat extends GameComponent {
  static schema = {
    tag: 'game-float', category: 'game', description: 'Flota (sube y baja) alrededor de su posición inicial.',
    attributes: {
      amplitude: { type: 'number', default: 4, min: 0 },
      speed: { type: 'number', default: 1.7, min: 0 },
      phase: { type: 'number', default: 0 },
    },
  };

  onInit() {
    this._t = 0;
    this._baseY = this.gameObject?.y ?? 0;
  }

  fixedUpdate(dt) {
    const go = this.gameObject;
    if (!go) return;
    this._t += dt;
    go.y = this._baseY + Math.sin(this._t * this._a.speed + this._a.phase) * this._a.amplitude;
  }
}
defineComponent(GameFloat);

/**
 * Fondo decorativo para una zona del nivel. Usa un <img> real (no canvas)
 * para que los GIF animados sigan reproduciéndose; el objeto se mueve con el
 * mundo y queda detrás de todo por el orden de la escena.
 */
export class GameBackgroundImage extends GameComponent {
  static schema = {
    tag: 'game-background-image', category: 'game', description: 'Fondo de imagen/GIF para una parte del nivel.',
    attributes: {
      src: { type: 'string', url: true, description: 'Imagen o GIF de fondo.' },
      width: { type: 'number', default: 960, min: 1 },
      height: { type: 'number', default: 540, min: 1 },
      fit: { type: 'enum', values: ['fill', 'cover', 'contain'], default: 'fill', description: 'Cómo encaja la imagen.' },
      opacity: { type: 'number', default: 1, min: 0, max: 1 },
      pixelated: { type: 'boolean', default: true },
      fade: { type: 'number', default: 0, min: 0, description: 'Px de desvanecido en el borde derecho.' },
      'fade-left': { type: 'number', default: 0, min: 0, description: 'Px de desvanecido en el borde izquierdo.' },
    },
  };

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = ':host{display:block;overflow:hidden;pointer-events:none}img{display:block;width:100%;height:100%;object-fit:fill;image-rendering:pixelated}';
    this._img = document.createElement('img');
    this._img.alt = '';
    this._img.decoding = 'async';
    root.append(style, this._img);
  }

  onAttributeChanged() { if (this._attached) this._paint(); }
  onAttach() { this._paint(); }

  _paint() {
    const a = this._a;
    this.style.display = 'block';
    this.style.width = `${a.width}px`;
    this.style.height = `${a.height}px`;
    const left = Math.min(Math.max(0, a.fadeLeft), a.width / 2);
    const right = Math.min(Math.max(0, a.fade), a.width / 2);
    let mask = '';
    if (left > 0 && right > 0) {
      mask = `linear-gradient(to right, transparent 0, #000 ${left}px, #000 calc(100% - ${right}px), transparent 100%)`;
    } else if (left > 0) {
      mask = `linear-gradient(to right, transparent 0, #000 ${left}px)`;
    } else if (right > 0) {
      mask = `linear-gradient(to right, #000 calc(100% - ${right}px), transparent 100%)`;
    }
    this.style.maskImage = mask;
    this.style.webkitMaskImage = mask;
    this.style.opacity = String(Math.max(0, Math.min(1, a.opacity)));
    this.style.imageRendering = a.pixelated ? 'pixelated' : 'auto';
    this._img.style.objectFit = a.fit ?? 'fill';
    this._img.style.imageRendering = a.pixelated ? 'pixelated' : 'auto';
    const src = a.src ?? '';
    if (this._img.getAttribute('src') !== src) this._img.setAttribute('src', src);
  }
}
defineComponent(GameBackgroundImage);
