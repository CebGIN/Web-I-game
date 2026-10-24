import { test, assert, assertEq } from './test-runner.js';
import { newWorld, steps, count } from './helpers.js';
import { RenderSystem } from '../src/js/index.js';
import { GameProjectile } from '../src/js/game/projectile.js';

const ARENA = new URL('../src/scenes/arena.json', import.meta.url).href;
const PROJECTILE = new URL('../src/prefabs/projectile.json', import.meta.url).href;

async function arena() {
  const world = newWorld();
  world.use(new RenderSystem());
  await world.loadScene(ARENA);
  // La ruta por defecto del prefab es relativa a la página del juego; en los tests la página es otra.
  world.query('#boss')[0].getComponent('game-boss-ai').setAttribute('projectile-prefab', PROJECTILE);
  return world;
}

test('victoria: al bajar el HP del jefe a 0 se emite boss-defeated', async () => {
  const world = await arena();
  const won = count(world, 'boss-defeated');
  const boss = world.query('#boss')[0];
  boss.health.kill();
  assertEq(won.n, 1);
  assert(won.last.entity === boss);
  world.dispose();
});

test('derrota: al bajar el HP del jugador a 0 se emite player-died', async () => {
  const world = await arena();
  const lost = count(world, 'player-died');
  world.query('#player')[0].health.kill();
  assertEq(lost.n, 1);
  world.dispose();
});

test('el jefe cambia de fase al cruzar los umbrales de vida', async () => {
  const world = await arena();
  const phases = [];
  world.addEventListener('boss-phase', (e) => phases.push(e.detail.phase));
  const h = world.query('#boss')[0].health;
  h.damage(7);   // 13/20 = 0.65 → fase 2
  steps(world, 10);   // pasa la invulnerabilidad del jefe (120 ms)
  h.damage(7);   // 6/20 = 0.30 → fase 3
  assertEq(phases.join(), '2,3');
  world.dispose();
});

test('reinicio: volver a cargar la escena restaura la vida y las entidades', async () => {
  const world = await arena();
  world.query('#boss')[0].health.kill();
  world.query('#player')[0].health.damage(2);
  await world.loadScene(ARENA);
  assertEq(world.entities.length, 15);
  assertEq(world.query('#boss')[0].health.hp, 20);
  assertEq(world.query('#player')[0].health.hp, 5);
  world.dispose();
});

test('recoger una moneda emite picked y destruye el pickup', async () => {
  const world = await arena();
  const picked = count(world, 'picked');
  const coin = world.query('#coin-1')[0], player = world.query('#player')[0];
  player.x = coin.x - 4; player.y = coin.y - 4;
  steps(world, 2);
  assertEq(picked.n, 1);
  assertEq(picked.last.kind, 'score');
  assert(!coin.isConnected, 'la moneda se destruyó');
  world.dispose();
});

test('el jugador se mueve con el input y las paredes lo frenan', async () => {
  const world = await arena();
  world.input.bind({ left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], attack: ['Space'] });
  const p = world.query('#player')[0];
  const x0 = p.x;
  world.input.keyDown('ArrowRight');
  steps(world, 10);
  assert(p.x > x0 + 20, `se movió a la derecha (x=${p.x})`);
  world.input.keyUp('ArrowRight');
  world.input.keyDown('ArrowLeft');
  steps(world, 200);
  assert(p.x >= 32 - 0.01, `la pared oeste lo detiene (x=${p.x})`);
  world.dispose();
});

test('input: pressed se consume una sola vez por paso y blur limpia teclas', () => {
  const world = newWorld({ systems: false });
  world.input.bind({ attack: ['Space'] });
  world.input.keyDown('Space');
  assert(world.input.pressed('attack') && world.input.down('attack'));
  world.step();
  assert(!world.input.pressed('attack') && world.input.down('attack'));
  world.input.reset();
  assert(!world.input.down('attack'));
  world.dispose();
});

test('el jugador ataca con la acción y daña al jefe', async () => {
  const world = await arena();
  world.input.bind({ left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], attack: ['Space'] });
  const p = world.query('#player')[0], boss = world.query('#boss')[0];
  boss.x = p.x + 40; boss.y = p.y - 18;
  boss.getComponent('game-boss-ai').fixedUpdate = () => {};   // quieto para el test
  world.input.keyDown('ArrowRight'); world.step(); world.input.keyUp('ArrowRight');
  world.input.keyDown('Space');
  steps(world, 6);
  assertEq(boss.health.hp, 19);
  world.dispose();
});

test('los proyectiles se crean por prefab y respetan el límite de 30', async () => {
  const world = await arena();
  const before = GameProjectile.count;
  const p = await world.instantiate(PROJECTILE, { x: 100, y: 100 });
  assertEq(GameProjectile.count, before + 1);
  world.destroy(p); world.step();
  assertEq(GameProjectile.count, before);
  for (let i = 0; i < 40 && GameProjectile.canSpawn; i++) await world.instantiate(PROJECTILE, { x: 200, y: 200 });
  assertEq(GameProjectile.count + GameProjectile.pending, GameProjectile.MAX);
  world.clear();
  world.dispose();
});

test('un proyectil que impacta al jugador le hace daño y se destruye', async () => {
  const world = await arena();
  const p = world.query('#player')[0];
  const proj = await world.instantiate(PROJECTILE, { x: p.x + 4, y: p.y + 4 });
  steps(world, 2);
  assertEq(p.health.hp, 4);
  assert(!proj.isConnected, 'proyectil destruido');
  world.dispose();
});

test('pausa: detiene la simulación y las animaciones', async () => {
  const world = await arena();
  const sprite = world.query('#player')[0].sprite;
  world.pause();
  world.step();                     // el render corre aunque esté en pausa
  const f = world.frame;
  world._tick(0); world._tick(200);
  assertEq(world.frame, f, 'sin simulación');
  assert(sprite.paused, 'sprite pausado');
  world.resume();
  world.step();
  assert(!sprite.paused, 'sprite reanudado');
  world.dispose();
});

test('el jefe elige ataques y se mueve sin errores durante 20 s simulados', async () => {
  const world = await arena();
  const err = console.error; let errors = 0; console.error = () => { errors++; };
  try {
    world.query('#player')[0].health.setAttribute('max', 9999);
    world.query('#player')[0].health.reset();
    const states = new Set();
    let peak = 0;
    for (let i = 0; i < 1200; i++) {
      world.step();
      states.add(world.query('#boss')[0].getComponent('game-boss-ai').state);
      // instantiate() usa fetch: necesita una tarea real, no solo microtasks.
      if (i % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      peak = Math.max(peak, GameProjectile.count);
    }
    assert(states.has('telegraph') && states.size >= 4, `estados vistos: ${[...states]}`);
    assert(peak > 0, 'el jefe debería haber disparado proyectiles');
    assert(peak <= GameProjectile.MAX, `límite de proyectiles (pico ${peak})`);
    assertEq(errors, 0, 'errores en consola:');
  } finally {
    console.error = err;
    world.clear();
    world.dispose();
  }
});
