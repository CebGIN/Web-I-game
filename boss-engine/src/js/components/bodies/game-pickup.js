import { defineComponent } from '../../engine/game-component.js';
import { GameTrigger, TRIGGER_ATTRS } from './game-trigger.js';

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
