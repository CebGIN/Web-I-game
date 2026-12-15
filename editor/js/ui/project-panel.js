// Panel de archivos del proyecto.

import { escapeHTML } from './dom.js';
import { icon } from './icons.js';
import { showContextMenu } from './context-menu.js';
import { kindForPath } from '../project/format.js';

const ICONS = { scene: 'scene', object: 'object', component: 'component', asset: 'image', document: 'file', file: 'file' };

export function createProjectPanel(container, { actions }) {
  container.innerHTML = `
    <div class="panel project-panel">
      <div class="panel-header">${icon('folder')} Proyecto <div class="panel-actions"><button type="button" class="icon-button small" data-refresh title="Actualizar archivos">${icon('refresh')}</button></div></div>
      <div class="panel-toolbar"><div class="search-field">${icon('search')}<input type="search" data-filter placeholder="Buscar archivos…" autocomplete="off"></div></div>
      <div class="panel-body"><div class="tree" data-tree></div></div>
      <div class="panel-footer">
        <button type="button" class="button small" data-new="scene" title="Nueva escena">${icon('scene')} Escena</button>
        <button type="button" class="button small" data-new="object" title="Nuevo objeto">${icon('object')} Objeto</button>
        <button type="button" class="button small" data-new="component" title="Nuevo componente">${icon('component')} Comp.</button>
        <button type="button" class="icon-button small" data-asset title="Importar imagen a assets/sprites">${icon('upload')}</button>
      </div>
      <input type="file" accept="image/*" data-asset-input hidden>
    </div>`;
  const root = container.firstElementChild;
  const treeEl = root.querySelector('[data-tree]');
  const filter = root.querySelector('[data-filter]');
  const assetInput = root.querySelector('[data-asset-input]');
  const collapsed = new Set();
  let session = null;
  let selectedPath = null;
  let query = '';

  root.querySelector('[data-refresh]').addEventListener('click', () => actions.refreshTree());
  root.querySelectorAll('[data-new]').forEach((button) => button.addEventListener('click', () => actions.newDocument(button.dataset.new)));
  root.querySelector('[data-asset]').addEventListener('click', () => assetInput.click());
  assetInput.addEventListener('change', () => {
    if (assetInput.files?.[0]) actions.importAsset(assetInput.files[0]);
    assetInput.value = '';
  });
  filter.addEventListener('input', () => { query = filter.value.trim().toLowerCase(); render(); });

  function matches(node) {
    if (!query) return true;
    if (node.name.toLowerCase().includes(query)) return true;
    return node.children?.some(matches) ?? false;
  }

  function render() {
    if (!session) return;
    treeEl.replaceChildren();
    const nodes = (session.tree ?? []).filter(matches);
    if (!nodes.length) {
      treeEl.innerHTML = `<div class="tree-empty">${query ? 'Sin coincidencias.' : 'El proyecto está vacío.'}</div>`;
      return;
    }
    renderNodes(nodes, treeEl, 0);
  }

  function renderNodes(nodes, parent, depth) {
    for (const node of nodes) {
      if (node.kind === 'dir') {
        const row = document.createElement('div');
        row.className = 'tree-row';
        row.dataset.path = node.path;
        row.dataset.kind = 'dir';
        row.tabIndex = 0;
        row.style.paddingLeft = `${6 + depth * 10}px`;
        const open = !collapsed.has(node.path);
        row.innerHTML = `
          <button type="button" class="tree-toggle" aria-label="${open ? 'Contraer' : 'Expandir'}">${icon(open ? 'chevronDown' : 'chevronRight')}</button>
          <span class="tree-glyph">${icon(open ? 'folder' : 'folder')}</span>
          <span class="tree-name">${escapeHTML(node.name)}</span>
          <span class="tree-meta">${node.children?.length ?? 0}</span>`;
        const toggle = () => {
          if (collapsed.has(node.path)) collapsed.delete(node.path); else collapsed.add(node.path);
          render();
        };
        row.addEventListener('click', (event) => {
          if (event.target.closest('.tree-toggle') || event.detail === 1) toggle();
        });
        row.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          toggle();
        });
        parent.append(row);
        if (open && node.children?.length) {
          const children = document.createElement('div');
          children.className = 'tree-children';
          parent.append(children);
          renderNodes(node.children.filter(matches), children, depth + 1);
        }
        continue;
      }
      const kind = node.fileKind ?? kindForPath(node.path);
      const row = document.createElement('div');
      row.className = `tree-row${selectedPath === node.path ? ' selected' : ''}`;
      row.dataset.path = node.path;
      row.dataset.kind = kind;
      row.draggable = true;
      row.tabIndex = 0;
      row.style.paddingLeft = `${6 + depth * 10}px`;
      row.innerHTML = `
        <span class="tree-toggle"></span>
        <span class="tree-glyph">${icon(ICONS[kind] ?? 'file')}</span>
        <span class="tree-name">${escapeHTML(node.name)}</span>`;
      row.addEventListener('click', () => { selectedPath = node.path; render(); });
      row.addEventListener('dblclick', () => actions.openFile(node.path, kind));
      row.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        actions.openFile(node.path, kind);
      });
      row.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        selectedPath = node.path;
        render();
        showContextMenu({
          x: event.clientX,
          y: event.clientY,
          items: [
            { label: 'Abrir', icon: 'external', action: () => actions.openFile(node.path, kind) },
            { separator: true },
            { label: 'Renombrar', icon: 'file', action: () => actions.renamePath(node.path) },
            { label: 'Duplicar', icon: 'copy', action: () => actions.duplicatePath(node.path) },
            { separator: true },
            { label: 'Eliminar', icon: 'trash', danger: true, action: () => actions.deletePath(node.path) },
          ],
        });
      });
      row.addEventListener('dragstart', (event) => {
        const dragKind = kind === 'scene' ? 'scene-file' : kind === 'object' ? 'object-file' : kind === 'component' ? 'component-file' : 'asset-file';
        event.dataTransfer.setData('application/x-pyrus-path', node.path);
        event.dataTransfer.setData('application/x-pyrus-kind', dragKind);
        event.dataTransfer.setData('text/plain', node.path);
        event.dataTransfer.effectAllowed = 'copy';
      });
      parent.append(row);
    }
  }

  return {
    update(nextSession) {
      session = nextSession;
      render();
    },
    get selected() { return selectedPath; },
  };
}
