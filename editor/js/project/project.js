// Proyecto activo: un único directorio real servido por el servidor local.

import { normalizePath } from '../model/paths.js';

export class Project {
  constructor({ id, manifest, source, root }) {
    this.id = id;
    this.manifest = manifest;
    this.source = source;
    this.root = root;
    this.baseURL = new URL('/p/', location.origin).href;
  }

  pathURL(path) {
    const encoded = normalizePath(path).split('/').map(encodeURIComponent).join('/');
    return new URL(`${this.id}/${encoded}`, this.baseURL).href;
  }

  readText(path) { return this.source.readText(path); }
  readBytes(path) { return this.source.readBytes(path); }
  readJSON(path) { return this.source.readJSON(path); }
  list(path = '') { return this.source.list(path); }
  walk(path = '') { return this.source.walk(path); }
  writeText(path, text) { return this.source.writeText(path, text); }
  writeBytes(path, bytes) { return this.source.writeBytes(path, bytes); }
  writeJSON(path, json) { return this.source.writeJSON(path, json); }
  remove(path) { return this.source.remove(path); }
  rename(from, to) { return this.source.rename(from, to); }
  mkdir(path) { return this.source.mkdir(path); }
  exists(path) { return this.source.exists(path); }
}
