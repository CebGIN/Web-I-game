import { GameComponent, defineComponent } from '../engine/game-component.js';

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
    // Los defaults del schema (p. ej. layer "pickup" en la demo) ya están en this._a.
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
  }
}

/** Sólido inmóvil: paredes y obstáculos. */
export class GameStaticBody extends BodyElement {
  static schema = { tag: 'pyrus-static-body', category: 'physics', description: 'Sólido inmóvil.', attributes: { ...BODY_ATTRS } };
  bodyType = 'static';
}
defineComponent(GameStaticBody);

/**
 * Sólido que colisiona únicamente por máscara: choca con cualquier cuerpo cuya
 * `layer` figure en su `mask`, sin mirar la `layer` propia ni la `mask` ajena.
 * `mask="*"` colisiona con todo. Es una alternativa más simple al filtro
 * layer/mask simétrico de los cuerpos estándar (que se mantiene).
 */
export class MaskCollision extends BodyElement {
  static schema = { tag: 'mask-collision', category: 'physics', description: 'Sólido que colisiona por máscara.', attributes: { ...BODY_ATTRS } };
  bodyType = 'static';

  collidesWith(other) {
    if (this._maskAll) return true;
    for (const l of other.layerSet) if (this.maskSet.has(l)) return true;
    return false;
  }
}
defineComponent(MaskCollision);

/** Sólido movido por su controller; la física integra `velocity`. */
export class GameCharacterBody extends MovingBody {
  static schema = { tag: 'pyrus-character-body', category: 'physics', description: 'Cuerpo sólido movido por su controller.', attributes: { ...BODY_ATTRS } };
  bodyType = 'character';
}
defineComponent(GameCharacterBody);

/**
 * Como character pero sin controller: la física lo mueve (proyectiles, cajas).
 * Límite documentado: `continuous` (swept AABB) NO está implementado en v1; con velocidades altas
 * hay tunneling, así que se limita con `max-speed` (velocidad × dt debe ser menor que el cuerpo).
 */
export class GameRigidBody extends MovingBody {
  static schema = { tag: 'pyrus-rigid-body', category: 'physics', description: 'Cuerpo movido por la física.', attributes: { ...BODY_ATTRS } };
  bodyType = 'rigid';
}
defineComponent(GameRigidBody);

export const TRIGGER_ATTRS = { ...BODY_ATTRS, name: { type: 'string', description: 'Para getComponent(name).' } };

/** Sensor: no resuelve ni mueve. Emite trigger-enter / trigger-exit (lo hace el CollisionSystem). */
export class GameTrigger extends BodyElement {
  static schema = { tag: 'pyrus-trigger', category: 'physics', description: 'Sensor de solapamiento.', attributes: { ...TRIGGER_ATTRS } };
  bodyType = 'trigger';
  /** Cuerpos con los que está en contacto ahora (lo mantiene el CollisionSystem). */
  contacts = new Set();
}
defineComponent(GameTrigger);
