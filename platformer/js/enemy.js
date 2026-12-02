import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';

// Enemigo simple de plataformas: patrulla en linea recta dentro de una zona
// (min-x..max-x) mirando hacia donde camina. Muere con un fireball y reproduce
// su animacion de derrota (frame blanco -> caida -> nube) antes de desaparecer.
// Si toca al gato, emite `hazard` para que GameRespawn lo devuelva al checkpoint.

// Incluye el contacto exacto: el fireball se frena justo en el borde del
// enemigo, asi que sus AABB quedan tocandose sin solaparse por dentro.
const overlaps = (a, b) =>
  a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;

export class GameEnemy extends GameComponent {
  static schema = {
    tag: 'game-enemy', category: 'game', description: 'Enemigo que patrulla una zona y muere con fireball.',
    attributes: {
      speed: { type: 'number', default: 38, min: 0 },
      'min-x': { type: 'number', default: 0 },
      'max-x': { type: 'number', default: 0 },
      direction: { type: 'number', default: 1, description: '1 = derecha, -1 = izquierda.' },
    },
  };

  constructor() {
    super();
    this._dir = 1;
    this.dying = false;
  }

  onAttach() {
    // El fireball (layer "projectile") choca con el cuerpo del enemigo y el
    // CollisionSystem emite collision-enter en ambos cuerpos.
    this._onCollision = (e) => {
      if (e.detail?.otherBody?.layerSet?.has('projectile')) this.die();
    };
    this.gameObject?.addEventListener('collision-enter', this._onCollision);
  }

  onDetach() {
    this.gameObject?.removeEventListener('collision-enter', this._onCollision);
  }

  onInit() {
    this._dir = this._a.direction >= 0 ? 1 : -1;
    // Si la zona es invalida, el enemigo se queda quieto en su posicion.
    if (this._a.maxX <= this._a.minX) {
      this._a.minX = this._a.maxX = this.gameObject?.x ?? 0;
    }
    const sprite = this.gameObject?.sprite;
    if (sprite?.animations?.walk) sprite.play('walk');
    this._face();
  }

  fixedUpdate(dt) {
    const go = this.gameObject;
    if (!go || this.dying) return;

    go.x += this._dir * this._a.speed * dt;
    if (go.x <= this._a.minX) { go.x = this._a.minX; this._dir = 1; }
    else if (go.x >= this._a.maxX) { go.x = this._a.maxX; this._dir = -1; }
    this._face();

    if (!this.dying) this._checkPlayer();
  }

  _face() {
    const sprite = this.gameObject?.sprite;
    // El arte mira hacia la izquierda; se espeja al caminar a la derecha.
    if (sprite) sprite.flip = this._dir > 0;
  }

  _checkPlayer() {
    const go = this.gameObject, body = go?.body;
    if (!body || !this.world) return;
    for (const e of this.world.activeEntities) {
      const other = e.body;
      if (!other?.active || !other.layerSet.has('player')) continue;
      if (e.getComponent('game-cat-controller')?.invulnerable) continue;
      if (overlaps(body.aabb, other.aabb)) this.emit('hazard', { player: e });
    }
  }

  die() {
    if (this.dying) return;
    this.dying = true;
    const go = this.gameObject;
    if (go?.body) go.body.active = false;

    const sprite = go?.sprite;
    if (sprite?.animations?.die) {
      go.addEventListener('animation-complete', () => this.world?.destroy(go), { once: true });
      sprite.play('die', { restart: true });
    } else {
      this.world?.destroy(go);
    }
  }
}
defineComponent(GameEnemy);
