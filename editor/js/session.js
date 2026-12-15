// Sesión de edición: documentos abiertos, historial, autoguardado y resolución
// de herencia `use` contra el proyecto virtual.

import {
  resolveUse, clearFragmentCache,
} from '../../src/js/index.js';
import {
  makeCtx, validateScene, validateObjectFragment, validateComponentFragment,
} from '../../src/js/engine/validation.js';
import {
  detectKind, entitiesOf, entityAt, serializeDoc, createScene, createObject, createComponent,
  addObject, removeObjects, duplicateObjects, setObjectProp, addComponent, removeComponent,
  setComponentProp, removeComponentOverride, setWorld, clone, uniqueName, renameObject as renameObjectNode,
} from './model/document.js';
import { History } from './model/history.js';
import { basename, extname, joinPath, normalizePath } from './model/paths.js';
import { isIgnoredPath, kindForPath, slugify } from './project/format.js';

export class Session {
  constructor(project) {
    this.project = project;
    this.manifest = project.manifest;
    this.docs = new Map();
    this.activePath = null;
    this.tree = [];
    this._listeners = new Map();
    this._timers = new Map();
    this._effective = new Map();
  }

  on(name, fn) {
    const list = this._listeners.get(name) ?? [];
    list.push(fn);
    this._listeners.set(name, list);
    return () => this._listeners.set(name, (this._listeners.get(name) ?? []).filter((f) => f !== fn));
  }

  emit(name, detail) {
    for (const fn of this._listeners.get(name) ?? []) {
      try { fn(detail); } catch (error) { console.error(`[editor] listener ${name}:`, error); }
    }
  }

  url(path) { return this.project.pathURL(path); }

  async refreshTree() {
    const files = (await this.project.walk()).filter((f) => !isIgnoredPath(f.path));
    const root = { name: '', path: '', kind: 'dir', children: [] };
    const dirs = new Map([['', root]]);
    for (const file of files.sort((a, b) => a.path.localeCompare(b.path))) {
      const parts = normalizePath(file.path).split('/');
      let parent = root;
      let prefix = '';
      for (const part of parts.slice(0, -1)) {
        prefix = joinPath(prefix, part);
        let dir = dirs.get(prefix);
        if (!dir) {
          dir = { name: part, path: prefix, kind: 'dir', children: [] };
          dirs.set(prefix, dir);
          parent.children.push(dir);
        }
        parent = dir;
      }
      parent.children.push({
        name: basename(file.path),
        path: file.path,
        kind: 'file',
        fileKind: kindForPath(file.path),
      });
    }
    this.tree = root.children;
    this.emit('tree', this.tree);
    return this.tree;
  }

  async openDoc(path, kind = null) {
    const clean = normalizePath(path);
    if (this.docs.has(clean)) {
      this.activePath = clean;
      this.emit('active', clean);
      return this.docs.get(clean);
    }
    const text = await this.project.readText(clean);
    let doc;
    try { doc = JSON.parse(text); } catch (error) { throw new Error(`JSON inválido en ${clean}: ${error.message}`); }
    const detected = detectKind(doc);
    if (!detected) throw new Error(`${clean} no es un game-scene, game-object ni game-component.`);
    const state = {
      path: clean,
      kind: detected,
      doc,
      history: new History(doc),
      saved: serializeDoc(doc),
      dirty: false,
      saving: false,
      problems: [],
      warnings: [],
      revision: 0,
    };
    this.docs.set(clean, state);
    this.activePath = clean;
    this.validate(state);
    this.emit('open', state);
    this.emit('active', clean);
    return state;
  }

  closeDoc(path, { save = true } = {}) {
    const state = this.docs.get(path);
    if (!state) return;
    if (save && state.dirty) this.save(path).catch((error) => this.emit('error', { error, path }));
    if (this._timers.has(path)) { clearTimeout(this._timers.get(path)); this._timers.delete(path); }
    this.docs.delete(path);
    this._effective.clear();
    this.emit('close', path);
    if (this.activePath === path) {
      this.activePath = this.docs.keys().next().value ?? null;
      this.emit('active', this.activePath);
    }
  }

  current() {
    return this.activePath ? this.docs.get(this.activePath) ?? null : null;
  }

  async openStartScene() {
    const path = this.manifest.startScene || 'scenes/escena.json';
    return this.openDoc(path, 'scene');
  }

  validate(state) {
    state.problems = [];
    state.warnings = [];
    const ctx = makeCtx();
    ctx.warn = (path, message) => state.warnings.push({ path, message });
    try {
      if (state.kind === 'scene') validateScene(state.doc, state.path, ctx);
      else if (state.kind === 'object') validateObjectFragment(state.doc, state.path, ctx);
      else if (state.kind === 'component') validateComponentFragment(state.doc, state.path, ctx);
    } catch (error) {
      state.problems.push({ path: error.path ?? state.path, message: error.detail ?? error.message });
    }
    return state.problems;
  }

  _markDirty(state) {
    state.dirty = serializeDoc(state.doc) !== state.saved;
    this.emit('doc', state);
    this._effective.clear();
    if (state.dirty) this._scheduleSave(state);
  }

  updateDoc(path, next, { history = true } = {}) {
    const state = this.docs.get(path);
    if (!state) return null;
    if (history) state.history.push(next);
    else state.history.replace(next);
    state.doc = state.history.current;
    state.revision++;
    this.validate(state);
    this._markDirty(state);
    return state;
  }

  undo(path = this.activePath) {
    const state = this.docs.get(path);
    if (!state) return null;
    const next = state.history.undo();
    if (!next) return null;
    state.doc = next;
    state.revision++;
    this.validate(state);
    this._markDirty(state);
    this.emit('undo', state);
    return state;
  }

  redo(path = this.activePath) {
    const state = this.docs.get(path);
    if (!state) return null;
    const next = state.history.redo();
    if (!next) return null;
    state.doc = next;
    state.revision++;
    this.validate(state);
    this._markDirty(state);
    this.emit('redo', state);
    return state;
  }

  _scheduleSave(state) {
    if (this._timers.has(state.path)) clearTimeout(this._timers.get(state.path));
    const timer = setTimeout(() => {
      this._timers.delete(state.path);
      this.save(state.path).catch((error) => {
        state.problems = [{ path: state.path, message: `No se pudo guardar: ${error.message}` }];
        this.emit('error', { error, path: state.path });
        this.emit('doc', state);
      });
    }, 350);
    this._timers.set(state.path, timer);
  }

  async save(path = this.activePath) {
    const state = this.docs.get(path);
    if (!state) return;
    state.saving = true;
    this.emit('saving', state);
    try {
      const text = serializeDoc(state.doc);
      await this.project.writeText(state.path, text);
      state.saved = text;
      state.dirty = false;
      clearFragmentCache();
      this.emit('saved', state);
    } finally {
      state.saving = false;
      this.emit('doc', state);
    }
  }

  async saveAll() {
    for (const path of this.docs.keys()) await this.save(path);
  }

  /**
   * Resuelve el objeto efectivo, incluyendo `use` de objeto y de componentes.
   * Devuelve valores para el inspector y metadatos de procedencia.
   */
  async effectiveEntity(path, index) {
    const state = this.docs.get(path);
    if (!state) return null;
    const key = `${path}:${state.revision}:${index}`;
    if (this._effective.has(key)) return this._effective.get(key);
    const node = entityAt(state.doc, index);
    if (!node) return null;
    const baseURL = this.url(path);
    let base = null;
    let error = null;
    if (node.use) {
      try { base = await resolveUse(new URL(node.use, baseURL).href, 'game-object'); }
      catch (err) { error = err; }
    }
    const baseComponents = base?.components ?? {};
    const localComponents = node.components ?? {};
    const components = {};
    const meta = { components: {}, inheritedProps: [] };

    for (const [name, comp] of Object.entries(baseComponents)) {
      components[name] = { ...comp, __source: 'inherited', __originalSource: 'base' };
      meta.components[name] = { inherited: true, local: false, use: comp.use ?? null };
    }
    for (const [name, comp] of Object.entries(localComponents)) {
      if (comp === null) {
        delete components[name];
        meta.components[name] = { inherited: true, local: true, removed: true };
        continue;
      }
      const previous = components[name];
      const merged = { ...(previous ?? {}), ...comp, __source: previous ? 'override' : 'local' };
      components[name] = merged;
      meta.components[name] = {
        inherited: !!previous,
        local: true,
        use: comp.use ?? previous?.use ?? null,
      };
    }

    // Resolver `use` de componentes para ver src/celdas/animaciones efectivas.
    for (const [name, comp] of Object.entries(components)) {
      if (!comp?.use) continue;
      try {
        const compBase = await resolveUse(new URL(comp.use, baseURL).href, 'game-component');
        components[name] = { ...compBase, ...comp, __source: comp.__source, __originalSource: 'component' };
        meta.components[name] = { ...(meta.components[name] ?? {}), resolved: true };
      } catch (err) {
        meta.components[name] = { ...(meta.components[name] ?? {}), error: err.message };
      }
    }

    const effective = { ...(base ?? {}), ...node, components };
    for (const keyName of Object.keys(base ?? {})) {
      if (!['format', 'version', 'name', 'use', 'components'].includes(keyName) && !(keyName in node)) {
        meta.inheritedProps.push(keyName);
      }
    }
    const result = { effective, base, local: node, meta, error };
    this._effective.set(key, result);
    return result;
  }

  localNode(path, index) {
    return entityAt(this.docs.get(path)?.doc, index);
  }

  updateObject(path, index, mutator) {
    const state = this.docs.get(path);
    if (!state) return;
    const next = mutator(state.doc);
    if (next && next !== state.doc) this.updateDoc(path, next);
  }

  addObject(path, node) {
    const state = this.docs.get(path);
    if (!state) return null;
    const result = addObject(state.doc, node);
    if (result.index >= 0) this.updateDoc(path, result.doc);
    return result.index;
  }
  removeObjects(path, indexes) {
    const state = this.docs.get(path);
    if (!state) return;
    this.updateDoc(path, removeObjects(state.doc, indexes));
  }

  duplicateObjects(path, indexes) {
    const state = this.docs.get(path);
    if (!state) return [];
    const result = duplicateObjects(state.doc, indexes);
    this.updateDoc(path, result.doc);
    return result.indexes;
  }

  setObjectProp(path, index, key, value) {
    this.updateObject(path, index, (doc) => setObjectProp(doc, index, key, value));
  }

  resetObjectProp(path, index, key) {
    this.updateObject(path, index, (doc) => setObjectProp(doc, index, key, undefined));
  }

  moveObjects(path, updates) {
    const state = this.docs.get(path);
    if (!state) return;
    let doc = state.doc;
    for (const { id, x, y } of updates) {
      const index = state.kind === 'object'
        ? 0
        : entitiesOf(doc).findIndex((n) => n.name === id);
      if (index < 0) continue;
      doc = setObjectProp(doc, index, 'x', x);
      doc = setObjectProp(doc, index, 'y', y);
    }
    if (doc !== state.doc) this.updateDoc(path, doc);
  }

  renameObject(path, index, name) {
    const state = this.docs.get(path);
    if (!state) return null;
    const used = new Set(entitiesOf(state.doc).map((n) => n.name).filter(Boolean));
    const next = uniqueName(name, used);
    this.updateObject(path, index, (doc) => renameObjectNode(doc, index, next));
    return next;
  }

  setWorld(path, key, value) {
    this.updateObject(path, 0, (doc) => setWorld(doc, key, value));
  }

  addComponent(path, index, type, name = type) {
    const state = this.docs.get(path);
    if (!state) return null;
    const result = addComponent(state.doc, index, type, name);
    this.updateDoc(path, result.doc);
    return result.name;
  }

  removeComponent(path, index, name, options = {}) {
    this.updateObject(path, index, (doc) => removeComponent(doc, index, name, options));
  }

  setComponentProp(path, index, name, type, key, value) {
    this.updateObject(path, index, (doc) => setComponentProp(doc, index, name, type, key, value));
  }

  removeComponentOverride(path, index, name) {
    this.updateObject(path, index, (doc) => removeComponentOverride(doc, index, name));
  }

  setComponentDocProp(path, key, value) {
    const state = this.docs.get(path);
    if (!state || state.kind !== 'component') return;
    const doc = clone(state.doc);
    if (value === undefined || value === null) delete doc[key];
    else doc[key] = value;
    this.updateDoc(path, doc);
  }

  async uniquePath(dir, filename) {
    let target = joinPath(dir, filename);
    if (!(await this.project.source.exists(target))) return target;
    const ext = extname(filename);
    const stem = basename(filename).slice(0, -ext.length);
    for (let i = 2; ; i++) {
      target = joinPath(dir, `${stem}-${i}${ext}`);
      if (!(await this.project.source.exists(target))) return target;
    }
  }

  async createScene(name = 'escena', world = this.manifest.world) {
    const dir = this.manifest.paths.scenes;
    const path = await this.uniquePath(dir, `${slugify(name)}.json`);
    const doc = createScene({ id: slugify(name), world });
    await this.project.writeJSON(path, doc);
    await this.refreshTree();
    return this.openDoc(path, 'scene');
  }

  async createObject(name = 'objeto') {
    const dir = this.manifest.paths.objects;
    const path = await this.uniquePath(dir, `${slugify(name)}.json`);
    const doc = createObject({ name });
    await this.project.writeJSON(path, doc);
    await this.refreshTree();
    return this.openDoc(path, 'object');
  }

  async createComponent({ name = 'componente', type = 'pyrus-animated-sprite', src = '', cellWidth = 32, cellHeight = 32, animations = {} } = {}) {
    const dir = this.manifest.paths.components;
    const path = await this.uniquePath(dir, `${slugify(name)}.json`);
    const doc = createComponent({ type, src, cellWidth, cellHeight, animations });
    await this.project.writeJSON(path, doc);
    await this.refreshTree();
    return this.openDoc(path, 'component');
  }

  async createObjectFileFromNode(node, name = node.name || 'prefab') {
    const dir = this.manifest.paths.objects;
    const path = await this.uniquePath(dir, `${slugify(name)}.json`);
    await this.project.writeJSON(path, node);
    await this.refreshTree();
    return path;
  }

  async createSceneFileFromNodes(nodes, name = 'escena') {
    const dir = this.manifest.paths.scenes;
    const path = await this.uniquePath(dir, `${slugify(name)}.json`);
    const doc = createScene({ id: slugify(name), world: this.manifest.world });
    doc.objects = clone(nodes);
    await this.project.writeJSON(path, doc);
    await this.refreshTree();
    return path;
  }

  async deletePath(path) {
    await this.project.remove(path);
    this.closeDoc(path, { save: false });
    await this.refreshTree();
  }

  async renamePath(from, to) {
    await this.project.rename(from, to);
    const state = this.docs.get(from);
    if (state) {
      this.docs.delete(from);
      state.path = to;
      this.docs.set(to, state);
      if (this.activePath === from) this.activePath = to;
    }
    await this.refreshTree();
  }
}
