import { SceneValidationError, migrate, validateEnvelope, validateNode, unknownFields, SUPPORTED_VERSION } from './validation.js';
import { emit } from './events.js';

const fail = (path, msg) => { throw new SceneValidationError(path, msg); };

// ---------------------------------------------------------------- caché y archivos
const fileCache = new Map();         // url → Promise<json> (se cachea el JSON, nunca los elementos)
const validated = new WeakSet();     // raíces ya validadas estructuralmente
const extras = new WeakMap();        // elemento → campos desconocidos preservados
export const getExtra = (el) => extras.get(el);
export const setExtra = (el, obj) => { if (obj && Object.keys(obj).length) extras.set(el, { ...extras.get(el), ...obj }); };
export const clearSceneCache = () => fileCache.clear();

async function fetchJSON(abs) {
  let res;
  try { res = await fetch(abs); } catch (err) { throw new Error(`No se pudo cargar ${abs}: ${err.message}`); }
  if (!res.ok) throw new Error(`No se pudo cargar ${abs} (HTTP ${res.status})`);
  let json;
  try { json = await res.json(); } catch (err) { throw new SceneValidationError(abs, `JSON inválido: ${err.message}`); }
  json = migrate(json, abs);
  validateEnvelope(json, 'game-scene', abs);
  return json;
}

function loadFile(abs, { fresh = false } = {}) {
  if (!fresh && fileCache.has(abs)) return fileCache.get(abs);
  const p = fetchJSON(abs);
  fileCache.set(abs, p);
  p.catch(() => fileCache.delete(abs));
  return p;
}

const makeCtx = () => ({
  warnings: [],
  paths: new WeakMap(),
  warn(path, msg) { this.warnings.push({ path, message: msg }); console.warn(`[scene] ${path}: ${msg}`); },
});

function validateOnce(root, path, ctx, role = 'any') {
  if (validated.has(root)) return;
  validateNode(root, path, ctx, role);
  validated.add(root);
}

// ---------------------------------------------------------------- atributos
/** `true` → atributo vacío; `false` → se elimina (o "false" si el default del schema es true). */
export function applyAttrs(el, attrs) {
  if (!attrs) return;
  const defs = el.constructor.schema?.attributes ?? {};
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    if (v === true) el.setAttribute(k, '');
    else if (v === false) { if (defs[k]?.default === true) el.setAttribute(k, 'false'); else el.removeAttribute(k); }
    else el.setAttribute(k, String(v));
  }
}

// ---------------------------------------------------------------- recursos y prefabs
/** Recorre scene-instance recursivamente: valida cada archivo, detecta ciclos y junta recursos. */
async function gather(node, path, baseURL, stack, ctx, urls) {
  if (node.type === 'scene-instance') {
    const srcURL = new URL(node.src, baseURL).href;
    if (stack.includes(srcURL)) fail(`${path}.src`, `ciclo de scene-instance: ${[...stack, srcURL].join(' → ')}`);
    let inner;
    try { inner = await loadFile(srcURL); } catch (err) {
      if (err instanceof SceneValidationError) throw err;
      fail(`${path}.src`, err.message);
    }
    const innerPath = `${path}(${node.src}).root`;
    if (!['game-object', 'scene-instance'].includes(inner.root?.type)) fail(innerPath, 'el prefab de un scene-instance debe tener un game-object (o un scene-instance) como raíz');
    validateOnce(inner.root, innerPath, ctx);
    for (const r of inner.resources ?? []) urls.add(new URL(r, srcURL).href);
    await gather(inner.root, innerPath, srcURL, [...stack, srcURL], ctx, urls);
    return;
  }
  for (const [i, child] of (node.children ?? []).entries()) await gather(child, `${path}.children[${i}]`, baseURL, stack, ctx, urls);
}

// ---------------------------------------------------------------- hidratación
async function hydrate(world, node, baseURL, stack, path, ctx) {
  if (node.type === 'scene-instance') {
    const srcURL = new URL(node.src, baseURL).href;
    if (stack.includes(srcURL)) fail(`${path}.src`, `ciclo de scene-instance: ${[...stack, srcURL].join(' → ')}`);
    const json = await loadFile(srcURL);
    const root = await hydrate(world, json.root, srcURL, [...stack, srcURL], `${path}(${node.src}).root`, ctx);
    applyAttrs(root, node.attrs);
    setExtra(root, { ...node.extra, ...unknownFields(node) });
    ctx.paths.set(root, path);
    return root;
  }
  const el = document.createElement(node.type);
  ctx.paths.set(el, path);
  applyAttrs(el, node.attrs);
  if (node.resource !== undefined) el.setAttribute('resource', node.resource);
  const rid = el.getAttribute('resource');
  if (rid && !world.resources.has(rid)) fail(`${path}.${node.resource !== undefined ? 'resource' : 'attrs.resource'}`, `el recurso "${rid}" no está disponible`);
  setExtra(el, { ...node.extra, ...unknownFields(node) });
  for (const [i, c] of (node.components ?? []).entries()) {
    const cp = `${path}.components[${i}]`;
    const comp = document.createElement(c.type);
    ctx.paths.set(comp, cp);
    applyAttrs(comp, c.attrs);
    if (c.resource !== undefined) comp.setAttribute('resource', c.resource);
    const crid = comp.getAttribute('resource');
    if (crid && !world.resources.has(crid)) fail(`${cp}.${c.resource !== undefined ? 'resource' : 'attrs.resource'}`, `el recurso "${crid}" no está disponible`);
    setExtra(comp, { ...c.extra, ...unknownFields(c) });
    el.append(comp);
  }
  for (const [i, child] of (node.children ?? []).entries()) el.append(await hydrate(world, child, baseURL, stack, `${path}.children[${i}]`, ctx));
  return el;
}

function checkEntities(entities, world, ctx) {
  const seen = new Map();
  const existing = new Set(world.entities.map((e) => e.getAttribute('id')).filter(Boolean));
  for (const e of entities) {
    if (!e.hasAttribute('id')) continue;
    const id = e.getAttribute('id');
    const p = ctx.paths.get(e) ?? 'root';
    if (id === '') fail(`${p}.attrs.id`, 'el id no puede estar vacío');
    if (seen.has(id)) fail(`${p}.attrs.id`, `id duplicado "${id}" (ya usado en ${seen.get(id)})`);
    if (existing.has(id)) fail(`${p}.attrs.id`, `id duplicado "${id}": ya existe en el mundo`);
    seen.set(id, p);
  }
}

/** Atributos marcados `ref: true` en el schema deben apuntar a un elemento existente. */
function checkRefs(entities, world, ctx) {
  for (const e of entities) {
    for (const comp of e.children) {
      const defs = comp.constructor?.schema?.attributes ?? {};
      for (const [name, def] of Object.entries(defs)) {
        if (!def.ref || !comp.hasAttribute(name)) continue;
        const sel = comp.getAttribute(name);
        let ok = false;
        try { ok = entities.some((x) => x.matches(sel)) || !!world.querySelector(sel); } catch { ok = false; }
        if (!ok) fail(`${ctx.paths.get(comp) ?? 'root'}.attrs.${name}`, `la referencia "${sel}" no apunta a ningún elemento`);
      }
    }
  }
}

async function preloadAll(world, json, baseURL, ctx, rootNode = json.root) {
  const urls = new Set((json.resources ?? []).map((r) => new URL(r, baseURL).href));
  await gather(rootNode, 'root', baseURL, [baseURL], ctx, urls);
  await world.resources.preload([...urls]);
}

const WORLD_ATTRS = ['world-width', 'world-height', 'gravity', 'fixed-hz', 'view-width', 'view-height'];
const DOCUMENT_ROOT_TYPES = ['game-world', 'game-object', 'scene-instance'];

const rootKind = (type) => type === 'game-world' ? 'scene' : (type === 'game-object' || type === 'scene-instance') ? 'prefab' : null;

// ---------------------------------------------------------------- API pública
export async function loadScene(world, url) {
  const abs = new URL(url, document.baseURI).href;
  emit(world, 'scene-loading', { url: abs });
  let json;
  try { json = await loadFile(abs, { fresh: true }); } catch (error) {
    emit(world, 'scene-error', { url: abs, error });
    throw error;
  }
  return loadSceneData(world, json, abs, { quiet: true });
}

/**
 * Carga una escena ya parseada. Atajo de `loadDocumentData` restringido a raíz `game-world`.
 * Se mantiene por compatibilidad (§8.1).
 */
export async function loadSceneData(world, json, baseURL = document.baseURI, options = {}) {
  return loadDocumentData(world, json, baseURL, { ...options, allowedRoots: ['game-world'] });
}

/**
 * Carga un documento `game-scene` ya parseado. La raíz decide el uso:
 * `game-world` = escena, `game-object`/`scene-instance` = prefab.
 * El editor usa este método para previsualizar ambos sin duplicar el loader.
 */
export async function loadDocumentData(world, json, baseURL = document.baseURI, { quiet = false, allowedRoots = DOCUMENT_ROOT_TYPES } = {}) {
  const url = baseURL;
  if (!quiet) emit(world, 'scene-loading', { url });
  try {
    json = migrate(structuredClone(json), 'scene');
    validateEnvelope(json, 'game-scene', 'scene');
    const kind = rootKind(json.root?.type);
    if (!kind || !allowedRoots.includes(json.root?.type)) {
      const expected = allowedRoots.length === 1 ? allowedRoots[0] : allowedRoots.join(', ');
      fail('root.type', `la raíz de un documento debe ser ${expected}`);
    }
    const ctx = makeCtx();
    validateNode(json.root, 'root', ctx);
    await preloadAll(world, json, baseURL, ctx);

    const fragment = document.createDocumentFragment();
    if (kind === 'scene') {
      for (const [i, child] of (json.root.children ?? []).entries()) {
        fragment.append(await hydrate(world, child, baseURL, [baseURL], `root.children[${i}]`, ctx));
      }
    } else {
      fragment.append(await hydrate(world, json.root, baseURL, [baseURL], 'root', ctx));
    }
    const entities = [...fragment.children];
    const probe = { entities: [], querySelector: () => null };   // el mundo se vaciará: no hay ids previos
    checkEntities(entities, probe, ctx);
    checkRefs(entities, probe, ctx);

    // A partir de acá no puede fallar: swap atómico.
    world.clear();
    if (kind === 'scene') {
      for (const a of WORLD_ATTRS) world.removeAttribute(a);
      applyAttrs(world, json.root.attrs);
    }
    world.sceneURL = baseURL;
    world.sceneId = json.id ?? null;
    extras.delete(world);
    setExtra(world, {
      ...json.extra,
      ...(kind === 'scene' ? unknownFields(json.root) : {}),
      __envelope: Object.fromEntries(Object.entries(json).filter(([k]) => !['format', 'version', 'id', 'resources', 'root', 'extra'].includes(k))),
    });
    world.append(fragment);
    emit(world, 'scene-loaded', { url, scene: json, kind });
  } catch (error) {
    emit(world, 'scene-error', { url, error });
    throw error;
  }
}

export async function instantiate(world, url, overrides = {}) {
  const abs = new URL(url, document.baseURI).href;
  const json = await loadFile(abs);
  if (!['game-object', 'scene-instance'].includes(json.root?.type)) fail('root.type', `el prefab ${abs} debe tener un game-object como raíz`);
  const ctx = makeCtx();
  validateOnce(json.root, 'root', ctx);
  await preloadAll(world, json, abs, ctx);
  const root = await hydrate(world, json.root, abs, [abs], 'root', ctx);
  applyAttrs(root, overrides);
  checkEntities([root], world, ctx);
  checkRefs([root], world, ctx);
  world.append(root);
  return root;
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

function attrsOf(el, { includeDefaults, includeUnknown, skip }) {
  const defs = el.constructor.schema?.attributes ?? {};
  const out = {};
  for (const a of el.attributes) {
    if (skip.has(a.name)) continue;
    if (!includeUnknown && !defs[a.name]) continue;
    out[a.name] = coerce(a.value, defs[a.name]);
  }
  if (includeDefaults) {
    for (const [name, def] of Object.entries(defs)) if (!(name in out) && def.default !== undefined && !skip.has(name)) out[name] = def.default;
  }
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
}

function relativize(from, to) {
  const f = new URL(from), t = new URL(to);
  if (f.origin !== t.origin) return t.href;
  const fp = f.pathname.split('/').slice(0, -1), tp = t.pathname.split('/');
  let i = 0;
  while (i < fp.length && i < tp.length - 1 && fp[i] === tp[i]) i++;
  return ('../'.repeat(fp.length - i) || './') + tp.slice(i).join('/');
}

/** Serializa el estado de escena (solo atributos y recursos; nunca estado runtime). Ver §8.6. */
export function worldToJSON(world, { includeDefaults = false, includeUnknown = true } = {}) {
  const opts = { includeDefaults, includeUnknown };
  const usedResources = [];
  const useRes = (id) => { if (id && !usedResources.includes(id)) usedResources.push(id); };
  const withExtra = (node, el) => {
    if (includeUnknown) { const ex = getExtra(el); if (ex && Object.keys(ex).length) node.extra = ex; }
    return node;
  };

  const entityJSON = (e) => {
    const node = { type: e.localName };
    const attrs = attrsOf(e, { ...opts, skip: new Set(['style', 'resource']) });
    if (Object.keys(attrs).length) node.attrs = attrs;
    if (e.hasAttribute('resource')) { node.resource = e.getAttribute('resource'); useRes(node.resource); }
    node.components = e.components.map((c) => {
      const cn = { type: c.localName };
      const ca = attrsOf(c, { ...opts, skip: new Set(['style', 'resource']) });
      if (Object.keys(ca).length) cn.attrs = ca;
      if (c.hasAttribute('resource')) { cn.resource = c.getAttribute('resource'); useRes(cn.resource); }
      return withExtra(cn, c);
    });
    return withExtra(node, e);
  };

  const rootNode = { type: 'game-world' };
  const wAttrs = attrsOf(world, { ...opts, skip: new Set(['style']) });
  if (Object.keys(wAttrs).length) rootNode.attrs = wAttrs;
  rootNode.children = world.entities.map(entityJSON);

  const base = world.sceneURL ?? document.baseURI;
  const out = { format: 'game-scene', version: SUPPORTED_VERSION };
  if (world.sceneId) out.id = world.sceneId;
  const resources = usedResources.map((id) => world.resources.get(id)).filter(Boolean).map((r) => relativize(base, r.url));
  if (resources.length) out.resources = resources;
  out.root = rootNode;
  const wx = getExtra(world);
  if (includeUnknown && wx) {
    const { __envelope, ...rest } = wx;
    Object.assign(out, __envelope ?? {});
    if (Object.keys(rest).length) rootNode.extra = rest;
  }
  return out;
}

/** Formato canónico: 2 espacios, LF y salto de línea final. */
export const stringifyScene = (json) => `${JSON.stringify(json, null, 2)}\n`;
