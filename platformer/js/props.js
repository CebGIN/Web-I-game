import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';

// Props con movimiento decorativo. Por ahora la leche: sube y baja despacio
// sobre su eje Y para que no quede como un objeto estático.

export class GameFloat extends GameComponent {
  static schema = {
    tag: 'game-float', category: 'game', description: 'Flota (sube y baja) alrededor de su posición inicial.',
    attributes: {
      amplitude: { type: 'number', default: 4, min: 0 },
      speed: { type: 'number', default: 1.7, min: 0 },
      phase: { type: 'number', default: 0 },
    },
  };

  onInit() {
    this._t = 0;
    this._baseY = this.gameObject?.y ?? 0;
  }

  fixedUpdate(dt) {
    const go = this.gameObject;
    if (!go) return;
    this._t += dt;
    go.y = this._baseY + Math.sin(this._t * this._a.speed + this._a.phase) * this._a.amplitude;
  }
}
defineComponent(GameFloat);
