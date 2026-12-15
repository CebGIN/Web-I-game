// Servidor local del editor Pyrus.
// Sirve la SPA, el motor y un único proyecto de disco. No usa OPFS,
// service workers ni una carpeta global de proyectos.

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { mimeFor, normalizeManifest } from '../../editor/js/project/format.js';

const STATIC_ROOTS = new Set(['editor', 'src', 'demo', 'tests', 'platformer']);
const PROJECT_IGNORED_DIRS = new Set(['.git', 'node_modules', '.cache', '__pycache__']);
const PROJECT_IGNORED_FILES = new Set([
  'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock',
  '.gitignore', '.DS_Store',
]);
const PROTECTED_FILES = new Set([
  'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', '.gitignore',
]);
const MAX_JSON_BODY = 1024 * 1024;
const MAX_FILE_BODY = 128 * 1024 * 1024;

class HttpError extends Error {
  constructor(status, message, detail = '') {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

export function projectIdFor(realPath) {
  return createHash('sha1').update(realPath).digest('hex').slice(0, 12);
}

export function isInside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function cleanRelative(input, { allowEmpty = false } = {}) {
  const raw = String(input ?? '').replace(/\\/g, '/');
  if (raw.includes('\0')) throw new HttpError(400, 'Ruta inválida.');
  if (raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) throw new HttpError(400, 'La ruta debe ser relativa al proyecto.');
  const parts = raw.split('/');
  if (parts.some((part) => part === '..')) throw new HttpError(403, 'La ruta sale del proyecto.');
  const clean = parts.filter((part) => part && part !== '.').join('/');
  if (!clean && !allowEmpty) throw new HttpError(400, 'Falta la ruta del archivo.');
  return clean;
}

function isProtected(relative) {
  const parts = relative.split('/');
  if (parts.some((part) => part === '.git' || part === 'node_modules')) return true;
  return PROTECTED_FILES.has(parts[parts.length - 1]);
}

function isIgnoredProjectPath(relative) {
  const parts = relative.split('/');
  if (parts.some((part) => PROJECT_IGNORED_DIRS.has(part))) return true;
  if (PROJECT_IGNORED_FILES.has(parts[parts.length - 1])) return true;
  return /\.log$/i.test(relative);
}

async function assertRealInside(root, target, { missing = false } = {}) {
  if (missing) {
    const parent = path.dirname(target);
    await fsp.mkdir(parent, { recursive: true });
    const realParent = await fsp.realpath(parent);
    if (!isInside(root, realParent)) throw new HttpError(403, 'La ruta sale del proyecto.');
    return;
  }
  const real = await fsp.realpath(target).catch((error) => {
    if (error.code === 'ENOENT') throw new HttpError(404, 'No existe el archivo.');
    throw error;
  });
  if (!isInside(root, real)) throw new HttpError(403, 'La ruta sale del proyecto.');
  return real;
}

async function resolveProjectPath(root, input, { missing = false } = {}) {
  const relative = cleanRelative(input);
  if (isProtected(relative)) throw new HttpError(403, 'Ese archivo es infraestructura del proyecto y no se edita desde el editor.');
  const target = path.resolve(root, ...relative.split('/'));
  if (!isInside(root, target)) throw new HttpError(403, 'La ruta sale del proyecto.');
  await assertRealInside(root, target, { missing });
  return { relative, target };
}

async function walkProject(root, relative = '') {
  const dir = relative ? path.join(root, ...relative.split('/')) : root;
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (PROJECT_IGNORED_DIRS.has(entry.name)) continue;
      files.push(...await walkProject(root, child));
      continue;
    }
    if (!entry.isFile() || PROJECT_IGNORED_FILES.has(entry.name) || /\.log$/i.test(entry.name)) continue;
    const stat = await fsp.stat(path.join(root, ...child.split('/')));
    files.push({ path: child, kind: 'file', size: stat.size, modified: stat.mtimeMs });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

function sendJson(res, status, value) {
  const body = Buffer.from(`${JSON.stringify(value)}\n`);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendText(res, status, text) {
  const body = Buffer.from(`${text}\n`);
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, 'El cuerpo de la petición es demasiado grande.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const body = await readBody(req, MAX_JSON_BODY);
  try { return JSON.parse(body.toString('utf8') || '{}'); }
  catch { throw new HttpError(400, 'JSON inválido.'); }
}

function checkRequest(req, allowRemote) {
  const host = req.headers.host ?? '';
  const hostname = host.startsWith('[')
    ? host.slice(1, host.indexOf(']')).toLowerCase()
    : host.split(':')[0].toLowerCase();
  if (!allowRemote && !['localhost', '127.0.0.1', '::1'].includes(hostname)) {
    throw new HttpError(403, 'Host no permitido. Ejecutá el editor en localhost.');
  }
  const origin = req.headers.origin;
  if (origin) {
    let originHost = '';
    try { originHost = new URL(origin).host; } catch { throw new HttpError(403, 'Origen inválido.'); }
    if (originHost !== host) throw new HttpError(403, 'Origen no permitido.');
  }
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    throw new HttpError(403, 'Petición cross-site bloqueada.');
  }
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-pyrus-editor'] !== '1') {
    throw new HttpError(403, 'Falta la cabecera del editor.');
  }
}

async function sendFile(req, res, target, { headers = {} } = {}) {
  let stat;
  try { stat = await fsp.stat(target); }
  catch { throw new HttpError(404, 'No existe el archivo.'); }
  if (stat.isDirectory()) throw new HttpError(404, 'No existe el archivo.');
  const responseHeaders = {
    'Content-Type': mimeFor(target),
    'Content-Length': stat.size,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  };
  res.writeHead(200, responseHeaders);
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = fs.createReadStream(target);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

async function servePackage(req, res, packageRoot, pathname) {
  let relative;
  try { relative = decodeURIComponent(pathname.slice(1)); }
  catch { throw new HttpError(400, 'Ruta inválida.'); }
  if (!relative) { res.writeHead(302, { Location: '/editor/' }); res.end(); return; }
  if (relative.endsWith('/')) relative += 'index.html';
  relative = cleanRelative(relative);
  const first = relative.split('/')[0];
  if (!STATIC_ROOTS.has(first)) throw new HttpError(404, 'No existe el recurso.');
  let target = path.resolve(packageRoot, ...relative.split('/'));
  if (!isInside(packageRoot, target)) throw new HttpError(403, 'Ruta inválida.');
  const stat = await fsp.stat(target).catch(() => null);
  if (stat?.isDirectory()) {
    if (!pathname.endsWith('/')) {
      res.writeHead(302, { Location: `${pathname}/` });
      res.end();
      return;
    }
    target = path.join(target, 'index.html');
  }
  await sendFile(req, res, target);
}

async function serveProject(req, res, projectRoot, id, pathname) {
  const prefix = `/p/${id}/`;
  let relative;
  try { relative = decodeURIComponent(pathname.slice(prefix.length)); }
  catch { throw new HttpError(400, 'Ruta inválida.'); }
  if (!relative) { res.writeHead(302, { Location: '/editor/' }); res.end(); return; }
  if (relative.endsWith('/')) relative += 'index.html';
  const clean = cleanRelative(relative);
  if (isIgnoredProjectPath(clean)) throw new HttpError(404, 'No existe el archivo.');
  let target = path.resolve(projectRoot, ...clean.split('/'));
  if (!isInside(projectRoot, target)) throw new HttpError(403, 'Ruta inválida.');
  const stat = await fsp.stat(target).catch(() => null);
  if (stat?.isDirectory()) {
    if (!pathname.endsWith('/')) {
      res.writeHead(302, { Location: `${pathname}/` });
      res.end();
      return;
    }
    target = path.join(target, 'index.html');
  }
  try { await assertRealInside(projectRoot, target); }
  catch { throw new HttpError(404, 'No existe el archivo.'); }
  await sendFile(req, res, target);
}

async function handleFileApi(req, res, projectRoot, url) {
  const input = url.searchParams.get('path');
  if (!input) throw new HttpError(400, 'Falta el parámetro path.');
  const { relative, target } = await resolveProjectPath(projectRoot, input, { missing: req.method === 'PUT' });

  if (req.method === 'GET' || req.method === 'HEAD') {
    try { await assertRealInside(projectRoot, target); }
    catch { throw new HttpError(404, 'No existe el archivo.'); }
    await sendFile(req, res, target);
    return;
  }

  if (req.method === 'PUT') {
    const bytes = await readBody(req, MAX_FILE_BODY);
    let stat = null;
    try { stat = await fsp.lstat(target); } catch { /* nuevo */ }
    if (stat?.isSymbolicLink()) throw new HttpError(403, 'No se escribe sobre symlinks.');
    await fsp.mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.tmp-${process.pid}-${Date.now()}`;
    try {
      await fsp.writeFile(temp, bytes);
      await fsp.rename(temp, target);
    } catch (error) {
      await fsp.rm(temp, { force: true }).catch(() => {});
      throw error;
    }
    sendJson(res, 200, { ok: true, path: relative, size: bytes.length });
    return;
  }

  if (req.method === 'DELETE') {
    if (relative === 'project.json') throw new HttpError(403, 'El manifiesto del proyecto no se elimina desde el editor.');
    let stat = null;
    try { stat = await fsp.lstat(target); }
    catch { throw new HttpError(404, 'No existe el archivo.'); }
    if (stat.isSymbolicLink()) throw new HttpError(403, 'No se borran symlinks.');
    if (stat.isDirectory()) throw new HttpError(400, 'La API no borra directorios.');
    await fsp.rm(target);
    sendJson(res, 200, { ok: true, path: relative });
    return;
  }

  throw new HttpError(405, 'Método no permitido.');
}

async function handleRename(req, res, projectRoot) {
  if (req.method !== 'POST') throw new HttpError(405, 'Método no permitido.');
  const body = await readJson(req);
  const from = await resolveProjectPath(projectRoot, body.from);
  const to = await resolveProjectPath(projectRoot, body.to, { missing: true });
  try { await fsp.lstat(to.target); throw new HttpError(409, 'Ya existe un archivo con ese nombre.'); }
  catch (error) { if (error instanceof HttpError) throw error; }
  const stat = await fsp.lstat(from.target);
  if (stat.isSymbolicLink()) throw new HttpError(403, 'No se renombran symlinks.');
  await fsp.mkdir(path.dirname(to.target), { recursive: true });
  await fsp.rename(from.target, to.target);
  sendJson(res, 200, { ok: true, from: from.relative, to: to.relative });
}

async function handleMkdir(req, res, projectRoot) {
  if (req.method !== 'POST') throw new HttpError(405, 'Método no permitido.');
  const body = await readJson(req);
  const { relative, target } = await resolveProjectPath(projectRoot, body.path, { missing: true });
  await fsp.mkdir(target, { recursive: true });
  sendJson(res, 200, { ok: true, path: relative });
}

async function handleApi(req, res, { projectRoot, projectId, manifest, version }) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  if (req.method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      version,
      project: { id: projectId, path: projectRoot, name: manifest.name },
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/session') {
    let current = manifest;
    try {
      const raw = JSON.parse(await fsp.readFile(path.join(projectRoot, 'project.json'), 'utf8'));
      current = normalizeManifest(raw, manifest.name);
    } catch { /* se conserva el manifiesto validado al arrancar */ }
    sendJson(res, 200, {
      project: {
        id: projectId,
        path: projectRoot,
        manifest: current,
      },
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/project/tree') {
    sendJson(res, 200, { files: await walkProject(projectRoot) });
    return;
  }

  if (pathname === '/api/project/file') {
    await handleFileApi(req, res, projectRoot, url);
    return;
  }

  if (pathname === '/api/project/rename') {
    await handleRename(req, res, projectRoot);
    return;
  }

  if (pathname === '/api/project/mkdir') {
    await handleMkdir(req, res, projectRoot);
    return;
  }

  throw new HttpError(404, 'No existe el endpoint.');
}

export function createEditorServer({
  projectRoot,
  packageRoot,
  manifest,
  projectId = projectIdFor(projectRoot),
  allowRemote = false,
  version = '0.1.0',
}) {
  const root = path.resolve(projectRoot);
  const pkg = path.resolve(packageRoot);

  return http.createServer(async (req, res) => {
    try {
      if (!req.url) throw new HttpError(400, 'Petición inválida.');
      checkRequest(req, allowRemote);
      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname;

      if (pathname === '/') {
        res.writeHead(302, { Location: '/editor/' });
        res.end();
        return;
      }

      if (pathname.startsWith('/api/')) {
        await handleApi(req, res, { projectRoot: root, projectId, manifest, version });
        return;
      }

      if (pathname === `/p/${projectId}` || pathname === `/p/${projectId}/`) {
        res.writeHead(302, { Location: '/editor/' });
        res.end();
        return;
      }

      if (pathname.startsWith(`/p/${projectId}/`)) {
        await serveProject(req, res, root, projectId, pathname);
        return;
      }

      await servePackage(req, res, pkg, pathname);
    } catch (error) {
      if (res.headersSent) { res.destroy(); return; }
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : 'Error interno del servidor.';
      const detail = error instanceof HttpError ? error.detail : error.message;
      if (status >= 500) console.error('[pyrus]', error);
      if (req.url?.startsWith('/api/')) {
        sendJson(res, status, { error: message, detail });
      } else {
        sendText(res, status, detail ? `${message}\n${detail}` : message);
      }
    }
  });
}
