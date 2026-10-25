import { System } from '../engine/scheduler.js';
import { overlapX, overlapY } from '../engine/math/aabb.js';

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
          const health = target.health, body = target.body;
          if (!health || health.dead || !body || atk.hitSet.has(target)) continue;
          if (!atk.collidesWith(body)) continue;
          const B = body.aabb;
          if (overlapX(A, B) <= 0 || overlapY(A, B) <= 0) continue;
          atk.hitSet.add(target);
          const applied = health.damage(atk.damage, attackerEntity);
          if (applied && atk.knockback > 0 && body.applyImpulse) {
            const dx = (B.x + B.w / 2) - (A.x + A.w / 2), dy = (B.y + B.h / 2) - (A.y + A.h / 2);
            const l = Math.hypot(dx, dy) || 1;
            body.applyImpulse((dx / l) * atk.knockback, (dy / l) * atk.knockback);
          }
        }
      }
    }
  }
}
