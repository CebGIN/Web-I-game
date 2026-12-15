// Inspector schema-driven del objeto/componente activo.

import { escapeHTML } from './dom.js';
import { icon } from './icons.js';
import { showContextMenu } from './context-menu.js';
import { schemaFor, catalogByCategory } from '../catalog.js';
import { entitiesOf } from '../model/document.js';

const OBJECT_FIELDS = [
  ['x', 'X', 'number', 0],
  ['y', 'Y', 'number', 0],
  ['rotation', 'Rotación', 'number', 0],
  ['scale', 'Escala', 'number', 1],
  ['z-index', 'Z-index', 'number', 0],
  ['hidden', 'Oculto', 'boolean', false],
];

const label = (key) => key.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

function fieldHTML({ scope, key, def = {}, value, type = def.type, component = '', index = '', inherited = false, disabled = false }) {
  const attrs = `data-field data-scope="${scope}" data-key="${escapeHTML(key)}"${component ? ` data-component="${escapeHTML(component)}"` : ''}${index !== '' ? ` data-index="${index}"` : ''}`;
  if (type === 'boolean') {
    return `<label class="field field-check"><span class="field-label">${escapeHTML(label(key))}</span><input type="checkbox" ${attrs} data-type="boolean" ${value ? 'checked' : ''} ${disabled ? 'disabled' : ''}></label>`;
  }
  if (type === 'enum' || def.values) {
    const options = (def.values ?? []).map((v) => `<option value="${escapeHTML(v)}" ${String(value) === String(v) ? 'selected' : ''}>${escapeHTML(v)}</option>`).join('');
    return `<label class="field"><span class="field-label">${escapeHTML(label(key))}${inherited ? ' <span class="badge accent">heredado</span>' : ''}</span><select ${attrs} data-type="enum" ${disabled ? 'disabled' : ''}>${options}</select></label>`;
  }
  if (type === 'color') {
    return `<label class="field"><span class="field-label">${escapeHTML(label(key))}${inherited ? ' <span class="badge accent">heredado</span>' : ''}</span><span class="color-field"><input type="color" ${attrs} data-type="color" value="${escapeHTML(value || def.default || '#000000')}" ${disabled ? 'disabled' : ''}><input type="text" ${attrs} data-type="text" value="${escapeHTML(value ?? def.default ?? '')}" ${disabled ? 'disabled' : ''}></span></label>`;
  }
  const inputType = type === 'number' ? 'number' : 'text';
  const extra = type === 'number'
    ? `${def.min !== undefined ? `min="${def.min}"` : ''} ${def.max !== undefined ? `max="${def.max}"` : ''} ${def.step !== undefined ? `step="${def.step}"` : ''}`
    : '';
  return `<label class="field"><span class="field-label">${escapeHTML(label(key))}${inherited ? ' <span class="badge accent">heredado</span>' : ''}</span><input type="${inputType}" ${attrs} data-type="${type === 'number' ? 'number' : 'text'}" value="${escapeHTML(value ?? '')}" placeholder="${escapeHTML(def.default ?? '')}" ${extra} ${disabled ? 'disabled' : ''}></label>`;
}

function parseField(input) {
  const type = input.dataset.type;
  if (type === 'boolean') return input.checked;
  if (type === 'number') {
    if (input.value.trim() === '') return undefined;
    const n = Number(input.value);
    return Number.isFinite(n) ? n : undefined;
  }
  if (type === 'json') {
    if (!input.value.trim()) return undefined;
    return JSON.parse(input.value);
  }
  return input.value === '' ? undefined : input.value;
}

export function createInspectorPanel(container, { session, actions }) {
  container.innerHTML = `
    <div class="panel inspector-panel">
      <div class="panel-header">${icon('settings')} Inspector <div class="panel-actions"><button type="button" class="icon-button small" data-refresh title="Actualizar">${icon('refresh')}</button></div></div>
      <div class="panel-body" data-body></div>
    </div>`;
  const root = container.firstElementChild;
  const body = root.querySelector('[data-body]');
  let state = null;
  let selection = new Set();
  let token = 0;

  root.querySelector('[data-refresh]').addEventListener('click', () => update({ session, state, selection }));

  function componentOptions() {
    return catalogByCategory().map((group) => `<optgroup label="${escapeHTML(group.category)}">${group.items
      .map((item) => `<option value="${escapeHTML(item.tag)}">${escapeHTML(item.tag)}</option>`).join('')}</optgroup>`).join('');
  }

  function worldSection(doc) {
    const world = doc.world ?? session.manifest.world ?? {};
    const fields = [
      ['width', 'Ancho', 'number'], ['height', 'Alto', 'number'],
      ['gravity', 'Gravedad', 'number'], ['fixed-hz', 'Fixed Hz', 'number'],
    ];
    return `<section class="inspector-section world-section">
      <div class="inspector-section-header">${icon('layers')} Mundo</div>
      <div class="inspector-section-body"><div class="field-grid">${fields.map(([key, caption, type]) =>
        fieldHTML({ scope: 'world', key, def: { type }, value: world[key], type }).replace(`>${escapeHTML(label(key))}<`, `>${escapeHTML(caption)}<`)).join('')}</div></div>
    </section>`;
  }

  function objectHead(index, name, effective) {
    const count = Object.keys(effective.effective.components ?? {}).length;
    const tag = state.kind === 'object' ? 'game-object' : 'instancia';
    return `<div class="inspector-object-head">
      <div class="inspector-object-icon">${icon('object')}</div>
      <div class="grow"><div class="inspector-object-name">${escapeHTML(name)}</div><div class="inspector-object-sub">${escapeHTML(tag)} · ${count} componente${count === 1 ? '' : 's'}</div></div>
      <button type="button" class="icon-button small" data-object-menu title="Opciones">${icon('more')}</button>
    </div>`;
  }

  function transformSection(node) {
    return `<section class="inspector-section">
      <div class="inspector-section-header">${icon('move')} Transform</div>
      <div class="inspector-section-body"><div class="field-grid">${OBJECT_FIELDS.map(([key, caption, type, fallback]) =>
        fieldHTML({ scope: 'object', key, def: { type }, value: node[key] ?? fallback, type })
          .replace(`>${escapeHTML(label(key))}<`, `>${escapeHTML(caption)}<`)).join('')}</div></div>
    </section>`;
  }

  function componentFields(name, comp, meta) {
    const type = comp.type;
    const schema = schemaFor(type);
    if (!schema) return `<p class="muted" style="padding:8px 9px">Componente desconocido: ${escapeHTML(type ?? '—')}</p>`;
    const attrs = schema.attributes ?? {};
    const fields = [];
    for (const [key, def] of Object.entries(attrs)) {
      if (key === 'type') continue;
      const value = comp[key] ?? def.default;
      fields.push(fieldHTML({
        scope: 'component', key, def, value, component: name,
        inherited: meta?.inherited && !meta?.local,
      }));
    }
    for (const [key, def] of Object.entries(schema.data ?? {})) {
      const value = comp[key];
      fields.push(`<label class="field json-field"><span class="field-label">${escapeHTML(label(key))}${meta?.inherited && !meta?.local ? ' <span class="badge accent">heredado</span>' : ''}</span><textarea data-field data-scope="component" data-component="${escapeHTML(name)}" data-key="${escapeHTML(key)}" data-type="json" placeholder="${escapeHTML(JSON.stringify(def.default ?? {}, null, 2))}">${value === undefined ? '' : escapeHTML(JSON.stringify(value, null, 2))}</textarea></label>`);
    }
    const hint = type === 'pyrus-animated-sprite' && !comp.animation
      ? (Object.keys(comp.animations ?? {}).length
        ? '<p class="component-hint">Sin <code>animation</code> seleccionada: el preview muestra el primer frame de la primera animación.</p>'
        : '<p class="component-hint">Sin animaciones configuradas: el preview muestra el frame 0. Definí <code>animations</code> o usá un sprite estático.</p>')
      : '';
    return `${hint}<div class="field-grid">${fields.join('')}</div>`;
  }

  function componentCard(name, comp, meta) {
    const type = comp.type ?? 'desconocido';
    const inherited = meta?.inherited;
    const local = meta?.local;
    const badge = meta?.removed ? '<span class="badge danger">eliminado</span>'
      : inherited && local ? '<span class="badge accent">override</span>'
      : inherited ? '<span class="badge">heredado</span>'
      : '<span class="badge ok">local</span>';
    const link = comp.use ? `<div class="linked-file">${icon('file')} ${escapeHTML(comp.use)}</div>` : '';
    return `<article class="component-card">
      <header class="component-head">
        <span class="component-glyph">${icon('component')}</span>
        <div class="grow" style="min-width:0"><div class="component-name">${escapeHTML(name)}</div><div class="component-type">${escapeHTML(type)}</div></div>
        ${badge}
        <div class="component-actions">
          ${local && inherited ? `<button type="button" class="icon-button small" data-reset-component="${escapeHTML(name)}" title="Restablecer override">${icon('undo')}</button>` : ''}
          <button type="button" class="icon-button small danger" data-remove-component="${escapeHTML(name)}" data-inherited="${inherited ? '1' : '0'}" title="Quitar componente">${icon('close')}</button>
        </div>
      </header>
      <div class="component-body">
        ${link}
        ${meta?.error ? `<div class="editor-error-banner">${icon('warning')} ${escapeHTML(meta.error)}</div>` : ''}
        ${componentFields(name, comp, meta)}
      </div>
    </article>`;
  }

  function addComponentBar(index) {
    return `<div class="add-component"><select data-add-component aria-label="Componente a agregar">${componentOptions()}</select><button type="button" class="button small primary" data-add-component-button>${icon('plus')} Agregar</button></div>`;
  }

  async function renderSingle(index, name, myToken) {
    body.innerHTML = `<div class="loading-row"><span class="spinner"></span> Resolviendo herencia…</div>`;
    const effective = await session.effectiveEntity(state.path, index);
    if (myToken !== token) return;
    if (!effective) {
      body.innerHTML = '<div class="inspector-placeholder">No se pudo resolver el objeto.</div>';
      return;
    }
    const node = effective.local;
    const comps = effective.effective.components ?? {};
    const meta = effective.meta;
    const objectInherited = meta.inheritedProps ?? [];
    const html = [
      objectHead(index, name, effective),
      transformSection(node),
      ...Object.entries(comps).map(([compName, comp]) => componentCard(compName, comp, meta.components[compName])),
      addComponentBar(index),
      state.kind === 'scene' ? worldSection(state.doc) : '',
      effective.error ? `<div class="editor-error-banner">${icon('warning')} ${escapeHTML(effective.error.detail ?? effective.error.message)}</div>` : '',
    ].join('');
    body.innerHTML = html;

    body.querySelectorAll('[data-field]').forEach((input) => {
      input.addEventListener('change', () => {
        let value;
        try { value = parseField(input); } catch (error) { actions.toast(`JSON inválido: ${error.message}`, 'error'); return; }
        const scope = input.dataset.scope;
        if (scope === 'object') actions.setObjectProp(index, input.dataset.key, value);
        else if (scope === 'world') actions.setWorld(input.dataset.key, value);
        else if (scope === 'component') actions.setComponentProp(index, input.dataset.component, comps[input.dataset.component]?.type, input.dataset.key, value);
      });
    });
    body.querySelectorAll('[data-remove-component]').forEach((button) => {
      button.addEventListener('click', () => actions.removeComponent(index, button.dataset.removeComponent, { inherited: button.dataset.inherited === '1' }));
    });
    body.querySelectorAll('[data-reset-component]').forEach((button) => {
      button.addEventListener('click', () => actions.removeComponentOverride(index, button.dataset.resetComponent));
    });
    const addButton = body.querySelector('[data-add-component-button]');
    const addSelect = body.querySelector('[data-add-component]');
    addButton?.addEventListener('click', () => actions.addComponent(index, addSelect.value));
    body.querySelector('[data-object-menu]')?.addEventListener('click', (event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      showContextMenu({
        x: rect.right - 210,
        y: rect.bottom + 4,
        items: [
          { label: 'Duplicar', icon: 'copy', action: () => actions.duplicateSelection() },
          { label: 'Renombrar', icon: 'file', action: () => actions.renameSelected() },
          { separator: true },
          { label: 'Guardar como prefab', icon: 'object', disabled: selection.size !== 1, action: () => actions.saveAsPrefab() },
          { label: 'Crear escena desde selección', icon: 'scene', action: () => actions.createSceneFromSelection() },
          { separator: true },
          { label: 'Eliminar', icon: 'trash', danger: true, action: () => actions.deleteSelection() },
        ],
      });
    });

    // Marcar props heredadas con un badge y permitir restablecerlas.
    for (const key of objectInherited) {
      const labelNode = body.querySelector(`[data-scope="object"][data-key="${CSS.escape(key)}"]`)?.closest('.field')?.querySelector('.field-label');
      if (labelNode && !labelNode.querySelector('.badge')) {
        labelNode.insertAdjacentHTML('beforeend', ` <span class="badge accent">heredado</span> <button type="button" class="icon-button small" data-reset-object="${escapeHTML(key)}" title="Restablecer override">${icon('undo')}</button>`);
      }
    }
    body.querySelectorAll('[data-reset-object]').forEach((button) => {
      button.addEventListener('click', () => actions.resetObjectProp(index, button.dataset.resetObject));
    });
  }

  function renderMulti(names) {
    body.innerHTML = `<div class="multi-summary">
      <h3>${names.length} objetos seleccionados</h3>
      <p>Las transformaciones y propiedades se editan de a uno. Podés operar sobre toda la selección.</p>
      <div class="multi-actions">
        <button type="button" class="button small" data-multi="duplicate">${icon('copy')} Duplicar</button>
        <button type="button" class="button small" data-multi="scene">${icon('scene')} Crear escena</button>
        <button type="button" class="button small" data-multi="prefabs">${icon('object')} Guardar prefabs</button>
        <button type="button" class="button small danger" data-multi="delete">${icon('trash')} Eliminar</button>
      </div>
      <div class="stack" style="margin-top:4px">${names.map((name) => `<div class="linked-file">${icon('object')} ${escapeHTML(name)}</div>`).join('')}</div>
    </div>`;
    body.querySelector('[data-multi="duplicate"]')?.addEventListener('click', () => actions.duplicateSelection());
    body.querySelector('[data-multi="scene"]')?.addEventListener('click', () => actions.createSceneFromSelection());
    body.querySelector('[data-multi="prefabs"]')?.addEventListener('click', () => actions.saveSelectionAsPrefabs());
    body.querySelector('[data-multi="delete"]')?.addEventListener('click', () => actions.deleteSelection());
  }

  let spriteState = { path: null, anim: null, cell: { row: 0, col: 0 } };

  function setupSpriteEditor() {
    const doc = state.doc;
    const type = doc.type || (doc.animations ? 'pyrus-animated-sprite' : '');
    const animated = type === 'pyrus-animated-sprite';
    const spriteSection = body.querySelector('[data-sprite-editor]');
    if (!spriteSection) return;
    if (spriteState.path !== state.path) spriteState = { path: state.path, anim: null, cell: { row: 0, col: 0 } };
    const src = doc.src;
    if (!src) {
      spriteSection.innerHTML = `<p class="hint">Definí un <code>src</code> para ver el sprite sheet.</p>`;
      return;
    }

    spriteSection.innerHTML = `<div class="sprite-grid-wrap"><canvas class="sprite-grid" data-grid></canvas></div><p class="sprite-cell-info" data-cell-info></p>`;
    const canvas = spriteSection.querySelector('[data-grid]');
    const info = spriteSection.querySelector('[data-cell-info]');
    const ctx = canvas.getContext?.('2d');
    const cw = Math.max(1, Number(doc['cell-width']) || 32);
    const ch = Math.max(1, Number(doc['cell-height']) || 32);
    const image = new Image();
    let scale = 1;

    const draw = () => {
      if (!ctx) return;
      const maxW = 300;
      scale = image.width <= maxW ? Math.max(1, Math.floor(maxW / image.width)) : 1;
      canvas.width = image.width * scale;
      canvas.height = image.height * scale;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = 'rgba(74,158,255,.28)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= image.width; x += cw) {
        ctx.beginPath(); ctx.moveTo(x * scale + .5, 0); ctx.lineTo(x * scale + .5, canvas.height); ctx.stroke();
      }
      for (let y = 0; y <= image.height; y += ch) {
        ctx.beginPath(); ctx.moveTo(0, y * scale + .5); ctx.lineTo(canvas.width, y * scale + .5); ctx.stroke();
      }
      const cell = spriteState.cell;
      ctx.fillStyle = 'rgba(74,158,255,.28)';
      ctx.fillRect(cell.col * cw * scale, cell.row * ch * scale, cw * scale, ch * scale);
      ctx.strokeStyle = '#4a9eff';
      ctx.strokeRect(cell.col * cw * scale + .5, cell.row * ch * scale + .5, cw * scale - 1, ch * scale - 1);
      info.textContent = `Fila ${cell.row} · Columna ${cell.col} · ${cw}×${ch} px`;
    };

    image.onload = draw;
    image.onerror = () => { spriteSection.innerHTML = `<p class="hint">No se pudo cargar ${escapeHTML(src)}.</p>`; };
    image.src = new URL(src, session.url(state.path)).href;

    canvas.addEventListener('click', (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * (canvas.width / rect.width);
      const y = (event.clientY - rect.top) * (canvas.height / rect.height);
      const col = Math.max(0, Math.min(Math.floor(image.width / cw) - 1, Math.floor(x / (cw * scale))));
      const row = Math.max(0, Math.min(Math.floor(image.height / ch) - 1, Math.floor(y / (ch * scale))));
      spriteState.cell = { row, col };
      draw();
      if (animated && spriteState.anim && doc.animations?.[spriteState.anim]) {
        const next = structuredClone(doc.animations);
        next[spriteState.anim].row = row;
        next[spriteState.anim].from = col;
        if ((next[spriteState.anim].to ?? col) < col) next[spriteState.anim].to = col;
        actions.setComponentDocProp('animations', next);
      } else if (type === 'pyrus-static-sprite') {
        actions.setComponentDocProp('row', row);
        actions.setComponentDocProp('column', col);
      }
    });

    if (!animated) return;

    const animSection = body.querySelector('[data-anim-editor]');
    if (!animSection) return;
    const animations = doc.animations ?? {};
    const names = Object.keys(animations);
    if (!spriteState.anim || !animations[spriteState.anim]) spriteState.anim = names[0] ?? null;

    const rows = names.map((name) => {
      const a = animations[name];
      return `<tr data-anim-name="${escapeHTML(name)}" class="${spriteState.anim === name ? 'selected' : ''}">
        <td><input data-anim-prop="name" value="${escapeHTML(name)}" aria-label="Nombre"></td>
        <td><input type="number" min="0" data-anim-prop="row" value="${Number(a.row) || 0}" aria-label="Fila"></td>
        <td><input type="number" min="0" data-anim-prop="from" value="${Number(a.from) || 0}" aria-label="Desde"></td>
        <td><input type="number" min="0" data-anim-prop="to" value="${Number(a.to ?? a.from) || 0}" aria-label="Hasta"></td>
        <td><input type="number" min="1" data-anim-prop="fps" value="${Number(a.fps) || 8}" aria-label="FPS"></td>
        <td><input type="checkbox" data-anim-prop="loop" ${a.loop !== false ? 'checked' : ''} aria-label="Loop"></td>
        <td><button type="button" class="icon-button small danger" data-remove-anim="${escapeHTML(name)}" title="Quitar animación">${icon('trash')}</button></td>
      </tr>`;
    }).join('');
    animSection.innerHTML = `<table class="anim-table">
      <thead><tr><th>Nombre</th><th>Fila</th><th>Desde</th><th>Hasta</th><th>FPS</th><th>Loop</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="row" style="margin-top:6px"><button type="button" class="button small" data-add-anim>${icon('plus')} Nueva animación</button></div>`;

    const animationsNow = () => structuredClone(state.doc.animations ?? {});
    const commit = (next) => actions.setComponentDocProp('animations', Object.keys(next).length ? next : undefined);

    animSection.querySelectorAll('tr[data-anim-name]').forEach((row) => {
      const name = row.dataset.animName;
      row.addEventListener('click', (event) => {
        if (event.target.closest('input, button')) return;
        spriteState.anim = name;
        animSection.querySelectorAll('tr[data-anim-name]').forEach((r) => r.classList.toggle('selected', r === row));
      });
      row.querySelectorAll('[data-anim-prop]').forEach((input) => {
        input.addEventListener('change', () => {
          const next = animationsNow();
          const prop = input.dataset.animProp;
          if (prop === 'name') {
            const target = input.value.trim();
            if (!target || (target !== name && next[target])) { input.value = name; return; }
            next[target] = next[name];
            delete next[name];
            spriteState.anim = target;
            commit(next);
            return;
          }
          if (!next[name]) return;
          if (prop === 'loop') next[name].loop = input.checked;
          else {
            const value = Number(input.value);
            if (!Number.isFinite(value)) return;
            next[name][prop] = value;
            if (prop === 'from' && (next[name].to ?? value) < value) next[name].to = value;
          }
          commit(next);
        });
      });
      row.querySelector('[data-remove-anim]')?.addEventListener('click', () => {
        const next = animationsNow();
        delete next[name];
        if (spriteState.anim === name) spriteState.anim = Object.keys(next)[0] ?? null;
        commit(next);
      });
    });

    animSection.querySelector('[data-add-anim]')?.addEventListener('click', () => {
      const next = animationsNow();
      let n = Object.keys(next).length + 1;
      let name = `anim-${n}`;
      while (next[name]) name = `anim-${++n}`;
      const { row, col } = spriteState.cell;
      next[name] = { row, from: col, to: col, fps: 8, loop: true };
      spriteState.anim = name;
      commit(next);
    });
  }

  function renderComponentDoc() {
    const doc = state.doc;
    const schema = schemaFor(doc.type);
    const attrs = schema?.attributes ?? {};
    const type = doc.type || (doc.animations ? 'pyrus-animated-sprite' : '');
    const isSprite = type === 'pyrus-animated-sprite' || type === 'pyrus-static-sprite';
    const animated = type === 'pyrus-animated-sprite';
    const fields = Object.entries(attrs).map(([key, def]) => fieldHTML({
      scope: 'component-doc', key, def, value: doc[key] ?? def.default,
    }));
    for (const [key, def] of Object.entries(schema?.data ?? {})) {
      if (isSprite && key === 'animations') continue;
      const value = doc[key];
      fields.push(`<label class="field json-field"><span class="field-label">${escapeHTML(label(key))}</span><textarea data-field data-scope="component-doc" data-key="${escapeHTML(key)}" data-type="json" placeholder="${escapeHTML(JSON.stringify(def.default ?? {}, null, 2))}">${value === undefined ? '' : escapeHTML(JSON.stringify(value, null, 2))}</textarea></label>`);
    }
    body.innerHTML = `<div class="inspector-object-head">
      <div class="inspector-object-icon">${icon('component')}</div>
      <div class="grow"><div class="inspector-object-name">${escapeHTML(doc.type ?? 'componente')}</div><div class="inspector-object-sub">game-component · ${escapeHTML(animated ? 'sprite animado' : isSprite ? 'sprite estático' : 'componente')}</div></div>
    </div>
    ${isSprite ? `<section class="inspector-section"><div class="inspector-section-header">${icon('image')} Sprite sheet</div><div class="inspector-section-body" data-sprite-editor></div></section>` : ''}
    ${animated ? `<section class="inspector-section"><div class="inspector-section-header">${icon('scene')} Animaciones</div><div class="inspector-section-body" data-anim-editor></div></section>` : ''}
    <section class="inspector-section"><div class="inspector-section-header">${icon('settings')} Propiedades</div><div class="inspector-section-body"><div class="field-grid">${fields.join('')}</div></div></section>
    <div class="linked-file" style="padding:10px">${icon('file')} ${escapeHTML(state.path)}</div>`;
    body.querySelectorAll('[data-field]').forEach((input) => {
      input.addEventListener('change', () => {
        let value;
        try { value = parseField(input); } catch (error) { actions.toast(`JSON inválido: ${error.message}`, 'error'); return; }
        actions.setComponentDocProp(input.dataset.key, value);
      });
    });
    if (isSprite) setupSpriteEditor();
  }

  function update({ session: nextSession, state: nextState, selection: nextSelection }) {
    session = nextSession;
    state = nextState;
    selection = nextSelection ?? new Set();
    token++;
    if (!state) {
      body.innerHTML = `<div class="inspector-placeholder"><div class="big-icon">${icon('cursor')}</div><p>Seleccioná un objeto de la escena para inspeccionarlo.</p></div>`;
      return;
    }
    if (state.kind === 'component') { renderComponentDoc(); return; }
    if (selection.size > 1) { renderMulti([...selection]); return; }
    if (!selection.size) {
      body.innerHTML = `<div class="inspector-placeholder"><div class="big-icon">${icon('cursor')}</div><p>Seleccioná un objeto de la escena para inspeccionarlo.</p></div>`;
      return;
    }
    const name = [...selection][0];
    const nodes = entitiesOf(state.doc);
    const index = state.kind === 'object' ? 0 : nodes.findIndex((n) => (n.name || 'objeto') === name);
    if (index < 0) {
      body.innerHTML = `<div class="inspector-placeholder"><p>El objeto ya no existe.</p></div>`;
      return;
    }
    renderSingle(index, name, token);
  }

  return { update };
}
