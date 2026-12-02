import { System } from '../engine/scheduler.js';

/** Culling de sprites fuera de cámara, y-sort opcional, y pausa/reanudación de las animaciones. */
export class RenderSystem extends System {
  static name = 'render';
  stage = 'render';
  order = 20;

  constructor({ margin = 64, ySort = true } = {}) {
    super();
    this.margin = margin;
    this.ySort = ySort;
    this._wasPaused = null;
  }

  render(world) {
    if (world.paused !== this._wasPaused) {
      this._wasPaused = world.paused;
      for (const s of world.querySelectorAll('pyrus-animated-sprite')) {
        if (world.paused) s.pause();
        else if (!s.hasAttribute('paused') && !s._culled) s.resume();
      }
    }
    const cam = world.camera, m = this.margin;
    const left = cam.x - m, top = cam.y - m, right = cam.x + world.viewWidth + m, bottom = cam.y + world.viewHeight + m;
    for (const e of world.activeEntities) {
      const sprite = e.sprite;
      if (sprite) {
        const { width, height } = sprite.displaySize;
        const sx = e.x + sprite._a.offsetX, sy = e.y + sprite._a.offsetY;
        const out = sx + width < left || sx > right || sy + height < top || sy > bottom;
        if (out !== sprite._culled) {
          sprite._culled = out;
          sprite.style.display = out ? 'none' : '';
          // Una animación fuera de cámara no debe seguir redibujando su canvas.
          if (out) sprite.pause?.();
          else if (!world.paused && !sprite.hasAttribute('paused')) sprite.resume?.();
        }
      }
      if (this.ySort && !e.zIndex && e.body?.movable) {
        const b = e.body;
        const z = Math.floor(e.y + b._a.offsetY + b._a.height);
        if (z !== e._zLast) { e._zLast = z; e.style.zIndex = String(z); }
      }
    }
  }
}
