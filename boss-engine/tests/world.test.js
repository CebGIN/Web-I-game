import { test, assert, assertEq, assertRejects } from './test-runner.js';
import { newWorld, spawn } from './helpers.js';
import { GameComponent, defineComponent, System, SceneValidationError } from '../src/js/index.js';

test('registro: GameWorld y GameObject están definidos', () => {
  assert(customElements.get('game-world') && customElements.get('game-object'));
});

test('start/stop no duplican requestAnimationFrame', () => {
  const world = newWorld({ systems: false });
  const orig = globalThis.requestAnimationFrame;
  let calls = 0;
  globalThis.requestAnimationFrame = (f) => { calls++; return orig(f); };
  try {
    world.start(); world.start();
    assertEq(calls, 1, 'rAF tras start() doble:');
    assert(world.running);
    world.stop();
    assert(!world.running);
  } finally { globalThis.requestAnimationFrame = orig; world.dispose(); }
});

test('pause/resume conservan el estado y reinician el acumulador', () => {
  const world = newWorld({ systems: false });
  const ev = [];
  world.addEventListener('world-paused', () => ev.push('paused'));
  world.addEventListener('world-resumed', () => ev.push('resumed'));
  world.step(); world.step();
  world._acc = 0.01;
  world.pause();
  assert(world.paused);
  assertEq(world.frame, 2);
  world.resume();
  assertEq(world._acc, 0);
  assertEq(ev.join(), 'paused,resumed');
  world.dispose();
});

test('step avanza exactamente un paso (incluso en pausa)', () => {
  const world = newWorld({ systems: false });
  world.pause();
  world.step();
  assertEq(world.frame, 1);
  assert(Math.abs(world.time - 1 / 60) < 1e-9);
  world.dispose();
});

test('un frame no simula si el mundo está en pausa', () => {
  const world = newWorld({ systems: false });
  world.pause();
  world._tick(0); world._tick(500);
  assertEq(world.frame, 0);
  world.resume();
  world._tick(0); world._tick(100);
  assert(world.frame > 0, 'debería simular al reanudar');
  world.dispose();
});

test('un frame largo se limita (MAX_STEPS) y no acumula', () => {
  const world = newWorld({ systems: false });
  world._tick(0); world._tick(10000);
  assertEq(world.frame, 5);
  assertEq(world._acc, 0);
  world.dispose();
});

test('destroy diferido elimina la entidad al final del paso', () => {
  const world = newWorld({ systems: false });
  const e = spawn(world, { id: 'a' });
  world.destroy(e);
  assert(e.isConnected, 'sigue conectada antes del paso');
  world.step();
  assert(!e.isConnected, 'eliminada al final del paso');
  world.dispose();
});

test('destroy immediate elimina en el acto y emite entity-destroyed', () => {
  const world = newWorld({ systems: false });
  const e = spawn(world, { id: 'a' });
  let got = null;
  world.addEventListener('entity-destroyed', (ev) => { got = ev.detail.entity; });
  world.destroy(e, { immediate: true });
  assert(!e.isConnected && got === e);
  world.dispose();
});

test('componentes: alta/baja registra y emite component-added/removed', () => {
  const world = newWorld({ systems: false });
  const e = spawn(world, { id: 'a', comps: [['game-health', { max: 3 }]] });
  assertEq(e.components.length, 1);
  assert(e.health && e.health.max === 3);
  const log = [];
  e.addEventListener('component-added', () => log.push('add'));
  e.addEventListener('component-removed', () => log.push('rm'));
  e.addComponent('game-trigger', { name: 'zone' });
  assert(e.hasComponent('zone'), 'getComponent por name');
  assert(e.getComponent('game-trigger') === e.getComponent('zone'), 'por tag y por name');
  e.removeComponent('zone');
  assertEq(e.components.length, 1);
  assertEq(log.join(), 'add,rm');
  world.dispose();
});

test('orden de hooks: input → fixedUpdate comp → sistemas → update → late → render', () => {
  const log = [];
  const mk = (stage, label) => class extends System { static name = label; stage = stage; order = 0;
    update() { log.push(label); } fixedUpdate() { log.push(label); } lateUpdate() { log.push(label); } render() { log.push(label); } };
  class Probe extends GameComponent {
    static schema = { tag: 'test-probe', category: 'test', attributes: {} };
    fixedUpdate() { log.push('c.fixed'); } update() { log.push('c.update'); } lateUpdate() { log.push('c.late'); }
  }
  defineComponent(Probe);
  const world = newWorld({ systems: false });
  world.use(new (mk('render', 's.render'))()).use(new (mk('lateUpdate', 's.late'))()).use(new (mk('update', 's.update'))())
    .use(new (mk('fixedUpdate', 's.fixed'))()).use(new (mk('input', 's.input'))());
  spawn(world, { comps: [['test-probe']] });
  world.step();
  assertEq(log.join(), 's.input,c.fixed,s.fixed,c.update,s.update,c.late,s.late,s.render');
  world.dispose();
});

test('un error en un sistema no congela el loop', () => {
  class Boom extends System { static name = 'boom'; stage = 'update'; update() { throw new Error('boom'); } }
  const world = newWorld({ systems: false });
  world.use(new Boom());
  const orig = console.error; console.error = () => {};
  try { world.step(); world.step(); } finally { console.error = orig; }
  assertEq(world.frame, 2);
  world.dispose();
});

test('sistemas duplicados se reemplazan', () => {
  class S extends System { static name = 'dup'; }
  const world = newWorld({ systems: false });
  const warn = console.warn; console.warn = () => {};
  try { world.use(new S()).use(new S()); } finally { console.warn = warn; }
  assertEq(world.systems.length, 1);
  world.dispose();
});

test('un game-object anidado es rechazado por el validador con su ruta', async () => {
  const world = newWorld({ systems: false });
  const scene = { format: 'game-scene', version: 1, root: { type: 'game-world', children: [
    { type: 'game-object', attrs: { id: 'a' }, children: [{ type: 'game-object' }] }] } };
  await assertRejects(world.loadSceneData(scene), (err) => {
    assert(err instanceof SceneValidationError, 'tipo de error');
    assertEq(err.path, 'root.children[0].children');
  });
  world.dispose();
});
