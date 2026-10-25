import '../src/js/index.js';
import '../demo/js/player-controller.js';
import '../demo/js/boss-ai.js';
import '../demo/js/projectile.js';
import '../demo/js/wall-visual.js';
import { PhysicsSystem, CollisionSystem, CombatSystem } from '../src/js/index.js';

/** Crea un <game-world> aislado dentro del documento. */
export function newWorld({ systems = false, attrs = {} } = {}) {
  const host = document.createElement('div');
  (document.querySelector('#sandbox') ?? document.body).append(host);
  const world = document.createElement('game-world');
  for (const [key, value] of Object.entries(attrs)) world.setAttribute(key, value);
  host.append(world);
  if (systems) world.use(new PhysicsSystem()).use(new CollisionSystem()).use(new CombatSystem());
  world.dispose = () => { world.stop(); world.remove(); host.remove(); };
  return world;
}

export const demoURL = (path) => new URL(`../demo/${path}`, import.meta.url).href;
export const fixtureURL = (path) => new URL(`./fixtures/${path}`, import.meta.url).href;
export const steps = (world, n) => { for (let i = 0; i < n; i++) world.step(); };

/** Crea una entidad con componentes: comps = [[tag, {attrs}], ...]. */
export function spawn(world, { id, x = 0, y = 0, comps = [] } = {}) {
  const e = document.createElement('game-object');
  if (id) e.setAttribute('id', id);
  e.setAttribute('x', x); e.setAttribute('y', y);
  for (const [tag, attrs = {}] of comps) {
    const c = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) c.setAttribute(k, String(v));
    e.append(c);
  }
  world.append(e);
  return e;
}

export const count = (target, name) => {
  const c = { n: 0, last: null };
  target.addEventListener(name, (e) => { c.n++; c.last = e.detail; });
  return c;
};

export function captureErrors() {
  const original = console.error;
  const errors = [];
  console.error = (...args) => { errors.push(args); };
  return { errors, restore() { console.error = original; } };
}

/** Espera a que se resuelvan las tareas de fetch encadenadas. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
