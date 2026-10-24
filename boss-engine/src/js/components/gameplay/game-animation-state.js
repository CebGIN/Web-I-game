import { GameComponent, defineComponent } from '../../engine/game-component.js';

/**
 * Elige la animación según velocidad y ataque: attack-{dir} > walk-{dir} > idle-{dir}.
 * No crea animaciones: las recibe del recurso del sprite.
 */
export class GameAnimationState extends GameComponent {
  static schema = {
    tag: 'game-animation-state', category: 'gameplay', description: 'Selecciona animaciones por estado.',
    attributes: {
      idle: { type: 'string', default: 'idle' },
      walk: { type: 'string', default: 'walk' },
      attack: { type: 'string', default: 'attack' },
      directions: { type: 'enum', values: ['2', '4'], default: '4' },
      threshold: { type: 'number', default: 5, min: 0 },
    },
  };

  constructor() {
    super();
    this._dir = 'down';
    this._left = false;
    this._warned = new Set();
    this._lock = false;
    this._onAttackStart = () => { this._lock = true; };
    this._onComplete = (e) => { if (e.detail?.name?.startsWith(this._a.attack)) this._lock = false; };
  }

  onAttach() {
    const e = this.gameObject;
    e?.addEventListener('attack-start', this._onAttackStart);
    e?.addEventListener('animation-complete', this._onComplete);
  }
  onDetach() {
    const e = this.gameObject;
    e?.removeEventListener('attack-start', this._onAttackStart);
    e?.removeEventListener('animation-complete', this._onComplete);
  }

  update() {
    const e = this.gameObject, sprite = e?.sprite;
    if (!sprite) return;
    const body = e.body, attack = e.getComponent('game-attack');
    const v = body?.velocity ?? { x: 0, y: 0 };
    const four = Number(this._a.directions) === 4;
    const moving = Math.hypot(v.x, v.y) > this._a.threshold;
    const attacking = !!attack?.attacking || this._lock;

    let dx = v.x, dy = v.y;
    if (attacking && attack) { dx = attack.facing.x; dy = attack.facing.y; }
    if (attacking || moving) {
      if (!four || Math.abs(dx) >= Math.abs(dy)) { this._dir = 'side'; if (dx) this._left = dx < 0; }
      else this._dir = dy > 0 ? 'down' : 'up';
    }
    sprite.flip = this._dir === 'side' && this._left;

    const prefix = attacking ? this._a.attack : moving ? this._a.walk : this._a.idle;
    const anims = sprite.animations;
    let name = `${prefix}-${this._dir}`;
    if (!anims[name]) {
      const fallback = `${prefix}-side`;
      if (!this._warned.has(name)) { this._warned.add(name); console.warn(`[animation-state] falta "${name}"; se usa "${fallback}"`); }
      name = fallback;
    }
    if (!anims[name]) { this._lock = false; return; }
    sprite.play(name);
  }
}
defineComponent(GameAnimationState);
