import { test, assert, assertEq, assertRejects } from './test-runner.js';
import { newWorld } from './helpers.js';
import { SceneValidationError } from '../src/js/index.js';

const SCENE = new URL('../src/scenes/arena.json', import.meta.url).href;
const BOSS = new URL('../src/prefabs/boss.json', import.meta.url).href;
const ALIAS = new URL('../src/prefabs/alias.json', import.meta.url).href;
const readJSON = async (url) => (await fetch(url)).json();

test('loadDocumentData carga una escena y reporta kind=scene', async () => {
  const world = newWorld({ systems: false });
  const loaded = [];
  world.addEventListener('scene-loaded', (e) => loaded.push(e.detail));
  await world.loadDocumentData(await readJSON(SCENE), SCENE);
  assertEq(world.entities.length, 15);
  assertEq(loaded.length, 1);
  assertEq(loaded[0].kind, 'scene');
  assertEq(world.query('#boss')[0].health.max, 20);
  world.dispose();
});

test('loadDocumentData carga un prefab game-object y reporta kind=prefab', async () => {
  const world = newWorld({ systems: false });
  const loaded = [];
  world.addEventListener('scene-loaded', (e) => loaded.push(e.detail));
  const json = await readJSON(BOSS);
  await world.loadDocumentData(json, BOSS);
  assertEq(world.entities.length, 1);
  const root = world.entities[0];
  assertEq(root.localName, 'game-object');
  assert(root.getComponent('game-boss-ai'), 'componentes del prefab');
  assertEqual(loaded[0].kind, 'prefab');
  assert(world.resources.has('boss'), 'recurso precargado');
  world.dispose();
});

test('loadDocumentData acepta una raíz scene-instance (alias de prefab)', async () => {
  const world = newWorld({ systems: false });
  const json = {
    format: 'game-scene', version: 1,
    root: { type: 'scene-instance', src: './boss.json', attrs: { id: 'aliased-boss' } },
  };
  await world.loadDocumentData(json, ALIAS);
  assertEq(world.entities.length, 1);
  assertEq(world.entities[0].id, 'aliased-boss');
  assert(world.entities[0].getComponent('game-boss-ai'), 'prefab hidratado');
  assert(!world.querySelector('scene-instance'), 'no queda el alias en el DOM');
  world.dispose();
});

test('loadDocumentData rechaza una raíz de componente con path', async () => {
  const world = newWorld({ systems: false });
  await assertRejects(world.loadDocumentData({
    format: 'game-scene', version: 1, root: { type: 'game-health' },
  }, SCENE), (err) => {
    assert(err instanceof SceneValidationError);
    assertEq(err.path, 'root.type');
  });
  world.dispose();
});

test('una carga de prefab fallida deja el documento anterior intacto', async () => {
  const world = newWorld({ systems: false });
  await world.loadDocumentData(await readJSON(BOSS), BOSS);
  const before = world.entities[0];
  await assertRejects(world.loadDocumentData({
    format: 'game-scene', version: 1,
    root: { type: 'scene-instance', src: './no-existe.json' },
  }, ALIAS));
  assertEq(world.entities.length, 1);
  assertEq(world.entities[0], before);
  assert(before.isConnected);
  world.dispose();
});

// Pequeño alias local para no depender de assertEq's mensaje con objetos.
function assertEqual(actual, expected) {
  assert(actual === expected, `esperado ${expected}, recibido ${actual}`);
}
