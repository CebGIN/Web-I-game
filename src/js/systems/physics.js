import { System } from '../engine/scheduler.js';
import { emit } from '../engine/events.js';
import { overlapX, overlapY, touches } from '../engine/math.js';

/** Integra velocidad y gravedad de los cuerpos móviles. No resuelve colisiones. */
export class PhysicsSystem extends System {
  static name = 'physics';
  stage = 'fixedUpdate';
  order = 10;

  fixedUpdate(world, dt) {
    const g = world.gravity;
    for (const e of world.activeEntities) {
      for (const c of e.components) {
        if (!c.movable || !c.active) continue;
        const v = c.velocity;
        c.blocked.x = false; c.blocked.y = false; c.onFloor = false;
        if (g !== 0 && c.gravityScale !== 0) v.y += g * c.gravityScale * dt;
        const speedSq = v.x * v.x + v.y * v.y;
        if (speedSq > c.maxSpeed * c.maxSpeed) {
          const speed = Math.sqrt(speedSq);
          v.x *= c.maxSpeed / speed;
          v.y *= c.maxSpeed / speed;
        }
        if (v.y > c.maxFall) v.y = c.maxFall;
        e.x += v.x * dt;
        e.y += v.y * dt;
      }
    }
  }
}

const PASSES = 2;

/**
 * Sólido vs sólido: resolución separada por eje para platformer.
 * - Siempre resuelve X primero, luego Y, para que onFloor solo se establezca al aterrizar.
 * - MTV (Minimum Translation Vector) por eje; `blocked` y `onFloor` gestionados por eje.
 * Broadphase O(n²) (suficiente para ~20 cuerpos); el orden es estable (orden DOM).
 */
export class CollisionSystem extends System {
  static name = 'collision';
  stage = 'fixedUpdate';
  order = 20;

  constructor() {
    super();
    this._solids = []; this._triggers = [];
    this._sPrev = new Map(); this._sNext = new Map();
    this._tPrev = new Map(); this._tNext = new Map();
    this._uid = 1;
  }

  fixedUpdate(world) {
    const solids = this._solids, triggers = this._triggers;
    solids.length = 0; triggers.length = 0;
    for (const e of world.activeEntities) {
      for (const c of e.components) {
        if (!c.bodyType || !c.participates) continue;
        if (c._uid === undefined) c._uid = this._uid++;
        (c.bodyType === 'trigger' ? triggers : solids).push(c);
      }
    }

    // --- Resolución X: mueve todos los sólidos horizontalmente, evita colisiones X ---
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 0; i < solids.length; i++) {
        for (let j = i + 1; j < solids.length; j++) {
          const a = solids[i], b = solids[j];
          if ((!a.movable && !b.movable) || a.entity === b.entity || !(a.collidesWith(b) || b.collidesWith(a))) continue;
          if (this._skipPhaseX(a, b)) continue;
          this._resolveX(a, b);
        }
      }
    }

    // --- Resolución Y: mueve todos los sólidos verticalmente, detecta onFloor ---
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 0; i < solids.length; i++) {
        for (let j = i + 1; j < solids.length; j++) {
          const a = solids[i], b = solids[j];
          if ((!a.movable && !b.movable) || a.entity === b.entity || !(a.collidesWith(b) || b.collidesWith(a))) continue;
          if (this._skipPhaseY(a, b)) continue;
          this._resolveY(a, b);
        }
      }
    }

    // contactos sólido ↔ sólido (solo si alguno es móvil)
    const sNext = this._sNext;
    for (let i = 0; i < solids.length; i++) {
      for (let j = i + 1; j < solids.length; j++) {
        const a = solids[i], b = solids[j];
        if ((!a.movable && !b.movable) || a.entity === b.entity || !(a.collidesWith(b) || b.collidesWith(a))) continue;
        if (!touches(a.aabb, b.aabb)) continue;
        const key = a._uid < b._uid ? a._uid * 1048576 + b._uid : b._uid * 1048576 + a._uid;
        sNext.set(key, this._sPrev.get(key) ?? { a, b });
      }
    }
    for (const [k, r] of sNext) if (!this._sPrev.has(k)) this._fireSolid('collision-enter', r.a, r.b);
    for (const [k, r] of this._sPrev) if (!sNext.has(k)) this._fireSolid('collision-exit', r.a, r.b);
    [this._sPrev, this._sNext] = [sNext, this._sPrev]; this._sNext.clear();

    // triggers ↔ sólidos (solapamiento estricto)
    const tNext = this._tNext;
    for (const t of triggers) {
      for (const s of solids) {
        if (t.entity === s.entity || !t.collidesWith(s)) continue;
        const A = t.aabb, B = s.aabb;
        if (overlapX(A, B) <= 0 || overlapY(A, B) <= 0) continue;
        const key = t._uid * 1048576 + s._uid;
        tNext.set(key, this._tPrev.get(key) ?? { t, s });
      }
    }
    for (const [k, r] of tNext) if (!this._tPrev.has(k)) this._fireTrigger('trigger-enter', r.t, r.s);
    for (const [k, r] of this._tPrev) if (!tNext.has(k)) this._fireTrigger('trigger-exit', r.t, r.s);
    [this._tPrev, this._tNext] = [tNext, this._tPrev]; this._tNext.clear();
  }

  /**
   * Cuerpo en fase (humo del gato negro): atraviesa sólidos estáticos, pero
   * conserva el aterrizaje sobre superficies que quedan por debajo de su centro.
   * Devuelve el par { ph, other } o null si no hay fase.
   */
  _phasePair(a, b) {
    const ph = a.phasing ? a : b.phasing ? b : null;
    if (!ph) return null;
    const other = ph === a ? b : a;
    if (other.movable) return null;
    return { ph, other };
  }

  _skipPhaseX(a, b) {
    return !!this._phasePair(a, b);
  }

  _skipPhaseY(a, b) {
    const pair = this._phasePair(a, b);
    if (!pair) return false;
    const A = pair.ph.aabb, B = pair.other.aabb;
    // Solo se resuelve si el cuerpo en fase está por encima del sólido: así
    // puede atravesar paredes/techos, pero sigue parado sobre el suelo.
    return A.y + A.h / 2 >= B.y + B.h / 2;
  }

  _resolveX(a, b) {
    const A = a.aabb, B = b.aabb;
    const ox = overlapX(A, B), oy = overlapY(A, B);
    if (ox <= 0 || oy <= 0) return;
    // Resolver el eje de menor penetración (MTV): si la penetración vertical es
    // menor, se deja que _resolveY lo resuelva (p. ej. al aterrizar sobre un piso
    // ancho, el solape horizontal es todo el ancho del cuerpo y no debe empujar).
    if (oy < ox) return;
    const both = a.movable && b.movable;
    const dir = A.x + A.w / 2 < B.x + B.w / 2 ? -1 : 1; // sentido en que se empuja `a`
    if (a.movable) { a.entity.x += dir * ox * (both ? 0.5 : 1); this._stop(a, 'x'); }
    if (b.movable) { b.entity.x -= dir * ox * (both ? 0.5 : 1); this._stop(b, 'x'); }
  }

  _resolveY(a, b) {
    const A = a.aabb, B = b.aabb;
    const ox = overlapX(A, B), oy = overlapY(A, B);
    if (ox <= 0 || oy <= 0) return;
    // Simétrico a _resolveX: cede al eje horizontal cuando la penetración horizontal
    // es menor o igual (p. ej. al chocar contra una pared).
    if (ox <= oy) return;
    const both = a.movable && b.movable;
    const dir = A.y + A.h / 2 < B.y + B.h / 2 ? -1 : 1; // -1 = cayó sobre b, 1 = b cayó sobre a
    if (a.movable) {
      a.entity.y += dir * oy * (both ? 0.5 : 1);
      this._stop(a, 'y');
      if (dir < 0) a.onFloor = true; // a cayó sobre b => a está en el suelo
    }
    if (b.movable) {
      b.entity.y -= dir * oy * (both ? 0.5 : 1);
      this._stop(b, 'y');
      if (dir > 0) b.onFloor = true; // b cayó sobre a => b está en el suelo
    }
  }

  _stop(body, axis) { body.velocity[axis] = 0; body.blocked[axis] = true; }

  _fireSolid(name, a, b) {
    if (a.isConnected) emit(a, name, { body: a, entity: a.entity, other: b.entity, otherBody: b });
    if (b.isConnected) emit(b, name, { body: b, entity: b.entity, other: a.entity, otherBody: a });
  }

  _fireTrigger(name, t, s) {
    if (name === 'trigger-enter') t.contacts.add(s); else t.contacts.delete(s);
    if (t.isConnected) emit(t, name, { trigger: t, entity: t.entity, other: s.entity, otherBody: s });
  }
}
