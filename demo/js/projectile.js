import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';

/** Proyectil del jefe: vida (ttl), destrucción al impactar o salir del mundo. Capa de juego, no del engine. */
export class GameProjectile extends GameComponent {
  static schema = {
    tag: 'game-projectile', category: 'game', description: 'Proyectil con tiempo de vida.',
    attributes: { ttl: { type: 'number', default: 4000, min: 1, description: 'ms de vida.' } },
  };
  static MAX = 30;       // límite de diseño de proyectiles activos
  static count = 0;      // proyectiles vivos
  static pending = 0;    // spawns en curso (instantiate es asíncrono)

  constructor() { super(); this._age = 0; this._armed = false; this._counted = false; this._hit = () => this.world?.destroy(this.gameObject); }

  static get canSpawn() { return GameProjectile.count + GameProjectile.pending < GameProjectile.MAX; }

  onAttach() {
    this.gameObject?.addEventListener('trigger-enter', this._hit);
    this.gameObject?.addEventListener('collision-enter', this._hit);
  }
  onInit() {
    if (!this._counted) { this._counted = true; GameProjectile.count++; }
  }
  onDetach() {
    if (this._counted) { this._counted = false; GameProjectile.count = Math.max(0, GameProjectile.count - 1); }
    this.gameObject?.removeEventListener('trigger-enter', this._hit);
    this.gameObject?.removeEventListener('collision-enter', this._hit);
  }

  fixedUpdate(dt) {
    const e = this.gameObject, w = this.world;
    if (!this._armed) {                       // el hitbox queda activo mientras viva el proyectil
      this._armed = true;
      const v = e.body?.velocity;
      e.getComponent('game-attack')?.attack(v && (v.x || v.y) ? { x: v.x, y: v.y } : null);
    }
    this._age += dt * 1000;
    const out = e.x < -80 || e.y < -80 || e.x > w.worldWidth + 80 || e.y > w.worldHeight + 80;
    if (this._age >= this._a.ttl || out) w.destroy(e);
  }
}
defineComponent(GameProjectile);
