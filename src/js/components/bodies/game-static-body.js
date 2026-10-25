import { defineComponent } from '../../engine/game-component.js';
import { BodyElement, BODY_ATTRS } from './body-element.js';

/** Sólido inmóvil: paredes y obstáculos. */
export class GameStaticBody extends BodyElement {
  static schema = { tag: 'game-static-body', category: 'physics', description: 'Sólido inmóvil.', attributes: { ...BODY_ATTRS } };
  bodyType = 'static';
}
defineComponent(GameStaticBody);
