import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';
import { spawnFireball } from './projectile.js';

// Reglas del gato (platformer). El motor solo aporta los mecanismos (cuerpos,
// input, gravedad y colisión); aquí viven el salto, el dash, el ataque, la
// habilidad (humo / planeo) y la selección de animación.

/**
 * Control de plataformas: corre, salta (coyote time + buffer), dash, ataque con
 * fireball y habilidad especial según el gato (humo o planeo).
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
      'attack-action': { type: 'string', default: 'attack' },
      'ability-action': { type: 'string', default: 'ability' },
      'attack-duration': { type: 'number', default: 0.42, min: 0 },
      'fireball-color': { type: 'string', default: 'fire' },
      ability: { type: 'string', default: '', description: 'dash | smoke | glide | (vacío)' },
      'smoke-time': { type: 'number', default: 2.5, min: 0 },
      'smoke-cooldown': { type: 'number', default: 1.2, min: 0 },
      'glide-cooldown': { type: 'number', default: 0.6, min: 0 },
      'glide-boost': { type: 'number', default: 210, min: 0 },
      'glide-fall': { type: 'number', default: 100, min: 0 },
      'glide-speed': { type: 'number', default: 150, min: 0 },
      'coyote-time': { type: 'number', default: 0.09, min: 0 },
      'jump-buffer': { type: 'number', default: 0.12, min: 0 },
    },
  };

  constructor() {
    super();
    this.facing = 1;
    this.dashing = false;
    this.attacking = false;
    this.smoking = false;
    this.smokePhase = 'off';
    this.gliding = false;
    this.invulnerable = false;
    this._coyote = 0;
    this._buffer = 0;
    this._dashT = 0;
    this._dashCd = 0;
    this._held = false;
    this._attackT = 0;
    this._fireCd = 0;
    this._smokeT = 0;
    this._smokeCd = 0;
    this._glideCd = 0;
    this._glideUpT = 0;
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
    if (this._fireCd > 0) this._fireCd -= dt;
    if (this._smokeCd > 0) this._smokeCd -= dt;
    if (this._glideCd > 0) this._glideCd -= dt;

    // --- ataque (independiente del movimiento) ---
    if (this._attackT > 0) { this._attackT -= dt; if (this._attackT <= 0) this.attacking = false; }
    if (!this.attacking && this._fireCd <= 0 && !this.smoking && !this.gliding && this._dashT <= 0 && input.pressed(a.attackAction)) {
      this.attacking = true;
      this._attackT = a.attackDuration;
      this._fireCd = a.attackDuration + 0.08;
      this._spawnFireball();
    }

    // --- habilidad ---
    if (input.pressed(a.abilityAction)) this._activateAbility();
    if (this.smoking) {
      this._smokeT -= dt;
      if (this._smokeT <= 0) {
        this.smoking = false;
        this.invulnerable = false;
        this.smokePhase = 'off';
        if (body) body.phasing = false;
      } else {
        const elapsed = a.smokeTime - this._smokeT;
        this.smokePhase = this._smokeT <= 0.24 ? 'out' : (elapsed < 0.16 ? 'in' : 'loop');
      }
    }

    // --- movimiento: glide > dash > normal ---
    if (this.gliding) {
      if (body.onFloor && this._glideUpT <= 0) {
        this.gliding = false;                               // planeo infinito hasta aterrizar
      } else {
        if (this._glideUpT > 0) this._glideUpT -= dt;       // fase de subida
        else body.velocity.y = Math.min(body.velocity.y, a.glideFall); // caída mucho más lenta
        body.velocity.x = this.facing * a.glideSpeed;        // diagonal
      }
    } else if (this._dashT > 0) {
      this._dashT -= dt;
      this.dashing = true;
      body.velocity.x = this.facing * a.dashSpeed;
      body.velocity.y = 0;
    } else {
      this.dashing = false;
      body.velocity.x = x * a.speed;

      const down = input.down(a.jumpAction);
      if (this._buffer > 0 && this._coyote > 0) {
        body.velocity.y = -a.jumpSpeed;
        this._buffer = 0;
        this._coyote = 0;
        this._held = true;
      } else if (!down && this._held && body.velocity.y < -a.jumpSpeed * 0.4) {
        body.velocity.y = -a.jumpSpeed * 0.4; // salto variable
      }
      if (!down) this._held = false;
    }

    if (e.sprite) e.sprite.flip = this.facing < 0;
  }

  _activateAbility() {
    const a = this._a, body = this.gameObject?.body;
    if (a.ability === 'dash') {
      if (this._dashT > 0 || this._dashCd > 0 || this.smoking || this.gliding || this.attacking) return;
      this._dashT = a.dashTime;
      this._dashCd = a.dashCooldown;
      this.dashing = true;
      if (body) { body.velocity.y = 0; body.velocity.x = this.facing * a.dashSpeed; }
    } else if (a.ability === 'smoke') {
      if (this.smoking || this._smokeCd > 0) return;
      this.smoking = true;
      this.invulnerable = true;
      this.smokePhase = 'in';
      this._smokeT = a.smokeTime;
      this._smokeCd = a.smokeTime + a.smokeCooldown;
      if (body) body.phasing = true; // atraviesa sólidos menos el suelo
    } else if (a.ability === 'glide') {
      if (this.gliding || this._glideCd > 0) return;
      this.gliding = true;
      this._dashT = 0;          // el planeo cancela cualquier dash en curso
      this.dashing = false;
      this._glideUpT = 0.12;
      this._glideCd = a.glideCooldown;
      if (body) { body.velocity.y = -a.glideBoost; body.velocity.x = this.facing * a.glideSpeed; }
    }
  }

  _spawnFireball() {
    const e = this.gameObject, world = this.world;
    if (!e || !world) return;
    const body = e.body;
    const half = body ? body.aabb.w : 30;
    const x = this.facing > 0 ? e.x + half + 2 : e.x - 22;
    spawnFireball(world, { x, y: e.y - 16, dir: this.facing, color: this._a.fireballColor });
  }

  /** Reinicia los estados de acción (al reaparecer). */
  resetState() {
    this.dashing = false;
    this.attacking = false;
    this.smoking = false;
    this.smokePhase = 'off';
    this.gliding = false;
    this.invulnerable = false;
    if (this.gameObject?.body) this.gameObject.body.phasing = false;
    this._dashT = 0;
    this._dashCd = 0;
    this._attackT = 0;
    this._fireCd = 0;
    this._smokeT = 0;
    this._smokeCd = 0;
    this._glideUpT = 0;
    this._glideCd = 0;
    this._buffer = 0;
    this._coyote = 0;
  }
}
defineComponent(GameCatController);

/**
 * Elige la animación según el estado:
 * humo > planeo > ataque > dash > jump/fall > land > walk > idle.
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

    if (onFloor && !this._onFloor) this._landT = this._a.landTime;
    else if (!onFloor) this._landT = 0;
    this._onFloor = onFloor;
    if (this._landT > 0) this._landT = Math.max(0, this._landT - dt);

    let name;
    if (ctrl?.smoking) {
      name = ctrl.smokePhase === 'in' ? 'smoke-in' : ctrl.smokePhase === 'out' ? 'smoke-out' : 'smoke-loop';
    }
    else if (ctrl?.gliding) name = 'glide-side';
    else if (ctrl?.attacking) name = 'attack-side';
    else if (ctrl?.dashing) name = 'dash-side';
    else if (!onFloor) name = vy < 0 ? 'jump-side' : 'fall-side';
    else if (this._landT > 0) name = 'land-side';
    else if (moving) name = 'walk-side';
    else name = 'idle-side';

    if (!sprite.animations[name]) name = 'idle-side';
    sprite.play(name);
  }
}
defineComponent(GameCatAnimation);

const colorChannels = (value) => {
  const hex = String(value || '').trim().replace(/^#/, '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return [74, 64, 102];
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};
const mixColor = (value, target, amount) => {
  const from = colorChannels(value);
  const to = colorChannels(target);
  const mix = (a, b) => Math.round(a + (b - a) * amount);
  return `rgb(${mix(from[0], to[0])}, ${mix(from[1], to[1])}, ${mix(from[2], to[2])})`;
};
const lighten = (value, amount) => mixColor(value, '#ffffff', amount);
const darken = (value, amount) => mixColor(value, '#041016', amount);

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
    const width = Math.max(1, Number(this._a.width) || 1);
    const height = Math.max(1, Number(this._a.height) || 1);
    const base = this._a.color || '#4a4066';
    // Borde pixelado + labio superior claro + base oscura: la plataforma conserva
    // su color, pero se recorta contra cualquier fondo y se lee dónde pisar.
    const lip = Math.max(2, Math.min(5, Math.round(height * 0.16)));
    const foot = Math.max(2, Math.min(6, Math.round(height * 0.2)));
    s.display = 'block';
    s.width = `${width}px`;
    s.height = `${height}px`;
    s.background = [
      'linear-gradient(180deg,',
      `${lighten(base, 0.72)} 0 2px,`,
      `${lighten(base, 0.46)} 2px ${lip + 2}px,`,
      `${lighten(base, 0.18)} ${lip + 2}px ${lip + 3}px,`,
      `${base} ${lip + 3}px calc(100% - ${foot}px),`,
      `${darken(base, 0.38)} calc(100% - ${foot}px) 100%)`,
    ].join(' ');
    s.borderRadius = '0';
    s.boxShadow = [
      `inset 2px 0 0 ${lighten(base, 0.2)}`,
      `inset -2px 0 0 ${darken(base, 0.3)}`,
      `0 0 0 2px ${darken(base, 0.78)}`,
      '0 5px 0 rgba(2, 9, 15, 0.42)',
    ].join(', ');
  }
}
defineComponent(GamePlatformVisual);
