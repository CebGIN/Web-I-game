import { test, assert, assertEq, assertRejects } from './test-runner.js';
import { newWorld, demoURL, fixtureURL } from './helpers.js';
import { resolveUse } from '../src/js/index.js';

test('un objeto usa un fragmento y resuelve sus componentes', async () => {
  const world = newWorld();
  await world.loadScene(demoURL('objects/boss.json'));
  await world.whenSettled();
  const boss = world.entities[0];
  assertEq(boss.components.length, 5);
  const sprite = boss.sprite;
  assert(sprite, 'sprite');
  assert(sprite.getAttribute('src').endsWith('/demo/assets/sprites/boss.png'), sprite.getAttribute('src'));
  assert(sprite.animations.idle, 'animación idle');
  assertEq(sprite.animations.idle.fps, 5);
  assertEq(boss.getComponent('game-health').max, 20);
  world.dispose();
});

test('los overrides locales pisan el fragmento de objeto', async () => {
  const world = newWorld();
  await world.loadDocumentData({
    format: 'game-scene', version: 2,
    objects: [{
      name: 'boss',
      use: demoURL('objects/boss.json'),
      components: { health: { type: 'game-health', max: 30 } },
    }],
  }, fixtureURL('minimal-scene.json'));
  await world.whenSettled();
  const boss = world.query('#boss')[0];
  assertEq(boss.getComponent('game-health').max, 30);
  assertEq(boss.components.length, 5);
  world.dispose();
});

test('null elimina un componente heredado', async () => {
  const world = newWorld();
  await world.loadDocumentData({
    format: 'game-scene', version: 2,
    objects: [{
      name: 'boss',
      use: demoURL('objects/boss.json'),
      components: { attack: null },
    }],
  }, fixtureURL('minimal-scene.json'));
  await world.whenSettled();
  const boss = world.query('#boss')[0];
  assertEq(boss.components.length, 4);
  assert(!boss.getComponent('game-attack'), 'ataque eliminado');
  world.dispose();
});

test('use en un componente resuelve src y animaciones', async () => {
  const world = newWorld();
  await world.loadDocumentData({
    format: 'game-scene', version: 2,
    objects: [{
      name: 'solo',
      components: {
        sprite: { type: 'pyrus-animated-sprite', use: demoURL('components/player.json'), scale: 3 },
      },
    }],
  }, fixtureURL('minimal-scene.json'));
  await world.whenSettled();
  const sprite = world.query('#solo')[0].sprite;
  assertEq(sprite.scale, 3);
  assert(sprite.getAttribute('src').endsWith('/demo/assets/sprites/player.png'));
  assert(sprite.animations['idle-down']);
  world.dispose();
});

test('el resolvedor corta las referencias circulares', async () => {
  await assertRejects(
    resolveUse(fixtureURL('cycle-a.json'), 'game-object'),
    (e) => assert(/circular/.test(e.detail ?? e.message), e.message),
  );
});
