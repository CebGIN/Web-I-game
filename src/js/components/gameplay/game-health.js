import { GameComponent, defineComponent } from '../../engine/game-component.js';

/** Vida, invulnerabilidad y muerte. `died` se emite una sola vez. */
export class GameHealth extends GameComponent {
  static schema = {
    tag: 'game-health', category: 'combat', description: 'Puntos de vida con invulnerabilidad.',
    attributes: {
      max: { type: 'number', default: 1, min: 1 },
      invulnerability: { type: 'number', default: 0, min: 0, description: 'ms tras recibir daño.' },
      'start-full': { type: 'boolean', default: true },
    },
  };

  isHealth = true;

  constructor() {
    super();
    this.hp = 0;
    this.dead = false;
    this._invul = 0;
    this._initialized = false;
  }

  onInit() { this._ensureInit(); }
  _ensureInit() { if (!this._initialized) { this._initialized = true; this.hp = this._a.startFull ? this._a.max : this.hp; } }
  onAttributeChanged(key) { if (key === 'max' && this._initialized && this.hp > this._a.max) this.hp = this._a.max; }

  get invulnerable() { return this._invul > 0; }

  damage(amount, source = null) {
    this._ensureInit();
    if (this.dead || this._invul > 0 || amount <= 0) return false;
    const before = this.hp;
    this.hp = Math.max(0, this.hp - amount);
    this._invul = this._a.invulnerability;
    this.emit('damaged', { amount, source });
    this.emit('health-change', { hp: this.hp, max: this._a.max, delta: this.hp - before });
    if (this.hp === 0) this._die();
    return true;
  }

  heal(amount) {
    this._ensureInit();
    if (this.dead || amount <= 0) return;
    const before = this.hp;
    this.hp = Math.min(this._a.max, this.hp + amount);
    if (this.hp !== before) this.emit('health-change', { hp: this.hp, max: this._a.max, delta: this.hp - before });
  }

  kill() {
    this._ensureInit();
    if (this.dead) return;
    const before = this.hp;
    this.hp = 0;
    this.emit('health-change', { hp: 0, max: this._a.max, delta: -before });
    this._die();
  }

  reset() {
    this._initialized = true;
    this.hp = this._a.max; this.dead = false; this._invul = 0;
    this.emit('health-change', { hp: this.hp, max: this._a.max, delta: 0 });
  }

  _die() {
    if (this.dead) return;
    this.dead = true;
    this.emit('died', { entity: this.gameObject });
  }

  update(dt) { if (this._invul > 0) this._invul = Math.max(0, this._invul - dt * 1000); }
}
defineComponent(GameHealth);
