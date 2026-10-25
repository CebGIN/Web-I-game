import { System } from '../engine/scheduler.js';

/** Activa la escucha de teclado de `world.input` (el mapa de acciones lo configura la capa de juego). */
export class InputSystem extends System {
  static name = 'input';
  stage = 'input';
  order = 0;
  init(world) { this._world = world; world.input.attach(window); }
  dispose() { this._world?.input.detach(); }
}
