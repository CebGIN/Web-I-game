export const SCENE_VERSION = 2;
export const FRAGMENT_VERSION = 1;

export class SceneValidationError extends Error {
  constructor(path, message) {
    super(`${path}: ${message}`);
    this.name = 'SceneValidationError';
    this.path = path;
    this.detail = message;
  }
}

const fail = (path, msg) => { throw new SceneValidationError(path, msg); };
const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
const OBJECT_ATTRS = new Set(['x', 'y', 'rotation', 'scale', 'z-index', 'hidden']);
const OBJECT_META = new Set(['name', 'use', 'components', 'format', 'version', 'extra']);
const COMPONENT_META = new Set(['type', 'use', 'animations', 'format', 'version', 'name', 'extra']);
const WORLD_KEYS = new Set(['width', 'height', 'gravity', 'fixed-hz', 'view-width', 'view-height']);

/** Valida `format` y `version` de un documento. */
export function validateEnvelope(json, format, version, label = '$') {
  if (!isObject(json)) fail(label, 'el documento debe ser un objeto JSON');
  if (json.format !== format) fail(`${label}.format`, `se esperaba "${format}" y llegó ${JSON.stringify(json.format)}`);
  if (json.version !== version) fail(`${label}.version`, `se esperaba la versión ${version}`);
}

export function validateWorld(world, path = 'world') {
  if (world === undefined) return;
  if (!isObject(world)) fail(path, 'debe ser un objeto');
  for (const [key, value] of Object.entries(world)) {
    if (!WORLD_KEYS.has(key)) fail(`${path}.${key}`, `propiedad de mundo desconocida "${key}"`);
    if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${path}.${key}`, 'debe ser un número');
    if ((key === 'width' || key === 'height' || key === 'fixed-hz') && value <= 0) fail(`${path}.${key}`, 'debe ser > 0');
  }
}

/** Documento `game-scene` completo. */
export function validateScene(json, label = 'scene', ctx = makeCtx()) {
  validateEnvelope(json, 'game-scene', SCENE_VERSION, label);
  if (json.id !== undefined && typeof json.id !== 'string') fail(`${label}.id`, 'debe ser un string');
  if (json.world !== undefined) validateWorld(json.world, `${label}.world`);
  if (!Array.isArray(json.objects)) fail(`${label}.objects`, 'debe ser un arreglo');
  const names = new Set();
  json.objects.forEach((node, i) => {
    validateObjectNode(node, `${label}.objects[${i}]`, ctx, { requireName: true });
    if (names.has(node.name)) fail(`${label}.objects[${i}].name`, `nombre duplicado "${node.name}"`);
    names.add(node.name);
  });
  return json;
}

/** Documento `game-object` cargable como escena mínima. */
export function validateObjectFragment(json, label = 'object', ctx = makeCtx()) {
  validateEnvelope(json, 'game-object', FRAGMENT_VERSION, label);
  validateObjectNode(json, label, ctx, { requireName: false, isFragment: true });
  return json;
}

/** Documento `game-component` usado por `use`; no es cargable solo. */
export function validateComponentFragment(json, label = 'component', ctx = makeCtx()) {
  validateEnvelope(json, 'game-component', FRAGMENT_VERSION, label);
  if (json.type !== undefined && (typeof json.type !== 'string' || !json.type)) fail(`${label}.type`, 'debe ser un string');
  if (json.use !== undefined && (typeof json.use !== 'string' || !json.use)) fail(`${label}.use`, 'debe ser un string');
  if (json.type) validateComponentProps(json, label, ctx, json.type);
  else {
    if (json.animations !== undefined) validateAnimations(json.animations, `${label}.animations`);
    for (const key of Object.keys(json)) {
      if (COMPONENT_META.has(key)) continue;
      const value = json[key];
      if (!['string', 'number', 'boolean'].includes(typeof value)) fail(`${label}.${key}`, 'el valor debe ser string, number o boolean');
    }
  }
  return json;
}

export function validateObjectNode(node, path, ctx = makeCtx(), { requireName = false, isFragment = false } = {}) {
  if (!isObject(node)) fail(path, 'debe ser un objeto');
  if (requireName && (typeof node.name !== 'string' || !node.name)) fail(`${path}.name`, 'falta el nombre del objeto');
  if (node.name !== undefined && (typeof node.name !== 'string' || !node.name)) fail(`${path}.name`, 'debe ser un string no vacío');
  if (node.use !== undefined && (typeof node.use !== 'string' || !node.use)) fail(`${path}.use`, 'debe ser un string');
  for (const [key, value] of Object.entries(node)) {
    if (OBJECT_META.has(key)) continue;
    if (!OBJECT_ATTRS.has(key)) { ctx.warn(`${path}.${key}`, `propiedad de objeto desconocida "${key}"`); continue; }
    checkScalar(value, `${path}.${key}`);
  }
  if (node.components !== undefined) {
    if (!isObject(node.components)) fail(`${path}.components`, 'debe ser un objeto');
    for (const [name, comp] of Object.entries(node.components)) {
      if (!name) fail(`${path}.components`, 'el nombre del componente no puede estar vacío');
      if (comp === null) continue;
      validateComponentNode(comp, `${path}.components.${name}`, ctx, { requireType: true });
    }
  }
  if (isFragment && node.format === undefined) fail(`${path}.format`, 'falta el formato');
  return node;
}

export function validateComponentNode(node, path, ctx = makeCtx(), { requireType = true } = {}) {
  if (!isObject(node)) fail(path, 'debe ser un objeto');
  if (requireType && (typeof node.type !== 'string' || !node.type)) fail(`${path}.type`, 'falta el tipo del componente');
  if (node.type !== undefined && (typeof node.type !== 'string' || !node.type)) fail(`${path}.type`, 'debe ser un string');
  if (node.use !== undefined && (typeof node.use !== 'string' || !node.use)) fail(`${path}.use`, 'debe ser un string');
  if (node.name !== undefined) fail(`${path}.name`, 'el nombre del componente va en la clave del mapa, no en el nodo');
  if (node.type) validateComponentProps(node, path, ctx, node.type);
  else if (node.animations !== undefined) validateAnimations(node.animations, `${path}.animations`);
  return node;
}

function validateComponentProps(node, path, ctx, type) {
  const Class = customElements.get(type);
  if (!Class) fail(`${path}.type`, `tipo de componente desconocido "${type}"`);
  if (!Class.schema?.tag) fail(`${path}.type`, `"${type}" no es un componente del engine`);
  const defs = Class.schema?.attributes ?? {};
  for (const [key, value] of Object.entries(node)) {
    if (COMPONENT_META.has(key)) continue;
    const def = defs[key];
    if (!def) { ctx.warn(`${path}.${key}`, `propiedad desconocida "${key}" para <${type}>`); continue; }
    checkAttr(key, value, def, `${path}.${key}`);
  }
  for (const [key, def] of Object.entries(defs)) {
    if (def.required && node[key] === undefined) fail(`${path}.${key}`, `falta la propiedad obligatoria "${key}"`);
  }
  if (node.animations !== undefined) {
    if (!Class.schema?.data?.animations) fail(`${path}.animations`, `<${type}> no admite animaciones`);
    validateAnimations(node.animations, `${path}.animations`);
  }
}

export function validateAnimations(animations, path) {
  if (!isObject(animations)) fail(path, 'debe ser un objeto');
  for (const [name, a] of Object.entries(animations)) {
    const p = `${path}.${name}`;
    if (!isObject(a)) fail(p, 'debe ser un objeto');
    for (const key of ['row', 'from']) if (typeof a[key] !== 'number') fail(`${p}.${key}`, 'debe ser un número');
    if (a.to !== undefined && typeof a.to !== 'number') fail(`${p}.to`, 'debe ser un número');
    if (a.to !== undefined && a.to < a.from) fail(`${p}.to`, '"to" no puede ser menor que "from"');
    if (a.fps !== undefined && (typeof a.fps !== 'number' || a.fps <= 0)) fail(`${p}.fps`, 'debe ser un número > 0');
    if (a.hold !== undefined && (typeof a.hold !== 'number' || a.hold < 0)) fail(`${p}.hold`, 'debe ser un número ≥ 0');
    if (a.loop !== undefined && typeof a.loop !== 'boolean') fail(`${p}.loop`, 'debe ser booleano');
  }
}

function checkScalar(value, path) {
  if (!['string', 'number', 'boolean'].includes(typeof value)) fail(path, 'el valor debe ser string, number o boolean');
}

function checkAttr(name, value, def, path) {
  const type = typeof value;
  if (!['string', 'number', 'boolean'].includes(type)) fail(path, 'el valor debe ser string, number o boolean');
  switch (def.type) {
    case 'number': {
      const n = type === 'number' ? value : (type === 'string' && value.trim() !== '' ? Number(value) : NaN);
      if (!Number.isFinite(n)) fail(path, `debe ser un número (recibido ${JSON.stringify(value)})`);
      if (def.min !== undefined && n < def.min) fail(path, `debe ser ≥ ${def.min} (recibido ${n})`);
      if (def.max !== undefined && n > def.max) fail(path, `debe ser ≤ ${def.max} (recibido ${n})`);
      break;
    }
    case 'boolean':
      if (type !== 'boolean' && !(type === 'string' && ['', 'true', 'false'].includes(value))) fail(path, 'debe ser booleano');
      break;
    case 'enum':
      if (!def.values?.includes(String(value))) fail(path, `debe ser uno de: ${def.values?.join(', ')}`);
      break;
    default:
      if (type !== 'string') fail(path, `debe ser un string (recibido ${JSON.stringify(value)})`);
  }
}

export function makeCtx() {
  return {
    warnings: [],
    warn(path, message) { this.warnings.push({ path, message }); console.warn(`[scene] ${path}: ${message}`); },
  };
}
