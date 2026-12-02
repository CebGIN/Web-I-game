import { System } from '../engine/scheduler.js';
import { clamp } from '../engine/math.js';

/** Sigue a un objetivo con suavizado y clampea a los límites del mundo. Aplica el transform al <pyrus-world>. */
export class CameraSystem extends System {
  static name = 'camera';
  stage = 'lateUpdate';
  order = 10;

  constructor({ target = null, lerp = 8, deadzone = 0, margin = 0 } = {}) {
    super();
    this.target = target;   // selector CSS o entidad
    this.lerp = lerp;
    this.deadzone = deadzone;
    this.margin = margin;
    this._snap = true;
    this._el = null;
    this._lastX = null;
    this._lastY = null;
  }

  init(world) {
    this._world = world;
    this._onLoaded = () => {
      this._snap = true;
      this._el = null;
      this._lastX = null;
      this._lastY = null;
    };
    world.addEventListener('scene-loaded', this._onLoaded);
  }
  dispose() { this._world?.removeEventListener('scene-loaded', this._onLoaded); }

  _resolveTarget(world) {
    if (this._el?.isConnected) return this._el;
    this._world = world;
    this._el = typeof this.target === 'string' ? world.resolve(this.target) : this.target;
    return this._el;
  }

  lateUpdate(world, dt) {
    const cam = world.camera;
    const vw = world.viewWidth, vh = world.viewHeight;
    const maxX = world.worldWidth - vw, maxY = world.worldHeight - vh;
    const t = this._resolveTarget(world);
    let tx = cam.x, ty = cam.y;
    if (t) {
      const b = t.body, bb = b?.aabb;
      const cx = bb ? bb.x + bb.w / 2 : t.x, cy = bb ? bb.y + bb.h / 2 : t.y;
      tx = cx - vw / 2; ty = cy - vh / 2;
      if (this.deadzone > 0 && !this._snap) {
        const dx = tx - cam.x, dy = ty - cam.y;
        tx = Math.abs(dx) > this.deadzone ? cam.x + dx - Math.sign(dx) * this.deadzone : cam.x;
        ty = Math.abs(dy) > this.deadzone ? cam.y + dy - Math.sign(dy) * this.deadzone : cam.y;
      }
    }
    tx = maxX >= 0 ? clamp(tx, -this.margin, maxX + this.margin) : maxX / 2;
    ty = maxY >= 0 ? clamp(ty, -this.margin, maxY + this.margin) : maxY / 2;
    if (this._snap) { cam.x = tx; cam.y = ty; this._snap = false; }
    else { const k = 1 - Math.exp(-this.lerp * dt); cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; }
    const x = -Math.round(cam.x), y = -Math.round(cam.y);
    if (x !== this._lastX || y !== this._lastY) {
      this._lastX = x;
      this._lastY = y;
      world.style.transform = `translate(${x}px, ${y}px)`;
    }
  }
}
