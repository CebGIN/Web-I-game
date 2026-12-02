import {
  SceneValidationError,
  makeCtx,
  validateObjectFragment,
  validateComponentFragment,
} from './validation.js';

const rawCache = new Map();      // url → Promise<json>
const resolvedCache = new Map(); // url → Promise<fragmento resuelto>
const pending = new Map();       // url → Promise<fragmento resuelto>

const absURL = (url, base = document.baseURI) => new URL(url, base).href;

export function clearFragmentCache() {
  rawCache.clear();
  resolvedCache.clear();
  pending.clear();
}

async function fetchFragment(abs) {
  let promise = rawCache.get(abs);
  if (!promise) {
    promise = (async () => {
      let res;
      try { res = await fetch(abs, { cache: 'no-store' }); } catch (error) {
        throw new Error(`No se pudo cargar ${abs}: ${error.message}`);
      }
      if (!res.ok) throw new Error(`No se pudo cargar ${abs} (HTTP ${res.status})`);
      try { return await res.json(); } catch (error) {
        throw new SceneValidationError(`use(${abs})`, `JSON inválido: ${error.message}`);
      }
    })();
    rawCache.set(abs, promise);
    promise.catch(() => rawCache.delete(abs));
  }
  return promise;
}

/**
 * Resuelve un fragmento `use` recursivamente.
 * @param {string} url
 * @param {'game-object'|'game-component'} expect
 * @param {string[]} stack
 */
export async function resolveUse(url, expect, stack = []) {
  const abs = absURL(url, stack.at(-1) ?? document.baseURI);
  if (stack.includes(abs)) {
    throw new SceneValidationError('use', `referencia circular: ${[...stack, abs].join(' → ')}`);
  }
  if (resolvedCache.has(abs)) return resolvedCache.get(abs);
  if (pending.has(abs)) return pending.get(abs);

  const promise = (async () => {
    const json = await fetchFragment(abs);
    const ctx = makeCtx();
    if (expect === 'game-object') validateObjectFragment(json, `use(${abs})`, ctx);
    else validateComponentFragment(json, `use(${abs})`, ctx);

    let base = null;
    if (json.use) {
      base = await resolveUse(json.use, expect, [...stack, abs]);
    }

    const merged = expect === 'game-object'
      ? mergeObject(base, json, abs)
      : mergeComponent(base, json, abs);
    return merged;
  })();

  pending.set(abs, promise);
  promise.then((value) => { resolvedCache.set(abs, Promise.resolve(value)); })
    .catch(() => {})
    .finally(() => pending.delete(abs));
  return promise;
}

function metaFree(value) {
  const { format, version, use, ...rest } = value;
  return rest;
}

function resolveURLAttrs(entry, abs) {
  const out = { ...entry };
  const Class = out.type ? customElements.get(out.type) : null;
  const defs = Class?.schema?.attributes ?? {};
  for (const [key, value] of Object.entries(out)) {
    if (typeof value !== 'string') continue;
    if (key === 'use' || key === 'src' || defs[key]?.url) out[key] = absURL(value, abs);
  }
  return out;
}

function mergeObject(base, local, abs) {
  const out = { ...(base ?? {}), ...metaFree(local) };
  const baseComponents = base?.components ?? {};
  const localComponents = local.components ?? {};
  const components = { ...baseComponents };
  for (const [key, value] of Object.entries(localComponents)) {
    if (value === null) { delete components[key]; continue; }
    const previous = components[key];
    if (previous?.type && value.type && previous.type !== value.type) {
      throw new SceneValidationError(`components.${key}.type`, `el tipo "${value.type}" no coincide con "${previous.type}"`);
    }
    components[key] = { ...(previous ?? {}), ...resolveURLAttrs(value, abs) };
  }
  delete out.use;
  delete out.format;
  delete out.version;
  if (Object.keys(components).length) out.components = components;
  else delete out.components;
  return out;
}

function mergeComponent(base, local, abs) {
  if (base?.type && local.type && base.type !== local.type) {
    throw new SceneValidationError('type', `el tipo "${local.type}" no coincide con "${base.type}"`);
  }
  const resolved = resolveURLAttrs(metaFree(local), abs);
  const out = { ...(base ?? {}), ...resolved };
  delete out.use;
  delete out.format;
  delete out.version;
  return out;
}
