import { defineComponent } from '../../engine/game-component.js';
import { emit } from '../../engine/events.js';
import { SpriteSheetElement, SPRITE_ATTRS } from './sprite-sheet-element.js';

const MAX_DELTA = 100; // ms: tope de avance por frame de animación

/**
 * `<animated-sprite>`: recorta frames según un mapa de animaciones.
 * Es el único componente con requestAnimationFrame propio (§2) y puede pausarse desde afuera.
 * Descriptor: { row, from, to, fps, loop = true, hold = 0 }  (`hold` = ms que se sostiene el último
 * frame de una animación no cíclica antes de emitir animation-complete).
 */
export class AnimatedSprite extends SpriteSheetElement {
  static schema = {
    tag: 'animated-sprite', category: 'sprite', description: 'Sprite animado desde un sprite sheet.',
    attributes: {
      ...SPRITE_ATTRS,
      animation: { type: 'string', description: 'Animación inicial.' },
      autoplay: { type: 'boolean', default: true },
      paused: { type: 'boolean', default: false },
    },
  };

  constructor() {
    super();
    this._anims = {};
    this._ownAnims = false;
    this._anim = null;
    this._frame = 0;
    this._elapsed = 0;
    this._hold = 0;
    this._holding = false;
    this._playing = false;
    this._completed = false;
    this._paused = false;
    this._raf = 0;
    this._lastTs = 0;
    this._tick = this._tick.bind(this);
  }

  get animations() { return this._anims; }
  set animations(v) { this._anims = v ?? {}; this._ownAnims = true; }
  get animation() { return this._anim; }
  set animation(name) { if (name === null || name === undefined) this.removeAttribute('animation'); else this.setAttribute('animation', name); }
  get currentFrame() { return this._frame; }
  get isPlaying() { return this._playing && !this._paused; }
  get paused() { return this._paused; }
  set paused(v) { v ? this.pause() : this.resume(); }

  onConfig(anims) { if (anims && !this._ownAnims) this._anims = anims; }

  onAttributeChanged(key, value) {
    super.onAttributeChanged(key, value);
    if (key === 'animation' && value && this._attached) this.play(value);
    if (key === 'paused') (value ? this.pause() : this.resume());
  }

  onAttach() {
    super.onAttach();
    if (this._a.paused) this._paused = true;
    const name = this._a.animation;
    if (name && this._anims[name]) {
      this.play(name);
      if (!this._a.autoplay) { this._playing = false; this._cancel(); }
    } else if (this._playing) {
      // Permite `play()` antes de conectar el elemento (compatibilidad A2).
      this._schedule();
    }
  }

  onDetach() { super.onDetach(); this._cancel(); }
  onSheetReady() { this._redraw(); }
  _redraw() { this._drawFrame(); }

  _drawFrame() {
    const a = this._anims[this._anim];
    if (a && this.ready) this._drawCell(this._frame, a.row);
  }

  play(name, { restart = false, ignoreIfSame = true } = {}) {
    const a = this._anims[name];
    if (!a) { console.warn(`[animated-sprite] la animación "${name}" no existe`); return this; }
    // Una animación no cíclica ya terminada no debe reiniciarse al volver a llamar
    // play() (comportamiento A2); para repetirla hay que pasar restart: true.
    if (this._anim === name && ignoreIfSame && !restart && (this._playing || this._completed)) return this;
    const from = this._anim;
    this._anim = name;
    this._frame = a.from;
    this._elapsed = 0; this._hold = 0;
    this._playing = true;
    this._completed = false;
    if (from !== name) emit(this, 'animation-change', { from, to: name });
    this._drawFrame();
    this._schedule();
    return this;
  }

  stop() { this._playing = false; this._completed = false; this._cancel(); return this; }
  pause() { this._paused = true; this._cancel(); return this; }
  resume() { this._paused = false; this._schedule(); return this; }
  setFrame(i) { this._frame = i; this._drawFrame(); return this; }

  _schedule() {
    if (this._raf || !this._playing || this._paused || !this._attached) return;
    this._lastTs = 0;
    this._raf = requestAnimationFrame(this._tick);
  }
  _cancel() { if (this._raf) cancelAnimationFrame(this._raf); this._raf = 0; }

  _tick(ts) {
    this._raf = 0;
    if (!this._playing || this._paused) return;
    const dt = this._lastTs ? Math.min(ts - this._lastTs, MAX_DELTA) : 0;
    this._lastTs = ts;
    this._advance(dt);
    if (this._playing && !this._paused) this._raf = requestAnimationFrame(this._tick);
  }

  _advance(ms) {
    const a = this._anims[this._anim];
    if (!a) return;
    const to = a.to ?? a.from;
    const step = 1000 / (a.fps > 0 ? a.fps : 12);
    if (this._holding) {
      this._hold += ms;
      if (this._hold >= (a.hold ?? 0)) this._finish(a);
      return;
    }
    this._elapsed += ms;
    let changed = false;
    while (this._elapsed >= step) {
      this._elapsed -= step;
      if (this._frame < to) { this._frame++; changed = true; }
      else if (a.loop !== false) {
        this._frame = a.from; changed = true;
        emit(this, 'animation-loop', { name: this._anim }, { bubbles: false });
      } else {
        this._holding = true; this._hold = 0;
        if (!(a.hold > 0)) this._finish(a);
        break;
      }
    }
    if (changed) {
      this._drawFrame();
      emit(this, 'frame', { name: this._anim, frame: this._frame }, { bubbles: false });
    }
  }

  _finish(a) {
    this._holding = false;
    this._playing = false;
    this._completed = true;
    this._cancel();
    emit(this, 'animation-complete', { name: this._anim });
  }
}

defineComponent(AnimatedSprite);
