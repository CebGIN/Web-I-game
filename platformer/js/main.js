import '../../src/js/index.js';
import '../../demo/js/gameplay.js';
import './game.js';
import './reactive.js';
import './rules.js';
import './projectile.js';
import './enemy.js';
import './props.js';
import { createMenu } from './menu.js';
import {
  InputSystem, PhysicsSystem, CollisionSystem, CameraSystem, RenderSystem, DebugSystem,
  loadDocumentData,
} from '../../src/js/index.js';

const params = new URLSearchParams(location.search);
const sceneName = (params.get('scene') || 'level').replace(/[^a-z0-9_-]/gi, '');
const SCENE = `./scenes/${sceneName}.json`;
const world = document.querySelector('pyrus-world');
const maxLivesFor = (mode) => (mode === 'hard' ? 3 : 7);
let currentMode = params.get('mode') === 'hard' ? 'hard' : 'normal';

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
const livesEl = document.querySelector('#lives');
const toastEl = document.querySelector('#toast');
const completeEl = document.querySelector('#complete');
const completeText = document.querySelector('#complete-text');
const gameoverEl = document.querySelector('#gameover');
let fish = 0;
let toastTimer = 0;

function renderLives(lives, max) {
  if (!livesEl) return;
  livesEl.textContent = `♥ ${lives}`;
  livesEl.title = `${lives} de ${max} vidas`;
  livesEl.classList.toggle('low', lives <= 1);
}
renderLives(maxLivesFor(currentMode), maxLivesFor(currentMode));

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
world.addEventListener('lives-change', (e) => {
  const { lives, max } = e.detail ?? {};
  renderLives(lives, max);
  if (lives < max) showToast(lives === 1 ? '¡Última vida!' : `Vidas: ${lives}`);
});
world.addEventListener('game-over', () => {
  world.pause();
  const text = document.querySelector('#gameover-text');
  if (text) text.textContent = `Sin vidas · Peces: ${fish}`;
  if (gameoverEl) gameoverEl.hidden = false;
});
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
    nextBtn.addEventListener('click', () => {
      const modeQuery = currentMode === 'hard' ? '&mode=hard' : '';
      location.href = `./?scene=${NEXT_SCENE}${modeQuery}`;
    });
  } else {
    nextBtn.hidden = true;
  }
}
document.querySelector('#restart')?.addEventListener('click', () => location.reload());
document.querySelector('#exit')?.addEventListener('click', () => { location.href = './'; });
document.querySelector('#gameover-restart')?.addEventListener('click', () => location.reload());
document.querySelector('#gameover-exit')?.addEventListener('click', () => { location.href = './'; });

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
  // Un borrador del editor (?draft=1) se carga desde localStorage usando la
  // misma URL de escena como base para resolver los `use` relativos.
  let draft = null;
  if (params.get('draft') === '1') {
    try {
      const raw = localStorage.getItem(`straycat:draft:${sceneName}`);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.format === 'game-scene' && Array.isArray(parsed.objects)) draft = parsed;
    } catch (err) {
      console.warn('[platformer] borrador inválido:', err);
    }
  }
  if (draft) await loadDocumentData(world, draft, new URL(SCENE, document.baseURI).href);
  else await world.loadScene(SCENE);
  const result = await world.whenSettled();
  if (!result.ok) console.warn(`[platformer] escena parcial: ${result.errors.length} error(es)`);

  const cat = world.resolve('#cat');
  const respawn = cat.getComponent('game-respawn');
  const menu = createMenu({
    root: document.querySelector('#menu'),
    mode: currentMode,
    onStart: (def, mode) => {
      currentMode = mode;
      // Refleja la dificultad en la URL para que reiniciar/avanzar la conserve.
      const url = new URL(location.href);
      if (mode === 'hard') url.searchParams.set('mode', 'hard');
      else url.searchParams.delete('mode');
      history.replaceState(null, '', url.href);
      applyCharacter(cat, def);
      respawn?.configureLives?.(maxLivesFor(mode));
      renderLives(maxLivesFor(mode), maxLivesFor(mode));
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
