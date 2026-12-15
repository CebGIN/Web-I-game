// Punto de entrada de la SPA del editor.

import './catalog.js';
import { schemaFor, defaultComponentName } from './catalog.js';
import { openActiveProject } from './project/open.js';
import { Session } from './session.js';
import { EditorView } from './ui/editor-view.js';
import { parseHash, navigate, projectHash, docHash } from './router.js';
import { showToast } from './ui/toast.js';
import { openFormDialog, confirmDialog, promptDialog } from './ui/dialog.js';
import { icon } from './ui/icons.js';
import { escapeHTML } from './ui/dom.js';
import {
  clone, createScene, buildPrefab, instanceOfPrefab, entitiesOf,
} from './model/document.js';
import {
  rewriteDocumentURLs, relativeURLBetween, basename, dirname, joinPath,
} from './model/paths.js';
import { slugify } from './project/format.js';

const root = document.querySelector('#app');
const app = {
  messages: [],
  theme: localStorage.getItem('pyrus.theme') || 'dark',
};

let session = null;
let view = null;
let viewName = null;
let routeSeq = 0;

applyTheme(app.theme);
window.addEventListener('error', (event) => log('error', '', event.message ?? String(event.error ?? 'Error')));
window.addEventListener('unhandledrejection', (event) => log('error', '', event.reason?.message ?? String(event.reason ?? 'Promesa rechazada')));

// ------------------------------------------------------------------ utilidades

function applyTheme(theme) {
  app.theme = theme;
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('pyrus.theme', theme); } catch { /* ignorado */ }
}

function toggleTheme() {
  applyTheme(app.theme === 'dark' ? 'light' : 'dark');
}

function bootScreen(message = 'Preparando…') {
  root.innerHTML = `<div class="boot-screen">
    ${icon('logo', { size: 58, className: 'boot-mark' })}
    <h1>Pyrus Editor</h1>
    <div class="boot-bar"><i></i></div>
    <p>${escapeHTML(message)}</p>
  </div>`;
}

function toast(message, tone = 'info', timeout) {
  showToast(message, { tone, ...(timeout ? { timeout } : {}) });
}

function log(tone, path, message) {
  app.messages.push({
    tone, path, message,
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  });
  if (app.messages.length > 250) app.messages.shift();
  if (viewName === 'editor' && view) view.update();
}

function clearMessages() {
  app.messages = [];
  if (viewName === 'editor' && view) view.update();
}

async function cleanupLegacyWorker() {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister().catch(() => {})));
    }
    if (typeof caches !== 'undefined') await caches.delete('pyrus-project-v1').catch(() => {});
  } catch { /* limpieza best-effort */ }
}

function showFatal(error) {
  const message = error?.message ?? String(error);
  root.innerHTML = `<div class="boot-screen">
    ${icon('logo', { size: 58, className: 'boot-mark' })}
    <h1>No se pudo iniciar el editor</h1>
    <p>${escapeHTML(message)}</p>
    <p class="muted">Ejecutá <code>npm install</code> y <code>npm run dev</code> dentro de la carpeta del proyecto.</p>
  </div>`;
}

// ------------------------------------------------------------------ vistas

async function openSession() {
  bootScreen('Abriendo proyecto…');
  const project = await openActiveProject();
  session = new Session(project);
  await session.refreshTree();
  wireSession(session);
  return project;
}

function wireSession(s) {
  s.on('doc', () => { if (viewName === 'editor' && view) view.update(); });
  s.on('tree', () => { if (viewName === 'editor' && view) view.update(); });
  s.on('saved', () => { if (viewName === 'editor' && view) view.update(); });
  s.on('error', ({ error, path }) => {
    const message = error?.message ?? String(error);
    log('error', path ?? s.activePath ?? '', message);
    toast(message, 'error');
  });
}

async function showEditor(stateDoc) {
  if (viewName !== 'editor' || !(view instanceof EditorView)) {
    if (view) view.destroy();
    view = new EditorView(root, { session, actions: editorActions });
    viewName = 'editor';
    await view.mount(stateDoc);
    return;
  }
  await view.openDoc(stateDoc);
}

async function route() {
  if (!session) return;
  const seq = ++routeSeq;
  const parsed = parseHash();
  const startPath = session.manifest.startScene || 'scenes/escena.json';
  const wrongProject = parsed.projectId && parsed.projectId !== session.project.id;

  if (parsed.name === 'notfound' || wrongProject) {
    if (parsed.name === 'notfound') toast('Ruta no encontrada.', 'warn');
    history.replaceState(null, '', projectHash(session.project.id));
    parsed.name = 'project';
  }

  try {
    if (parsed.name === 'settings') {
      const state = await session.openStartScene();
      history.replaceState(null, '', docHash(session.project.id, state.kind, state.path));
      await showEditor(state);
      await openProjectSettings();
      return;
    }
    let state;
    if (parsed.name === 'doc') {
      state = await session.openDoc(parsed.path, parsed.kind);
    } else {
      state = await session.openStartScene();
    }
    history.replaceState(null, '', docHash(session.project.id, state.kind, state.path));
    if (seq !== routeSeq) return;
    await showEditor(state);
  } catch (error) {
    console.error(error);
    const message = error.detail ?? error.message ?? String(error);
    toast(message, 'error');
    log('error', parsed.path ?? startPath, message);
    if (seq === routeSeq && parsed.name === 'doc' && parsed.path !== startPath) {
      history.replaceState(null, '', projectHash(session.project.id));
      await route();
    } else if (seq === routeSeq) {
      showFatal(error);
    }
  }
}

// ------------------------------------------------------------------ acciones del editor

const editorActions = {
  toast,
  log,
  getMessages: () => app.messages,
  clearMessages,
  clearProblems: () => {},

  openDoc: (path, kind) => openDoc(path, kind),
  closeDoc: (path) => closeDoc(path),
  save: () => saveDoc(),
  saveAll: () => saveAll(),
  undo: () => undo(),
  redo: () => redo(),
  refreshTree: () => refreshTree(),
  newDocument: (kind) => newDocument(kind),
  addObject: () => addObject(),
  dropFile: (payload) => dropFile(payload),
  duplicateSelection: (names) => duplicateSelection(names),
  deleteSelection: (names) => deleteSelection(names),
  renameSelected: (names) => renameSelected(names),
  saveAsPrefab: (names) => saveAsPrefab(names),
  saveSelectionAsPrefabs: (names) => saveSelectionAsPrefabs(names),
  createSceneFromSelection: (names) => createSceneFromSelection(names),

  setObjectProp: (index, key, value) => { session.setObjectProp(session.activePath, index, key, value); },
  resetObjectProp: (index, key) => { session.resetObjectProp(session.activePath, index, key); },
  moveObjects: (updates) => { session.moveObjects(session.activePath, updates); if (view) view.update(); },
  setWorld: (key, value) => { session.setWorld(session.activePath, key, value); },
  setComponentProp: (index, name, type, key, value) => { session.setComponentProp(session.activePath, index, name, type, key, value); },
  removeComponent: (index, name, options) => { session.removeComponent(session.activePath, index, name, options); },
  removeComponentOverride: (index, name) => { session.removeComponentOverride(session.activePath, index, name); },
  addComponent: (index, type) => { session.addComponent(session.activePath, index, type, defaultComponentName(type)); },
  setComponentDocProp: (key, value) => { session.setComponentDocProp(session.activePath, key, value); },

  renamePath: (path) => renamePath(path),
  duplicatePath: (path) => duplicatePath(path),
  deletePath: (path) => deletePath(path),
  importAsset: (file) => importAsset(file),
  toggleTheme,
  openProjectSettings: () => openProjectSettings(),
  run: () => runScene(),
};

// ------------------------------------------------------------------ comandos

function activeState() { return session?.current() ?? null; }
function activePath() { return session?.activePath ?? null; }

function indexForName(state, name) {
  if (!state) return -1;
  if (state.kind === 'object') return 0;
  const list = entitiesOf(state.doc);
  return list.findIndex((n, i) => (n.name || `objeto-${i + 1}`) === name);
}

async function openDoc(path, kind) {
  if (!session) return;
  if (basename(path) === 'project.json') {
    await openProjectSettings();
    return;
  }
  if (kind === 'asset' || kind === 'file') {
    toast('No es un documento editable. Los assets se usan desde un componente sprite.', 'warn');
    return;
  }
  try {
    const state = await session.openDoc(path, kind === 'document' ? null : kind);
    navigate(docHash(session.project.id, state.kind, state.path));
  } catch (error) {
    toast(error.detail ?? error.message, 'error');
    log('error', path, error.detail ?? error.message);
  }
}

function closeDoc(path) {
  if (!session) return;
  session.closeDoc(path);
  const next = session.activePath;
  if (!next) { navigate(projectHash(session.project.id)); return; }
  const state = session.docs.get(next);
  navigate(docHash(session.project.id, state.kind, next));
}

async function saveDoc(path = activePath()) {
  if (!session || !path) return;
  try {
    await session.save(path);
    if (view) view.update();
    toast('Guardado en disco.', 'success', 1800);
  } catch (error) {
    toast(`No se pudo guardar: ${error.message}`, 'error');
  }
}

async function saveAll() {
  if (!session) return;
  try {
    await session.saveAll();
    if (view) view.update();
    toast('Documentos guardados en disco.', 'success', 1800);
  } catch (error) {
    toast(`No se pudo guardar: ${error.message}`, 'error');
  }
}

async function undo() {
  const state = activeState();
  if (!session || !state) return;
  const next = session.undo(state.path);
  if (next && view) await view.refreshPreview();
}

async function redo() {
  const state = activeState();
  if (!session || !state) return;
  const next = session.redo(state.path);
  if (next && view) await view.refreshPreview();
}

async function refreshTree() {
  if (!session) return;
  try {
    await session.refreshTree();
    if (view) view.update();
  } catch (error) {
    toast(`No se pudo leer el proyecto: ${error.message}`, 'error');
  }
}

async function newDocument(kind) {
  if (!session) return;
  try {
    if (kind === 'scene') {
      const values = await openFormDialog({
        title: 'Nueva escena',
        submitLabel: 'Crear escena',
        fields: [
          { name: 'name', label: 'Nombre', value: 'escena', required: true },
          { name: 'width', label: 'Ancho', type: 'number', value: session.manifest.world.width ?? 1280, min: 1 },
          { name: 'height', label: 'Alto', type: 'number', value: session.manifest.world.height ?? 720, min: 1 },
        ],
      });
      if (!values) return;
      const state = await session.createScene(values.name, {
        ...session.manifest.world,
        width: values.width,
        height: values.height,
      });
      navigate(docHash(session.project.id, 'scene', state.path));
      return;
    }
    if (kind === 'object') {
      const values = await openFormDialog({
        title: 'Nuevo objeto',
        submitLabel: 'Crear objeto',
        fields: [{ name: 'name', label: 'Nombre', value: 'objeto', required: true }],
      });
      if (!values) return;
      const state = await session.createObject(values.name);
      navigate(docHash(session.project.id, 'object', state.path));
      return;
    }
    if (kind === 'component') {
      const values = await openFormDialog({
        title: 'Nuevo componente',
        submitLabel: 'Crear componente',
        fields: [
          { name: 'name', label: 'Nombre', value: 'sprite', required: true },
          { name: 'type', label: 'Tipo', type: 'select', value: 'pyrus-animated-sprite', options: [
            { value: 'pyrus-animated-sprite', label: 'Sprite animado' },
            { value: 'pyrus-static-sprite', label: 'Sprite estático' },
          ] },
          { name: 'src', label: 'Imagen (src)', value: '../assets/sprites/player.png', help: 'Ruta relativa al archivo del componente.' },
          { name: 'cellWidth', label: 'Ancho de celda', type: 'number', value: 32, min: 1 },
          { name: 'cellHeight', label: 'Alto de celda', type: 'number', value: 32, min: 1 },
        ],
      });
      if (!values) return;
      const state = await session.createComponent({
        name: values.name,
        type: values.type,
        src: values.src,
        cellWidth: values.cellWidth,
        cellHeight: values.cellHeight,
      });
      navigate(docHash(session.project.id, 'component', state.path));
    }
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function addObject() {
  const state = activeState();
  if (!session || !state || state.kind !== 'scene') {
    toast('Abrí una escena para agregar objetos.', 'warn');
    return;
  }
  const count = entitiesOf(state.doc).length + 1;
  const values = await openFormDialog({
    title: 'Agregar objeto',
    submitLabel: 'Agregar',
    fields: [{ name: 'name', label: 'Nombre', value: `objeto-${count}`, required: true }],
  });
  if (!values) return;
  const world = state.doc.world ?? session.manifest.world;
  const index = session.addObject(state.path, {
    name: values.name,
    x: Math.round((world.width ?? 960) / 2),
    y: Math.round((world.height ?? 540) / 2),
    components: {},
  });
  const node = entitiesOf(session.current().doc)[index];
  if (node) view.select(node.name, {});
  await view.refreshPreview();
  toast(`Objeto "${values.name}" agregado.`, 'success', 1800);
}

async function addObjectFromFile(path, x, y) {
  const state = activeState();
  if (!session || !state || state.kind !== 'scene') {
    toast('Abrí una escena para agregar objetos.', 'warn');
    return;
  }
  const name = basename(path).replace(/\.[^.]+$/, '');
  const index = session.addObject(state.path, {
    name,
    use: relativeURLBetween(state.path, path),
    x: Math.round(x),
    y: Math.round(y),
  });
  const node = entitiesOf(session.current().doc)[index];
  if (node) view.select(node.name, {});
  await view.refreshPreview();
  toast(`Instancia de "${name}" agregada.`, 'success', 1800);
}

async function addComponentFromFile(path) {
  const state = activeState();
  if (!session || !state) return;
  const selected = [...(view?.selection() ?? [])];
  if (selected.length !== 1) {
    toast('Seleccioná un objeto para agregar el componente.', 'warn');
    return;
  }
  const index = indexForName(state, selected[0]);
  if (index < 0) return;
  let raw;
  try { raw = JSON.parse(await session.project.readText(path)); }
  catch (error) { toast(`No se pudo leer ${path}: ${error.message}`, 'error'); return; }
  const type = raw.type || (raw.animations ? 'pyrus-animated-sprite' : 'pyrus-static-sprite');
  const name = basename(path).replace(/\.[^.]+$/, '');
  const assigned = session.addComponent(state.path, index, type, name);
  session.setComponentProp(state.path, index, assigned, type, 'use', relativeURLBetween(state.path, path));
  await session.refreshTree();
  await view.refreshPreview();
  toast(`Componente "${assigned}" agregado.`, 'success', 1800);
}

async function setSpriteFromAsset(path) {
  const state = activeState();
  if (!session || !state) return;
  const selected = [...(view?.selection() ?? [])];
  if (selected.length !== 1) {
    toast('Seleccioná un objeto con sprite.', 'warn');
    return;
  }
  const index = indexForName(state, selected[0]);
  const effective = await session.effectiveEntity(state.path, index);
  const entry = Object.entries(effective?.effective.components ?? {})
    .find(([, comp]) => comp?.type === 'pyrus-animated-sprite' || comp?.type === 'pyrus-static-sprite');
  if (!entry) {
    toast('El objeto seleccionado no tiene un componente sprite.', 'warn');
    return;
  }
  const [name, comp] = entry;
  session.setComponentProp(state.path, index, name, comp.type, 'src', relativeURLBetween(state.path, path));
  await view.refreshPreview();
  toast(`Imagen asignada a "${name}".`, 'success', 1800);
}

async function dropFile({ path, kind, x, y }) {
  if (!session) return;
  if (kind === 'object-file') await addObjectFromFile(path, x, y);
  else if (kind === 'component-file') await addComponentFromFile(path);
  else if (kind === 'asset-file') await setSpriteFromAsset(path);
  else toast('Ese archivo no se puede soltar en el viewport.', 'warn');
}

async function duplicateSelection(names) {
  const state = activeState();
  if (!session || !state || state.kind !== 'scene') {
    toast('Duplicar está disponible dentro de una escena.', 'warn');
    return;
  }
  const indexes = names.map((name) => indexForName(state, name)).filter((index) => index >= 0);
  if (!indexes.length) return;
  const added = session.duplicateObjects(state.path, indexes);
  const doc = session.current().doc;
  const newNames = added.map((index) => entitiesOf(doc)[index]?.name).filter(Boolean);
  view.setSelection(new Set(newNames));
  await view.refreshPreview();
}

async function deleteSelection(names) {
  const state = activeState();
  if (!session || !state) return;
  if (state.kind !== 'scene') {
    toast('No se puede eliminar el objeto raíz de un game-object.', 'warn');
    return;
  }
  const indexes = names.map((name) => indexForName(state, name)).filter((index) => index >= 0);
  if (!indexes.length) return;
  const ok = await confirmDialog({
    title: 'Eliminar objetos',
    message: indexes.length === 1
      ? `Se eliminará "${names[0]}" de la escena.`
      : `Se eliminarán ${indexes.length} objetos de la escena.`,
    confirmLabel: 'Eliminar',
    danger: true,
  });
  if (!ok) return;
  session.removeObjects(state.path, indexes);
  view.setSelection(new Set());
  await view.refreshPreview();
}

async function renameSelected(names) {
  const state = activeState();
  if (!session || !state || names.length !== 1) return;
  const current = names[0];
  const index = indexForName(state, current);
  const name = await promptDialog({ title: 'Renombrar objeto', label: 'Nombre', value: current });
  if (!name || name === current) return;
  const assigned = session.renameObject(state.path, index, name);
  view.setSelection(new Set([assigned]));
  await view.refreshPreview();
}

async function extractPrefab(index, name) {
  const state = activeState();
  if (!session || !state || state.kind !== 'scene') return null;
  const node = entitiesOf(state.doc)[index];
  if (!node) return null;
  const prefabPath = await session.uniquePath(session.manifest.paths.objects, `${slugify(name)}.json`);
  let prefab = buildPrefab(node);
  prefab = rewriteDocumentURLs(prefab, state.path, prefabPath, schemaFor);
  await session.project.writeJSON(prefabPath, prefab);
  const rel = relativeURLBetween(state.path, prefabPath);
  const next = clone(state.doc);
  next.objects[index] = instanceOfPrefab(node, rel);
  session.updateDoc(state.path, next);
  await session.refreshTree();
  return prefabPath;
}

async function saveAsPrefab(names) {
  const state = activeState();
  if (!session || !state || state.kind !== 'scene' || names.length !== 1) {
    toast('Seleccioná un solo objeto de una escena.', 'warn');
    return;
  }
  const index = indexForName(state, names[0]);
  const name = await promptDialog({ title: 'Guardar como prefab', label: 'Nombre del prefab', value: names[0] });
  if (!name) return;
  try {
    const path = await extractPrefab(index, name);
    await view.refreshPreview();
    toast(`Prefab guardado en ${path}.`, 'success', 4000);
  } catch (error) {
    toast(`No se pudo guardar el prefab: ${error.message}`, 'error');
  }
}

async function saveSelectionAsPrefabs(names) {
  const state = activeState();
  if (!session || !state || state.kind !== 'scene' || names.length < 1) return;
  const ok = await confirmDialog({
    title: 'Guardar cada objeto como prefab',
    message: `Se crearán ${names.length} archivos en ${session.manifest.paths.objects} y cada objeto se reemplazará por una instancia.`,
    confirmLabel: 'Guardar prefabs',
  });
  if (!ok) return;
  try {
    const created = [];
    for (const name of names) {
      const index = indexForName(session.current(), name);
      if (index < 0) continue;
      const path = await extractPrefab(index, name);
      if (path) created.push(path);
    }
    await view.refreshPreview();
    toast(`${created.length} prefab(s) guardados.`, 'success', 4000);
  } catch (error) {
    toast(`No se pudieron guardar los prefabs: ${error.message}`, 'error');
  }
}

async function createSceneFromSelection(names) {
  const state = activeState();
  if (!session || !state || state.kind === 'component') {
    toast('Seleccioná objetos de una escena o un objeto.', 'warn');
    return;
  }
  const indexes = state.kind === 'scene'
    ? names.map((name) => indexForName(state, name)).filter((index) => index >= 0)
    : [0];
  if (!indexes.length) return;
  const values = await openFormDialog({
    title: 'Crear escena a partir de selección',
    submitLabel: 'Crear escena',
    fields: [
      { name: 'name', label: 'Nombre', value: 'escena', required: true },
      { name: 'remove', label: 'Quitar de la escena actual', type: 'checkbox', value: false },
    ],
  });
  if (!values) return;
  try {
    const scenePath = await session.uniquePath(session.manifest.paths.scenes, `${slugify(values.name)}.json`);
    const nodes = indexes.map((index) => clone(entitiesOf(state.doc)[index])).filter(Boolean);
    let scene = createScene({
      id: slugify(values.name),
      world: state.doc.world ?? session.manifest.world,
    });
    scene.objects = nodes;
    scene = rewriteDocumentURLs(scene, state.path, scenePath, schemaFor);
    await session.project.writeJSON(scenePath, scene);
    if (values.remove && state.kind === 'scene') {
      session.removeObjects(state.path, indexes);
      await session.save(state.path);
    }
    await session.refreshTree();
    navigate(docHash(session.project.id, 'scene', scenePath));
    toast(`Escena "${values.name}" creada.`, 'success', 4000);
  } catch (error) {
    toast(`No se pudo crear la escena: ${error.message}`, 'error');
  }
}

async function renamePath(path) {
  if (!session) return;
  if (basename(path) === 'project.json') {
    toast('El manifiesto del proyecto no se renombra desde el editor.', 'warn');
    return;
  }
  const current = basename(path);
  const name = await promptDialog({ title: 'Renombrar archivo', label: 'Nombre', value: current });
  if (!name || name === current) return;
  const target = joinPath(dirname(path), name);
  const wasActive = session.docs.has(path) && session.activePath === path;
  try {
    await session.renamePath(path, target);
    if (wasActive) {
      const state = session.docs.get(target);
      if (state) navigate(docHash(session.project.id, state.kind, target));
    }
    if (view) { view.projectPanel.update(session); view.update(); }
    await view?.refreshPreview?.();
    toast('Archivo renombrado. Si estaba referenciado por use/src, actualizá la referencia.', 'warn', 6000);
  } catch (error) {
    toast(`No se pudo renombrar: ${error.message}`, 'error');
  }
}

async function duplicatePath(path) {
  if (!session) return;
  try {
    const bytes = await session.project.readBytes(path);
    const ext = path.includes('.') ? path.slice(path.lastIndexOf('.')) : '';
    const stem = basename(path).slice(0, ext ? -ext.length : undefined);
    const target = await session.uniquePath(dirname(path), `${stem}-copy${ext}`);
    await session.project.writeBytes(target, bytes);
    await session.refreshTree();
    if (view) { view.projectPanel.update(session); view.update(); }
    toast(`Duplicado en ${target}.`, 'success', 3000);
  } catch (error) {
    toast(`No se pudo duplicar: ${error.message}`, 'error');
  }
}

async function importAsset(file) {
  if (!session || !file) return;
  try {
    const dir = `${session.manifest.paths.assets || 'assets'}/sprites`;
    const path = await session.uniquePath(dir, file.name);
    await session.project.writeBytes(path, new Uint8Array(await file.arrayBuffer()));
    await session.refreshTree();
    if (view) {
      view.update();
      await view.refreshPreview();
    }
    toast(`Imagen importada en ${path}. Preview actualizado.`, 'success', 4000);
  } catch (error) {
    toast(`No se pudo importar la imagen: ${error.message}`, 'error');
  }
}

async function deletePath(path) {
  if (!session) return;
  if (basename(path) === 'project.json') {
    toast('El manifiesto del proyecto no se elimina desde el editor.', 'warn');
    return;
  }
  const ok = await confirmDialog({
    title: 'Eliminar archivo',
    message: `Se eliminará "${path}" del proyecto. Las referencias use/src que lo usen van a quedar rotas.`,
    confirmLabel: 'Eliminar',
    danger: true,
  });
  if (!ok) return;
  try {
    const wasActive = session.activePath === path;
    await session.deletePath(path);
    if (wasActive) navigate(projectHash(session.project.id));
    if (view) view.update();
    await view?.refreshPreview?.();
    toast('Archivo eliminado.', 'success', 2500);
  } catch (error) {
    toast(`No se pudo eliminar: ${error.message}`, 'error');
  }
}

async function openProjectSettings() {
  if (!session) return;
  const manifest = session.manifest;
  const values = await openFormDialog({
    title: 'Ajustes del proyecto',
    submitLabel: 'Guardar ajustes',
    fields: [
      { name: 'name', label: 'Nombre', value: manifest.name, required: true },
      { name: 'startScene', label: 'Escena inicial', value: manifest.startScene, required: true },
      { name: 'width', label: 'Ancho del mundo', type: 'number', value: manifest.world?.width ?? 1280, min: 1 },
      { name: 'height', label: 'Alto del mundo', type: 'number', value: manifest.world?.height ?? 720, min: 1 },
      { name: 'gravity', label: 'Gravedad', type: 'number', value: manifest.world?.gravity ?? 0 },
      { name: 'fixedHz', label: 'Fixed Hz', type: 'number', value: manifest.world?.['fixed-hz'] ?? 60, min: 1 },
    ],
  });
  if (!values) return;
  try {
    const next = {
      ...manifest,
      name: values.name,
      startScene: values.startScene,
      world: {
        ...(manifest.world ?? {}),
        width: values.width,
        height: values.height,
        gravity: values.gravity,
        'fixed-hz': values.fixedHz,
      },
    };
    await session.project.writeJSON('project.json', next);
    session.manifest = next;
    session.project.manifest = next;
    if (view) view.update();
    toast('Ajustes guardados.', 'success', 2500);
  } catch (error) {
    toast(`No se pudieron guardar los ajustes: ${error.message}`, 'error');
  }
}

function runScene() {
  if (!session) return;
  const state = activeState();
  if (!state || state.kind !== 'scene') {
    toast('Abrí una escena para correr el demo.', 'warn');
    return;
  }
  const url = new URL('../demo/index.html', document.baseURI);
  url.searchParams.set('scene', session.project.pathURL(state.path));
  window.open(url.href, '_blank', 'noopener');
  toast('Abriendo el demo con la escena del proyecto. Si el proyecto no usa las reglas del demo, puede no arrancar completo.', 'info', 7000);
}

// ------------------------------------------------------------------ arranque

async function boot() {
  cleanupLegacyWorker();
  await openSession();
  window.addEventListener('hashchange', () => { route(); });
  await route();
}

boot().catch((error) => {
  console.error(error);
  showFatal(error);
});
