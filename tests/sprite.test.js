import { test, assert, assertEq } from './test-runner.js';
import '../src/js/index.js';

test('play() no reinicia una animación no cíclica ya terminada', () => {
  const sprite = document.createElement('pyrus-animated-sprite');
  sprite.animations = { jump: { row: 0, from: 0, to: 1, fps: 10, loop: false } };
  sprite.play('jump');
  sprite._advance(1000);
  assertEq(sprite.currentFrame, 1);
  assert(!sprite.isPlaying, 'terminó');

  sprite.play('jump');
  assertEq(sprite.currentFrame, 1, 'no vuelve al inicio');
  assert(!sprite.isPlaying, 'sigue detenida');

  sprite.play('jump', { restart: true });
  assertEq(sprite.currentFrame, 0, 'restart sí reinicia');
  assert(sprite.isPlaying, 'restart reproduce');
  sprite.stop();
});

test('flip conserva el reflejo del atributo', () => {
  const sprite = document.createElement('pyrus-animated-sprite');
  sprite.flip = true;
  assert(sprite.flip && sprite.hasAttribute('flip'));
  sprite.flip = false;
  assert(!sprite.flip && !sprite.hasAttribute('flip'));
});

test('un descriptor sin to/fps usa los defaults', () => {
  const sprite = document.createElement('pyrus-animated-sprite');
  sprite.animations = { idle: { row: 0, from: 2 } };
  sprite.play('idle');
  sprite._advance(500);
  assertEq(sprite.currentFrame, 2);
  assert(sprite.isPlaying);
  sprite.stop();
});

test('un sprite animado sin animation dibuja el primer frame o (0,0)', () => {
  const sprite = document.createElement('pyrus-animated-sprite');
  sprite.sheetReady = true;
  const calls = [];
  sprite._drawCell = (col, row) => calls.push([col, row]);
  sprite.animations = { idle: { row: 2, from: 3 } };
  sprite._redraw();
  assertEq(JSON.stringify(calls.at(-1)), JSON.stringify([3, 2]));
  sprite.animations = {};
  sprite._redraw();
  assertEq(JSON.stringify(calls.at(-1)), JSON.stringify([0, 0]));
});

test('pyrus-animated-sprite acepta animaciones como dato del fragmento', () => {  const sprite = document.createElement('pyrus-animated-sprite');
  sprite.applyFragment({
    type: 'pyrus-animated-sprite',
    src: './jugador.png',
    'cell-width': 32,
    'cell-height': 32,
    animations: { idle: { row: 0, from: 0, to: 2, fps: 6 } },
  });
  assertEq(sprite.getAttribute('src'), './jugador.png');
  assertEq(sprite.animations.idle.to, 2);
});
