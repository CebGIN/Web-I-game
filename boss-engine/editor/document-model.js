// Modelo puro del editor para documentos `game-scene`.
// Una escena y un prefab comparten formato: solo cambia el tipo de raíz.

export const DOCUMENT_KINDS = Object.freeze({
  scene: 'game-world',
  prefab: Object.freeze(['game-object', 'scene-instance']),
});

/** @returns {'scene'|'prefab'|'invalid'} */
export function documentKind(json) {
  const type = json?.root?.type;
  if (type === 'game-world') return 'scene';
  if (type === 'game-object' || type === 'scene-instance') return 'prefab';
  return 'invalid';
}

/** Entidades que muestra el árbol plano: hijos de la escena o la raíz del prefab. */
export function documentEntities(json) {
  const kind = documentKind(json);
  if (kind === 'scene') return json?.root?.children ?? [];
  if (kind === 'prefab') return json?.root ? [json.root] : [];
  return [];
}

/** Carpeta convencional del proyecto para resolver recursos relativos. */
export function defaultBaseFolder(kind) {
  return kind === 'scene' ? 'scenes' : 'prefabs';
}

/** `resource` vive en el nodo, no en `attrs`; tolera documentos antiguos. */
export function nodeResource(node) {
  return node?.resource ?? node?.attrs?.resource ?? '';
}

/** Escribe el recurso en su ubicación canónica. */
export function setNodeResource(node, value) {
  if (!node) return;
  const resource = typeof value === 'string' ? value.trim() : '';
  if (node.attrs && 'resource' in node.attrs) {
    delete node.attrs.resource;
    if (!Object.keys(node.attrs).length) delete node.attrs;
  }
  if (resource) node.resource = resource;
  else delete node.resource;
}

/** Ruta que usa el editor de sprites; el recurso se guarda en src/resources/sprites/. */
export function spriteSource(fileName) {
  return `../../assets/sprites/${fileName}`;
}
