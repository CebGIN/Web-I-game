import { test, assert, assertEq } from './test-runner.js';
import { newWorld, spawn, steps, count } from './helpers.js';

function duel({ invulnerability = 0, hp = 3, knockback = 0, duration = 120, cooldown = 0 } = {}) {
  const world = newWorld();
  const atkr = spawn(world, { id: 'a', x: 0, y: 0, comps: [
    ['game-character-body', { width: 20, height: 20, layer: 'player', mask: 'world' }],
    ['game-attack', { width: 30, height: 30, reach: 20, damage: 1, duration, cooldown, knockback, layer: 'player-attack', mask: 'enemy' }]] });
  const tgt = spawn(world, { id: 't', x: 25, y: 0, comps: [
    ['game-character-body', { width: 20, height: 20, layer: 'enemy', mask: 'world' }],
    ['game-health', { max: hp, invulnerability }]] });
  return { world, atkr, tgt, atk: atkr.getComponent('game-attack'), health: tgt.health };
}

test('el daño se aplica una sola vez por swing', () => {
  const { world, atk, health } = duel();
  assert(atk.attack('right'), 'attack() devuelve true');
  steps(world, 10);
  assertEq(health.hp, 2);
  world.dispose();
});

test('attack() falla en cooldown o si ya está atacando', () => {
  const { world, atk } = duel({ cooldown: 500 });
  assert(atk.attack('right'));
  assert(!atk.attack('right'), 'ya atacando');
  steps(world, 12);
  assert(!atk.attacking && !atk.attack('right'), 'en cooldown');
  steps(world, 30);
  assert(atk.attack('right'), 'listo tras el cooldown');
  world.dispose();
});

test('un nuevo swing vuelve a dañar', () => {
  const { world, atk, health } = duel();
  atk.attack('right'); steps(world, 12);
  atk.attack('right'); steps(world, 12);
  assertEq(health.hp, 1);
  world.dispose();
});

test('la invulnerabilidad ignora el daño y se descuenta en update', () => {
  const { world, health } = duel({ invulnerability: 500, hp: 5 });
  assert(health.damage(1) === true);
  assert(health.invulnerable);
  assert(health.damage(1) === false, 'ignorado');
  assertEq(health.hp, 4);
  steps(world, 40);
  assert(!health.invulnerable, 'terminó');
  assert(health.damage(1));
  world.dispose();
});

test('died se emite una sola vez', () => {
  const { world, health } = duel({ hp: 1 });
  const died = count(world, 'died'), change = count(world, 'health-change');
  health.damage(1);
  health.damage(1); health.kill();
  assertEq(died.n, 1);
  assert(health.dead);
  assertEq(change.n, 1);
  world.dispose();
});

test('el knockback modifica la velocidad del objetivo', () => {
  const { world, atk, tgt } = duel({ knockback: 300 });
  atk.attack('right');
  world.step();
  assert(tgt.body.velocity.x > 100, `velocity.x = ${tgt.body.velocity.x}`);
  world.dispose();
});

test('game-attack no daña a quien no está en su mask', () => {
  const { world, atk, health } = duel();
  health.gameObject.body.setAttribute('layer', 'friend');
  atk.attack('right'); steps(world, 5);
  assertEq(health.hp, 3);
  world.dispose();
});

test('heal respeta el máximo y reset restaura', () => {
  const { world, health } = duel({ hp: 4 });
  health.damage(2); health.heal(10);
  assertEq(health.hp, 4);
  health.kill(); health.reset();
  assert(!health.dead && health.hp === 4);
  world.dispose();
});
