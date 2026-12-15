// Utilidades POSIX para rutas del proyecto y reescritura de URLs relativas.
// No dependen del DOM ni del sistema de archivos.

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

export function normalizePath(path = '') {
  const parts = String(path).replace(/\\/g, '/').split('/');
  const out = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') { if (out.length) out.pop(); continue; }
    out.push(part);
  }
  return out.join('/');
}

export const dirname = (path) => {
  const n = normalizePath(path);
  const i = n.lastIndexOf('/');
  return i < 0 ? '' : n.slice(0, i);
};

export const basename = (path) => {
  const n = normalizePath(path);
  return n.slice(n.lastIndexOf('/') + 1);
};

export const extname = (path) => {
  const b = basename(path);
  const i = b.lastIndexOf('.');
  return i <= 0 ? '' : b.slice(i);
};

export const joinPath = (...parts) => normalizePath(parts.filter(Boolean).join('/'));

export function relativePath(fromDir, toPath) {
  const from = normalizePath(fromDir).split('/').filter(Boolean);
  const to = normalizePath(toPath).split('/').filter(Boolean);
  let i = 0;
  while (i < from.length && i < to.length && from[i] === to[i]) i++;
  const up = from.length - i;
  const down = to.slice(i);
  return [...Array(up).fill('..'), ...down].join('/') || '.';
}

export const isExternalURL = (value) => typeof value !== 'string' || !value || EXTERNAL.test(value) || value.startsWith('/');

/** URL relativa desde un archivo a otro archivo del proyecto. */
export function relativeURLBetween(fromPath, toPath) {
  const fromDir = dirname(fromPath);
  let rel = relativePath(fromDir, normalizePath(toPath));
  if (!rel.startsWith('.')) rel = `./${rel}`;
  return rel;
}

/** Convierte una URL/ruta relativa declarada en `fromDir` a una relativa a `toDir`. */
export function toRelativeURL(value, fromDir, toDir) {
  if (isExternalURL(value)) return value;
  const base = `http://project.local/${normalizePath(fromDir)}/`;
  const url = new URL(value, base);
  const targetPath = url.pathname.replace(/^\//, '');
  let rel = relativePath(toDir, targetPath);
  if (!rel.startsWith('.')) rel = `./${rel}`;
  return rel + url.search + url.hash;
}

/** Reescribe `use`, `src` y atributos de schema marcados como URL en un componente. */
export function rewriteComponentURLs(comp, fromDir, toDir, schemaFor) {
  if (!comp || typeof comp !== 'object') return comp;
  const out = { ...comp };
  const schema = schemaFor?.(comp.type);
  for (const [key, value] of Object.entries(out)) {
    if (typeof value !== 'string') continue;
    if (key === 'use' || key === 'src' || schema?.attributes?.[key]?.url) {
      out[key] = toRelativeURL(value, fromDir, toDir);
    }
  }
  return out;
}

export function rewriteObjectURLs(node, fromDir, toDir, schemaFor) {
  if (!node || typeof node !== 'object') return node;
  const out = { ...node };
  if (typeof out.use === 'string') out.use = toRelativeURL(out.use, fromDir, toDir);
  if (out.components && typeof out.components === 'object') {
    out.components = Object.fromEntries(Object.entries(out.components).map(([name, comp]) => {
      if (comp === null) return [name, null];
      return [name, rewriteComponentURLs(comp, fromDir, toDir, schemaFor)];
    }));
  }
  return out;
}

/** Devuelve una copia del documento con sus URLs rebasadas de `fromPath` a `toPath`. */
export function rewriteDocumentURLs(doc, fromPath, toPath, schemaFor) {
  const fromDir = dirname(fromPath);
  const toDir = dirname(toPath);
  const copy = structuredClone(doc);
  if (copy.format === 'game-scene') {
    copy.objects = (copy.objects ?? []).map((n) => rewriteObjectURLs(n, fromDir, toDir, schemaFor));
  } else if (copy.format === 'game-object') {
    Object.assign(copy, rewriteObjectURLs(copy, fromDir, toDir, schemaFor));
  } else if (copy.format === 'game-component') {
    Object.assign(copy, rewriteComponentURLs(copy, fromDir, toDir, schemaFor));
  }
  return copy;
}
