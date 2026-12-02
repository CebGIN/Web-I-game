import '../../src/js/index.js';
import '../../demo/js/gameplay.js';
import './game.js';
import './reactive.js';
import './rules.js';
import './projectile.js';
import './enemy.js';
import './props.js';
import { createMenu } from './menu.js';
import { createMusicPlayer } from './music.js';
import {
  InputSystem, PhysicsSystem, CollisionSystem, CameraSystem, RenderSystem, DebugSystem,
  loadDocumentData,
} from '../../src/js/index.js';

const params = new URLSearchParams(location.search);
const sceneName = ((params.get('scene') || 'level').replace(/[^a-z0-9_-]/gi, '') || 'level');
const SCENE_FILES = { 'level-1': 'level' };
const NEXT_SCENES = { 'level-1': 'level-2', 'level-2': 'level-3' };
const sceneURL = (name) => {
  const file = SCENE_FILES[name] ?? name;
  return `./scenes/${file.endsWith('.json') ? file : `${file}.json`}`;
};
const world = document.querySelector('pyrus-world');
const maxLivesFor = (mode) => (mode === 'hard' ? 3 : 7);
let currentMode = params.get('mode') === 'hard' ? 'hard' : 'normal';
let currentLives = null;
let selectedDef = null;
let nextScene = null;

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

// --- HUD mínimo: peces, vidas, checkpoints y meta ---
const fishEl = document.querySelector('#fish');
const goldenEl = document.querySelector('#golden');
const livesEl = document.querySelector('#lives');
const toastEl = document.querySelector('#toast');
const completeEl = document.querySelector('#complete');
const completeTitle = document.querySelector('#complete-title');
const completeText = document.querySelector('#complete-text');
const gameoverEl = document.querySelector('#gameover');
const nextBtn = document.querySelector('#next-level');
const music = createMusicPlayer({
  startWithFerry: sceneName === 'level' || sceneName === 'level-1',
});
let fish = 0;
let golden = 0;
let toastTimer = 0;

function renderLives(lives, max) {
  if (!livesEl) return;
  livesEl.textContent = String(lives);
  livesEl.title = `${lives} de ${max} vidas`;
  livesEl.classList.toggle('low', lives <= 1);
  livesEl.closest('.stat')?.classList.toggle('low', lives <= 1);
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
  const value = e.detail?.value ?? 1;
  if (e.detail?.kind === 'score') {
    fish += value;
    if (fishEl) fishEl.textContent = String(fish);
  } else if (e.detail?.kind === 'collectible') {
    golden += value;
    if (goldenEl) goldenEl.textContent = String(golden);
  }
});
world.addEventListener('checkpoint', () => showToast('Checkpoint guardado'));
world.addEventListener('lives-change', (e) => {
  const { lives, max } = e.detail ?? {};
  if (typeof lives === 'number') currentLives = lives;
  renderLives(lives, max);
  if (lives < max) showToast(lives === 1 ? '¡Última vida!' : `Vidas: ${lives}`);
});
world.addEventListener('game-over', () => {
  world.pause();
  const text = document.querySelector('#gameover-text');
  if (text) text.textContent = `Sin vidas · Peces azules: ${fish} · dorados: ${golden}`;
  if (gameoverEl) gameoverEl.hidden = false;
});
world.addEventListener('level-complete', () => {
  world.pause();
  nextScene = NEXT_SCENES[world.sceneId] ?? null;
  if (completeTitle) {
    completeTitle.textContent = nextScene ? '¡Nivel completado!' : '¡Juego completado!';
  }
  if (completeText) completeText.textContent = `Peces azules: ${fish} · dorados: ${golden}`;
  if (nextBtn) {
    nextBtn.hidden = !nextScene;
    if (nextScene) nextBtn.textContent = `Pasar al nivel ${nextScene.replace('level-', '')}`;
  }
  if (completeEl) completeEl.hidden = false;
});
// Botones de victoria: siguiente nivel (si hay), reintentar y salir al menú.
nextBtn?.addEventListener('click', async () => {
  if (!nextScene) return;
  const target = nextScene;
  nextScene = null;
  nextBtn.hidden = true;
  if (completeEl) completeEl.hidden = true;
  try {
    await loadLevel(target, { autostart: true });
  } catch (err) {
    showError(err);
  }
});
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

function showError(err) {
  console.error(err);
  const menuEl = document.querySelector('#menu');
  if (menuEl) menuEl.hidden = true;
  const box = document.querySelector('#error');
  if (!box) return;
  box.hidden = false;
  box.textContent = String(err.message ?? err);
}

function updateSceneURL(name, { keepDraft = false } = {}) {
  const url = new URL(location.href);
  url.searchParams.set('scene', name);
  if (currentMode === 'hard') url.searchParams.set('mode', 'hard');
  else url.searchParams.delete('mode');
  if (!keepDraft) url.searchParams.delete('draft');
  history.replaceState(null, '', url.href);
}

function startLevel(respawn) {
  const max = maxLivesFor(currentMode);
  const carried = currentLives;
  respawn?.configureLives?.(max);
  if (respawn && carried !== null) {
    const lives = Math.max(1, Math.min(carried, max));
    respawn.lives = lives;
    currentLives = lives;
    renderLives(lives, max);
  }
  world.input.reset();
  world.start();
  world.resume();
  music.start();
}

async function loadLevel(name, { autostart = false, draft = null, keepDraft = false } = {}) {
  if (draft) await loadDocumentData(world, draft, new URL(sceneURL(name), document.baseURI).href);
  else await world.loadScene(sceneURL(name));
  const result = await world.whenSettled();
  if (!result.ok) console.warn(`[platformer] escena parcial: ${result.errors.length} error(es)`);

  const cat = world.resolve('#cat');
  const respawn = cat?.getComponent('game-respawn') ?? null;
  if (selectedDef) applyCharacter(cat, selectedDef);
  updateSceneURL(name, { keepDraft });
  if (autostart) startLevel(respawn);
  return { cat, respawn };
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
  const { cat, respawn } = await loadLevel(sceneName, { draft, keepDraft: !!draft });
  const menu = createMenu({
    root: document.querySelector('#menu'),
    mode: currentMode,
    onStart: (def, mode) => {
      currentMode = mode;
      selectedDef = def;
      currentLives = maxLivesFor(mode);
      updateSceneURL(sceneName, { keepDraft: !!draft });
      applyCharacter(cat, def);
      menu.hide();
      startLevel(respawn);
    },
  });
  menu.show();
} catch (err) {
  showError(err);
}

window.world = world;
