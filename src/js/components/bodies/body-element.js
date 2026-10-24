import { GameComponent } from '../../engine/game-component.js';

export const BODY_ATTRS = {
  width: { type: 'number', default: 32, min: 1 },
  height: { type: 'number', default: 32, min: 1 },
  'offset-x': { type: 'number', default: 0 },
  'offset-y': { type: 'number', default: 0 },
  layer: { type: 'string', default: 'default', description: 'Capa(s), separadas por coma.' },
  mask: { type: 'string', default: '', description: 'Capas con las que interactúa; "*" = todas.' },
  active: { type: 'boolean', default: true },
  'gravity-scale': { type: 'number', default: 1 },
  'max-speed': { type: 'number', default: 1200, min: 0 },
  'max-fall': { type: 'number', default: 1200, min: 0 },
  continuous: { type: 'boolean', default: false, description: 'Swept AABB (no implementado en v1).' },
};

const toSet = (str) => new Set(String(str ?? '').split(',').map((s) => s.trim()).filter(Boolean));

/** Base de cuerpos (no se registra). AABB sin rotación, en coordenadas de mundo. */
export class BodyElement extends GameComponent {
  static schema = { tag: '', category: 'physics', attributes: BODY_ATTRS };

  bodyType = 'static';  // static | character | rigid | trigger

  constructor() {
    super();
    this._aabb = { x: 0, y: 0, w: 0, h: 0 };
    // Los defaults del schema (p. ej. layer "pickup" en game-pickup) ya están en this._a.
    this.layerSet = toSet(this._a.layer);
    this.maskSet = toSet(this._a.mask);
    this._maskAll = this.maskSet.has('*');
  }

  onAttributeChanged(key, value) {
    if (key === 'layer') this.layerSet = toSet(value);
    else if (key === 'mask') { this.maskSet = toSet(value); this._maskAll = this.maskSet.has('*'); }
  }

  get movable() { return this.bodyType === 'character' || this.bodyType === 'rigid'; }
  /** Si participa de colisiones este paso (los ataques lo sobrescriben). */
  get participates() { return this._a.active; }

  /** AABB reutilizable: se recalcula en cada acceso; no conservar la referencia entre pasos. */
  get aabb() {
    const e = this.gameObject, a = this._aabb;
    a.x = (e ? e.x : 0) + this._a.offsetX;
    a.y = (e ? e.y : 0) + this._a.offsetY;
    a.w = this._a.width; a.h = this._a.height;
    return a;
  }

  collidesWith(other) {
    if (this._maskAll || other._maskAll) return true;
    for (const l of other.layerSet) if (this.maskSet.has(l)) return true;
    for (const l of this.layerSet) if (other.maskSet.has(l)) return true;
    return false;
  }
}

/** Cuerpo con velocidad (base de character y rigid). */
export class MovingBody extends BodyElement {
  constructor() {
    super();
    this.velocity = { x: 0, y: 0 };
    this.blocked = { x: false, y: false };
    this.onFloor = false;
    this._knock = { x: 0, y: 0 };
  }

  /**
   * Impulso (knockback). Se suma a `velocity` y, como el controller reescribe la velocidad
   * cada paso, también a un vector aparte que decae con el tiempo.
   */
  applyImpulse(x, y) {
    this.velocity.x += x; this.velocity.y += y;
    this._knock.x += x; this._knock.y += y;
  }
}
