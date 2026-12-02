import './game.js';
import './reactive.js';
import '../../src/js/components/sprites.js';
import '../../src/js/components/bodies.js';
import '../../src/js/index.js';
import {
  InputSystem, PhysicsSystem, CollisionSystem, CameraSystem, RenderSystem, DebugSystem,
} from '../../src/js/index.js';

const world = document.querySelector('pyrus-world');

world.input.bind({
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'ArrowUp', 'KeyW'],
  ability: ['KeyJ', 'ShiftLeft', 'ShiftRight'],
});

world
  .use(new InputSystem())
  .use(new PhysicsSystem())
  .use(new CollisionSystem())
  .use(new CameraSystem({ target: '#cat', lerp: 8 }))
  .use(new RenderSystem())
  .use(new DebugSystem());

try {
  const result = await world.startWhenSettled();
  if (!result.ok) console.warn(`[platformer-html] escena parcial: ${result.errors.length} error(es)`);
} catch (err) {
  console.error(err);
  const box = document.querySelector('#error');
  box.hidden = false;
  box.textContent = String(err.message ?? err);
}

window.world = world;
