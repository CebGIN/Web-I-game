import '../../src/js/index.js';
import './player.js';
import './boss.js';
import './gameplay.js';
import './ui.js';
import {
  InputSystem, PhysicsSystem, CollisionSystem, CameraSystem, RenderSystem, DebugSystem,
} from '../../src/js/index.js';
import { CombatSystem, KnockbackSystem } from './gameplay.js';
import { createHUD } from './ui.js';

const SCENE = new URLSearchParams(location.search).get('scene') || './scenes/arena.json';
const world = document.querySelector('pyrus-world');

world.input.bind({
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  attack: ['Space', 'KeyJ'],
});

// estados: playing ⇄ paused · playing → victory | defeat → (reinicio) playing
let state = 'playing';
const hud = createHUD(world, document.querySelector('#hud'), { onRestart: restart, onResume: () => setState('playing') });

function setState(next) {
  state = next;
  hud.setMode(next);
  if (next === 'playing') world.resume(); else world.pause();
}

async function restart() {
  try {
    await world.loadScene(SCENE);
    await world.whenSettled();
    hud.refresh();
    setState('playing');
  } catch (err) {
    showError(err);
  }
}

function showError(err) {
  console.error(err);
  const box = document.querySelector('#error');
  box.hidden = false;
  box.textContent = `No se pudo cargar la escena.\n${err.path ? err.path + '\n' : ''}${err.detail ?? err.message}`;
}

world.addEventListener('boss-defeated', () => { if (state === 'playing') setState('victory'); });
world.addEventListener('player-died', () => { if (state === 'playing') setState('defeat'); });

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' && e.code !== 'KeyP') return;
  if (state === 'playing') setState('paused');
  else if (state === 'paused') setState('playing');
});

world
  .use(new InputSystem())
  .use(new PhysicsSystem())
  .use(new CollisionSystem())
  .use(new KnockbackSystem())
  .use(new CombatSystem())
  .use(new CameraSystem({ target: '#player', lerp: 8 }))
  .use(new RenderSystem())
  .use(new DebugSystem());

try {
  await world.loadScene(SCENE);
  const result = await world.whenSettled();
  if (!result.ok) console.warn(`[demo] la escena arrancó parcial: ${result.errors.length} objeto(s) fallaron`);
  hud.refresh();
  world.start();
} catch (err) {
  showError(err);
  throw err;
}

window.world = world;   // útil para depurar desde la consola
