import { test, assert, assertEq, assertRejects } from './test-runner.js';
import { newWorld, demoURL, fixtureURL } from './helpers.js';
import { validateScene } from '../src/js/engine/validation.js';

test('loadScene carga la arena y espera a que todo esté listo', async () => {
  const world = newWorld();
  await world.loadScene(demoURL('scenes/arena.json'));
  const result = await world.whenSettled();
  assert(result.ok, `errores: ${result.errors}`);
  assertEq(world.entities.length, 15);
  assertEq(world.query('#player')[0].getComponent('game-health').max, 5);
  assertEq(world.query('#boss')[0].getComponent('game-health').max, 20);
  assertEq(world.getAttribute('data-state'), 'ready');
  world.dispose();
});

test('un game-object se puede cargar como escena mínima', async () => {
  const world = newWorld();
  await world.loadScene(demoURL('objects/boss.json'));
  const result = await world.whenSettled();
  assert(result.ok);
  assertEq(world.entities.length, 1);
  assert(world.query('#boss').length === 0, 'el fragmento no tiene nombre');
  assertEq(world.entities[0].getComponent('game-health').max, 20);
  world.dispose();
});

test('append agrega objetos y resuelve colisiones de nombre', async () => {
  const world = newWorld();
  await world.loadScene(demoURL('scenes/arena.json'));
  await world.whenSettled();
  const [a] = await world.instantiate(demoURL('objects/coin.json'), { x: 10, y: 20 });
  const [b] = await world.instantiate(demoURL('objects/coin.json'), { x: 30, y: 40 });
  await Promise.all([a.whenSettled(), b.whenSettled()]);
  assertEq(world.entities.length, 17);
  assert(a.id && b.id && a.id !== b.id, `ids: ${a.id} / ${b.id}`);
  assertEq(a.x, 10);
  assertEq(b.y, 40);
  world.dispose();
});

test('append con prefix prefija todos los nombres', async () => {
  const world = newWorld();
  await world.loadScene(demoURL('scenes/arena.json'));
  await world.whenSettled();
  const objects = await world.loadDocumentData({
    format: 'game-scene', version: 2,
    objects: [{ name: 'player', x: 1, y: 2 }],
  }, fixtureURL('minimal-scene.json'), { mode: 'append', prefix: 'copy-' });
  await Promise.all(objects.map((o) => o.whenSettled()));
  assertEq(objects[0].id, 'copy-player');
  world.dispose();
});

test('replace sin world conserva la configuración actual', async () => {
  const world = newWorld({ attrs: { 'world-width': '1000', 'world-height': '500' } });
  await world.loadDocumentData({
    format: 'game-scene', version: 2,
    objects: [{ name: 'marker' }],
  }, fixtureURL('minimal-scene.json'));
  await world.whenSettled();
  assertEq(world.worldWidth, 1000);
  assertEq(world.worldHeight, 500);
  world.dispose();
});

test('replace con world aplica la nueva configuración', async () => {
  const world = newWorld({ attrs: { 'world-width': '1000', 'world-height': '500' } });
  await world.loadDocumentData({
    format: 'game-scene', version: 2,
    world: { width: 1280, height: 720, 'fixed-hz': 60 },
    objects: [{ name: 'marker' }],
  }, fixtureURL('minimal-scene.json'));
  await world.whenSettled();
  assertEq(world.worldWidth, 1280);
  assertEq(world.worldHeight, 720);
  world.dispose();
});

test('un game-component no es cargable como documento', async () => {
  const world = newWorld();
  await assertRejects(world.loadScene(demoURL('components/player.json')), (e) => {
    assertEq(e.path, 'format');
  });
  world.dispose();
});

test('toJSON exporta el formato v2 completo', async () => {
  const world = newWorld();
  await world.loadScene(demoURL('scenes/arena.json'));
  await world.whenSettled();
  const doc = world.toJSON();
  validateScene(doc);
  assertEq(doc.format, 'game-scene');
  assertEq(doc.version, 2);
  assertEq(doc.objects.length, 15);
  assert(!('root' in doc));
  assert(!('resources' in doc));
  assert(doc.objects.some((o) => o.name === 'player'));
  world.dispose();
});
