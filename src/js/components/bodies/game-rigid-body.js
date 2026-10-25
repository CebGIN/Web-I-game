import { defineComponent } from '../../engine/game-component.js';
import { MovingBody, BODY_ATTRS } from './body-element.js';

/**
 * Como character pero sin controller: la física lo mueve (proyectiles, cajas).
 * Límite documentado: `continuous` (swept AABB) NO está implementado en v1; con velocidades altas
 * hay tunneling, así que se limita con `max-speed` (velocidad × dt debe ser menor que el cuerpo).
 */
export class GameRigidBody extends MovingBody {
  static schema = { tag: 'game-rigid-body', category: 'physics', description: 'Cuerpo movido por la física.', attributes: { ...BODY_ATTRS } };
  bodyType = 'rigid';
}
defineComponent(GameRigidBody);
