import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';

/** Relleno visual de paredes y pilares (el cuerpo de colisión es un game-static-body aparte). */
export class GameWallVisual extends GameComponent {
  static schema = {
    tag: 'game-wall-visual', category: 'game', description: 'Rectángulo decorativo para paredes.',
    attributes: {
      width: { type: 'number', default: 32, min: 1 },
      height: { type: 'number', default: 32, min: 1 },
      color: { type: 'color', default: '#2a2538' },
    },
  };
  onAttach() { this._paint(); }
  onAttributeChanged() { if (this._attached) this._paint(); }
  _paint() {
    const s = this.style;
    s.display = 'block'; s.width = `${this._a.width}px`; s.height = `${this._a.height}px`;
    s.background = this._a.color;
    s.boxShadow = 'inset 0 3px 0 rgba(255,255,255,.07), inset 0 -4px 0 rgba(0,0,0,.35)';
  }
}
defineComponent(GameWallVisual);
