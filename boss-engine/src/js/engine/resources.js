import { migrate, validateEnvelope, SceneValidationError } from './validation.js';

const fail = (path, msg) => { throw new SceneValidationError(path, msg); };

function validateSprite(json, label) {
  validateEnvelope(json, 'sprite-resource', label);
  if (typeof json.id !== 'string' || !json.id) fail(`${label}.id`, 'el recurso necesita un id (string)');
  if (typeof json.src !== 'string' || !json.src) fail(`${label}.src`, 'falta "src" (ruta de la imagen)');
  for (const k of ['cellWidth', 'cellHeight']) {
    if (typeof json[k] !== 'number' || !(json[k] > 0)) fail(`${label}.${k}`, 'debe ser un número > 0');
  }
  for (const [name, a] of Object.entries(json.animations ?? {})) {
    const p = `${label}.animations.${name}`;
    if (!a || typeof a !== 'object') fail(p, 'debe ser un objeto');
    for (const k of ['row', 'from', 'to', 'fps']) if (typeof a[k] !== 'number') fail(`${p}.${k}`, 'debe ser un número');
    if (a.to < a.from) fail(`${p}.to`, '"to" no puede ser menor que "from"');
  }
}

/** Registro de recursos indexado por id; las rutas se resuelven relativas al archivo (§4.7). */
export class ResourceRegistry {
  constructor() { this._byURL = new Map(); this._byId = new Map(); }

  load(url) {
    const abs = new URL(url, document.baseURI).href;
    let p = this._byURL.get(abs);
    if (!p) {
      p = this._fetch(abs);
      this._byURL.set(abs, p);
      p.catch(() => this._byURL.delete(abs));
    }
    return p;
  }

  async _fetch(abs) {
    const res = await fetch(abs);
    if (!res.ok) throw new Error(`No se pudo cargar el recurso ${abs} (HTTP ${res.status})`);
    let json = await res.json();
    json = migrate(json, `resource(${abs})`);
    validateSprite(json, `resource(${abs})`);
    const prev = this._byId.get(json.id);
    if (prev && prev.url !== abs) fail(`resource(${abs}).id`, `id duplicado "${json.id}" (ya definido en ${prev.url})`);
    const { format, version, id, src, cellWidth, cellHeight, animations = {}, ...rest } = json;
    const resource = { id, url: abs, format, version, src: new URL(src, abs).href, cellWidth, cellHeight, animations, extra: rest.extra ?? {} };
    this._byId.set(id, resource);
    return resource;
  }

  async preload(urls, baseURL = document.baseURI) {
    await Promise.all(urls.map((u) => this.load(new URL(u, baseURL).href)));
  }

  get(id) { return this._byId.get(id) ?? null; }
  getURL(id) { return this._byId.get(id)?.url ?? null; }
  has(id) { return this._byId.has(id); }
  all() { return [...this._byId.values()]; }
  clear() { this._byURL.clear(); this._byId.clear(); }
}
