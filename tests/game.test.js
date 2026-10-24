import { test, assert, assertEq } from './test-runner.js';
import { newWorld, demoURL } from './helpers.js';

async function arena() {
  const world = newWorld({ systems: true });
  world.input.bind({
    left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
    up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
    attack: ['Space', 'KeyJ'],
  });
  await world.loadScene(demoURL('scenes/arena.json'));
  await world.whenSettled();
  return world;
}

test('la arena arranca con jugador y jefe listos', async () => {
  const world = await arena();
  const player = world.query('#player')[0];
  const boss = world.query('#boss')[0];
  assertEq(player.health.hp, 5);
  assertEq(boss.health.hp, 20);
  assertEq(world.activeEntities.length, 15);
  assertEq(world.getAttribute('data-state'), 'ready');
  world.dispose();
});

test('el jugador se mueve con el input', async () => {
  const world = await arena();
  const player = world.query('#player')[0];
  const x0 = player.x;
  world.input.keyDown('KeyD');
  for (let i = 0; i < 6; i++) world.step();
  world.input.keyUp('KeyD');
  assert(player.x > x0, `x: ${x0} → ${player.x}`);
  world.dispose();
});

test('el ataque del jugador daña al jefe', async () => {
  const world = await arena();
  const player = world.query('#player')[0];
  const boss = world.query('#boss')[0];
  boss.removeComponent('game-boss-ai');
  boss.x = player.x;
  boss.y = player.y + 30;
  boss.health._invul = 0;
  const hp0 = boss.health.hp;
  world.input.keyDown('Space');
  world.step();
  world.input.keyUp('Space');
  for (let i = 0; i < 10; i++) world.step();
  assert(boss.health.hp < hp0, `hp: ${hp0} → ${boss.health.hp}`);
  world.dispose();
});

test('reiniciar la escena restaura la vida y las entidades', async () => {
  const world = await arena();
  world.query('#boss')[0].health.kill();
  await world.loadScene(demoURL('scenes/arena.json'));
  await world.whenSettled();
  assertEq(world.query('#boss')[0].health.hp, 20);
  assertEq(world.query('#player')[0].health.hp, 5);
  assertEq(world.entities.length, 15);
  world.dispose();
});
