import { System } from '../engine/scheduler.js';

/** Overlay de debug: FPS, conteos, tiempo por sistema y AABB (verde = cuerpos, amarillo = triggers). */
export class DebugSystem extends System {
  static name = 'debug';
  stage = 'render';
  order = 100;

  init(world) {
    this._world = world;
    this._fps = 60;
    this._frames = 0;
    if (new URLSearchParams(location.search).get('debug') === '1') world.debug = true;

    this._canvas = document.createElement('canvas');
    Object.assign(this._canvas.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', zIndex: '99999', display: 'none' });
    world.append(this._canvas);
    this._ctx = this._canvas.getContext?.('2d') ?? null;

    this._panel = document.createElement('pre');
    Object.assign(this._panel.style, {
      position: 'absolute', left: '8px', top: '8px', margin: '0', padding: '6px 8px', zIndex: '99999', display: 'none',
      font: '11px/1.35 ui-monospace, Menlo, Consolas, monospace', color: '#cfe', background: 'rgba(0,0,0,.65)', pointerEvents: 'none',
    });
    (world.parentElement ?? document.body).append(this._panel);

    this._onKey = (e) => {
      if (e.code === 'F1') { e.preventDefault(); world.debug = !world.debug; }
      else if (e.code === 'F2') { e.preventDefault(); world.paused ? world.resume() : world.pause(); }
      else if (e.code === 'F3') { e.preventDefault(); world.step(); }
    };
    window.addEventListener('keydown', this._onKey);
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey);
    this._canvas?.remove();
    this._panel?.remove();
  }

  render(world, dt) {
    const on = world.debug;
    this._canvas.style.display = on ? 'block' : 'none';
    this._panel.style.display = on ? 'block' : 'none';
    if (!on) return;

    if (dt > 0) this._fps = this._fps * 0.95 + (1 / dt) * 0.05;
    const entities = world.entities;
    let bodies = 0, triggers = 0;
    const ctx = this._ctx;
    if (ctx) {
      if (this._canvas.width !== world.worldWidth) this._canvas.width = world.worldWidth;
      if (this._canvas.height !== world.worldHeight) this._canvas.height = world.worldHeight;
      ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
    }
    for (const e of entities) {
      for (const c of e.components) {
        if (!c.bodyType) continue;
        const isTrigger = c.bodyType === 'trigger';
        if (isTrigger) triggers++; else bodies++;
        if (!ctx || !c.participates) continue;
        const a = c.aabb;
        ctx.strokeStyle = isTrigger ? '#ffd23f' : '#3ddc84';
        ctx.lineWidth = 1;
        ctx.strokeRect(a.x + 0.5, a.y + 0.5, a.w - 1, a.h - 1);
      }
    }
    const timings = world.systems.map((s) => `${s.constructor.name.padEnd(10)} ${(s._ms ?? 0).toFixed(2)} ms`).join('\n');
    const player = entities.find((e) => e.id === 'cat');
    const velocity = player?.body?.velocity;
    const playerStats = player && velocity
      ? `player x ${player.x.toFixed(1)} y ${player.y.toFixed(1)} vx ${velocity.x.toFixed(1)} vy ${velocity.y.toFixed(1)}`
      : 'player unavailable';
    this._panel.textContent =
      `FPS ${this._fps.toFixed(0)}  pasos ${world.frame}\nentidades ${entities.length}  cuerpos ${bodies}  triggers ${triggers}\n` +
      `${world.paused ? 'PAUSA  ' : ''}F1 overlay · F2 pausa · F3 paso\n${timings}\n${playerStats}`;
  }
}
