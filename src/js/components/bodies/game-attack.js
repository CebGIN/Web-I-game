import { defineComponent } from '../../engine/game-component.js';
import { emit } from '../../engine/events.js';
import { DIRS } from '../../engine/math/vec2.js';
import { GameTrigger, TRIGGER_ATTRS } from './game-trigger.js';

/**
 * Trigger especializado: hitbox delante del cuerpo. El CombatSystem aplica el daño.
 * `duration` ≤ 0 = el hitbox queda activo hasta cancel() (proyectiles).
 */
export class GameAttack extends GameTrigger {
  static schema = {
    tag: 'game-attack', category: 'combat', description: 'Hitbox de ataque con cooldown.',
    attributes: {
      ...TRIGGER_ATTRS,
      damage: { type: 'number', default: 1, min: 0 },
      cooldown: { type: 'number', default: 350, min: 0 },
      duration: { type: 'number', default: 120 },
      reach: { type: 'number', default: 24 },
      knockback: { type: 'number', default: 0, min: 0 },
      width: { type: 'number', default: 28, min: 1 },
      height: { type: 'number', default: 24, min: 1 },
      layer: { type: 'string', default: 'player-attack' },
      mask: { type: 'string', default: 'enemy' },
    },
  };

  constructor() {
    super();
    this._attacking = false;
    this._timer = 0;
    this._cd = 0;
    this._duration = 0;
    this.facing = { x: 1, y: 0 };
    this.hitSet = new Set();
  }

  get attacking() { return this._attacking; }
  get canAttack() { return !this._attacking && this._cd <= 0; }
  get participates() { return this._a.active && this._attacking; }

  /** @param direction {x,y} o 'left'|'right'|'up'|'down'. @param opts.duration override en ms. */
  attack(direction, { duration } = {}) {
    if (this._attacking || this._cd > 0) return false;
    const d = typeof direction === 'string' ? DIRS[direction] : direction;
    if (d && (d.x || d.y)) { const l = Math.hypot(d.x, d.y); this.facing.x = d.x / l; this.facing.y = d.y / l; }
    this._attacking = true;
    this._duration = duration ?? this._a.duration;
    this._timer = this._duration;
    this._cd = this._a.cooldown;
    this.hitSet.clear();
    emit(this, 'attack-start', { direction: { ...this.facing } });
    return true;
  }

  cancel() { if (this._attacking) this._end(); }

  _end() {
    this._attacking = false;
    this.hitSet.clear();
    emit(this, 'attack-end', {});
  }

  update(dt) {
    const ms = dt * 1000;
    if (this._cd > 0) this._cd = Math.max(0, this._cd - ms);
    if (this._attacking && this._duration > 0) {
      this._timer -= ms;
      if (this._timer <= 0) this._end();
    }
  }

  onDetach() { this._attacking = false; }

  /** Hitbox centrado en el cuerpo (o en el origen de la entidad) y desplazado `reach` hacia `facing`. */
  get aabb() {
    const e = this.gameObject, a = this._aabb;
    let cx, cy;
    const b = e?.body;
    if (b) { const bb = b.aabb; cx = bb.x + bb.w / 2; cy = bb.y + bb.h / 2; }
    else { cx = e ? e.x : 0; cy = e ? e.y : 0; }
    cx += this.facing.x * this._a.reach + this._a.offsetX;
    cy += this.facing.y * this._a.reach + this._a.offsetY;
    a.w = this._a.width; a.h = this._a.height;
    a.x = cx - a.w / 2; a.y = cy - a.h / 2;
    return a;
  }
}
defineComponent(GameAttack);
