import { defineComponent } from '../../engine/game-component.js';
import { MovingBody, BODY_ATTRS } from './body-element.js';

/** Sólido movido por su controller; la física integra `velocity`. */
export class GameCharacterBody extends MovingBody {
  static schema = { tag: 'game-character-body', category: 'physics', description: 'Cuerpo sólido movido por su controller.', attributes: { ...BODY_ATTRS } };
  bodyType = 'character';
}
defineComponent(GameCharacterBody);
