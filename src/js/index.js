// Punto de registro: importa todos los componentes para que customElements.define
// se ejecute antes de hidratar escenas. GameObject y GameWorld van primero (§4.3, orden de upgrade).
import './engine/game-object.js';
import './engine/game-world.js';
import './components/sprites.js';
import './components/bodies.js';

export { GameWorld } from './engine/game-world.js';
export { GameObject } from './engine/game-object.js';
export { GameComponent, defineComponent } from './engine/game-component.js';
export { registerComponent, listComponents, getRegisteredComponent } from './registry.js';
export { System } from './engine/scheduler.js';
export { SceneValidationError } from './engine/validation.js';
export { MaskCollision } from './components/bodies.js';
export { signal, computed, effect, batch, untrack } from './components/reactivity.js';
export { stringifyScene, loadDocumentData, loadScene, instantiate, worldToJSON } from './engine/scene-loader.js';
export { resolveUse, clearFragmentCache } from './engine/fragments.js';
export { InputSystem } from './engine/input.js';
export { PhysicsSystem, CollisionSystem } from './systems/physics.js';
export { CameraSystem } from './systems/camera-system.js';
export { RenderSystem } from './systems/render-system.js';
export { DebugSystem } from './systems/debug-system.js';
