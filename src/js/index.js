// Punto de registro: importa todos los componentes para que customElements.define
// se ejecute antes de hidratar escenas. GameObject y GameWorld van primero (§4.3, orden de upgrade).
import './engine/game-object.js';
import './engine/game-world.js';
import './components/sprites/animated-sprite.js';
import './components/sprites/static-sprite.js';
import './components/bodies/game-static-body.js';
import './components/bodies/game-character-body.js';
import './components/bodies/game-rigid-body.js';
import './components/bodies/game-trigger.js';
import './components/bodies/game-attack.js';
import './components/bodies/game-pickup.js';
import './components/gameplay/game-health.js';
import './components/gameplay/game-animation-state.js';

export { GameWorld } from './engine/game-world.js';
export { GameObject } from './engine/game-object.js';
export { GameComponent, defineComponent } from './engine/game-component.js';
export { System } from './engine/scheduler.js';
export { SceneValidationError } from './engine/validation.js';
export { stringifyScene, loadDocumentData, loadScene, instantiate, worldToJSON } from './engine/scene-loader.js';
export { resolveUse, clearFragmentCache } from './engine/fragments.js';
export { InputSystem } from './systems/input-system.js';
export { PhysicsSystem } from './systems/physics-system.js';
export { CollisionSystem } from './systems/collision-system.js';
export { CombatSystem } from './systems/combat-system.js';
export { CameraSystem } from './systems/camera-system.js';
export { RenderSystem } from './systems/render-system.js';
export { DebugSystem } from './systems/debug-system.js';
