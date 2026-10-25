export const MAX_FRAME_DT = 0.25; // s: tope de un frame para evitar saltos
export const MAX_STEPS = 5;       // pasos fijos máximos por frame
export const STAGES = ['input', 'fixedUpdate', 'update', 'lateUpdate', 'render'];

/** Contrato de sistema (§6.1). Los sistemas concretos sobrescriben solo lo que usan. */
export class System {
  static name = 'system';
  stage = 'fixedUpdate'; // input | fixedUpdate | update | lateUpdate | render
  order = 0;
  init(world) {}
  fixedUpdate(world, dt) {}
  update(world, dt) {}
  lateUpdate(world, dt) {}
  render(world, dt) {}
  dispose() {}
}

/** Orden estable por stage, luego order, luego orden de registro. */
export function sortSystems(list) {
  return list.sort((a, b) =>
    STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage) || a.order - b.order || a._seq - b._seq);
}

/** Método que se invoca en cada stage (el stage `input` usa `update`). */
export const STAGE_METHOD = {
  input: 'update', fixedUpdate: 'fixedUpdate', update: 'update', lateUpdate: 'lateUpdate', render: 'render',
};
