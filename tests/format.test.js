import { test, assert, assertEq } from './test-runner.js';
import '../src/js/index.js';
import '../demo/js/gameplay.js';
import {
  validateScene, validateObjectFragment, validateComponentFragment, SceneValidationError,
} from '../src/js/engine/validation.js';

const fails = (fn, check) => {
  let error = null;
  try { fn(); } catch (e) { error = e; }
  assert(error, 'se esperaba un error de validación');
  if (check) check(error);
};

test('un game-scene mínimo es válido', () => {
  const json = { format: 'game-scene', version: 2, objects: [{ name: 'a', x: 0, y: 0 }] };
  validateScene(json);
  assertEq(json.objects.length, 1);
});

test('el formato viejo con root no es válido', () => {
  fails(() => validateScene({ format: 'game-scene', version: 1, root: { type: 'pyrus-world' } }), (e) => {
    assert(e instanceof SceneValidationError);
    assertEq(e.path, 'scene.version');
  });
});

test('los nombres de objeto deben ser únicos', () => {
  fails(() => validateScene({
    format: 'game-scene', version: 2,
    objects: [{ name: 'a' }, { name: 'a' }],
  }), (e) => assertEq(e.path, 'scene.objects[1].name'));
});

test('un componente desconocido falla con su ruta', () => {
  fails(() => validateScene({
    format: 'game-scene', version: 2,
    objects: [{ name: 'a', components: { bad: { type: 'no-existe' } } }],
  }), (e) => assertEq(e.path, 'scene.objects[0].components.bad.type'));
});

test('game-object es un documento válido', () => {
  const json = {
    format: 'game-object', version: 1,
    components: {
      health: { type: 'game-health', max: 3 },
      sprite: { type: 'pyrus-animated-sprite', src: './player.png' },
    },
  };
  validateObjectFragment(json);
  assertEq(json.components.health.max, 3);
});

test('game-component acepta src y animations', () => {
  const json = {
    format: 'game-component', version: 1, type: 'pyrus-animated-sprite',
    src: './player.png', 'cell-width': 32, 'cell-height': 32,
    animations: { idle: { row: 0, from: 0, to: 3, fps: 6 } },
  };
  validateComponentFragment(json);
  assertEq(json.animations.idle.to, 3);
});

test('animations solo se acepta en componentes que las declaran', () => {
  fails(() => validateComponentFragment({
    format: 'game-component', version: 1, type: 'game-health',
    animations: { idle: { row: 0, from: 0 } },
  }), (e) => assertEq(e.path, 'component.animations'));
});
