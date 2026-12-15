// Preview pausado del documento activo. Usa el motor real y URLs HTTP
// del proyecto servido por el servidor local.

import { RenderSystem } from '../../src/js/index.js';

const OBJECT_META = new Set(['format', 'version', 'name']);
const COMPONENT_META = new Set(['format', 'version', 'name']);

/** Texto legible para un error de carga de una entidad. */
export function describePreviewError(error) {
  if (error?.failures?.length) {
    return error.failures
      .map((failure) => `<${failure.component}>${failure.use ? ` (use="${failure.use}")` : ''}: ${failure.error?.message ?? failure.error ?? 'error'}`)
      .join(' | ');
  }
  return error?.detail ?? error?.message ?? String(error);
}

function stripObjectMeta(node) {
  const out = {};
  for (const [key, value] of Object.entries(node ?? {})) if (!OBJECT_META.has(key)) out[key] = value;
  return out;
}

function stripComponentMeta(node) {
  const out = {};
  for (const [key, value] of Object.entries(node ?? {})) if (!COMPONENT_META.has(key)) out[key] = value;
  return out;
}

function previewDocFor(doc, kind, manifest) {
  if (kind === 'scene') {
    return { ...structuredClone(doc), world: { ...manifest.world, ...(doc.world ?? {}) } };
  }
  if (kind === 'object') {
    const node = stripObjectMeta(doc);
    node.name = doc.name || 'objeto';
    if (node.x === undefined) node.x = 80;
    if (node.y === undefined) node.y = 80;
    return {
      format: 'game-scene', version: 2, id: 'preview',
      world: { ...manifest.world },
      objects: [node],
    };
  }
  const node = stripComponentMeta(doc);
  const type = doc.type || (doc.animations ? 'pyrus-animated-sprite' : 'pyrus-static-sprite');
  const comp = { ...node, type };
  if (type === 'pyrus-animated-sprite' && !comp.animation && comp.animations) {
    comp.animation = Object.keys(comp.animations)[0] ?? undefined;
  }
  return {
    format: 'game-scene', version: 2, id: 'preview-component',
    world: { width: 360, height: 240, gravity: 0, 'fixed-hz': 60 },
    objects: [{ name: 'componente', x: 140, y: 86, components: { preview: comp } }],
  };
}

export class Preview {
  constructor(container, { project, onStatusClick } = {}) {
    this.container = container;
    this.project = project;
    this.onStatusClick = onStatusClick;
    this.statusDetails = '';
    this.view = { scale: 1, x: 0, y: 0 };
    this.selection = new Set();
    this.hover = null;
    this.doc = null;
    this.kind = null;
    this.path = null;
    this.error = null;

    this.stage = document.createElement('div');
    this.stage.className = 'preview-stage';
    this.overlay = document.createElement('div');
    this.overlay.className = 'preview-overlay';
    this.status = document.createElement('div');
    this.status.className = 'preview-status';
    this.status.addEventListener('click', () => {
      if (this.statusDetails) this.onStatusClick?.(this.statusDetails);
    });

    this.world = document.createElement('pyrus-world');
    this.world.className = 'editor-world';
    this.world.setAttribute('paused', '');
    this.stage.append(this.world);
    container.append(this.stage, this.overlay, this.status);

    this.world.paused = true;
    this.world.use(new RenderSystem({ pauseSprites: false }));
    this.world.start();

    this._onResize = () => this.fit();
    if (typeof ResizeObserver !== 'undefined') {
      this._observer = new ResizeObserver(this._onResize);
      this._observer.observe(container);
    }
    this.setStatus('Preparando preview…');
  }

  setStatus(text, tone = '', details = '') {
    this.status.textContent = text ?? '';
    this.status.dataset.tone = tone;
    this.status.hidden = !text;
    this.statusDetails = details ?? '';
    this.status.title = details ?? '';
    this.status.style.cursor = details ? 'pointer' : 'default';
  }

  async load(doc, { path, kind }) {
    this.error = null;
    this.doc = doc;
    this.path = path;
    this.kind = kind;
    const previewDoc = previewDocFor(doc, kind, this.project.manifest);
    const world = previewDoc.world;
    for (const [key, attr] of Object.entries({ width: 'world-width', height: 'world-height', gravity: 'gravity', 'fixed-hz': 'fixed-hz' })) {
      if (world?.[key] !== undefined) this.world.setAttribute(attr, String(world[key]));
    }
    this.world.paused = true;
    this.setStatus('Cargando…');
    try {
      await this.world.loadDocumentData(previewDoc, this.project.pathURL(path), { mode: 'replace' });
      const result = await this.world.whenSettled();
      if (!result.ok) {
        const errors = result.errors ?? [];
        const details = errors.map(describePreviewError).join('\n');
        const first = errors[0] ? describePreviewError(errors[0]) : 'error desconocido';
        this.setStatus(`${errors.length} entidad(es) no cargaron · ${first}`, 'error', details);
      } else {
        this.setStatus(kind === 'component' ? 'Preview de componente · sin simulación' : 'Preview pausado · sin simulación');
      }
      this.fit();
      this.renderOverlay();
      return result;
    } catch (error) {
      this.error = error;
      const message = describePreviewError(error);
      this.setStatus(message, 'error', message);
      return { ok: false, errors: [error] };
    }
  }

  fit() {
    const rect = this.container.getBoundingClientRect();
    const ww = this.world.worldWidth || 1;
    const wh = this.world.worldHeight || 1;
    if (rect.width < 2 || rect.height < 2) return;
    const pad = 32;
    const scale = Math.max(0.05, Math.min((rect.width - pad * 2) / ww, (rect.height - pad * 2) / wh));
    this.view = {
      scale,
      x: Math.round((rect.width - ww * scale) / 2),
      y: Math.round((rect.height - wh * scale) / 2),
    };
    this.stage.style.width = `${ww}px`;
    this.stage.style.height = `${wh}px`;
    this.stage.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${scale})`;
    this.renderOverlay();
  }

  zoom(delta, clientX, clientY) {
    const rect = this.container.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const factor = delta > 0 ? 0.9 : 1.1;
    const next = Math.max(0.08, Math.min(4, this.view.scale * factor));
    const wx = (px - this.view.x) / this.view.scale;
    const wy = (py - this.view.y) / this.view.scale;
    this.view.scale = next;
    this.view.x = px - wx * next;
    this.view.y = py - wy * next;
    this.stage.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${next})`;
    this.renderOverlay();
  }

  pan(dx, dy) {
    this.view.x += dx;
    this.view.y += dy;
    this.stage.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${this.view.scale})`;
    this.renderOverlay();
  }

  screenToWorld(clientX, clientY) {
    const rect = this.container.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.view.x) / this.view.scale,
      y: (clientY - rect.top - this.view.y) / this.view.scale,
    };
  }

  worldToScreen(x, y) {
    return { x: this.view.x + x * this.view.scale, y: this.view.y + y * this.view.scale };
  }

  _triggerBody(entity) {
    return entity.components.find((c) => c.bodyType === 'trigger') ?? null;
  }

  bounds(entity) {
    const body = entity.body ?? this._triggerBody(entity);
    if (body) {
      const a = body.aabb;
      return { x: a.x, y: a.y, w: a.w, h: a.h };
    }
    const sprite = entity.sprite;
    if (sprite) {
      const size = sprite.displaySize;
      return {
        x: entity.x + (sprite._a?.offsetX ?? 0),
        y: entity.y + (sprite._a?.offsetY ?? 0),
        w: size.width,
        h: size.height,
      };
    }
    const visual = entity.components.find((c) => c._a?.width && c._a?.height);
    if (visual) return { x: entity.x, y: entity.y, w: visual._a.width, h: visual._a.height };
    return { x: entity.x, y: entity.y, w: 32, h: 32 };
  }

  hitTest(worldX, worldY) {
    const list = [...this.world.entities]
      .map((entity, index) => ({ entity, index, z: Number(entity.style.zIndex) || 0 }))
      .filter(({ entity }) => entity.ready && !entity.hasAttribute('hidden'))
      .sort((a, b) => a.z - b.z || a.index - b.index);
    for (let i = list.length - 1; i >= 0; i--) {
      const b = this.bounds(list[i].entity);
      if (worldX >= b.x && worldX <= b.x + b.w && worldY >= b.y && worldY <= b.y + b.h) return list[i].entity;
    }
    return null;
  }

  setSelection(ids) {
    this.selection = new Set(ids);
    this.renderOverlay();
  }

  setHover(id) {
    if (this.hover === id) return;
    this.hover = id;
    this.renderOverlay();
  }

  renderOverlay() {
    this.overlay.textContent = '';
    const ids = new Set(this.selection);
    if (this.hover) ids.add(this.hover);
    const byId = new Map(this.world.entities.map((e) => [e.id, e]));

    // Gizmo tenue para cuerpos sin sprite/visual: un objeto vacío debe seguir siendo visible.
    for (const entity of this.world.entities) {
      if (!entity.ready || ids.has(entity.id)) continue;
      if (entity.sprite) continue;
      if (entity.components.some((c) => c.localName === 'game-wall-visual')) continue;
      const body = entity.body ?? this._triggerBody(entity);
      if (!body) continue;
      const b = this.bounds(entity);
      const p = this.worldToScreen(b.x, b.y);
      const box = document.createElement('div');
      box.className = 'body-gizmo';
      box.style.left = `${p.x}px`;
      box.style.top = `${p.y}px`;
      box.style.width = `${Math.max(1, b.w * this.view.scale)}px`;
      box.style.height = `${Math.max(1, b.h * this.view.scale)}px`;
      this.overlay.append(box);
    }

    for (const id of ids) {
      const entity = byId.get(id);
      if (!entity) continue;
      const b = this.bounds(entity);
      const p = this.worldToScreen(b.x, b.y);
      const box = document.createElement('div');
      box.className = `selection-box${this.selection.has(id) ? ' selected' : ' hover'}`;
      box.style.left = `${p.x}px`;
      box.style.top = `${p.y}px`;
      box.style.width = `${Math.max(1, b.w * this.view.scale)}px`;
      box.style.height = `${Math.max(1, b.h * this.view.scale)}px`;
      const label = document.createElement('span');
      label.textContent = entity.id;
      box.append(label);
      this.overlay.append(box);
    }
  }

  entity(id) {
    return this.world.entities.find((e) => e.id === id) ?? null;
  }

  syncPositions(updates) {
    for (const { id, x, y } of updates) {
      const entity = this.entity(id);
      if (!entity) continue;
      entity.x = x;
      entity.y = y;
      entity._applyTransform?.();
    }
    this.renderOverlay();
  }

  dispose() {
    this._observer?.disconnect();
    this.world.stop();
    this.world.clear();
    this.world.remove();
    this.stage.remove();
    this.overlay.remove();
    this.status.remove();
  }
}
