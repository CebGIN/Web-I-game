// Inspector de documentos `game-scene` (P1). Una escena y un prefab comparten formato:
// la raíz decide el uso. Model-first: edita JSON y lo hidrata con el loader del runtime.
import '../src/js/index.js';
import '../src/js/game/player-controller.js';
import '../src/js/game/boss-ai.js';
import '../src/js/game/projectile.js';
import '../src/js/game/wall-visual.js';
import { stringifyScene } from '../src/js/index.js';
import {
  documentKind, documentEntities, defaultBaseFolder, nodeResource, setNodeResource,
} from './document-model.js';

const $ = (s) => document.querySelector(s);
const previewViewport = $('#preview-viewport');
const previewStage = $('#preview-stage');
const preview = previewStage.querySelector('game-world');
const state = { json: null, base: document.baseURI, selected: -1, kind: 'invalid', valid: false };
const msg = (t, kind = '') => { const m = $('#scene-msg'); m.textContent = t; m.className = `msg ${kind}`; };

const entities = () => documentEntities(state.json);
const componentTags = () => [...new Set(
  ['animated-sprite', 'static-sprite', 'game-static-body', 'game-character-body', 'game-rigid-body', 'game-trigger', 'game-attack',
   'game-pickup', 'game-health', 'game-animation-state', 'game-player-controller', 'game-boss-ai', 'game-projectile', 'game-wall-visual']
    .filter((t) => customElements.get(t)))];
const rootLabel = (node, index) => node.attrs?.id ?? (index === 0 && state.kind === 'prefab' ? 'raíz del prefab' : `(sin id ${index})`);

$('#scene-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    const kind = documentKind(json);
    state.json = json;
    state.kind = kind;
    state.base = new URL(`../src/${defaultBaseFolder(kind)}/${file.name}`, import.meta.url).href;
    state.selected = kind === 'prefab' ? 0 : -1;
    await refresh();
  } catch (err) { msg(`${err.path ?? ''} ${err.detail ?? err.message}`.trim(), 'bad'); }
});

/** Valida e hidrata el modelo con el loader real; acepta escenas y prefabs. */
async function refresh() {
  const kind = documentKind(state.json);
  state.kind = kind;
  if (kind === 'invalid') {
    state.valid = false;
    msg('El documento debe tener raíz game-world, game-object o scene-instance.', 'bad');
    renderTree();
    renderInspector();
    return false;
  }
  try {
    if (kind === 'prefab') {
      for (const attr of ['world-width', 'world-height', 'gravity', 'fixed-hz', 'view-width', 'view-height']) preview.removeAttribute(attr);
    }
    await preview.loadDocumentData(state.json, state.base);
    state.valid = true;
    const count = entities().length;
    const noun = kind === 'scene' ? 'Escena válida' : 'Prefab válido';
    msg(`${noun}: ${count} ${kind === 'scene' ? 'entidades' : 'entidad raíz'}.`, 'ok');
    renderTree();
    renderInspector();
    fitPreview();
    return true;
  } catch (err) {
    state.valid = false;
    msg(`${err.path ? err.path + ': ' : ''}${err.detail ?? err.message}`, 'bad');   // mismo SceneValidationError del runtime
    renderTree();
    renderInspector();
    return false;
  }
}

function renderTree() {
  const ul = $('#tree');
  ul.innerHTML = '';
  entities().forEach((n, i) => {
    const li = document.createElement('li');
    li.setAttribute('aria-selected', String(i === state.selected));
    li.tabIndex = 0;
    const label = n.type === 'scene-instance' ? `instancia · ${n.src}` : `${n.components?.length ?? 0} componentes`;
    const id = document.createElement('span');
    id.textContent = rootLabel(n, i);
    const small = document.createElement('small');
    small.textContent = label;
    li.append(id, small);
    const pick = () => { state.selected = i; renderTree(); renderInspector(); };
    li.addEventListener('click', pick);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
    ul.append(li);
  });
}

function fieldFor(def, value, onChange) {
  let input;
  if (def.type === 'boolean') { input = document.createElement('input'); input.type = 'checkbox'; input.checked = value ?? def.default ?? false; input.addEventListener('change', () => onChange(input.checked)); }
  else if (def.type === 'enum') {
    input = document.createElement('select');
    input.innerHTML = def.values.map((v) => `<option>${v}</option>`).join('');
    input.value = String(value ?? def.default ?? def.values[0]);
    input.addEventListener('change', () => onChange(input.value));
  } else {
    input = document.createElement('input');
    input.type = def.type === 'number' ? 'number' : 'text';
    if (def.min !== undefined) input.min = def.min;
    if (def.max !== undefined) input.max = def.max;
    input.value = value ?? '';
    input.placeholder = def.default !== undefined ? String(def.default) : '';
    input.addEventListener('change', () => onChange(input.value === '' ? undefined : def.type === 'number' ? Number(input.value) : input.value));
  }
  return input;
}

function attrsEditor(node, tag) {
  const wrap = document.createElement('div');
  wrap.className = 'fields';
  const defs = customElements.get(tag)?.schema?.attributes ?? {};
  for (const [name, def] of Object.entries(defs)) {
    const label = document.createElement('label');
    label.textContent = name;
    const value = name === 'resource' ? nodeResource(node) : node.attrs?.[name];
    label.append(fieldFor(def, value, async (v) => {
      if (name === 'resource') {
        setNodeResource(node, v);
      } else {
        node.attrs ??= {};
        if (v === undefined) delete node.attrs[name]; else node.attrs[name] = v;
        if (!Object.keys(node.attrs).length) delete node.attrs;
      }
      await refresh();
    }));
    wrap.append(label);
  }
  return wrap;
}

function renderInspector() {
  const box = $('#inspector');
  box.innerHTML = '';
  const node = entities()[state.selected];
  $('#inspector-title').textContent = node ? `Inspector · ${rootLabel(node, state.selected)}` : 'Inspector';
  if (!node) { box.innerHTML = '<p class="hint">Elegí una entidad del árbol.</p>'; return; }
  if (node.type === 'scene-instance') {
    const p = document.createElement('p'); p.className = 'hint';
    p.textContent = `Instancia de ${node.src}. Podés cambiar los atributos de la raíz.`;
    box.append(p, attrsEditor(node, 'game-object'));
    return;
  }
  box.append(attrsEditor(node, 'game-object'));
  (node.components ?? []).forEach((c, i) => {
    const card = document.createElement('div'); card.className = 'comp';
    const h = document.createElement('h3'); h.textContent = c.type;
    const rm = document.createElement('button'); rm.type = 'button'; rm.textContent = 'Quitar';
    rm.addEventListener('click', async () => { node.components.splice(i, 1); await refresh(); });
    h.append(rm);
    card.append(h, attrsEditor(c, c.type));
    box.append(card);
  });
  const row = document.createElement('div'); row.className = 'row';
  const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Componente a agregar');
  sel.innerHTML = componentTags().map((t) => `<option>${t}</option>`).join('');
  const add = document.createElement('button'); add.type = 'button'; add.textContent = 'Agregar componente';
  add.addEventListener('click', async () => { (node.components ??= []).push({ type: sel.value }); await refresh(); });
  row.append(sel, add);
  box.append(row);
}

/** Escala el mundo completo para que el documento entre en el panel de preview. */
function fitPreview() {
  const width = preview.worldWidth || 1;
  const height = preview.worldHeight || 1;
  const pad = 16;   // deja ver offsets negativos de sprites en el borde
  const availableW = previewViewport.clientWidth - pad * 2;
  const availableH = previewViewport.clientHeight - pad * 2;
  if (availableW <= 0 || availableH <= 0) return;
  const scale = Math.min(availableW / width, availableH / height);
  previewStage.style.width = `${width}px`;
  previewStage.style.height = `${height}px`;
  previewStage.style.transform =
    `translate(${Math.round(pad + (availableW - width * scale) / 2)}px, ${Math.round(pad + (availableH - height * scale) / 2)}px) scale(${scale})`;
}

if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitPreview).observe(previewViewport);
window.addEventListener('resize', fitPreview);

$('#export-scene').addEventListener('click', () => {
  if (!state.json) { msg('Abrí un documento primero.', 'bad'); return; }
  if (!state.valid) { msg('El documento tiene errores: corregilo antes de exportar.', 'bad'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([stringifyScene(state.json)], { type: 'application/json' }));
  a.download = `${state.json.id ?? state.kind ?? 'documento'}.json`;
  a.click();
});
