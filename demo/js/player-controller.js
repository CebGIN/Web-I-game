import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';

/** Lee el input y escribe `body.velocity`; nunca mueve la posición directamente. */
export class GamePlayerController extends GameComponent {
  static schema = {
    tag: 'game-player-controller', category: 'game', description: 'Control del jugador (movimiento y ataque).',
    attributes: {
      speed: { type: 'number', default: 220, min: 0 },
      diagonal: { type: 'boolean', default: true },
      'attack-action': { type: 'string', default: 'attack' },
    },
  };

  facing = 'down';

  onAttach() {
    this._onDied = () => this.emit('player-died', { entity: this.gameObject });
    this.gameObject?.addEventListener('died', this._onDied);
  }
  onDetach() { this.gameObject?.removeEventListener('died', this._onDied); }

  fixedUpdate() {
    const e = this.gameObject, body = e?.body, input = this.world?.input;
    if (!body || !input) return;
    if (e.health?.dead) { body.velocity.x = 0; body.velocity.y = 0; return; }

    let { x, y } = input.vector('left', 'right', 'up', 'down', this._a.diagonal);
    if (!this._a.diagonal && x !== 0 && y !== 0) y = 0;      // sin diagonales: prioridad horizontal
    body.velocity.x = x * this._a.speed;
    body.velocity.y = y * this._a.speed;

    if (x !== 0 || y !== 0) {
      if (Math.abs(x) >= Math.abs(y)) this.facing = x < 0 ? 'left' : 'right';
      else this.facing = y < 0 ? 'up' : 'down';
    }
    if (input.pressed(this._a.attackAction)) e.getComponent('game-attack')?.attack(this.facing);
  }
}
defineComponent(GamePlayerController);
