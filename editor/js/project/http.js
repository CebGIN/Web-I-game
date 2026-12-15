// Fuente de archivos HTTP contra el servidor local de Pyrus.

import { basename, normalizePath } from '../model/paths.js';

const API = '/api/project';

function apiURL(path, params = {}) {
  const url = new URL(`${API}${path}`, location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.href;
}

async function readError(response) {
  let body = null;
  try { body = await response.json(); } catch { /* texto plano */ }
  const error = new Error(body?.error || `HTTP ${response.status}`);
  error.status = response.status;
  error.detail = body?.detail || '';
  return error;
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers: {
      ...(options.method && options.method !== 'GET' ? { 'X-Pyrus-Editor': '1' } : {}),
      ...(options.headers ?? {}),
    },
  });
  if (!response.ok) throw await readError(response);
  return response;
}

export class HttpProjectSource {
  constructor() {
    this.api = API;
  }

  async walk() {
    const response = await request(apiURL('/tree'));
    const data = await response.json();
    return (data.files ?? []).map((file) => ({ ...file, kind: 'file' }));
  }

  async list(path = '') {
    const clean = normalizePath(path);
    const files = await this.walk();
    const seen = new Map();
    for (const file of files) {
      if (clean && !file.path.startsWith(`${clean}/`)) continue;
      const rest = clean ? file.path.slice(clean.length + 1) : file.path;
      const [name] = rest.split('/');
      if (!name) continue;
      const child = clean ? `${clean}/${name}` : name;
      seen.set(child, { name, path: child, kind: rest.includes('/') ? 'dir' : 'file' });
    }
    return [...seen.values()].sort((a, b) => (
      a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1
    ));
  }

  async readText(path) {
    const response = await request(apiURL('/file', { path: normalizePath(path) }));
    return response.text();
  }

  async readJSON(path) {
    return JSON.parse(await this.readText(path));
  }

  async readBytes(path) {
    const response = await request(apiURL('/file', { path: normalizePath(path) }));
    return new Uint8Array(await response.arrayBuffer());
  }

  async writeText(path, text) {
    return this.writeBytes(path, new TextEncoder().encode(text));
  }

  async writeJSON(path, json) {
    return this.writeText(path, `${JSON.stringify(json, null, 2)}\n`);
  }

  async writeBytes(path, bytes) {
    const body = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    await request(apiURL('/file', { path: normalizePath(path) }), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body,
    });
  }

  async exists(path) {
    const response = await fetch(apiURL('/file', { path: normalizePath(path) }), {
      method: 'HEAD',
      cache: 'no-store',
    });
    if (response.status === 404) return false;
    if (!response.ok) throw await readError(response);
    return true;
  }

  async remove(path) {
    await request(apiURL('/file', { path: normalizePath(path) }), { method: 'DELETE' });
  }

  async rename(from, to) {
    await request(apiURL('/rename'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: normalizePath(from), to: normalizePath(to) }),
    });
  }

  async mkdir(path) {
    await request(apiURL('/mkdir'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: normalizePath(path) }),
    });
  }

  async file(path) {
    const bytes = await this.readBytes(path);
    return {
      name: basename(path),
      size: bytes.byteLength,
      lastModified: Date.now(),
      text: async () => new TextDecoder().decode(bytes),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    };
  }
}
