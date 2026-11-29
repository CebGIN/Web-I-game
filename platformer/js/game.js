import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';
import { spawnFireball } from './projectile.js';

// Reglas del gato (platformer). El motor solo aporta los mecanismos (cuerpos,
// input, gravedad y colisión); aquí viven el salto, el dash y la selección de
// animación a partir del sprite sheet del gato.

/**
 * Control de plataformas: corre, salta (con coyote time y buffer) y hace dash.
 * Escribe `body.velocity`; nunca mueve la posición directamente.
 */
export class GameCatController extends GameComponent {
  static schema = {
    tag: 'game-cat-controller', category: 'game', description: 'Control de plataformas del gato.',
    attributes: {
      speed: { type: 'number', default: 200, min: 0 },
      'jump-speed': { type: 'number', default: 520, min: 0 },
      'dash-speed': { type: 'number', default: 460, min: 0 },
      'dash-time': { type: 'number', default: 0.16, min: 0 },
      'dash-cooldown': { type: 'number', default: 0.45, min: 0 },
      'jump-action': { type: 'string', default: 'jump' },
      'dash-action': { type: 'string', default: 'dash' },
      'attack-action': { type: 'string', default: 'attack' },
      'attack-duration': { type: 'number', default: 0.42, min: 0 },
      'fireball-color': { type: 'string', default: 'fire' },
      'coyote-time': { type: 'number', default: 0.09, min: 0 },
      'jump-buffer': { type: 'number', default: 0.12, min: 0 },
    },
  };

  constructor() {
    super();
    this.facing = 1;   // 1 = derecha, -1 = izquierda
    this.dashing = false;
    this._coyote = 0;
    this._buffer = 0;
    this._dashT = 0;
    this._dashCd = 0;
    this._held = false;
    this.attacking = false;
    this._attackT = 0;
    this._fireCd = 0;
  }

  fixedUpdate(dt) {
    const e = this.gameObject, body = e?.body, input = this.world?.input;
    if (!body || !input) return;
    const a = this._a;

    this._coyote = body.onFloor ? a.coyoteTime : Math.max(0, this._coyote - dt);
    if (input.pressed(a.jumpAction)) this._buffer = a.jumpBuffer;
    else this._buffer = Math.max(0, this._buffer - dt);

    const x = input.axis('left', 'right');
    if (x !== 0) this.facing = x < 0 ? -1 : 1;
    if (this._dashCd > 0) this._dashCd -= dt;

    if (this._dashT > 0) {
      this._dashT -= dt;
      this.dashing = true;
      body.velocity.x = this.facing * a.dashSpeed;
      body.velocity.y = 0;
    } else {
      this.dashing = false;
      body.velocity.x = x * a.speed;

      if (input.pressed(a.dashAction) && this._dashCd <= 0) {
        this._dashT = a.dashTime;
        this._dashCd = a.dashCooldown;
        this.dashing = true;
        body.velocity.y = 0;
      }

      const down = input.down(a.jumpAction);
      if (this._buffer > 0 && this._coyote > 0) {
        body.velocity.y = -a.jumpSpeed;
        this._buffer = 0;
        this._coyote = 0;
        this._held = true;
      } else if (!down && this._held && body.velocity.y < -a.jumpSpeed * 0.4) {
        body.velocity.y = -a.jumpSpeed * 0.4; // salto variable: corta el impulso al soltar
      }
      if (!down) this._held = false;
    }

    if (this._attackT > 0) { this._attackT -= dt; if (this._attackT <= 0) this.attacking = false; }
    if (this._fireCd > 0) this._fireCd -= dt;
    if (!this.attacking && this._fireCd <= 0 && input.pressed(a.attackAction)) {
      this.attacking = true;
      this._attackT = a.attackDuration;
      this._fireCd = a.attackDuration + 0.08;
      this._spawnFireball();
    }

    if (e.sprite) e.sprite.flip = this.facing < 0;
  }

  _spawnFireball() {
    const e = this.gameObject, world = this.world;
    if (!e || !world) return;
    const body = e.body;
    const half = body ? body.aabb.w : 30;
    const x = this.facing > 0 ? e.x + half + 2 : e.x - 22;
    spawnFireball(world, { x, y: e.y + 10, dir: this.facing, color: this._a.fireballColor });
  }
}
defineComponent(GameCatController);

/**
 * Elige la animación según el estado: dash > jump/fall > land > walk > idle.
 * No crea animaciones: las recibe del recurso (components/cat.json).
 */
export class GameCatAnimation extends GameComponent {
  static schema = {
    tag: 'game-cat-animation', category: 'game', description: 'Selecciona la animación del gato.',
    attributes: {
      'land-time': { type: 'number', default: 0.18, min: 0 },
      'move-threshold': { type: 'number', default: 6, min: 0 },
    },
  };

  constructor() {
    super();
    this._onFloor = false;
    this._landT = 0;
  }

  update(dt) {
    const e = this.gameObject, sprite = e?.sprite, body = e?.body;
    if (!sprite) return;
    const ctrl = e.getComponent('game-cat-controller');
    const onFloor = !!body?.onFloor;
    const vy = body?.velocity.y ?? 0;
    const moving = Math.abs(body?.velocity.x ?? 0) > this._a.moveThreshold;

    if (onFloor && !this._onFloor && this._landT <= 0) this._landT = this._a.landTime;
    if (!onFloor) this._landT = 0;
    this._onFloor = onFloor;

    let name;
    if (ctrl?.attacking) name = 'attack-side';
    else if (ctrl?.dashing) name = 'dash-side';
    else if (!onFloor) name = vy < 0 ? 'jump-side' : 'fall-side';
    else if (this._landT > 0) { this._landT -= dt; name = 'land-side'; }
    else if (moving) name = 'walk-side';
    else name = 'idle-side';

    sprite.play(name);
  }
}
defineComponent(GameCatAnimation);

/** Relleno visual de las plataformas (la colisión es un pyrus-static-body aparte). */
export class GamePlatformVisual extends GameComponent {
  static schema = {
    tag: 'game-platform-visual', category: 'game', description: 'Rectángulo decorativo para plataformas.',
    attributes: {
      width: { type: 'number', default: 128, min: 1 },
      height: { type: 'number', default: 24, min: 1 },
      color: { type: 'color', default: '#4a4066' },
    },
  };
  onAttach() { this._paint(); }
  onAttributeChanged() { if (this._attached) this._paint(); }
  _paint() {
    const s = this.style;
    s.display = 'block';
    s.width = `${this._a.width}px`;
    s.height = `${this._a.height}px`;
    s.background = this._a.color;
    s.borderRadius = '4px';
    s.boxShadow = 'inset 0 3px 0 rgba(255,255,255,.12), inset 0 -4px 0 rgba(0,0,0,.35)';
  }
}
defineComponent(GamePlatformVisual);
