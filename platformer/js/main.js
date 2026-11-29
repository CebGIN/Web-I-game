import '../../src/js/index.js';
import '../../demo/js/gameplay.js';
import './game.js';
import './reactive.js';
import './rules.js';
import {
  InputSystem, PhysicsSystem, CollisionSystem, CameraSystem, RenderSystem, DebugSystem,
} from '../../src/js/index.js';

const SCENE = './scenes/level.json';
const world = document.querySelector('pyrus-world');

world.input.bind({
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'ArrowUp', 'KeyW'],
  dash: ['ShiftLeft', 'ShiftRight', 'KeyJ'],
});

world
  .use(new InputSystem())
  .use(new PhysicsSystem())
  .use(new CollisionSystem())
  .use(new CameraSystem({ target: '#cat', lerp: 8 }))
  .use(new RenderSystem())
  .use(new DebugSystem());

// --- HUD mínimo: peces, checkpoints y meta ---
const fishEl = document.querySelector('#fish');
const toastEl = document.querySelector('#toast');
const completeEl = document.querySelector('#complete');
const completeText = document.querySelector('#complete-text');
let fish = 0;
let toastTimer = 0;

function showToast(text) {
  if (!toastEl) return;
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 1600);
}

world.addEventListener('picked', (e) => {
  if (e.detail?.kind !== 'score') return;
  fish += e.detail.value ?? 1;
  if (fishEl) fishEl.textContent = `🐟 ${fish}`;
});
world.addEventListener('checkpoint', () => showToast('Checkpoint guardado'));
world.addEventListener('level-complete', () => {
  world.pause();
  if (completeText) completeText.textContent = `Peces: ${fish}`;
  if (completeEl) completeEl.hidden = false;
});
document.querySelector('#restart')?.addEventListener('click', () => location.reload());

try {
  await world.loadScene(SCENE);
  const result = await world.whenSettled();
  if (!result.ok) console.warn(`[platformer] escena parcial: ${result.errors.length} error(es)`);
  world.start();
} catch (err) {
  console.error(err);
  const box = document.querySelector('#error');
  box.hidden = false;
  box.textContent = String(err.message ?? err);
}

window.world = world;
