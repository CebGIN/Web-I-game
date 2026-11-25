import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';
import { GameTrigger, TRIGGER_ATTRS } from '../../src/js/components/bodies.js';
import { signal, effect } from '../../src/js/components/reactivity.js';

// Reglas reactivas de la demo: la placa escribe un signal y el puente reacciona
// a él. El derrumbe temporizado lo lleva `update(dt)` del puente.

/** Estado compartido: ¿hay algo pisando la placa? */
export const platePressed = signal(false);

/** Placa de presión: escribe `platePressed` al pisarse/soltarse. */
export class GameReactivePlate extends GameTrigger {
  static schema = {
    tag: 'game-reactive-plate', category: 'game', description: 'Placa de presión que escribe un signal.',
    attributes: { ...TRIGGER_ATTRS },
  };

  onAttach() {
    this._onEnter = (e) => {
      if (e.detail.otherBody?.layerSet?.has('player')) platePressed(true);
    };
    this._onExit = (e) => {
      if (e.detail.otherBody?.layerSet?.has('player')) platePressed(false);
    };
    this.addEventListener('trigger-enter', this._onEnter);
    this.addEventListener('trigger-exit', this._onExit);
  }

  onDetach() {
    this.removeEventListener('trigger-enter', this._onEnter);
    this.removeEventListener('trigger-exit', this._onExit);
  }
}
defineComponent(GameReactivePlate);

/** Marca un objeto como tramo del puente reactivo (lo encuentra el manager). */
export class GameBridgeSegment extends GameComponent {
  static schema = {
    tag: 'game-bridge-segment', category: 'game', description: 'Tramo del puente reactivo.',
    attributes: {},
  };
}
defineComponent(GameBridgeSegment);

/**
 * Puente reactivo:
 * - al pisar la placa (`platePressed === true`) todos los tramos aparecen;
 * - al soltarla (`false`), tras `release-delay` se derrumba un tramo cada
 *   `crumb-interval`, siempre desde el lado de la placa y solo cuando el
 *   jugador ya pasó ese tramo (desaparece detrás tuyo).
 */
export class GameReactiveBridge extends GameComponent {
  static schema = {
    tag: 'game-reactive-bridge', category: 'game', description: 'Puente que aparece al pisar la placa y se derrumba detrás.',
    attributes: {
      'release-delay': { type: 'number', default: 0.9, min: 0 },
      'crumb-interval': { type: 'number', default: 0.18, min: 0 },
      buffer: { type: 'number', default: 8, min: 0 },
    },
  };

  constructor() {
    super();
    this._segments = [];
    this._alive = new Set();
    this._player = null;
    this._gathered = false;
    this._mode = 'off'; // off | on | waiting | crumbling
    this._wasOn = false;
    this._timer = 0;
    this._stop = null;
  }

  onInit() {
    this._gather();
    this._stop = effect(() => {
      const on = platePressed();
      if (on) {
        this._restoreAll();
        this._mode = 'on';
        this._timer = 0;
      } else if (this._wasOn) {
        this._mode = 'waiting';
        this._timer = this._a.releaseDelay;
      }
      this._wasOn = on;
    });
  }

  onDetach() {
    this._stop?.();
    this._stop = null;
  }

  update(dt) {
    if (!this._gathered) { this._gather(); return; }

    if (this._mode === 'waiting') {
      this._timer -= dt;
      if (this._timer <= 0) { this._mode = 'crumbling'; this._timer = 0; }
    } else if (this._mode === 'crumbling') {
      this._timer -= dt;
      if (this._timer <= 0) this._crumbStep();
    }
  }

  /** Junta los tramos por tag (todos ya están en el DOM al inicializar). */
  _gather() {
    const world = this.world;
    if (!world) return;
    this._segments = [...world.querySelectorAll('game-bridge-segment')]
      .map((c) => c.gameObject)
      .filter((go) => go?.isConnected)
      .sort((a, b) => a.x - b.x);
    this._player = world.resolve('#cat') ?? null;
    this._gathered = this._segments.length > 0;
    if (this._gathered) this._hideAll();
  }

  _crumbStep() {
    const next = this._segments.find((seg) => this._alive.has(seg));
    if (!next) { this._mode = 'off'; return; }

    const width = next.body ? next.body.aabb.w : 0;
    const playerX = this._player?.x ?? 0;
    if (playerX >= next.x + width + this._a.buffer) {
      this._set(next, false);
      this._timer = this._a.crumbInterval;
    } else {
      this._timer = 0.05; // el jugador aún no pasó este tramo: reintentar pronto
    }
  }

  _restoreAll() {
    for (const seg of this._segments) this._set(seg, true);
  }

  _hideAll() {
    for (const seg of this._segments) this._set(seg, false);
  }

  _set(seg, alive) {
    if (alive) this._alive.add(seg);
    else this._alive.delete(seg);
    seg.hidden = !alive;
    if (seg.body) seg.body.active = alive;
  }
}
defineComponent(GameReactiveBridge);

/** Reaparece el objeto en su spawn si cae fuera del mundo (para el hueco). */
export class GameRespawn extends GameComponent {
  static schema = {
    tag: 'game-respawn', category: 'game', description: 'Reaparece si cae fuera del mundo.',
    attributes: { margin: { type: 'number', default: 40, min: 0 } },
  };

  onInit() {
    this._x = this.gameObject?.x ?? 0;
    this._y = this.gameObject?.y ?? 0;
  }

  update() {
    const go = this.gameObject, world = this.world;
    if (!go || !world) return;
    if (go.y > world.worldHeight + this._a.margin) {
      go.x = this._x;
      go.y = this._y;
      if (go.body) { go.body.velocity.x = 0; go.body.velocity.y = 0; }
    }
  }
}
defineComponent(GameRespawn);
