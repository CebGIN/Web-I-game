// Jerarquía plana de la escena/objeto activo.

import { escapeHTML } from './dom.js';
import { icon } from './icons.js';
import { showContextMenu } from './context-menu.js';
import { entitiesOf } from '../model/document.js';

export function createScenePanel(container, { actions }) {
  container.innerHTML = `
    <div class="panel scene-panel">
      <div class="panel-header">${icon('layers')} Escena <span class="badge mono" data-count>0</span></div>
      <div class="panel-body"><div class="tree" data-tree></div></div>
      <div class="panel-footer"><button type="button" class="button small" data-add>${icon('plus')} Agregar objeto</button></div>
    </div>`;
  const root = container.firstElementChild;
  const tree = root.querySelector('[data-tree]');
  const count = root.querySelector('[data-count]');
  const add = root.querySelector('[data-add]');
  tree.setAttribute('role', 'listbox');
  tree.setAttribute('aria-multiselectable', 'true');
  let state = null;
  let session = null;
  let selection = new Set();

  add.addEventListener('click', () => actions.addObject());

  function render() {
    tree.replaceChildren();
    if (!state) {
      tree.innerHTML = '<div class="tree-empty">Abrí una escena o un objeto.</div>';
      count.textContent = '0';
      return;
    }
    if (state.kind === 'component') {
      count.textContent = '—';
      add.disabled = true;
      tree.innerHTML = '<div class="tree-empty">Un componente no tiene jerarquía. Editá sus propiedades y animaciones en el inspector.</div>';
      return;
    }
    const nodes = entitiesOf(state.doc);
    count.textContent = String(nodes.length);
    add.disabled = state.kind !== 'scene';
    if (!nodes.length) {
      tree.innerHTML = '<div class="tree-empty">La escena está vacía. Agregá un objeto para empezar.</div>';
      return;
    }
    nodes.forEach((node, index) => {
      const name = node.name || `objeto-${index + 1}`;
      const components = Object.keys(node.components ?? {}).filter((key) => node.components[key] !== null);
      const summary = node.use ? 'prefab' : `${components.length} comp.`;
      const row = document.createElement('div');
      row.className = `tree-row scene-row${selection.has(name) ? ' selected' : ''}`;
      row.dataset.name = name;
      row.tabIndex = 0;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', selection.has(name) ? 'true' : 'false');
      row.title = node.use ? `Instancia de ${node.use}` : `${components.length} componente(s)`;
      row.innerHTML = `
        <span class="scene-index">${index + 1}</span>
        <span class="tree-glyph">${icon('object')}</span>
        <span class="tree-name">${escapeHTML(name)}</span>
        <span class="scene-type">${summary}</span>`;
      row.addEventListener('click', (event) => actions.select(name, event));
      row.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        actions.select(name, { ctrlKey: event.ctrlKey || event.metaKey, shiftKey: event.shiftKey });
      });
      row.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        if (!selection.has(name)) actions.select(name, { ctrlKey: false, shiftKey: false });
        const selected = actions.getSelection?.() ?? new Set([name]);
        const single = selected.size === 1;
        showContextMenu({
          x: event.clientX,
          y: event.clientY,
          items: [
            { label: 'Duplicar', icon: 'copy', shortcut: 'Ctrl+D', action: () => actions.duplicateSelection() },
            { label: 'Renombrar', icon: 'file', disabled: !single, action: () => actions.renameSelected() },
            { separator: true },
            { label: 'Guardar como prefab', icon: 'object', disabled: !single, action: () => actions.saveAsPrefab() },
            { label: 'Crear escena desde selección', icon: 'scene', action: () => actions.createSceneFromSelection() },
            ...(selected.size > 1 ? [{ label: 'Guardar cada uno como prefab', icon: 'object', action: () => actions.saveSelectionAsPrefabs?.() }] : []),
            { separator: true },
            { label: 'Eliminar', icon: 'trash', danger: true, shortcut: 'Supr', action: () => actions.deleteSelection() },
          ],
        });
      });
      tree.append(row);
    });
  }

  return {
    update({ session: nextSession, state: nextState, selection: nextSelection }) {
      session = nextSession;
      state = nextState;
      selection = nextSelection ?? new Set();
      render();
    },
  };
}
