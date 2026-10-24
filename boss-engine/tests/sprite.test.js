import { test, assert, assertEq } from './test-runner.js';
import '../src/js/index.js';

test('play() no reinicia una animación no cíclica ya terminada (A2)', () => {
  const sprite = document.createElement('animated-sprite');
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

test('flip conserva el reflejo del atributo de la A2', () => {
  const sprite = document.createElement('animated-sprite');
  sprite.flip = true;
  assert(sprite.flip && sprite.hasAttribute('flip'));
  sprite.flip = false;
  assert(!sprite.flip && !sprite.hasAttribute('flip'));
});

test('descriptor sin to/fps usa los defaults de la A2', () => {
  const sprite = document.createElement('animated-sprite');
  sprite.animations = { idle: { row: 0, from: 2 } };
  sprite.play('idle');
  sprite._advance(500);
  assertEq(sprite.currentFrame, 2);
  assert(sprite.isPlaying);
  sprite.stop();
});
