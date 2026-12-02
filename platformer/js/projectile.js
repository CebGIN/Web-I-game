import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';

// Fireball: proyectil que vuela en línea recta y explota al chocar con un sólido.
// Hoja 512×256, celdas 128×128: fila 0 = vuelo (loop), fila 1 = impacto (una vez).

const FIREBALL_ANIMATIONS = {
  fly: { row: 0, from: 0, to: 3, fps: 12, loop: true },
  impact: { row: 1, from: 0, to: 2, fps: 14, loop: false },
};

const fireballSrc = (color) =>
  new URL(`./assets/sprites/fireball_${color}.png`, document.baseURI).href;

/** Crea un fireball ya configurado y lo agrega al mundo. */
export function spawnFireball(world, { x = 0, y = 0, dir = 1, color = 'fire' } = {}) {
  if (!world) return null;

  const object = document.createElement('pyrus-object');
  object.setAttribute('x', String(x));
  object.setAttribute('y', String(y));

  const body = document.createElement('pyrus-rigid-body');
  body.setAttribute('width', '20');
  body.setAttribute('height', '20');
  body.setAttribute('layer', 'projectile');
  body.setAttribute('mask', 'world,enemy');
  body.setAttribute('gravity-scale', '0');
  body.setAttribute('max-speed', '900');

  const sprite = document.createElement('pyrus-animated-sprite');
  sprite.setAttribute('cell-width', '128');
  sprite.setAttribute('cell-height', '128');
  sprite.setAttribute('scale', '0.5');
  sprite.setAttribute('offset-x', '-22');
  sprite.setAttribute('offset-y', '-22');
  sprite.setAttribute('animation', 'fly');
  sprite.setAttribute('src', fireballSrc(color));
  sprite.animations = FIREBALL_ANIMATIONS;

  const projectile = document.createElement('game-projectile');
  projectile.setAttribute('direction', String(dir));
  projectile.setAttribute('speed', '420');
  projectile.setAttribute('life', '1.5');

  object.append(body, sprite, projectile);
  world.append(object);
  return object;
}

/** Vuela hacia la dirección y, al chocar con un sólido, reproduce el impacto y se destruye. */
export class GameProjectile extends GameComponent {
  static schema = {
    tag: 'game-projectile', category: 'game', description: 'Proyectil que vuela y explota al chocar.',
    attributes: {
      direction: { type: 'number', default: 1 },
      speed: { type: 'number', default: 420, min: 0 },
      life: { type: 'number', default: 1.5, min: 0 },
      'impact-time': { type: 'number', default: 0.3, min: 0 },
    },
  };

  constructor() {
    super();
    this._dir = 1;
    this._hit = false;
    this._life = 0;
    this._impactT = 0;
  }

  onAttach() {
    this._onHit = () => this._impact();
    this.gameObject?.addEventListener('collision-enter', this._onHit);
  }

  onDetach() {
    this.gameObject?.removeEventListener('collision-enter', this._onHit);
  }

  onInit() {
    this._dir = this._a.direction >= 0 ? 1 : -1;
    this._life = this._a.life;
    const body = this.gameObject?.body;
    if (body) { body.velocity.x = this._dir * this._a.speed; body.velocity.y = 0; }
    const sprite = this.gameObject?.sprite;
    if (sprite) sprite.flip = this._dir < 0;
  }

  update(dt) {
    const go = this.gameObject, world = this.world;
    if (!go || !world) return;

    if (this._hit) {
      this._impactT -= dt;
      if (this._impactT <= 0) world.destroy(go);
      return;
    }

    this._life -= dt;
    if (this._life <= 0
      || go.x < -120 || go.x > world.worldWidth + 120
      || go.y < -120 || go.y > world.worldHeight + 120) {
      world.destroy(go);
    }
  }

  _impact() {
    if (this._hit) return;
    this._hit = true;
    this._impactT = this._a.impactTime;

    const body = this.gameObject?.body;
    if (body) { body.velocity.x = 0; body.velocity.y = 0; body.active = false; }

    const sprite = this.gameObject?.sprite;
    if (sprite) sprite.play('impact', { restart: true });
  }
}
defineComponent(GameProjectile);
