// Formato de proyecto del editor y utilidades de archivos.
// `pyrus-project` es un documento del editor; el engine no lo conoce.

import { createScene } from '../model/document.js';
import { basename, dirname, extname, normalizePath } from '../model/paths.js';

export const PROJECT_FORMAT = 'pyrus-project';
export const PROJECT_VERSION = 1;

export const DEFAULT_WORLD = { width: 1280, height: 720, gravity: 0, 'fixed-hz': 60 };
export const DEFAULT_PATHS = { scenes: 'scenes', objects: 'objects', components: 'components', assets: 'assets' };

export function slugify(value) {
  return String(value || 'proyecto')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'proyecto';
}

export function createManifest({ name = 'Nuevo proyecto', width = DEFAULT_WORLD.width, height = DEFAULT_WORLD.height } = {}) {
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    name,
    startScene: 'scenes/escena.json',
    paths: { ...DEFAULT_PATHS },
    world: { ...DEFAULT_WORLD, width, height },
  };
}

export function validateManifest(json) {
  const errors = [];
  const warnings = [];
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return { ok: false, errors: ['El manifiesto debe ser un objeto JSON.'], warnings };
  }
  if (json.format !== PROJECT_FORMAT) errors.push(`format: se esperaba "${PROJECT_FORMAT}".`);
  if (json.version !== PROJECT_VERSION) errors.push(`version: se esperaba ${PROJECT_VERSION}.`);
  if (typeof json.name !== 'string' || !json.name.trim()) errors.push('name: falta el nombre del proyecto.');
  if (json.startScene !== undefined && typeof json.startScene !== 'string') errors.push('startScene: debe ser un string.');
  if (json.world !== undefined) {
    if (!json.world || typeof json.world !== 'object') errors.push('world: debe ser un objeto.');
    else {
      for (const key of ['width', 'height', 'gravity', 'fixed-hz']) {
        if (json.world[key] !== undefined && (typeof json.world[key] !== 'number' || !Number.isFinite(json.world[key]))) {
          errors.push(`world.${key}: debe ser un número.`);
        }
      }
    }
  }
  if (json.paths !== undefined && (!json.paths || typeof json.paths !== 'object')) errors.push('paths: debe ser un objeto.');
  if (json.files !== undefined && !Array.isArray(json.files)) errors.push('files: debe ser un arreglo.');
  return { ok: errors.length === 0, errors, warnings };
}

export function normalizeManifest(json, fallbackName = 'Proyecto') {
  const manifest = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    name: json?.name || fallbackName,
    startScene: json?.startScene || 'scenes/escena.json',
    paths: { ...DEFAULT_PATHS, ...(json?.paths ?? {}) },
    world: { ...DEFAULT_WORLD, ...(json?.world ?? {}) },
  };
  if (Array.isArray(json?.files)) manifest.files = json.files;
  return manifest;
}

export function starterScene(manifest) {
  const scene = createScene({ id: slugify(manifest.name), world: manifest.world });
  return scene;
}

export function mimeFor(path) {
  const ext = extname(path).toLowerCase();
  switch (ext) {
    case '.json': return 'application/json; charset=utf-8';
    case '.js': case '.mjs': return 'text/javascript; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.html': return 'text/html; charset=utf-8';
    case '.svg': return 'image/svg+xml';
    case '.png': return 'image/png';
    case '.jpg': case '.jpeg': return 'image/jpeg';
    case '.gif': return 'image/gif';
    case '.webp': return 'image/webp';
    case '.txt': case '.md': return 'text/plain; charset=utf-8';
    default: return 'application/octet-stream';
  }
}

export const isBinaryPath = (path) => !['.json', '.js', '.mjs', '.css', '.html', '.txt', '.md', '.svg'].includes(extname(path).toLowerCase());

export const isIgnoredPath = (path) => {
  const p = normalizePath(path);
  const parts = p.split('/');
  if (parts.some((part) => ['.git', 'node_modules', '.cache', '__pycache__', '.DS_Store'].includes(part))) return true;
  const file = parts[parts.length - 1];
  if (['package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', '.gitignore'].includes(file)) return true;
  return p.endsWith('.log');
};

export function kindForPath(path) {
  const dir = dirname(path).split('/')[0];
  if (dir === 'scenes') return 'scene';
  if (dir === 'objects') return 'object';
  if (dir === 'components') return 'component';
  const ext = extname(path).toLowerCase();
  if (ext === '.json') return 'document';
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'].includes(ext)) return 'asset';
  return 'file';
}

export function fileLabel(path) {
  const name = basename(path);
  return name || path;
}

export function collectProjectFiles(manifest) {
  const files = new Set();
  if (manifest?.startScene) files.add(normalizePath(manifest.startScene));
  for (const value of Object.values(manifest?.paths ?? {})) {
    if (typeof value === 'string') files.add(normalizePath(value));
  }
  for (const file of manifest?.files ?? []) if (typeof file === 'string') files.add(normalizePath(file));
  return [...files];
}
