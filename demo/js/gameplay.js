import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';
import { System } from '../../src/js/engine/scheduler.js';
import { emit } from '../../src/js/engine/events.js';
import { overlapX, overlapY } from '../../src/js/engine/math/aabb.js';
import { DIRS } from '../../src/js/engine/math/vec2.js';
import { GameTrigger, TRIGGER_ATTRS } from '../../src/js/components/bodies/game-trigger.js';

// Reglas de la demo: vida, ataques, recogida y combate. El motor solo aporta
// los mecanismos (cuerpos, triggers, colisiones); todo esto vive en la capa de juego.

/** Vida, invulnerabilidad y muerte. `died` se emite una sola vez. */
export class GameHealth extends GameComponent {
  static schema = {
    tag: 'game-health', category: 'combat', description: 'Puntos de vida con invulnerabilidad.',
    attributes: {
      max: { type: 'number', default: 1, min: 1 },
      invulnerability: { type: 'number', default: 0, min: 0, description: 'ms tras recibir daño.' },
      'start-full': { type: 'boolean', default: true },
    },
  };

  isHealth = true;

  constructor() {
    super();
    this.hp = 0;
    this.dead = false;
    this._invul = 0;
    this._initialized = false;
  }

  onInit() { this._ensureInit(); }
  _ensureInit() { if (!this._initialized) { this._initialized = true; this.hp = this._a.startFull ? this._a.max : this.hp; } }
  onAttributeChanged(key) { if (key === 'max' && this._initialized && this.hp > this._a.max) this.hp = this._a.max; }

  get invulnerable() { return this._invul > 0; }

  damage(amount, source = null) {
    this._ensureInit();
    if (this.dead || this._invul > 0 || amount <= 0) return false;
    const before = this.hp;
    this.hp = Math.max(0, this.hp - amount);
    this._invul = this._a.invulnerability;
    this.emit('damaged', { amount, source });
    this.emit('health-change', { hp: this.hp, max: this._a.max, delta: this.hp - before });
    if (this.hp === 0) this._die();
    return true;
  }

  heal(amount) {
    this._ensureInit();
    if (this.dead || amount <= 0) return;
    const before = this.hp;
    this.hp = Math.min(this._a.max, this.hp + amount);
    if (this.hp !== before) this.emit('health-change', { hp: this.hp, max: this._a.max, delta: this.hp - before });
  }

  kill() {
    this._ensureInit();
    if (this.dead) return;
    const before = this.hp;
    this.hp = 0;
    this.emit('health-change', { hp: 0, max: this._a.max, delta: -before });
    this._die();
  }

  reset() {
    this._initialized = true;
    this.hp = this._a.max; this.dead = false; this._invul = 0;
    this.emit('health-change', { hp: this.hp, max: this._a.max, delta: 0 });
  }

  _die() {
    if (this.dead) return;
    this.dead = true;
    this.emit('died', { entity: this.gameObject });
  }

  update(dt) { if (this._invul > 0) this._invul = Math.max(0, this._invul - dt * 1000); }
}
defineComponent(GameHealth);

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

/** Trigger especializado: al tocarlo un cuerpo de capa `player` emite `picked`. */
export class GamePickup extends GameTrigger {
  static schema = {
    tag: 'game-pickup', category: 'gameplay', description: 'Objeto recogible.',
    attributes: {
      ...TRIGGER_ATTRS,
      value: { type: 'number', default: 1 },
      kind: { type: 'string', default: 'score' },
      once: { type: 'boolean', default: true },
      layer: { type: 'string', default: 'pickup' },
      mask: { type: 'string', default: 'player' },
    },
  };

  constructor() {
    super();
    this._picked = false;
    this._onEnter = (e) => {
      const other = e.detail.otherBody;
      if (!other?.layerSet.has('player') || this._picked) return;
      this._picked = true;
      this.emit('picked', { by: e.detail.other, value: this._a.value, kind: this._a.kind });
      if (this._a.once) this.world?.destroy(this.gameObject);
    };
    this._onExit = () => { this._picked = false; };
  }

  onAttach() { this.addEventListener('trigger-enter', this._onEnter); this.addEventListener('trigger-exit', this._onExit); }
  onDetach() { this.removeEventListener('trigger-enter', this._onEnter); this.removeEventListener('trigger-exit', this._onExit); }
}
defineComponent(GamePickup);

/**
 * Impulso externo (knockback) propiedad de la demo: se guarda aparte de `velocity`
 * para que el controller pueda reescribir la velocidad sin cancelarlo.
 */
export function applyKnockback(body, x, y) {
  if (!body._knock) body._knock = { x: 0, y: 0 };
  body._knock.x += x;
  body._knock.y += y;
}

/** Aplica y desintegra el knockback después de resolver colisiones (20). */
export class KnockbackSystem extends System {
  static name = 'knockback';
  stage = 'fixedUpdate';
  order = 25;

  fixedUpdate(world, dt) {
    const decay = Math.exp(-12 * dt);
    for (const e of world.activeEntities) {
      for (const c of e.components) {
        const k = c._knock;
        if (!c.movable || !k) continue;
        if (c.blocked.x) k.x = 0; else e.x += k.x * dt;
        if (c.blocked.y) k.y = 0; else e.y += k.y * dt;
        k.x *= decay; k.y *= decay;
        if (Math.abs(k.x) < 1) k.x = 0;
        if (Math.abs(k.y) < 1) k.y = 0;
      }
    }
  }
}

/** Aplica el daño de los `game-attack` activos: una vez por activación y objetivo, con knockback opcional. */
export class CombatSystem extends System {
  static name = 'combat';
  stage = 'fixedUpdate';
  order = 30;

  fixedUpdate(world) {
    const entities = world.activeEntities;
    for (const attackerEntity of entities) {
      for (const atk of attackerEntity.components) {
        if (atk.localName !== 'game-attack' || !atk.attacking || !atk.active) continue;
        const A = atk.aabb;
        for (const target of entities) {
          if (target === attackerEntity) continue;
          const health = target.getComponent('game-health'), body = target.body;
          if (!health || health.dead || !body || atk.hitSet.has(target)) continue;
          if (!atk.collidesWith(body)) continue;
          const B = body.aabb;
          if (overlapX(A, B) <= 0 || overlapY(A, B) <= 0) continue;
          atk.hitSet.add(target);
          const applied = health.damage(atk.damage, attackerEntity);
          if (applied && atk.knockback > 0 && body.movable) {
            const dx = target.x - attackerEntity.x, dy = target.y - attackerEntity.y;
            const l = Math.hypot(dx, dy) || 1;
            applyKnockback(body, (dx / l) * atk.knockback, (dy / l) * atk.knockback);
          }
        }
      }
    }
  }
}
