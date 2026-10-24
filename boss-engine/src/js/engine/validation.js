import { GameComponent } from './game-component.js';

export const SUPPORTED_VERSION = 1;

export class SceneValidationError extends Error {
  constructor(path, message) {
    super(`${path}: ${message}`);
    this.name = 'SceneValidationError';
    this.path = path;
    this.detail = message;
  }
}
const fail = (path, msg) => { throw new SceneValidationError(path, msg); };

/** Mapa n → fn(json): transforma la versión n a n+1 antes de validar. El editor usa la misma tabla. */
export const migrations = {};

export function migrate(json, path = '$') {
  if (!json || typeof json !== 'object' || Array.isArray(json)) fail(path, 'el documento debe ser un objeto JSON');
  if (typeof json.version !== 'number') fail(`${path}.version`, 'falta la versión (number)');
  if (json.version > SUPPORTED_VERSION) fail(`${path}.version`, `versión ${json.version} no soportada (máxima: ${SUPPORTED_VERSION})`);
  while (json.version < SUPPORTED_VERSION) {
    const fn = migrations[json.version];
    if (!fn) fail(`${path}.version`, `no hay migración desde la versión ${json.version}`);
    json = fn(json);
    json.version = json.version + 1;
  }
  return json;
}

export function validateEnvelope(json, format, label = '$') {
  if (!json || typeof json !== 'object' || Array.isArray(json)) fail(label, 'el documento debe ser un objeto JSON');
  if (json.format !== format) fail(`${label}.format`, `se esperaba "${format}" y llegó ${JSON.stringify(json.format)}`);
  if (json.version !== SUPPORTED_VERSION) fail(`${label}.version`, `se esperaba la versión ${SUPPORTED_VERSION}`);
  if (json.resources !== undefined) {
    if (!Array.isArray(json.resources) || json.resources.some((r) => typeof r !== 'string')) fail(`${label}.resources`, 'debe ser un arreglo de strings');
  }
}

const KNOWN_NODE_FIELDS = new Set(['type', 'attrs', 'resource', 'components', 'children', 'extra', 'src']);
/** Campos JSON desconocidos de un nodo: se preservan en `extra`. */
export function unknownFields(node) {
  const out = {};
  for (const [k, v] of Object.entries(node)) if (!KNOWN_NODE_FIELDS.has(k)) out[k] = v;
  return out;
}

const LIST_RE = /^\s*(\*|[\w-]+)(\s*,\s*(\*|[\w-]+))*\s*$/;

function checkAttr(name, value, def, path) {
  const t = typeof value;
  if (t !== 'string' && t !== 'number' && t !== 'boolean') fail(path, 'el valor debe ser string, number o boolean');
  switch (def.type) {
    case 'number': {
      const n = t === 'number' ? value : (t === 'string' && value.trim() !== '' ? Number(value) : NaN);
      if (!Number.isFinite(n)) fail(path, `debe ser un número (recibido ${JSON.stringify(value)})`);
      if (def.min !== undefined && n < def.min) fail(path, `debe ser ≥ ${def.min} (recibido ${n})`);
      if (def.max !== undefined && n > def.max) fail(path, `debe ser ≤ ${def.max} (recibido ${n})`);
      break;
    }
    case 'boolean':
      if (t !== 'boolean' && !(t === 'string' && ['', 'true', 'false'].includes(value))) fail(path, 'debe ser booleano');
      break;
    case 'enum':
      if (!def.values?.includes(String(value))) fail(path, `debe ser uno de: ${def.values?.join(', ')} (recibido ${JSON.stringify(value)})`);
      break;
    default:
      if (t !== 'string') fail(path, `debe ser un string (recibido ${JSON.stringify(value)})`);
  }
  if ((name === 'layer' || name === 'mask') && value !== '' && !LIST_RE.test(String(value))) {
    fail(path, 'debe ser una lista separada por comas (por ejemplo "world,enemy" o "*")');
  }
}

function validateAttrs(node, path, schema, ctx) {
  const attrs = node.attrs ?? {};
  if (typeof attrs !== 'object' || Array.isArray(attrs) || attrs === null) fail(`${path}.attrs`, 'debe ser un objeto');
  const defs = schema?.attributes ?? {};
  for (const [name, value] of Object.entries(attrs)) {
    const def = defs[name];
    if (!def) { ctx.warn(`${path}.attrs.${name}`, `atributo desconocido "${name}" para <${node.type}> (se aplica igual)`); continue; }
    checkAttr(name, value, def, `${path}.attrs.${name}`);
    if (name === 'id' && value === '') fail(`${path}.attrs.id`, 'el id no puede estar vacío');
  }
  for (const [name, def] of Object.entries(defs)) {
    if (def.required && attrs[name] === undefined && !(name === 'resource' && node.resource)) {
      fail(`${path}.attrs.${name}`, `falta el atributo obligatorio "${name}"`);
    }
  }
}

/**
 * Validación estructural síncrona de un nodo (§8.4). `ctx.warn(path, msg)` recibe las advertencias.
 * No toca el DOM ni carga archivos: eso lo hace el loader.
 */
export function validateNode(node, path, ctx, role = 'any') {
  if (!node || typeof node !== 'object' || Array.isArray(node)) fail(path, 'el nodo debe ser un objeto');
  if (typeof node.type !== 'string' || !node.type) fail(`${path}.type`, 'falta el tipo del nodo');
  const { type } = node;
  const Class = customElements.get(type);

  if (type === 'scene-instance') {
    if (typeof node.src !== 'string' || !node.src) fail(`${path}.src`, 'scene-instance requiere "src"');
    for (const f of ['components', 'children', 'resource']) if (node[f] !== undefined) fail(`${path}.${f}`, `scene-instance no admite "${f}"`);
    if (node.attrs !== undefined) {
      if (typeof node.attrs !== 'object' || Array.isArray(node.attrs)) fail(`${path}.attrs`, 'debe ser un objeto');
      for (const [k, v] of Object.entries(node.attrs)) if (!['string', 'number', 'boolean'].includes(typeof v)) fail(`${path}.attrs.${k}`, 'el valor debe ser string, number o boolean');
    }
    return;
  }

  if (type === 'game-world') {
    if (node.components !== undefined) fail(`${path}.components`, 'game-world no admite "components"');
    if (node.resource !== undefined) fail(`${path}.resource`, 'game-world no admite "resource"');
    validateAttrs(node, path, Class?.schema, ctx);
    if (node.children !== undefined) {
      if (!Array.isArray(node.children)) fail(`${path}.children`, 'debe ser un arreglo');
      node.children.forEach((c, i) => validateNode(c, `${path}.children[${i}]`, ctx, 'child'));
    }
    return;
  }

  if (type === 'game-object') {
    if (node.children !== undefined) fail(`${path}.children`, 'un game-object no puede tener children (mundo plano en v1)');
    validateAttrs(node, path, Class?.schema, ctx);
    if (node.components !== undefined) {
      if (!Array.isArray(node.components)) fail(`${path}.components`, 'debe ser un arreglo');
      node.components.forEach((c, i) => validateNode(c, `${path}.components[${i}]`, ctx, 'component'));
    }
    return;
  }

  // Componente
  if (!Class || !(Class.prototype instanceof GameComponent)) fail(`${path}.type`, `tipo desconocido "${type}"`);
  if (role !== 'component') fail(`${path}.type`, `"${type}" es un componente y debe ir dentro de "components" de un game-object`);
  if (node.components !== undefined) fail(`${path}.components`, 'un componente no puede contener otros componentes');
  if (node.children !== undefined) fail(`${path}.children`, 'un componente no puede tener children');
  validateAttrs(node, path, Class.schema, ctx);
}
