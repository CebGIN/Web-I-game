import { GameComponent, defineComponent } from '../../src/js/engine/game-component.js';
import { GameTrigger, TRIGGER_ATTRS } from '../../src/js/components/bodies.js';
import { signal, computed, effect } from '../../src/js/components/reactivity.js';

// Reglas reactivas de la demo: las placas escriben un contador y el puente
// reacciona a "hay alguna placa pisada". El derrumbe temporizado lo lleva
// `update(dt)` del puente.

// Cantidad de placas pisadas a la vez (puede haber una por lado).
const platesActive = signal(0);
/** X central de la última placa pisada: de qué lado arranca el derrumbe. */
let lastEntryX = 0;
/** Derivado reactivo: ¿hay al menos una placa pisada? */
export const platePressed = computed(() => platesActive() > 0);

function addPlate(delta) {
  const next = Math.max(0, platesActive.peek() + delta);
  if (next !== platesActive.peek()) platesActive(next);
}

/** Placa de presión: suma/resta al contador y se ilumina mientras la pisás. */
export class GameReactivePlate extends GameTrigger {
  static schema = {
    tag: 'game-reactive-plate', category: 'game', description: 'Placa de presión que escribe un signal.',
    attributes: { ...TRIGGER_ATTRS },
  };

  constructor() {
    super();
    this._onPlate = false;
    this._pressedSignal = signal(false);
  }

  onAttach() {
    this._onEnter = (e) => {
      if (this._onPlate || !e.detail.otherBody?.layerSet?.has('player')) return;
      this._onPlate = true;
      this._pressedSignal(true);
      lastEntryX = (this.gameObject?.x ?? 0) + this._a.width / 2;
      addPlate(1);
    };
    this._onExit = (e) => {
      if (!this._onPlate || !e.detail.otherBody?.layerSet?.has('player')) return;
      this._onPlate = false;
      this._pressedSignal(false);
      addPlate(-1);
    };
    this.addEventListener('trigger-enter', this._onEnter);
    this.addEventListener('trigger-exit', this._onExit);

    // Cada placa reacciona a su propio estado y se ilumina mientras la pisás.
    this._stopVisual = effect(() => {
      const visual = this.gameObject?.getComponent('game-platform-visual');
      if (visual) visual.style.filter = this._pressedSignal() ? 'brightness(1.45)' : '';
    });
  }

  onDetach() {
    this.removeEventListener('trigger-enter', this._onEnter);
    this.removeEventListener('trigger-exit', this._onExit);
    if (this._onPlate) { this._onPlate = false; addPlate(-1); }
    this._stopVisual?.();
    this._stopVisual = null;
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

/** Marca un objeto decorativo que se muestra solo cuando el tablero está puesto. */
export class GameBridgeDecoration extends GameComponent {
  static schema = {
    tag: 'game-bridge-decoration', category: 'game', description: 'Decorado que aparece con el tablero del puente.',
    attributes: {},
  };
}
defineComponent(GameBridgeDecoration);

/**
 * Puente reactivo:
 * - mientras haya alguna placa pisada, todos los tramos están presentes;
 * - al soltarlas, tras `release-delay`, se derrumba un tramo cada `crumb-interval`
 *   **desde el lado de la placa** hacia el otro, por timer (sin mirar al jugador),
 *   así desaparece siempre detrás de quien cruza.
 *
 * Cada tramo que cae se desvanece y baja durante `fade-time` (caída de
 * `fall-distance` px) antes de desaparecer.
 */
export class GameReactiveBridge extends GameComponent {
  static schema = {
    tag: 'game-reactive-bridge', category: 'game', description: 'Puente que aparece al pisar una placa y se derrumba.',
    attributes: {
      'release-delay': { type: 'number', default: 0.9, min: 0 },
      'crumb-interval': { type: 'number', default: 0.18, min: 0 },
      'fade-time': { type: 'number', default: 0.45, min: 0.01 },
      'fall-distance': { type: 'number', default: 42, min: 0 },
    },
  };

  constructor() {
    super();
    this._segments = [];
    this._alive = new Set();
    this._crumbles = []; // tramos animándose: { seg, t }
    this._order = [];     // orden del próximo derrumbe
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

  onAttach() {
    // Los decorados viven en fragmentos y pueden terminar de inicializarse
    // después que el controlador: ocultalos apenas estén listos.
    this._onReady = (e) => {
      const go = e.target;
      if (!go || go === this.gameObject || !go.getComponent?.('game-bridge-decoration')) return;
      if (this._mode !== 'on') go.hidden = true;
    };
    this.world?.addEventListener('object-ready', this._onReady);
    // Segundo aviso por si el objeto ya estaba listo antes de este listener.
    this._decoTimer = setTimeout(() => {
      if (this._mode !== 'on') this._hideDecorations();
    }, 0);
  }

  onDetach() {
    this._stop?.();
    this._stop = null;
    clearTimeout(this._decoTimer);
    this.world?.removeEventListener('object-ready', this._onReady);
  }

  update(dt) {
    // Anima los tramos que están cayendo (fade + descenso).
    for (let i = this._crumbles.length - 1; i >= 0; i--) {
      const crumb = this._crumbles[i];
      crumb.t += dt;
      const progress = Math.min(crumb.t / this._a.fadeTime, 1);
      this._applyCrumbVisual(crumb.seg, progress);
      if (progress >= 1) {
        crumb.seg.hidden = true;
        this._resetVisual(crumb.seg);
        this._crumbles.splice(i, 1);
      }
    }

    if (!this._gathered) { this._gather(); return; }

    if (this._mode === 'waiting') {
      this._timer -= dt;
      if (this._timer <= 0) this._beginCrumble();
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
    // Guarda la altura original: el derrumbe mueve el objeto entero, así
    // funciona igual con el rectángulo viejo o con un sprite texturizado.
    for (const seg of this._segments) seg._bridgeBaseY = seg.y;
    this._gathered = this._segments.length > 0;
    if (this._gathered) this._hideAll();
  }

  /** Elige el orden del derrumbe: arranca desde el lado de la última placa pisada. */
  _beginCrumble() {
    this._mode = 'crumbling';
    this._timer = 0;
    this._hideDecorations();
    const first = this._segments[0];
    const last = this._segments[this._segments.length - 1];
    if (!first || !last) { this._order = this._segments; return; }
    const lastW = last.body ? last.body.aabb.w : 0;
    const center = (first.x + last.x + lastW) / 2;
    this._order = lastEntryX > center ? [...this._segments].reverse() : this._segments;
  }

  /** Un tramo por vez, en el orden elegido, sin mirar al jugador. */
  _crumbStep() {
    const next = (this._order.length ? this._order : this._segments).find((seg) => this._alive.has(seg));
    if (!next) { this._mode = 'off'; return; }
    this._startCrumb(next);
    this._timer = this._a.crumbInterval;
  }

  /** Arranca la caída de un tramo: deja de colisionar y entra en animación. */
  _startCrumb(seg) {
    this._alive.delete(seg);
    if (seg.body) seg.body.active = false;
    this._crumbles.push({ seg, t: 0 });
  }

  _restoreAll() {
    this._crumbles.length = 0;
    this._order = [];
    for (const seg of this._segments) {
      seg.hidden = false;
      this._resetVisual(seg);
      if (seg.body) seg.body.active = true;
      this._alive.add(seg);
    }
    this._showDecorations();
  }

  _hideAll() {
    this._crumbles.length = 0;
    this._order = [];
    for (const seg of this._segments) {
      seg.hidden = true;
      this._resetVisual(seg);
      if (seg.body) seg.body.active = false;
      this._alive.delete(seg);
    }
    this._hideDecorations();
  }

  _decorations() {
    return [...(this.world?.querySelectorAll('game-bridge-decoration') ?? [])]
      .map((c) => c.gameObject)
      .filter((go) => go?.isConnected);
  }

  _showDecorations() {
    for (const deco of this._decorations()) deco.hidden = false;
  }

  _hideDecorations() {
    for (const deco of this._decorations()) deco.hidden = true;
  }

  _visual(seg) {
    return seg.getComponent('game-platform-visual') ?? seg.sprite;
  }

  _applyCrumbVisual(seg, progress) {
    const visual = this._visual(seg);
    if (visual) visual.style.opacity = String(1 - progress);
    const baseY = Number.isFinite(seg._bridgeBaseY) ? seg._bridgeBaseY : seg.y;
    seg.y = baseY + progress * this._a.fallDistance;
  }

  _resetVisual(seg) {
    const visual = this._visual(seg);
    if (visual) visual.style.opacity = '';
    if (Number.isFinite(seg._bridgeBaseY)) seg.y = seg._bridgeBaseY;
  }
}
defineComponent(GameReactiveBridge);

/**
 * Vidas del gato + reaparición. Cada golpe (peligro, enemigo u obstáculo)
 * descuenta una vida y devuelve al gato al último checkpoint. Al llegar a 0
 * emite `game-over`. Los checkpoints mueven el punto de reaparición.
 */
export class GameRespawn extends GameComponent {
  static schema = {
    tag: 'game-respawn', category: 'game', description: 'Vidas y reaparición en el checkpoint; game over al llegar a 0.',
    attributes: {
      margin: { type: 'number', default: 40, min: 0 },
      'max-lives': { type: 'number', default: 7, min: 1 },
      'damage-cooldown': { type: 'number', default: 0.8, min: 0, description: 'Segundos de gracia entre golpes.' },
    },
  };

  onInit() {
    this._x = this.gameObject?.x ?? 0;
    this._y = this.gameObject?.y ?? 0;
    this.maxLives = this._a.maxLives;
    this.lives = this.maxLives;
    this.gameOver = false;
    this._damageCd = 0;
  }

  /** Fija el máximo de vidas (7 normal, 3 difícil) y reinicia el contador. */
  configureLives(max) {
    this.maxLives = Math.max(1, Math.floor(max));
    this.lives = this.maxLives;
    this.gameOver = false;
    this._damageCd = 0;
    this.emit('lives-change', { lives: this.lives, max: this.maxLives });
  }

  onAttach() {
    const world = this.world;
    if (!world) return;
    this._onCheckpoint = (e) => {
      if (e.detail?.player !== this.gameObject) return;
      this._x = e.detail.x;
      this._y = e.detail.y;
    };
    this._onHazard = (e) => {
      if (e.detail?.player !== this.gameObject) return;
      if (this.gameOver || this._damageCd > 0) return;
      const ctrl = this.gameObject?.getComponent('game-cat-controller');
      if (ctrl?.invulnerable) return;
      this.lives = Math.max(0, this.lives - 1);
      this._damageCd = this._a.damageCooldown;
      this.emit('lives-change', { lives: this.lives, max: this.maxLives });
      if (this.lives <= 0) {
        this.gameOver = true;
        this.emit('game-over', {});
        return;
      }
      this._respawn();
    };
    world.addEventListener('checkpoint', this._onCheckpoint);
    world.addEventListener('hazard', this._onHazard);
  }

  onDetach() {
    const world = this.world;
    world?.removeEventListener('checkpoint', this._onCheckpoint);
    world?.removeEventListener('hazard', this._onHazard);
  }

  _respawn() {
    const go = this.gameObject;
    if (!go) return;
    go.x = this._x;
    go.y = this._y;
    if (go.body) { go.body.velocity.x = 0; go.body.velocity.y = 0; }
    go.getComponent('game-cat-controller')?.resetState?.();
  }

  update(dt) {
    if (this._damageCd > 0) this._damageCd = Math.max(0, this._damageCd - dt);
    const go = this.gameObject, world = this.world;
    if (!go || !world) return;
    if (go.y > world.worldHeight + this._a.margin) this._respawn();
  }
}
defineComponent(GameRespawn);
