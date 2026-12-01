import '../../src/js/index.js';
import '../../demo/js/gameplay.js';
import './game.js';
import './reactive.js';
import './rules.js';
import './projectile.js';
import { createMenu } from './menu.js';
import {
  InputSystem, PhysicsSystem, CollisionSystem, CameraSystem, RenderSystem, DebugSystem,
} from '../../src/js/index.js';

const params = new URLSearchParams(location.search);
const sceneName = (params.get('scene') || 'level').replace(/[^a-z0-9_-]/gi, '');
const SCENE = `./scenes/${sceneName}.json`;
const world = document.querySelector('pyrus-world');

world.input.bind({
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'ArrowUp', 'KeyW'],
  attack: ['KeyK'],
  ability: ['ShiftLeft', 'ShiftRight', 'KeyJ'],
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
// Botones de victoria: siguiente nivel (si hay), reintentar y salir al menú.
const NEXT_SCENE = { level: 'level-2' }[sceneName] ?? null;
const nextBtn = document.querySelector('#next-level');
if (nextBtn) {
  if (NEXT_SCENE) {
    nextBtn.hidden = false;
    nextBtn.textContent = `Pasar al nivel ${NEXT_SCENE.replace('level-', '')}`;
    nextBtn.addEventListener('click', () => { location.href = `./?scene=${NEXT_SCENE}`; });
  } else {
    nextBtn.hidden = true;
  }
}
document.querySelector('#restart')?.addEventListener('click', () => location.reload());
document.querySelector('#exit')?.addEventListener('click', () => { location.href = './'; });

/** Aplica el gato elegido al objeto del jugador (sprite + color de fireball). */
function applyCharacter(cat, def) {
  if (!cat || !def) return;
  const sprite = cat.sprite;
  if (sprite) {
    sprite.animations = def.animations;
    sprite.src = def.src;
    sprite.play('idle-side', { restart: true });
  }
  const ctrl = cat.getComponent('game-cat-controller');
  if (ctrl) { ctrl.fireballColor = def.fireball; ctrl.ability = def.ability ?? ''; }
}

try {
  await world.loadScene(SCENE);
  const result = await world.whenSettled();
  if (!result.ok) console.warn(`[platformer] escena parcial: ${result.errors.length} error(es)`);

  const cat = world.resolve('#cat');
  const menu = createMenu({
    root: document.querySelector('#menu'),
    onStart: (def) => {
      applyCharacter(cat, def);
      menu.hide();
      world.input.reset();
      world.start();
    },
  });
  menu.show();
} catch (err) {
  console.error(err);
  const menuEl = document.querySelector('#menu');
  if (menuEl) menuEl.hidden = true;
  const box = document.querySelector('#error');
  box.hidden = false;
  box.textContent = String(err.message ?? err);
}

window.world = world;
