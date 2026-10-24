import { System } from '../engine/scheduler.js';

/** Integra velocidad y gravedad de los cuerpos móviles. No resuelve colisiones. */
export class PhysicsSystem extends System {
  static name = 'physics';
  stage = 'fixedUpdate';
  order = 10;

  fixedUpdate(world, dt) {
    const g = world.gravity;
    const decay = Math.exp(-12 * dt);
    for (const e of world.activeEntities) {
      for (const c of e.components) {
        if (!c.movable || !c.active) continue;
        const v = c.velocity, k = c._knock;
        c.blocked.x = false; c.blocked.y = false; c.onFloor = false;
        if (g !== 0 && c.gravityScale !== 0) v.y += g * c.gravityScale * dt;
        const speed = Math.hypot(v.x, v.y);
        if (speed > c.maxSpeed) { v.x *= c.maxSpeed / speed; v.y *= c.maxSpeed / speed; }
        if (v.y > c.maxFall) v.y = c.maxFall;
        e.x += (v.x + k.x) * dt;
        e.y += (v.y + k.y) * dt;
        k.x *= decay; k.y *= decay;
        if (Math.abs(k.x) < 1) k.x = 0;
        if (Math.abs(k.y) < 1) k.y = 0;
      }
    }
  }
}
