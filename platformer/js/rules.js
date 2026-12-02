import { defineComponent } from '../../src/js/engine/game-component.js';
import { GameTrigger, TRIGGER_ATTRS } from '../../src/js/components/bodies.js';

// Reglas de "nivel" (no del motor): checkpoints, meta y peligros. Son triggers
// que emiten eventos al mundo; la lógica de qué hacer vive en main.js y en
// GameRespawn. Así el componente no conoce HUD ni puntaje.

const isPlayer = (e) => e.detail?.otherBody?.layerSet?.has('player');

function brighten(comp, on) {
  const go = comp.gameObject;
  for (const visual of [go?.getComponent('game-platform-visual'), go?.sprite]) {
    if (visual) visual.style.filter = on ? 'brightness(1.5)' : '';
  }
}

/** Checkpoint: al tocarlo (una vez) guarda la posición del jugador como respawn. */
export class GameCheckpoint extends GameTrigger {
  static schema = {
    tag: 'game-checkpoint', category: 'game', description: 'Checkpoint que guarda el respawn.',
    attributes: { ...TRIGGER_ATTRS },
  };

  constructor() { super(); this._active = false; }

  onAttach() {
    this._onEnter = (e) => {
      if (this._active || !isPlayer(e)) return;
      this._active = true;
      const player = e.detail.other;
      brighten(this, true);
      this.emit('checkpoint', {
        player,
        x: player?.x ?? this.gameObject?.x ?? 0,
        y: player?.y ?? this.gameObject?.y ?? 0,
      });
    };
    this.addEventListener('trigger-enter', this._onEnter);
  }

  onDetach() { this.removeEventListener('trigger-enter', this._onEnter); }
}
defineComponent(GameCheckpoint);

/** Meta: al tocarla emite `level-complete` (una vez). */
export class GameGoal extends GameTrigger {
  static schema = {
    tag: 'game-goal', category: 'game', description: 'Meta del nivel.',
    attributes: { ...TRIGGER_ATTRS },
  };

  constructor() { super(); this._done = false; }

  onAttach() {
    this._onEnter = (e) => {
      if (this._done || !isPlayer(e)) return;
      this._done = true;
      brighten(this, true);
      this.emit('level-complete', { player: e.detail.other });
    };
    this.addEventListener('trigger-enter', this._onEnter);
  }

  onDetach() { this.removeEventListener('trigger-enter', this._onEnter); }
}
defineComponent(GameGoal);

/** Peligro: devuelve al jugador a su respawn (se evalúa por contacto, no solo al entrar). */
export class GameHazard extends GameTrigger {
  static schema = {
    tag: 'game-hazard', category: 'game', description: 'Peligro que devuelve al jugador al respawn.',
    attributes: { ...TRIGGER_ATTRS },
  };

  // Se revisa cada frame sobre los contactos actuales. Asi, si el jugador termina
  // su invulnerabilidad (humo) parado sobre el peligro, igual lo devuelve.
  update() {
    for (const body of this.contacts) {
      if (body?.layerSet?.has('player')) this.emit('hazard', { player: body.entity });
    }
  }
}
defineComponent(GameHazard);
