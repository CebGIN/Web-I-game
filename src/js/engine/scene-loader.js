import {
  SceneValidationError,
  makeCtx,
  validateScene,
  validateObjectFragment,
} from './validation.js';
import { clearFragmentCache } from './fragments.js';
import { emit } from './events.js';

const fileCache = new Map();
const fail = (path, message) => { throw new SceneValidationError(path, message); };
const WORLD_ATTRS = { width: 'world-width', height: 'world-height', gravity: 'gravity', 'fixed-hz': 'fixed-hz', 'view-width': 'view-width', 'view-height': 'view-height' };

export const clearSceneCache = () => { fileCache.clear(); clearFragmentCache(); };

async function fetchJSON(abs) {
  let res;
  try { res = await fetch(abs, { cache: 'no-store' }); } catch (error) { throw new Error(`No se pudo cargar ${abs}: ${error.message}`); }
  if (!res.ok) throw new Error(`No se pudo cargar ${abs} (HTTP ${res.status})`);
  try { return await res.json(); } catch (error) {
    throw new SceneValidationError(abs, `JSON inválido: ${error.message}`);
  }
}

function loadFile(abs) {
  let promise = fileCache.get(abs);
  if (!promise) {
    promise = fetchJSON(abs);
    fileCache.set(abs, promise);
    promise.catch(() => fileCache.delete(abs));
  }
  return promise;
}

/** Carga una escena desde una URL. */
export async function loadScene(world, url, options = {}) {
  const abs = new URL(url, document.baseURI).href;
  emit(world, 'scene-loading', { url: abs });
  try {
    const json = await loadFile(abs);
    return await loadDocumentData(world, json, abs, { ...options, mode: options.mode ?? 'replace', quiet: true });
  } catch (error) {
    emit(world, 'scene-error', { url: abs, error });
    throw error;
  }
}

/**
 * Carga un documento ya parseado.
 * - `game-scene`: lista de objetos + `world` opcional.
 * - `game-object`: escena mínima de un objeto.
 * `mode: 'replace'` reemplaza el mundo; `mode: 'append'` agrega la lista.
 */
export async function loadDocumentData(world, json, baseURL = document.baseURI, { mode = 'replace', prefix = '', quiet = false } = {}) {
  if (mode !== 'replace' && mode !== 'append') fail('mode', 'debe ser "replace" o "append"');
  const ctx = makeCtx();
  const abs = new URL(baseURL, document.baseURI).href;

  let nodes, worldCfg, id = null;
  if (json?.format === 'game-scene') {
    validateScene(json, 'scene', ctx);
    nodes = json.objects;
    worldCfg = json.world;
    id = json.id ?? null;
  } else if (json?.format === 'game-object') {
    validateObjectFragment(json, 'object', ctx);
    nodes = [json];
    worldCfg = undefined;
    id = json.name ?? null;
  } else if (json?.format === 'game-component') {
    fail('format', 'un game-component no es un documento cargable; usalo con "use"');
  } else {
    fail('format', 'se esperaba un documento game-scene o game-object');
  }

  if (!quiet) emit(world, 'scene-loading', { url: abs });
  const fragment = document.createDocumentFragment();
  const used = new Set(mode === 'append' ? world.entities.map((e) => e.id).filter(Boolean) : []);
  const localNames = new Set();
  for (const [i, node] of nodes.entries()) {
    const path = `objects[${i}]`;
    const el = hydrateObject(world, node, abs, path, ctx);
    let name = el.id || `object-${i + 1}`;
    if (prefix) name = `${prefix}${name}`;
    if (localNames.has(name)) fail(`${path}.name`, `nombre duplicado "${name}"`);
    localNames.add(name);
    let unique = name;
    for (let n = 2; used.has(unique); n++) unique = `${name}-${n}`;
    used.add(unique);
    el.setAttribute('id', unique);
    fragment.append(el);
  }

  const entities = [...fragment.children];
  try {
    if (mode === 'replace') {
      world._resetReadiness();
      world.clear();
      if (worldCfg) applyWorldAttrs(world, worldCfg);
    }
    world.append(fragment);
    world.sceneURL = abs;
    world.sceneId = id;
    emit(world, 'scene-loaded', { url: abs, scene: json, objects: entities, mode });
    return entities;
  } catch (error) {
    emit(world, 'scene-error', { url: abs, error });
    throw error;
  }
}

function hydrateObject(world, node, baseURL, path, ctx) {
  const el = document.createElement('pyrus-object');
  if (node.name) el.setAttribute('id', node.name);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'name' || key === 'components' || key === 'use' || key === 'format' || key === 'version') continue;
    applyAttr(el, key, value);
  }
  if (node.use) el.setAttribute('use', new URL(node.use, baseURL).href);
  if (node.components) {
    for (const [name, comp] of Object.entries(node.components)) {
      if (comp === null) { el._removedComponents.add(name); continue; }
      el.append(hydrateComponent(world, comp, name, baseURL, `${path}.components.${name}`, ctx));
    }
  }
  return el;
}

function hydrateComponent(world, node, name, baseURL, path, ctx) {
  const el = document.createElement(node.type);
  el.setAttribute('name', name);
  const defs = el.constructor?.schema?.attributes ?? {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'type' || key === 'use' || key === 'animations') continue;
    const v = (key === 'src' || defs[key]?.url) && typeof value === 'string'
      ? new URL(value, baseURL).href
      : value;
    applyAttr(el, key, v);
  }
  if (node.animations !== undefined) {
    el.animations = node.animations;
    el.markLocalData?.('animations');
  }
  if (node.use) el.setAttribute('use', new URL(node.use, baseURL).href);
  return el;
}

function applyAttr(el, key, value) {
  if (value === null || value === undefined) return;
  const def = el.constructor?.schema?.attributes?.[key];
  if (value === true) el.setAttribute(key, '');
  else if (value === false) { if (def?.default === true) el.setAttribute(key, 'false'); else el.removeAttribute(key); }
  else el.setAttribute(key, String(value));
}

function applyWorldAttrs(world, cfg) {
  for (const [key, attr] of Object.entries(WORLD_ATTRS)) {
    if (cfg[key] !== undefined) world.setAttribute(attr, String(cfg[key]));
  }
}

/** Instancia un documento en el mundo actual y devuelve la lista de objetos creados. */
export async function instantiate(world, url, overrides = {}) {
  const abs = new URL(url, document.baseURI).href;
  const json = await loadFile(abs);
  const objects = await loadDocumentData(world, json, abs, { mode: 'append', quiet: true });
  if (objects[0]) for (const [key, value] of Object.entries(overrides)) applyAttr(objects[0], key, value);
  return objects;
}

// ---------------------------------------------------------------- serialización
const NUM_RE = /^-?\d+(\.\d+)?$/;

function coerce(value, def) {
  if (def) {
    if (def.type === 'number') { const n = Number(value); return value !== '' && Number.isFinite(n) ? n : value; }
    if (def.type === 'boolean') return value !== 'false';
    return value;
  }
  if (value === '') return true;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return NUM_RE.test(value) ? Number(value) : value;
}

function relativize(from, to) {
  const f = new URL(from), t = new URL(to);
  if (f.origin !== t.origin) return t.href;
  const fp = f.pathname.split('/').slice(0, -1), tp = t.pathname.split('/');
  let i = 0;
  while (i < fp.length && i < tp.length - 1 && fp[i] === tp[i]) i++;
  return ('../'.repeat(fp.length - i) || './') + tp.slice(i).join('/');
}

function componentKey(component, used) {
  const base = component.getAttribute('name') || component.localName;
  let key = base;
  for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
  used.add(key);
  return key;
}

/** Serializa el estado actual como `game-scene` v2 (sin `use`: el DOM ya está expandido). */
export function worldToJSON(world) {
  const base = world.sceneURL ?? document.baseURI;
  const out = { format: 'game-scene', version: 2 };
  if (world.sceneId) out.id = world.sceneId;
  out.world = {
    width: world.worldWidth,
    height: world.worldHeight,
    gravity: world.gravity,
    'fixed-hz': world.fixedHz,
    'view-width': Number(world.getAttribute('view-width')) || 0,
    'view-height': Number(world.getAttribute('view-height')) || 0,
  };
  out.objects = world.entities.map((e) => {
    const node = { name: e.id || 'object', x: e.x, y: e.y };
    if (e.rotation) node.rotation = e.rotation;
    if (e.scale !== 1) node.scale = e.scale;
    if (e.zIndex) node['z-index'] = e.zIndex;
    if (e.hasAttribute('hidden')) node.hidden = true;
    const used = new Set();
    const components = {};
    for (const c of e.components) {
      const key = componentKey(c, used);
      const comp = { type: c.localName };
      const defs = c.constructor?.schema?.attributes ?? {};
      for (const attr of c.attributes) {
        if (['name', 'style', 'use', 'id'].includes(attr.name)) continue;
        if (attr.name === 'src' || defs[attr.name]?.url) comp[attr.name] = relativize(base, attr.value);
        else comp[attr.name] = coerce(attr.value, defs[attr.name]);
      }
      const data = c.constructor?.schema?.data ?? {};
      for (const key of Object.keys(data)) {
        const value = c[key];
        if (value !== undefined && value !== null && (!Array.isArray(value) || value.length)) comp[key] = value;
      }
      components[key] = comp;
    }
    if (Object.keys(components).length) node.components = components;
    return node;
  });
  return out;
}

export const stringifyScene = (json) => `${JSON.stringify(json, null, 2)}\n`;
