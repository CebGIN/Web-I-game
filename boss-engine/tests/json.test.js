import { test, assert, assertEq, assertRejects } from './test-runner.js';
import { newWorld } from './helpers.js';
import { SceneValidationError } from '../src/js/index.js';

const ARENA = new URL('../src/scenes/arena.json', import.meta.url).href;
const fx = (n) => new URL(`./fixtures/${n}.json`, import.meta.url).href;
const quiet = async (fn) => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };

test('carga la escena de la arena con jugador, jefe, monedas y paredes', async () => {
  const world = newWorld({ systems: false });
  await world.loadScene(ARENA);
  assertEq(world.entities.length, 15);
  assertEq(world.worldWidth, 1280);
  assertEq(world.query('#boss')[0].health.max, 20);
  assert(world.query('#player')[0].getComponent('game-player-controller'));
  for (const id of ['player', 'boss', 'coin']) assert(world.resources.has(id), `recurso ${id}`);
  world.dispose();
});

test('scene-instance aplica overrides y no deja <scene-instance> en el DOM', async () => {
  const world = newWorld({ systems: false });
  await world.loadScene(ARENA);
  const boss = world.query('#boss')[0];
  assertEq(boss.x, 960);
  assertEq(boss.y, 330);
  assert(!world.querySelector('scene-instance'));
  world.dispose();
});

test('instantiate crea un prefab con overrides', async () => {
  const world = newWorld({ systems: false });
  const coin = await world.instantiate(new URL('../src/prefabs/coin.json', import.meta.url).href, { x: 5, y: 6 });
  assert(coin.parentElement === world);
  assertEq(`${coin.x},${coin.y}`, '5,6');
  assert(coin.getComponent('game-pickup'));
  const other = await world.instantiate(new URL('../src/prefabs/coin.json', import.meta.url).href);
  assert(other !== coin, 'cada instancia tiene componentes nuevos');
  world.dispose();
});

test('el registro de recursos expone animaciones con rutas resueltas', async () => {
  const world = newWorld({ systems: false });
  const res = await world.resources.load(new URL('../src/resources/sprites/player.json', import.meta.url).href);
  assertEq(res.id, 'player');
  assert(res.animations['walk-side'].to === 5);
  assert(res.src.endsWith('/src/assets/sprites/player.png'), res.src);
  world.dispose();
});

test('errores de validación incluyen la ruta del nodo', async () => {
  const world = newWorld({ systems: false });
  await assertRejects(world.loadScene(fx('unknown-type')), (e) => {
    assert(e instanceof SceneValidationError);
    assertEq(e.path, 'root.children[0].components[0].type');
  });
  await assertRejects(world.loadScene(fx('bad-attr')), (e) => assertEq(e.path, 'root.children[0].components[0].attrs.width'));
  await assertRejects(world.loadScene(fx('dup-ids')), (e) => { assert(/duplicado/.test(e.message)); assertEq(e.path, 'root.children[1].attrs.id'); });
  await assertRejects(world.loadScene(fx('missing-resource')), (e) => assertEq(e.path, 'root.children[0].components[0].resource'));
  await assertRejects(world.loadScene(fx('missing-file')), (e) => assert(e.path.startsWith('root.children[0]'), e.path));
  await assertRejects(world.loadScene(fx('future-version')), (e) => assert(/no soportada/.test(e.message)));
  world.dispose();
});

test('los ciclos de scene-instance se detectan', async () => {
  const world = newWorld({ systems: false });
  await assertRejects(world.loadScene(fx('cycle-scene')), (e) => { assert(e instanceof SceneValidationError); assert(/ciclo/.test(e.message), e.message); });
  world.dispose();
});

test('una carga fallida deja el mundo anterior intacto (escenas atómicas)', async () => {
  const world = newWorld({ systems: false });
  await world.loadScene(ARENA);
  const before = world.entities.slice();
  const events = [];
  world.addEventListener('scene-error', (e) => events.push(e.detail.url));
  await assertRejects(world.loadScene(fx('dup-ids')));
  assertEq(world.entities.length, before.length);
  assert(world.entities.every((e, i) => e === before[i] && e.isConnected), 'mismas entidades');
  assertEq(events.length, 1);
  world.dispose();
});

test('scene-loading y scene-loaded se emiten una vez', async () => {
  const world = newWorld({ systems: false });
  const log = [];
  for (const n of ['scene-loading', 'scene-loaded']) world.addEventListener(n, () => log.push(n));
  await world.loadScene(ARENA);
  assertEq(log.join(), 'scene-loading,scene-loaded');
  world.dispose();
});

test('toJSON hace round-trip: load → toJSON → load → toJSON', async () => {
  const world = newWorld({ systems: false });
  await world.loadScene(ARENA);
  const a = world.toJSON();
  assertEq(a.root.children.length, 15);
  assert(a.root.children.every((c) => c.type === 'game-object'), 'sin scene-instance');
  assert(!JSON.stringify(a).includes('"hp"') && !JSON.stringify(a).includes('velocity'), 'sin estado runtime');
  await world.loadSceneData(a, ARENA);
  const b = world.toJSON();
  assertEq(JSON.stringify(b), JSON.stringify(a), 'mismo árbol:');
  world.dispose();
});

test('toJSON es determinista y puede incluir defaults', async () => {
  const world = newWorld({ systems: false });
  await world.loadScene(ARENA);
  assertEq(JSON.stringify(world.toJSON()), JSON.stringify(world.toJSON()));
  const withDefaults = world.toJSON({ includeDefaults: true });
  const player = withDefaults.root.children.find((c) => c.attrs.id === 'player');
  assertEq(player.attrs.rotation, 0);
  assertEq(Object.keys(player.attrs).join(), Object.keys(player.attrs).slice().sort().join());
  world.dispose();
});

test('toJSON preserva campos desconocidos y atributos no declarados', async () => {
  const world = newWorld({ systems: false });
  await quiet(() => world.loadScene(fx('extras')));
  const a = world.toJSON();
  assertEq(a.editorMeta.zoom, 2);
  const e = a.root.children[0];
  assertEq(e.extra.editorNote, 'hola');
  assertEq(e.attrs['custom-flag'], true);
  assertEq(e.components[0].extra.note, 1);
  world.dispose();
});

test('las resources de toJSON son relativas a la escena', async () => {
  const world = newWorld({ systems: false });
  await world.loadScene(ARENA);
  const a = world.toJSON();
  assert(a.resources.includes('../resources/sprites/player.json'), JSON.stringify(a.resources));
  world.dispose();
});

test('el editor de sprites exporta un recurso que el juego carga', async () => {
  const { buildResource } = await import('../editor/sprite-resource.js');
  const built = buildResource({ id: 'editado', src: '../../assets/sprites/player.png', cellWidth: 32, cellHeight: 32,
    animations: [{ name: 'idle', row: 0, from: 0, to: 3, fps: 6, loop: true }] });
  const world = newWorld({ systems: false });
  const orig = globalThis.fetch, url = new URL('./fixtures/built.json', import.meta.url).href;
  globalThis.fetch = async (u) => (u === url ? { ok: true, status: 200, json: async () => built } : orig(u));
  try {
    const res = await world.resources.load(url);
    assertEq(res.id, 'editado');
    assertEq(res.animations.idle.to, 3);
  } finally { globalThis.fetch = orig; world.dispose(); }
  assert((() => { try { buildResource({ id: 'x', src: 's', cellWidth: 1, cellHeight: 1, animations: [{ name: 'a', row: 0, from: 3, to: 1, fps: 1, loop: true }] }); } catch { return true; } })(), 'rechaza rangos inválidos');
});
