import { defineComponent } from '../../engine/game-component.js';
import { BodyElement, BODY_ATTRS } from './body-element.js';

export const TRIGGER_ATTRS = { ...BODY_ATTRS, name: { type: 'string', description: 'Para getComponent(name).' } };

/** Sensor: no resuelve ni mueve. Emite trigger-enter / trigger-exit (lo hace el CollisionSystem). */
export class GameTrigger extends BodyElement {
  static schema = { tag: 'game-trigger', category: 'physics', description: 'Sensor de solapamiento.', attributes: { ...TRIGGER_ATTRS } };
  bodyType = 'trigger';
  /** Cuerpos con los que está en contacto ahora (lo mantiene el CollisionSystem). */
  contacts = new Set();
}
defineComponent(GameTrigger);
