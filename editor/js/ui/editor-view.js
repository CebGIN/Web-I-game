// Shell del editor: paneles, tabs, toolbar, menús, splitters y atajos.

import { createProjectPanel } from './project-panel.js';
import { createScenePanel } from './scene-panel.js';
import { createInspectorPanel } from './inspector-panel.js';
import { createConsolePanel } from './console-panel.js';
import { Viewport } from './viewport.js';
import { showContextMenu } from './context-menu.js';
import { openDialog } from './dialog.js';
import { icon } from './icons.js';
import { basename } from '../model/paths.js';
import { entitiesOf } from '../model/document.js';
import { escapeHTML } from './dom.js';
import { describePreviewError } from '../preview.js';

const TAB_ICONS = { scene: 'scene', object: 'object', component: 'component' };
const KIND_LABEL = { scene: 'Escena', object: 'Objeto', component: 'Componente' };

export class EditorView {
  constructor(root, { session, actions }) {
    this.root = root;
    this.session = session;
    this.actions = actions;
    this.selectionByPath = new Map();
    this.lastSelected = null;
    this.activePath = null;
    this._previewTimer = 0;
    this._coords = { x: 0, y: 0, zoom: 1 };
    this._lastPreviewErrorKey = '';
    this._onKeyDown = this._keyDown.bind(this);
    this._onKeyUp = this._keyUp.bind(this);
  }

  async mount(state) {
    this.root.innerHTML = `
      <div class="editor-view" style="--scene-h:200px">
        <div class="editor-menu-bar">
          <div class="menubar-brand">${icon('logo')} Pyrus</div>
          <button type="button" class="menubar-item" data-menu="file">Archivo</button>
          <button type="button" class="menubar-item" data-menu="edit">Editar</button>
          <button type="button" class="menubar-item" data-menu="view">Ver</button>
          <button type="button" class="menubar-item" data-menu="object">Objeto</button>
          <button type="button" class="menubar-item" data-menu="component">Componente</button>
          <span class="menubar-project">${escapeHTML(this.session.manifest.name)}</span>
          <div class="spacer"></div>
          <button type="button" class="icon-button" data-action="theme" title="Cambiar tema">${icon('settings')}</button>
        </div>
        <div class="editor-toolbar">
          <div class="toolbar-group">
            <button type="button" class="icon-button" data-action="save" title="Guardar (Ctrl+S)">${icon('save')}</button>
            <button type="button" class="icon-button" data-action="undo" title="Deshacer (Ctrl+Z)">${icon('undo')}</button>
            <button type="button" class="icon-button" data-action="redo" title="Rehacer (Ctrl+Shift+Z)">${icon('redo')}</button>
          </div>
          <span class="separator"></span>
          <div class="toolbar-group">
            <button type="button" class="icon-button active" title="Herramienta mover">${icon('move')}</button>
          </div>
          <span class="separator"></span>
          <div class="toolbar-group">
            <button type="button" class="icon-button" data-action="fit" title="Ajustar vista (F)">${icon('fit')}</button>
            <button type="button" class="icon-button" data-action="zoom-out" title="Alejar">${icon('zoomOut')}</button>
            <button type="button" class="icon-button" data-action="zoom-in" title="Acercar">${icon('zoomIn')}</button>
            <button type="button" class="icon-button" data-action="refresh-preview" title="Refrescar preview">${icon('refresh')}</button>
          </div>
          <div class="spacer"></div>
          <span class="toolbar-label" data-save-label>Guardado</span>
          <button type="button" class="button" data-action="run" title="Abrir la escena en el demo">${icon('play')} Run</button>
        </div>
        <div class="editor-main">
          <div data-panel="project"></div>
          <div class="split-h" data-split="left"></div>
          <div class="workspace">
            <div class="tab-bar" data-tabs></div>
            <div class="viewport" data-viewport tabindex="0"></div>
          </div>
          <div class="split-h" data-split="right"></div>
          <div class="editor-right">
            <div data-panel="scene"></div>
            <div class="split-v" data-split="scene"></div>
            <div data-panel="inspector"></div>
          </div>
        </div>
        <div class="editor-console">
          <div class="split-v" data-split="console"></div>
          <div data-panel="console"></div>
        </div>
        <div class="editor-status">
          <span class="status-item status-save"><i class="status-dot"></i><span data-status-save>Guardado</span></span>
          <span class="status-item status-selection" data-status-selection></span>
          <span class="status-item optional">${icon('folder')} <span data-status-project title="${escapeHTML(this.session.project.root ?? '')}">${escapeHTML(basename(this.session.project.root ?? '') || 'Disco local')}</span></span>
          <span class="spacer"></span>
          <span class="status-item optional">${escapeHTML(this.session.manifest.name)}</span>
          <span class="status-item optional">${icon('zoomIn')} <span data-status-zoom>100%</span></span>
          <span class="status-item">${icon('file')}<span data-status-doc>—</span></span>
        </div>
      </div>`;
    this.editor = this.root.firstElementChild;
    this.tabsEl = this.editor.querySelector('[data-tabs]');
    this.tabsEl.setAttribute('role', 'tablist');
    this.tabsEl.setAttribute('aria-label', 'Documentos abiertos');
    this.previewHost = this.editor.querySelector('[data-viewport]');
    this.projectPanel = createProjectPanel(this.editor.querySelector('[data-panel="project"]'), {
      actions: {
        openFile: (path, kind) => this.actions.openDoc(path, kind),
        newDocument: (kind) => this.actions.newDocument(kind),
        refreshTree: () => this.actions.refreshTree(),
        renamePath: (path) => this.actions.renamePath(path),
        duplicatePath: (path) => this.actions.duplicatePath(path),
        deletePath: (path) => this.actions.deletePath(path),
        importAsset: (file) => this.actions.importAsset(file),
      },
    });
    this.scenePanel = createScenePanel(this.editor.querySelector('[data-panel="scene"]'), {
      actions: {
        select: (name, event) => this.select(name, event),
        getSelection: () => this.selection(),
        addObject: () => this.actions.addObject(),
        duplicateSelection: () => this.actions.duplicateSelection([...this.selection()]),
        deleteSelection: () => this.actions.deleteSelection([...this.selection()]),
        renameSelected: () => this.actions.renameSelected([...this.selection()]),
        saveAsPrefab: () => this.actions.saveAsPrefab([...this.selection()]),
        saveSelectionAsPrefabs: () => this.actions.saveSelectionAsPrefabs([...this.selection()]),
        createSceneFromSelection: () => this.actions.createSceneFromSelection([...this.selection()]),
      },
    });
    this.inspectorPanel = createInspectorPanel(this.editor.querySelector('[data-panel="inspector"]'), {
      session: this.session,
      actions: this._inspectorActions(),
    });
    this.consolePanel = createConsolePanel(this.editor.querySelector('[data-panel="console"]'), {
      actions: {
        clearMessages: () => this.actions.clearMessages(),
        clearProblems: () => this.actions.clearProblems?.(),
        openFile: (path, kind) => this.actions.openDoc(path, kind),
      },
    });
    this.viewport = new Viewport(this.previewHost, {
      project: this.session.project,
      onSelect: (id, modifiers) => this.select(id, modifiers),
      getSelection: () => this.selection(),
      onCommitPositions: (updates) => this.actions.moveObjects(updates),
      onEntityContext: (entity, event) => this._entityContext(entity, event),
      onDropFile: (payload) => this.actions.dropFile(payload),
      onCoords: (point, zoom) => { this._coords = { ...point, zoom }; this._renderStatus(); },
      onPreviewError: (details) => this._showPreviewErrors(details),
    });
    this._bind();
    this._bindSplitters();
    document.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('keyup', this._onKeyUp);
    await this.openDoc(state);
  }

  _inspectorActions() {
    return {
      toast: (message, tone) => this.actions.toast(message, tone),
      setObjectProp: (index, key, value) => { this.actions.setObjectProp(index, key, value); this._schedulePreview(); },
      resetObjectProp: (index, key) => { this.actions.resetObjectProp(index, key); this._schedulePreview(); },
      setComponentProp: (index, name, type, key, value) => { this.actions.setComponentProp(index, name, type, key, value); this._schedulePreview(); },
      removeComponent: (index, name, options) => { this.actions.removeComponent(index, name, options); this._schedulePreview(); },
      removeComponentOverride: (index, name) => { this.actions.removeComponentOverride(index, name); this._schedulePreview(); },
      addComponent: (index, type) => { this.actions.addComponent(index, type); this._schedulePreview(); },
      setWorld: (key, value) => { this.actions.setWorld(key, value); this._schedulePreview(); },
      setComponentDocProp: (key, value) => { this.actions.setComponentDocProp(key, value); this._schedulePreview(); },
      duplicateSelection: () => this.actions.duplicateSelection([...this.selection()]),
      deleteSelection: () => this.actions.deleteSelection([...this.selection()]),
      renameSelected: () => this.actions.renameSelected([...this.selection()]),
      saveAsPrefab: () => this.actions.saveAsPrefab([...this.selection()]),
      createSceneFromSelection: () => this.actions.createSceneFromSelection([...this.selection()]),
      saveSelectionAsPrefabs: () => this.actions.saveSelectionAsPrefabs([...this.selection()]),
    };
  }

  _bind() {
    this.editor.addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (!action) return;
      if (action === 'save') this.actions.save();
      if (action === 'undo') this.actions.undo();
      if (action === 'redo') this.actions.redo();
      if (action === 'fit') this.viewport.fit();
      if (action === 'zoom-in') this.viewport.zoom(1);
      if (action === 'zoom-out') this.viewport.zoom(-1);
      if (action === 'refresh-preview') this.refreshPreview();
      if (action === 'theme') this.actions.toggleTheme();
      if (action === 'run') this.actions.run();
    });
    this.editor.querySelectorAll('[data-menu]').forEach((button) => {
      button.addEventListener('click', () => this._openMenu(button.dataset.menu, button));
    });
    this.tabsEl.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-tab-path]');
      if (!tab) return;
      if (event.target.closest('[data-close-tab]')) {
        this.actions.closeDoc(tab.dataset.tabPath);
        return;
      }
      this.actions.openDoc(tab.dataset.tabPath, tab.dataset.tabKind);
    });
    this.tabsEl.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      const tab = event.target.closest('[data-tab-path]');
      if (tab) this.actions.closeDoc(tab.dataset.tabPath);
    });
  }

  _bindSplitters() {
    const bind = (selector, { varName, storageKey, sign, axis = 'x' }) => {
      const split = this.editor.querySelector(selector);
      if (!split) return;
      split.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        split.setPointerCapture(event.pointerId);
        const start = axis === 'x' ? event.clientX : event.clientY;
        const computed = getComputedStyle(this.editor).getPropertyValue(varName).trim();
        const initial = parseFloat(computed) || (varName === '--left-w' ? 268 : varName === '--right-w' ? 332 : 180);
        const move = (ev) => {
          const current = axis === 'x' ? ev.clientX : ev.clientY;
          const delta = (current - start) * sign;
          const min = varName === '--console-h' ? 90 : 140;
          const max = varName === '--console-h' ? Math.max(200, window.innerHeight - 260) : Math.max(240, window.innerWidth - 520);
          const value = Math.max(min, Math.min(max, initial + delta));
          this.editor.style.setProperty(varName, `${value}px`);
        };
        const up = () => {
          split.removeEventListener('pointermove', move);
          split.removeEventListener('pointerup', up);
          const value = getComputedStyle(this.editor).getPropertyValue(varName).trim();
          try { localStorage.setItem(storageKey, value); } catch { /* ignorado */ }
          this.viewport.fit();
        };
        split.addEventListener('pointermove', move);
        split.addEventListener('pointerup', up);
      });
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) this.editor.style.setProperty(varName, saved);
      } catch { /* ignorado */ }
    };
    bind('[data-split="left"]', { varName: '--left-w', storageKey: 'pyrus.editor.left', sign: 1, axis: 'x' });
    bind('[data-split="right"]', { varName: '--right-w', storageKey: 'pyrus.editor.right', sign: -1, axis: 'x' });
    bind('[data-split="scene"]', { varName: '--scene-h', storageKey: 'pyrus.editor.scene', sign: 1, axis: 'y' });
    bind('[data-split="console"]', { varName: '--console-h', storageKey: 'pyrus.editor.console', sign: -1, axis: 'y' });
  }

  _openMenu(name, button) {
    const rect = button.getBoundingClientRect();
    const state = this.session.current();
    const selection = this.selection();
    const one = selection.size === 1;
    const isScene = state?.kind === 'scene';
    const disabled = !state;
    const items = [];
    if (name === 'file') {
      items.push(
        { label: 'Guardar', icon: 'save', shortcut: 'Ctrl+S', disabled, action: () => this.actions.save() },
        { label: 'Guardar todo', icon: 'save', disabled: this.session.docs.size === 0, action: () => this.actions.saveAll() },
        { separator: true },
        { label: 'Ajustes del proyecto', icon: 'settings', action: () => this.actions.openProjectSettings() },
      );
    } else if (name === 'edit') {
      items.push(
        { label: 'Deshacer', icon: 'undo', shortcut: 'Ctrl+Z', disabled: !state?.history.canUndo, action: () => this.actions.undo() },
        { label: 'Rehacer', icon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: !state?.history.canRedo, action: () => this.actions.redo() },
        { separator: true },
        { label: 'Duplicar selección', icon: 'copy', shortcut: 'Ctrl+D', disabled: !selection.size, action: () => this.actions.duplicateSelection([...selection]) },
        { label: 'Renombrar', icon: 'file', disabled: !one, action: () => this.actions.renameSelected([...selection]) },
        { label: 'Eliminar', icon: 'trash', danger: true, shortcut: 'Supr', disabled: !selection.size, action: () => this.actions.deleteSelection([...selection]) },
      );
    } else if (name === 'view') {
      items.push(
        { label: 'Ajustar vista', icon: 'fit', shortcut: 'F', action: () => this.viewport.fit() },
        { label: 'Acercar', icon: 'zoomIn', action: () => this.viewport.zoom(1) },
        { label: 'Alejar', icon: 'zoomOut', action: () => this.viewport.zoom(-1) },
        { separator: true },
        { label: 'Mostrar grilla', icon: 'grid', action: () => this.viewport.tools.querySelector('[data-tool="grid"]').click() },
        { label: 'Cambiar tema', icon: 'settings', action: () => this.actions.toggleTheme() },
      );
    } else if (name === 'object') {
      items.push(
        { label: 'Agregar objeto', icon: 'plus', disabled: !isScene, action: () => this.actions.addObject() },
        { separator: true },
        { label: 'Guardar como prefab', icon: 'object', disabled: !one, action: () => this.actions.saveAsPrefab([...selection]) },
        { label: 'Crear escena desde selección', icon: 'scene', disabled: !selection.size, action: () => this.actions.createSceneFromSelection([...selection]) },
      );
    } else if (name === 'component') {
      items.push(
        { label: 'Agregar componente', icon: 'plus', disabled: !state || state.kind === 'component', action: () => this.editor.querySelector('[data-panel="inspector"] [data-add-component]')?.focus() },
        { label: 'Nuevo componente', icon: 'component', action: () => this.actions.newDocument('component') },
      );
    }
    showContextMenu({ x: rect.left, y: rect.bottom + 3, items });
  }

  selection() {
    if (!this.activePath) return new Set();
    return this.selectionByPath.get(this.activePath) ?? new Set();
  }

  setSelection(set) {
    const state = this.session.current();
    if (state) this._setSelection(state.path, new Set(set));
  }

  _setSelection(path, set) {
    this.selectionByPath.set(path, set);
    this.viewport?.setSelection([...set]);
    this.scenePanel?.update({ session: this.session, state: this.session.current(), selection: set });
    this.inspectorPanel?.update({ session: this.session, state: this.session.current(), selection: set, force: true });
    this._renderStatus();
  }

  select(id, { ctrlKey = false, shiftKey = false } = {}) {
    const state = this.session.current();
    if (!state) return;
    const current = new Set(this.selection());
    if (!id) {
      current.clear();
      this.lastSelected = null;
      this._setSelection(state.path, current);
      return;
    }
    if (shiftKey && this.lastSelected && state.kind === 'scene') {
      const names = entitiesOf(state.doc).map((n, i) => n.name || `objeto-${i + 1}`);
      const a = names.indexOf(this.lastSelected);
      const b = names.indexOf(id);
      if (a >= 0 && b >= 0) {
        current.clear();
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) current.add(names[i]);
      }
      this._setSelection(state.path, current);
      return;
    }
    if (ctrlKey) {
      if (current.has(id)) current.delete(id); else current.add(id);
    } else {
      current.clear();
      current.add(id);
    }
    this.lastSelected = id;
    this._setSelection(state.path, current);
  }

  _schedulePreview() {
    clearTimeout(this._previewTimer);
    this._previewTimer = setTimeout(() => this.refreshPreview(), 140);
  }

  async openDoc(state) {
    this.activePath = state.path;
    if (state.kind === 'component') {
      this.selectionByPath.set(state.path, new Set());
    } else if (!this.selectionByPath.has(state.path)) {
      const name = state.kind === 'object' ? (state.doc.name || 'objeto') : null;
      this.selectionByPath.set(state.path, name ? new Set([name]) : new Set());
    }
    const result = await this.viewport.load(state);
    if (!result.ok) this._reportPreviewErrors(state, result);
    else this._lastPreviewErrorKey = '';
    this.viewport.setSelection([...this.selection()]);
    this.update();
  }

  async refreshPreview() {
    const state = this.session.current();
    if (!state) return;
    const result = await this.viewport.load(state);
    if (!result.ok) this._reportPreviewErrors(state, result);
    else this._lastPreviewErrorKey = '';
    this.viewport.setSelection([...this.selection()]);
    this.update();
  }

  _reportPreviewErrors(state, result) {
    const errors = result.errors ?? [];
    const details = errors.map(describePreviewError);
    const key = `${state.path}:${details.join('|')}`;
    if (key === this._lastPreviewErrorKey) return;
    this._lastPreviewErrorKey = key;
    for (const detail of details) this.actions.log?.('error', state.path, detail);
  }

  _showPreviewErrors(details) {
    openDialog({
      title: 'Entidades que no cargaron',
      width: 680,
      content: `<pre class="preview-error-details">${escapeHTML(details)}</pre>
        <p class="muted" style="margin-top:10px;line-height:1.5">Si el error menciona una imagen, verificá que exista dentro del proyecto y que el <code>src</code> sea correcto. Si el archivo cambió fuera del editor, usá <strong>Refrescar preview</strong> en la toolbar.</p>`,
      actions: [{ label: 'Cerrar', value: null }],
    });
  }

  update() {
    if (!this.editor) return;
    const state = this.session.current();
    const selection = this.selection();
    this.projectPanel?.update(this.session);
    this.scenePanel?.update({ session: this.session, state, selection });
    this.inspectorPanel?.update({ session: this.session, state, selection });
    this.consolePanel?.update({ state, messages: this.actions.getMessages?.() ?? [] });
    this._renderTabs(state);
    this._renderStatus();
    this._renderToolbar(state);
  }

  _renderTabs(state) {
    this.tabsEl.replaceChildren();
    for (const [path, docState] of this.session.docs) {
      const tab = document.createElement('div');
      tab.className = `tab${path === state?.path ? ' active' : ''}`;
      tab.dataset.tabPath = path;
      tab.dataset.tabKind = docState.kind;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('tabindex', '0');
      tab.setAttribute('aria-selected', path === state?.path ? 'true' : 'false');
      tab.innerHTML = `${icon(TAB_ICONS[docState.kind] ?? 'file')}<span class="tab-kind">${escapeHTML(KIND_LABEL[docState.kind] ?? '')}</span><span class="tab-label">${escapeHTML(basename(path))}</span>${docState.dirty ? '<i class="dirty-dot"></i>' : ''}<button type="button" class="tab-close" data-close-tab title="Cerrar">${icon('close')}</button>`;
      tab.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        this.actions.openDoc(path, docState.kind);
      });
      this.tabsEl.append(tab);
    }
  }

  _renderStatus() {
    const state = this.session.current();
    const selection = this.selection();
    const saveLabel = this.editor?.querySelector('[data-save-label]');
    const statusSave = this.editor?.querySelector('[data-status-save]');
    const dot = this.editor?.querySelector('.status-save .status-dot');
    if (state) {
      const label = state.saving ? 'Guardando…' : state.dirty ? 'Cambios sin guardar' : 'Guardado';
      if (saveLabel) saveLabel.textContent = label;
      if (statusSave) statusSave.textContent = label;
      dot?.classList.toggle('dirty', state.dirty && !state.saving);
      dot?.classList.toggle('error', state.problems.length > 0);
    } else {
      if (saveLabel) saveLabel.textContent = 'Sin documento';
      if (statusSave) statusSave.textContent = 'Sin documento';
      dot?.classList.remove('dirty', 'error');
    }
    const sel = this.editor?.querySelector('[data-status-selection]');
    if (sel) sel.textContent = selection.size ? `${selection.size} seleccionado${selection.size === 1 ? '' : 's'}` : '';
    const zoom = this.editor?.querySelector('[data-status-zoom]');
    if (zoom) zoom.textContent = `${Math.round(this._coords.zoom * 100)}%`;
    const doc = this.editor?.querySelector('[data-status-doc]');
    if (doc) doc.textContent = state ? `${KIND_LABEL[state.kind]} · ${basename(state.path)}` : '—';
    const project = this.editor?.querySelector('[data-status-project]');
    if (project) {
      project.textContent = basename(this.session.project.root ?? '') || 'Disco local';
      project.title = this.session.project.root ?? '';
    }
  }

  _renderToolbar(state) {
    const undo = this.editor?.querySelector('[data-action="undo"]');
    const redo = this.editor?.querySelector('[data-action="redo"]');
    const save = this.editor?.querySelector('[data-action="save"]');
    const run = this.editor?.querySelector('[data-action="run"]');
    if (undo) undo.disabled = !state?.history.canUndo;
    if (redo) redo.disabled = !state?.history.canRedo;
    if (save) save.disabled = !state;
    if (run) run.disabled = state?.kind !== 'scene';
  }

  _entityContext(entity, event) {
    const selection = this.selection();
    showContextMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { label: 'Duplicar', icon: 'copy', shortcut: 'Ctrl+D', action: () => this.actions.duplicateSelection([...selection]) },
        { label: 'Renombrar', icon: 'file', disabled: selection.size !== 1, action: () => this.actions.renameSelected([...selection]) },
        { separator: true },
        { label: 'Guardar como prefab', icon: 'object', disabled: selection.size !== 1, action: () => this.actions.saveAsPrefab([...selection]) },
        { label: selection.size > 1 ? 'Guardar cada uno como prefab' : 'Crear escena desde selección', icon: 'scene', action: () => this.actions.createSceneFromSelection([...selection]) },
        { separator: true },
        { label: 'Eliminar', icon: 'trash', danger: true, action: () => this.actions.deleteSelection([...selection]) },
      ],
    });
  }

  _keyDown(event) {
    const target = event.target;
    const typing = target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.code === 'KeyS') { event.preventDefault(); this.actions.save(); return; }
    if (typing) return;
    if (mod && event.code === 'KeyZ') {
      event.preventDefault();
      if (event.shiftKey) this.actions.redo(); else this.actions.undo();
      return;
    }
    if (mod && event.code === 'KeyY') { event.preventDefault(); this.actions.redo(); return; }
    if (mod && event.code === 'KeyD') { event.preventDefault(); this.actions.duplicateSelection([...this.selection()]); return; }
    if (mod && event.code === 'KeyA') {
      event.preventDefault();
      const state = this.session.current();
      if (!state) return;
      this._setSelection(state.path, new Set(entitiesOf(state.doc).map((n, i) => n.name || `objeto-${i + 1}`)));
      return;
    }
    if (event.code === 'Delete' || event.code === 'Backspace') {
      if (this.selection().size) { event.preventDefault(); this.actions.deleteSelection([...this.selection()]); }
      return;
    }
    if (event.code === 'Escape') { this.select(null); return; }
    if (event.code === 'KeyF' && !event.ctrlKey && !event.metaKey) { event.preventDefault(); this.viewport.fit(); return; }
    if (event.code === 'Space') { this.viewport.space = true; }
  }

  _keyUp(event) {
    if (event.code === 'Space') this.viewport.space = false;
  }

  destroy() {
    clearTimeout(this._previewTimer);
    document.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('keyup', this._onKeyUp);
    this.viewport?.destroy();
    this.root.replaceChildren();
    this.editor = null;
  }
}
