import { test, assert, assertEq } from './test-runner.js';
import { newWorld, spawn, steps, count } from './helpers.js';

const near = (a, b, eps = 0.5) => Math.abs(a - b) <= eps;

test('AABB correcto con offsets', () => {
  const world = newWorld({ systems: false });
  const e = spawn(world, { x: 10, y: 20, comps: [['game-static-body', { width: 8, height: 6, 'offset-x': 3, 'offset-y': 4 }]] });
  const a = e.body.aabb;
  assertEq(`${a.x},${a.y},${a.w},${a.h}`, '13,24,8,6');
  world.dispose();
});

test('colisión sólida: resuelve el solapamiento y marca blocked', () => {
  const world = newWorld();
  spawn(world, { id: 'wall', x: 100, y: 0, comps: [['game-static-body', { width: 20, height: 100, layer: 'world' }]] });
  const p = spawn(world, { id: 'p', x: 85, y: 10, comps: [['game-character-body', { width: 20, height: 20, layer: 'player', mask: 'world' }]] });
  p.body.velocity.x = 100;
  world.step();
  assert(near(p.x, 80), `x debería quedar contra la pared (80), quedó ${p.x}`);
  assert(p.body.blocked.x && !p.body.blocked.y, 'blocked.x');
  assertEq(p.body.velocity.x, 0);
  world.dispose();
});

test('onFloor se marca al apoyarse sobre un sólido con gravedad', () => {
  const world = newWorld();
  world.setAttribute('gravity', 900);
  spawn(world, { id: 'floor', x: 0, y: 100, comps: [['game-static-body', { width: 200, height: 20, layer: 'world' }]] });
  const p = spawn(world, { id: 'p', x: 50, y: 60, comps: [['game-character-body', { width: 20, height: 20, layer: 'player', mask: 'world' }]] });
  steps(world, 60);
  assert(p.body.onFloor, 'onFloor');
  assert(near(p.y, 80, 1), `y esperado ≈80, fue ${p.y}`);
  world.dispose();
});

test('layer/mask filtra los pares', () => {
  const world = newWorld();
  spawn(world, { x: 30, y: 0, comps: [['game-static-body', { width: 20, height: 20, layer: 'a' }]] });
  const p = spawn(world, { x: 20, y: 0, comps: [['game-character-body', { width: 20, height: 20, layer: 'b', mask: 'c' }]] });
  world.step();
  assertEq(p.x, 20, 'no debe resolverse');
  world.dispose();
});

test('trigger-enter / trigger-exit al entrar, salir y desactivar', () => {
  const world = newWorld();
  const zone = spawn(world, { id: 'z', x: 100, y: 100, comps: [['game-trigger', { width: 40, height: 40, layer: 'sensor', mask: 'player' }]] });
  const p = spawn(world, { id: 'p', x: 0, y: 100, comps: [['game-character-body', { width: 20, height: 20, layer: 'player' }]] });
  const enter = count(world, 'trigger-enter'), exit = count(world, 'trigger-exit');
  world.step();
  assertEq(enter.n, 0);
  p.x = 110; world.step();
  assertEq(enter.n, 1, 'enter:');
  assert(enter.last.entity === zone && enter.last.other === p, 'detail');
  world.step();
  assertEq(enter.n, 1, 'no se repite');
  p.x = 0; world.step();
  assertEq(exit.n, 1, 'exit al salir:');
  p.x = 110; world.step();
  zone.getComponent('game-trigger').active = false;
  world.step();
  assertEq(exit.n, 2, 'exit al desactivar:');
  world.dispose();
});

test('trigger vs trigger no emite eventos', () => {
  const world = newWorld();
  const attrs = { width: 40, height: 40, layer: 'a', mask: '*' };
  spawn(world, { x: 0, y: 0, comps: [['game-trigger', attrs]] });
  spawn(world, { x: 10, y: 10, comps: [['game-trigger', attrs]] });
  const enter = count(world, 'trigger-enter');
  steps(world, 3);
  assertEq(enter.n, 0);
  world.dispose();
});

test('collision-enter / collision-exit entre sólidos', () => {
  const world = newWorld();
  spawn(world, { x: 100, y: 0, comps: [['game-static-body', { width: 20, height: 40, layer: 'world' }]] });
  const p = spawn(world, { x: 60, y: 0, comps: [['game-character-body', { width: 20, height: 20, layer: 'player', mask: 'world' }]] });
  const enter = count(world, 'collision-enter'), exit = count(world, 'collision-exit');
  p.body.velocity.x = 300;
  steps(world, 20);
  assertEq(enter.n, 2, 'un enter por cada cuerpo:');
  p.body.velocity.x = -300;
  steps(world, 20);
  assertEq(exit.n, 2, 'exit al separarse:');
  world.dispose();
});

test('PhysicsSystem integra velocidad y respeta max-speed', () => {
  const world = newWorld();
  const e = spawn(world, { x: 0, y: 0, comps: [['game-rigid-body', { width: 10, height: 10, 'gravity-scale': 0, 'max-speed': 60 }]] });
  e.body.velocity.x = 600;
  world.step();
  assert(near(e.x, 1, 0.01), `a 60 px/s en 1/60 s → 1 px (fue ${e.x})`);
  world.dispose();
});
