import { test, assert, assertEq } from './test-runner.js';
import { newWorld, spawn, fixtureURL, settle, captureErrors } from './helpers.js';
import { GameComponent } from '../src/js/index.js';

class TestSlow extends GameComponent {
  static schema = { tag: 'test-slow', category: 'test', attributes: {}, data: {} };
  onInit() {
    if (this._released) return;
    return new Promise((resolve) => { this._release = resolve; });
  }
  release() { this._released = true; this._release?.(); }
}
if (!customElements.get('test-slow')) customElements.define('test-slow', TestSlow);

test('la escena espera a que todos los objetos terminen', async () => {
  const world = newWorld();
  const slow = spawn(world, { id: 'slow', comps: [['test-slow']] });
  assertEq(world.getAttribute('data-state'), 'loading');
  let settled = false;
  const done = world.whenSettled().then((r) => { settled = true; return r; });
  await settle();
  assert(!settled, 'todavía no terminó');
  assertEq(world.activeEntities.length, 0);
  slow.getComponent('test-slow').release();
  const result = await done;
  assert(result.ok);
  assertEq(world.getAttribute('data-state'), 'ready');
  assertEq(world.activeEntities.length, 1);
  world.dispose();
});

test('un use roto elimina el objeto y deja la escena parcial', async () => {
  const world = newWorld();
  const errors = captureErrors();
  try {
    await world.loadDocumentData({
      format: 'game-scene', version: 2,
      objects: [
        { name: 'ok', x: 0, y: 0 },
        { name: 'roto', use: './no-existe.json' },
      ],
    }, fixtureURL('minimal-scene.json'));
    const result = await world.whenSettled();
    assert(!result.ok);
    assertEq(world.entities.length, 1);
    assertEq(world.query('#roto').length, 0);
    assertEq(world.getAttribute('data-state'), 'partial');
    assert(errors.errors.some((args) => String(args[0]).includes('"roto"')), 'error con el nombre del objeto');
  } finally { errors.restore(); }
  world.dispose();
});

test('una imagen faltante elimina el objeto y lo reporta', async () => {
  const world = newWorld();
  const errors = captureErrors();
  try {
    await world.loadDocumentData({
      format: 'game-object', version: 1,
      components: {
        sprite: { type: 'pyrus-animated-sprite', src: './missing.png' },
      },
    }, fixtureURL('minimal-scene.json'));
    const result = await world.whenSettled();
    assert(!result.ok);
    assertEq(world.entities.length, 0);
    assertEq(world.getAttribute('data-state'), 'partial');
    assert(errors.errors.some((args) => String(args[0]).includes('failed')), 'error de carga');
  } finally { errors.restore(); }
  world.dispose();
});

test('los sistemas saltean entidades que todavía no están listas', async () => {
  const world = newWorld({ systems: true });
  const slow = spawn(world, {
    id: 'slow',
    comps: [['pyrus-character-body', { width: 10, height: 10 }], ['test-slow']],
  });
  const body = slow.body;
  body.velocity.x = 100;
  for (let i = 0; i < 5; i++) world.step();
  assertEq(slow.x, 0, 'no se simuló mientras cargaba');
  await settle();
  slow.getComponent('test-slow').release();
  await slow.whenSettled();
  for (let i = 0; i < 5; i++) world.step();
  assert(slow.x > 0, `debería moverse después de estar listo (x=${slow.x})`);
  assertEq(world.activeEntities.length, 1);
  world.dispose();
});
