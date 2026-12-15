// Viewport interactivo: selección, drag, pan, zoom, drop y overlay.

import { Preview } from '../preview.js';
import { icon } from './icons.js';

const MOD = (event) => event.ctrlKey || event.metaKey;

export class Viewport {
  constructor(container, { project, onSelect, getSelection, onCommitPositions, onEntityContext, onDropFile, onCoords, onPreviewError }) {
    this.container = container;
    this.project = project;
    this.onSelect = onSelect;
    this.getSelection = getSelection;
    this.onCommitPositions = onCommitPositions;
    this.onEntityContext = onEntityContext;
    this.onDropFile = onDropFile;
    this.onCoords = onCoords;
    this.preview = new Preview(container, { project, onStatusClick: onPreviewError });
    this.drag = null;
    this.pan = null;
    this.space = false;

    const tools = document.createElement('div');
    tools.className = 'viewport-tools';
    tools.innerHTML = `
      <button type="button" class="icon-button small" data-tool="fit" title="Ajustar vista (F)">${icon('fit')}</button>
      <button type="button" class="icon-button small" data-tool="zoom-in" title="Acercar">${icon('zoomIn')}</button>
      <button type="button" class="icon-button small" data-tool="zoom-out" title="Alejar">${icon('zoomOut')}</button>
      <button type="button" class="icon-button small active" data-tool="grid" title="Mostrar grilla">${icon('grid')}</button>`;
    this.coords = document.createElement('div');
    this.coords.className = 'viewport-coords';
    this.coords.textContent = '0, 0 · 100%';
    container.append(tools, this.coords);
    this.tools = tools;
    tools.addEventListener('pointerdown', (event) => event.stopPropagation());

    tools.querySelector('[data-tool="fit"]').addEventListener('click', () => this.fit());
    tools.querySelector('[data-tool="zoom-in"]').addEventListener('click', () => this.zoom(1));
    tools.querySelector('[data-tool="zoom-out"]').addEventListener('click', () => this.zoom(-1));
    tools.querySelector('[data-tool="grid"]').addEventListener('click', (event) => {
      container.classList.toggle('no-grid');
      event.currentTarget.classList.toggle('active', !container.classList.contains('no-grid'));
    });

    this._onPointerDown = this._pointerDown.bind(this);
    this._onPointerMove = this._pointerMove.bind(this);
    this._onPointerUp = this._pointerUp.bind(this);
    this._onWheel = this._wheel.bind(this);
    this._onContext = this._context.bind(this);
    this._onDrop = this._drop.bind(this);
    this._onDragOver = (event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; };
    this._onLeave = () => { if (!this.drag) this.preview.setHover(null); };
    container.addEventListener('pointerdown', this._onPointerDown);
    container.addEventListener('pointermove', this._onPointerMove);
    container.addEventListener('pointerup', this._onPointerUp);
    container.addEventListener('pointercancel', this._onPointerUp);
    container.addEventListener('wheel', this._onWheel, { passive: false });
    container.addEventListener('contextmenu', this._onContext);
    container.addEventListener('dragover', this._onDragOver);
    container.addEventListener('drop', this._onDrop);
    container.addEventListener('pointerleave', this._onLeave);
  }

  async load(state) {
    const result = await this.preview.load(state.doc, { path: state.path, kind: state.kind });
    this.fit();
    return result;
  }

  fit() {
    this.preview.fit();
    this._coords();
    this.onCoords?.({ x: 0, y: 0 }, this.preview.view.scale);
  }

  zoom(direction, clientX, clientY) {
    const rect = this.container.getBoundingClientRect();
    this.preview.zoom(direction, clientX ?? rect.left + rect.width / 2, clientY ?? rect.top + rect.height / 2);
    this._coords();
  }

  setSelection(ids) {
    this.preview.setSelection(ids);
  }

  _coords(clientX, clientY) {
    const pct = Math.round(this.preview.view.scale * 100);
    if (clientX === undefined) {
      this.coords.textContent = `— · ${pct}%`;
      return;
    }
    const p = this.preview.screenToWorld(clientX, clientY);
    this.coords.textContent = `${Math.round(p.x)}, ${Math.round(p.y)} · ${pct}%`;
    this.onCoords?.(p, pct);
  }

  _pointerDown(event) {
    this.container.focus({ preventScroll: true });
    if (event.button === 1 || (event.button === 0 && this.space)) {
      event.preventDefault();
      this.pan = { x: event.clientX, y: event.clientY };
      this.container.setPointerCapture(event.pointerId);
      this.container.style.cursor = 'grabbing';
      return;
    }
    if (event.button !== 0) return;
    const world = this.preview.screenToWorld(event.clientX, event.clientY);
    const entity = this.preview.hitTest(world.x, world.y);
    if (!entity) {
      this.onSelect(null, { ctrlKey: MOD(event), shiftKey: event.shiftKey });
      return;
    }
    this.onSelect(entity.id, { ctrlKey: MOD(event), shiftKey: event.shiftKey });
    const selection = this.getSelection?.() ?? new Set([entity.id]);
    if (!selection.has(entity.id)) return;
    const positions = new Map();
    for (const id of selection) {
      const e = this.preview.entity(id);
      if (e) positions.set(id, { x: e.x, y: e.y });
    }
    this.drag = {
      pointerId: event.pointerId,
      startX: world.x,
      startY: world.y,
      positions,
      moved: false,
    };
    this.container.setPointerCapture(event.pointerId);
    this.container.style.cursor = 'grabbing';
  }

  _pointerMove(event) {
    if (this.pan) {
      const dx = event.clientX - this.pan.x;
      const dy = event.clientY - this.pan.y;
      this.pan = { x: event.clientX, y: event.clientY };
      this.preview.pan(dx, dy);
      return;
    }
    if (this.drag) {
      const world = this.preview.screenToWorld(event.clientX, event.clientY);
      const rawX = world.x - this.drag.startX;
      const rawY = world.y - this.drag.startY;
      const dx = event.altKey ? rawX : Math.round(rawX);
      const dy = event.altKey ? rawY : Math.round(rawY);
      if (dx || dy) this.drag.moved = true;
      const updates = [];
      for (const [id, start] of this.drag.positions) updates.push({ id, x: start.x + dx, y: start.y + dy });
      this.preview.syncPositions(updates);
      this._coords(event.clientX, event.clientY);
      return;
    }
    const world = this.preview.screenToWorld(event.clientX, event.clientY);
    const entity = this.preview.hitTest(world.x, world.y);
    this.preview.setHover(entity?.id ?? null);
    this.container.style.cursor = entity ? 'move' : 'default';
    this._coords(event.clientX, event.clientY);
  }

  _pointerUp(event) {
    if (this.pan) {
      this.pan = null;
      this.container.style.cursor = '';
      try { this.container.releasePointerCapture(event.pointerId); } catch { /* ignorado */ }
      return;
    }
    if (!this.drag) return;
    const drag = this.drag;
    this.drag = null;
    this.container.style.cursor = '';
    try { this.container.releasePointerCapture(event.pointerId); } catch { /* ignorado */ }
    if (!drag.moved) return;
    const updates = [];
    for (const [id] of drag.positions) {
      const entity = this.preview.entity(id);
      if (entity) updates.push({ id, x: entity.x, y: entity.y });
    }
    this.onCommitPositions?.(updates);
  }

  _wheel(event) {
    event.preventDefault();
    this.preview.zoom(event.deltaY, event.clientX, event.clientY);
    this._coords(event.clientX, event.clientY);
  }

  _context(event) {
    event.preventDefault();
    const world = this.preview.screenToWorld(event.clientX, event.clientY);
    const entity = this.preview.hitTest(world.x, world.y);
    if (!entity) return;
    if (!this.getSelection?.().has(entity.id)) this.onSelect(entity.id, { ctrlKey: false, shiftKey: false });
    this.onEntityContext?.(entity, event);
  }

  _drop(event) {
    event.preventDefault();
    const path = event.dataTransfer.getData('application/x-pyrus-path');
    const kind = event.dataTransfer.getData('application/x-pyrus-kind');
    if (!path) return;
    const world = this.preview.screenToWorld(event.clientX, event.clientY);
    this.onDropFile?.({ path, kind, x: world.x, y: world.y });
  }

  destroy() {
    this.container.removeEventListener('pointerdown', this._onPointerDown);
    this.container.removeEventListener('pointermove', this._onPointerMove);
    this.container.removeEventListener('pointerup', this._onPointerUp);
    this.container.removeEventListener('pointercancel', this._onPointerUp);
    this.container.removeEventListener('wheel', this._onWheel);
    this.container.removeEventListener('contextmenu', this._onContext);
    this.container.removeEventListener('dragover', this._onDragOver);
    this.container.removeEventListener('drop', this._onDrop);
    this.container.removeEventListener('pointerleave', this._onLeave);
    this.preview.dispose();
    this.container.replaceChildren();
  }
}
