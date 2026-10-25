import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';

const PHASE_SPEED = [1, 1, 1.2, 1.4];     // índice = fase (1..3)
const PHASE_COOLDOWN = [1, 1, 0.8, 0.6];
const PHASE_ATTACKS = [null, ['charge', 'shoot'], ['charge', 'shoot', 'slam'], ['slam', 'shoot', 'charge']];

/**
 * IA del jefe: idle → telegraph → (charge | shoot | slam) → recover → idle.
 * Tres fases por umbrales de vida; cada fase es más rápida y agrega ataques.
 * Lee `game-health`, mueve vía `body.velocity` y crea proyectiles con `world.instantiate`.
 */
export class GameBossAI extends GameComponent {
  static schema = {
    tag: 'game-boss-ai', category: 'game', description: 'Comportamiento del jefe en tres fases.',
    attributes: {
      speed: { type: 'number', default: 90, min: 0 },
      'charge-speed': { type: 'number', default: 380, min: 0 },
      'attack-cooldown': { type: 'number', default: 1800, min: 0 },
      telegraph: { type: 'number', default: 600, min: 0 },
      'phase-2': { type: 'number', default: 0.66, min: 0, max: 1 },
      'phase-3': { type: 'number', default: 0.33, min: 0, max: 1 },
      'projectile-prefab': { type: 'string', url: true, default: './objects/projectile.json' },
      'projectile-count': { type: 'number', default: 5, min: 1 },
      target: { type: 'string', default: '#player' },
    },
  };

  state = 'idle';
  phase = 1;

  constructor() {
    super();
    this._t = 0;            // ms en el estado actual
    this._next = null;      // ataque pendiente durante telegraph
    this._last = null;
    this._dir = { x: 0, y: 0 };
    this._fired = 0;        // volleys disparados en el estado shoot
    this._slammed = false;
    this._target = null;
    this._onHealth = (e) => this._updatePhase(e.detail);
    this._onDied = () => this._die();
  }

  onAttach() {
    const e = this.gameObject;
    e?.addEventListener('health-change', this._onHealth);
    e?.addEventListener('died', this._onDied);
  }

  async onInit() {
    await this.gameObject?.sprite?.whenSettled?.();
    this._enter('idle');
  }
  onDetach() {
    const e = this.gameObject;
    e?.removeEventListener('health-change', this._onHealth);
    e?.removeEventListener('died', this._onDied);
  }

  _player() {
    if (!this._target?.isConnected) this._target = this.world?.resolve(this._a.target) ?? null;
    return this._target;
  }

  _enter(state) {
    this.state = state;
    this._t = 0;
    const sprite = this.gameObject?.sprite;
    if (sprite?.animations[state]) sprite.play(state, { restart: true });
    if (state === 'shoot') this._fired = 0;
    if (state === 'slam') this._slammed = false;
  }

  _updatePhase({ hp, max }) {
    const r = hp / max;
    const phase = r <= this._a.phase3 ? 3 : r <= this._a.phase2 ? 2 : 1;
    if (phase !== this.phase) {
      this.phase = phase;
      this.emit('boss-phase', { phase, hp, max });
    }
  }

  _die() {
    this.state = 'dead';
    const e = this.gameObject, body = e.body;
    if (body) { body.velocity.x = 0; body.velocity.y = 0; }
    e.getComponent('game-attack')?.cancel();
    e.sprite?.stop();
    e.style.opacity = '0.55';
    e.style.filter = 'grayscale(1)';
    this.emit('boss-defeated', { entity: e });
  }

  // ---- movimiento (paso fijo) ----
  fixedUpdate(dt) {
    if (this.state === 'dead') return;
    const e = this.gameObject, body = e.body;
    if (!body) return;
    const player = this._player();
    const ms = dt * 1000;
    this._t += ms;
    const v = body.velocity;
    v.x = 0; v.y = 0;

    const pb = player?.body?.aabb;
    const bb = body.aabb;
    const toX = pb ? pb.x + pb.w / 2 - (bb.x + bb.w / 2) : 0;
    const toY = pb ? pb.y + pb.h / 2 - (bb.y + bb.h / 2) : 0;
    const dist = Math.hypot(toX, toY) || 1;
    if (e.sprite && toX) e.sprite.flip = toX < 0;

    switch (this.state) {
      case 'idle': {
        if (dist > 140) { const s = this._a.speed * PHASE_SPEED[this.phase]; v.x = (toX / dist) * s; v.y = (toY / dist) * s; }
        if (this._t >= this._a.attackCooldown * PHASE_COOLDOWN[this.phase]) this._chooseAttack(toX / dist, toY / dist);
        break;
      }
      case 'telegraph':
        if (this._t >= this._a.telegraph * (this.phase === 3 ? 0.7 : 1)) this._begin(this._next);
        break;
      case 'charge': {
        const s = this._a.chargeSpeed * PHASE_SPEED[this.phase];
        v.x = this._dir.x * s; v.y = this._dir.y * s;
        if (this._t >= 700 || ((body.blocked.x || body.blocked.y) && this._t > 120)) this._enter('recover');
        break;
      }
      case 'shoot': {
        const volleys = this.phase === 3 ? 2 : 1;
        if (this._fired < volleys && this._t >= this._fired * 350) { this._volley(this._fired); this._fired++; }
        if (this._t >= 550 + (volleys - 1) * 350) this._enter('recover');
        break;
      }
      case 'slam': {
        if (!this._slammed && this._t >= 350) { this._slammed = true; e.getComponent('game-attack')?.attack(null, { duration: 180 }); }
        if (this._t >= 800) this._enter('recover');
        break;
      }
      case 'recover':
        if (this._t >= 600) this._enter('idle');
        break;
    }
  }

  _chooseAttack(dx, dy) {
    const options = PHASE_ATTACKS[this.phase].filter((a) => a !== this._last);
    this._next = options[Math.floor(Math.random() * options.length)];
    this._last = this._next;
    this._dir.x = dx; this._dir.y = dy;
    this._enter('telegraph');
  }

  _begin(attack) {
    if (attack === 'charge') {
      const player = this._player(), body = this.gameObject.body;
      if (player?.body) {                       // apunta justo al terminar la telegrafía
        const pb = player.body.aabb, bb = body.aabb;
        const dx = pb.x + pb.w / 2 - (bb.x + bb.w / 2), dy = pb.y + pb.h / 2 - (bb.y + bb.h / 2), d = Math.hypot(dx, dy) || 1;
        this._dir.x = dx / d; this._dir.y = dy / d;
      }
      this.gameObject.getComponent('game-attack')?.attack(null, { duration: 700 });
    }
    this._enter(attack);
  }

  _volley(index) {
    const e = this.gameObject, bb = e.body.aabb, player = this._player();
    const cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2;
    const base = this._a.projectileCount + (this.phase - 1) * 2;
    let angles = [];
    if (this.phase === 3 && index === 1) {      // segunda tanda de la fase 3: anillo completo
      const n = base + 4;
      for (let i = 0; i < n; i++) angles.push((i / n) * Math.PI * 2);
    } else {
      const pb = player?.body?.aabb;
      const aim = pb ? Math.atan2(pb.y + pb.h / 2 - cy, pb.x + pb.w / 2 - cx) : 0;
      const spread = 0.3;
      for (let i = 0; i < base; i++) angles.push(aim + (i - (base - 1) / 2) * spread);
    }
    const speed = 240 + this.phase * 30;
    for (const a of angles) {
      if (!GameProjectile.canSpawn) break;
      GameProjectile.pending++;
      this.world.instantiate(this._a.projectilePrefab, { x: cx - 6, y: cy - 6 })
        .then(([p]) => { const rb = p?.body; if (rb) { rb.velocity.x = Math.cos(a) * speed; rb.velocity.y = Math.sin(a) * speed; } })
        .catch((err) => console.error('[boss] no se pudo crear el proyectil:', err))
        .finally(() => { GameProjectile.pending--; });
    }
  }
}
defineComponent(GameBossAI);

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
