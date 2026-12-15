// Modelo puro de documentos del editor. El JSON es la fuente de verdad.
// No usa el DOM ni el runtime: las mutaciones devuelven copias nuevas.

export const SCENE = 'game-scene';
export const OBJECT = 'game-object';
export const COMPONENT = 'game-component';

export function detectKind(doc) {
  if (doc?.format === SCENE) return 'scene';
  if (doc?.format === OBJECT) return 'object';
  if (doc?.format === COMPONENT) return 'component';
  return null;
}

export function entitiesOf(doc) {
  const kind = detectKind(doc);
  if (kind === 'scene') return doc.objects ?? [];
  if (kind === 'object') return [doc];
  return [];
}

export function entityAt(doc, index) {
  return entitiesOf(doc)[index] ?? null;
}

export function objectNames(doc) {
  return entitiesOf(doc).map((n) => n.name).filter(Boolean);
}

export function uniqueName(base, used) {
  const clean = String(base || 'objeto').trim() || 'objeto';
  if (!used.has(clean)) return clean;
  for (let i = 2; ; i++) if (!used.has(`${clean}-${i}`)) return `${clean}-${i}`;
}

export const clone = (value) => structuredClone(value);
export const serializeDoc = (doc) => `${JSON.stringify(doc, null, 2)}\n`;

export function createScene({ id = 'escena', world = {} } = {}) {
  return {
    format: SCENE,
    version: 2,
    id,
    world: { width: 960, height: 540, gravity: 0, 'fixed-hz': 60, ...world },
    objects: [],
  };
}

export function createObject({ name = 'objeto' } = {}) {
  return { format: OBJECT, version: 1, name, components: {} };
}

export function createComponent({
  type = 'pyrus-animated-sprite', src = '', cellWidth = 32, cellHeight = 32, animations = {},
} = {}) {
  const doc = { format: COMPONENT, version: 1, type };
  if (src) doc.src = src;
  doc['cell-width'] = cellWidth;
  doc['cell-height'] = cellHeight;
  if (animations && Object.keys(animations).length) doc.animations = animations;
  return doc;
}

/** Aplica una mutación al objeto `index`. Devuelve un documento nuevo. */
export function updateEntity(doc, index, mutate) {
  const kind = detectKind(doc);
  const copy = clone(doc);
  if (kind === 'scene') {
    const node = copy.objects?.[index];
    if (!node) return doc;
    mutate(node);
    return copy;
  }
  if (kind === 'object' && index === 0) {
    mutate(copy);
    return copy;
  }
  return doc;
}

export function setObjectProp(doc, index, key, value) {
  return updateEntity(doc, index, (node) => {
    if (value === undefined || value === null) delete node[key];
    else node[key] = value;
  });
}

export function renameObject(doc, index, name) {
  return updateEntity(doc, index, (node) => {
    const used = new Set(objectNames(doc).filter((n) => n !== node.name));
    node.name = uniqueName(name, used);
  });
}

export function addObject(doc, node) {
  if (detectKind(doc) !== 'scene') return { doc, index: -1 };
  const copy = clone(doc);
  const used = new Set(objectNames(copy));
  const name = uniqueName(node.name, used);
  copy.objects.push({ ...node, name });
  return { doc: copy, index: copy.objects.length - 1 };
}

export function removeObjects(doc, indexes) {
  if (detectKind(doc) !== 'scene') return doc;
  const drop = new Set(indexes);
  const copy = clone(doc);
  copy.objects = copy.objects.filter((_, i) => !drop.has(i));
  return copy;
}

export function duplicateObjects(doc, indexes) {
  if (detectKind(doc) !== 'scene') return { doc, indexes: [] };
  const copy = clone(doc);
  const used = new Set(objectNames(copy));
  const added = [];
  for (const index of indexes) {
    const source = copy.objects[index];
    if (!source) continue;
    const node = clone(source);
    node.name = uniqueName(source.name ?? 'objeto', used);
    used.add(node.name);
    if (typeof node.x === 'number') node.x += 16;
    if (typeof node.y === 'number') node.y += 16;
    copy.objects.push(node);
    added.push(copy.objects.length - 1);
  }
  return { doc: copy, indexes: added };
}

export function sceneWorld(doc, fallback = {}) {
  return { ...fallback, ...(doc?.world ?? {}) };
}

export function setWorld(doc, key, value) {
  if (detectKind(doc) !== 'scene') return doc;
  const copy = clone(doc);
  copy.world ??= {};
  if (value === undefined || value === null || value === '') delete copy.world[key];
  else copy.world[key] = value;
  return copy;
}

export function localComponents(doc, index) {
  const node = entityAt(doc, index);
  return node?.components ?? {};
}

export function nextComponentName(doc, index, base) {
  const used = new Set(Object.keys(localComponents(doc, index)));
  return uniqueName(base, used);
}

export function addComponent(doc, index, type, name = type) {
  let assigned = null;
  const next = updateEntity(doc, index, (node) => {
    node.components ??= {};
    assigned = uniqueName(name, new Set(Object.keys(node.components)));
    node.components[assigned] = { type };
  });
  return { doc: next, name: assigned };
}

export function removeComponent(doc, index, name, { inherited = false } = {}) {
  return updateEntity(doc, index, (node) => {
    node.components ??= {};
    if (inherited) node.components[name] = null;
    else delete node.components[name];
  });
}

/** Escribe un override local de un componente. `value === undefined` borra el campo. */
export function setComponentProp(doc, index, name, type, key, value) {
  return updateEntity(doc, index, (node) => {
    node.components ??= {};
    const comp = node.components[name] && node.components[name] !== null
      ? node.components[name]
      : { type };
    if (!comp.type) comp.type = type;
    if (value === undefined || value === null) delete comp[key];
    else comp[key] = value;
    node.components[name] = comp;
  });
}

export function removeComponentOverride(doc, index, name) {
  return updateEntity(doc, index, (node) => {
    if (!node.components) return;
    delete node.components[name];
    if (!Object.keys(node.components).length) delete node.components;
  });
}

/** Extrae un objeto inline a un `game-object` reutilizable. */
export function buildPrefab(objectNode, { name = '' } = {}) {
  const node = clone(objectNode);
  delete node.x;
  delete node.y;
  const prefab = {
    format: OBJECT,
    version: 1,
    ...(name ? { name } : {}),
  };
  if (node.use) prefab.use = node.use;
  if (node.rotation) prefab.rotation = node.rotation;
  if (node.scale !== undefined && node.scale !== 1) prefab.scale = node.scale;
  if (node['z-index']) prefab['z-index'] = node['z-index'];
  if (node.hidden) prefab.hidden = true;
  if (node.components && Object.keys(node.components).length) prefab.components = clone(node.components);
  return prefab;
}

/** Convierte un nodo inline en una instancia que referencia un `game-object`. */
export function instanceOfPrefab(objectNode, use) {
  const node = clone(objectNode);
  const instance = { name: node.name, use };
  for (const key of ['x', 'y', 'rotation', 'scale', 'z-index', 'hidden']) {
    if (node[key] !== undefined) instance[key] = node[key];
  }
  return instance;
}
