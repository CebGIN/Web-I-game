import '../src/js/index.js';
import '../src/js/game/player-controller.js';
import '../src/js/game/boss-ai.js';
import '../src/js/game/projectile.js';
import '../src/js/game/wall-visual.js';
import { PhysicsSystem, CollisionSystem, CombatSystem } from '../src/js/index.js';

/** Crea un <game-world> aislado dentro del documento. `systems: true` registra física, colisión y combate. */
export function newWorld({ systems = true } = {}) {
  const host = document.createElement('div');
  (document.querySelector('#sandbox') ?? document.body).append(host);
  const world = document.createElement('game-world');
  host.append(world);
  if (systems) world.use(new PhysicsSystem()).use(new CollisionSystem()).use(new CombatSystem());
  world.dispose = () => { world.stop(); host.remove(); };
  return world;
}

/** Crea una entidad con componentes: comps = [[tag, {attrs}], ...]. */
export function spawn(world, { id, x = 0, y = 0, comps = [] } = {}) {
  const e = document.createElement('game-object');
  if (id) e.setAttribute('id', id);
  e.setAttribute('x', x); e.setAttribute('y', y);
  for (const [tag, attrs = {}] of comps) {
    const c = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) c.setAttribute(k, v);
    e.append(c);
  }
  world.append(e);
  return e;
}

export const steps = (world, n) => { for (let i = 0; i < n; i++) world.step(); };

export const rel = (path) => new URL(path, import.meta.url).href;
export const count = (target, name) => { const c = { n: 0, last: null }; target.addEventListener(name, (e) => { c.n++; c.last = e.detail; }); return c; };
