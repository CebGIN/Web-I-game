// Lógica pura del editor de sprites (sin DOM): la usan la UI y los tests.
/** Construye el recurso a exportar. Pura: la usan la UI y los tests. */
export function buildResource({ id, src, cellWidth, cellHeight, animations }) {
  const out = {};
  for (const a of animations) {
    if (!a.name) throw new Error('Cada animación necesita un nombre.');
    if (out[a.name]) throw new Error(`Nombre de animación repetido: "${a.name}".`);
    if (a.to < a.from) throw new Error(`En "${a.name}", "hasta" no puede ser menor que "desde".`);
    out[a.name] = { row: a.row, from: a.from, to: a.to, fps: a.fps, loop: a.loop };
  }
  if (!id) throw new Error('El recurso necesita un id.');
  return { format: 'sprite-resource', version: 1, id, src, cellWidth, cellHeight, animations: out };
}
