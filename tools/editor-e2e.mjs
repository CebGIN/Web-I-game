// E2E del editor con WebDriver + Firefox headless.
// Requiere: geckodriver --port 4444
// El servidor del editor se inicia solo, con una copia temporal del proyecto demo.

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createEditorServer, projectIdFor } from './server/server.mjs';
import { normalizeManifest } from '../editor/js/project/format.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PYRUS_E2E_PORT || 8123);
const BASE = `http://127.0.0.1:${PORT}`;
const WD = 'http://127.0.0.1:4444';
const OUT = '/tmp/opencode';

const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'pyrus-e2e-'));
const projectDir = path.join(temp, 'arena');
await fs.cp(path.join(ROOT, 'demo'), projectDir, {
  recursive: true,
  filter: (source) => !source.includes(`${path.sep}node_modules`),
});
const realProject = await fs.realpath(projectDir);
const manifest = normalizeManifest(JSON.parse(await fs.readFile(path.join(realProject, 'project.json'), 'utf8')), 'Arena');
const projectId = projectIdFor(realProject);
const server = createEditorServer({ projectRoot: realProject, packageRoot: ROOT, manifest, projectId });
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(PORT, '127.0.0.1', resolve);
});

async function fileJSON(relative) {
  return JSON.parse(await fs.readFile(path.join(realProject, relative), 'utf8'));
}

async function wd(pathname, method = 'GET', body) {
  const response = await fetch(`${WD}${pathname}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json();
  if (!response.ok || json.value?.error) {
    throw new Error(`${method} ${pathname}: ${JSON.stringify(json.value ?? json)}`);
  }
  return json.value;
}

const session = await wd('/session', 'POST', {
  capabilities: {
    alwaysMatch: {
      browserName: 'firefox',
      acceptInsecureCerts: true,
      'moz:firefoxOptions': { args: ['-headless'], prefs: { 'dom.disable_open_during_load': false } },
    },
  },
});
const id = session.sessionId;
console.log('session', id);

async function execute(script, args = []) {
  return wd(`/session/${id}/execute/sync`, 'POST', { script, args });
}
async function executeAsync(script, args = []) {
  return wd(`/session/${id}/execute/async`, 'POST', { script, args });
}
async function waitUntil(script, timeout = 20000, label = 'condición') {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await execute(script);
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Timeout esperando ${label}`);
}
async function screenshot(name) {
  const base64 = await wd(`/session/${id}/screenshot`);
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(`${OUT}/${name}`, Buffer.from(base64, 'base64'));
  console.log('screenshot', `${OUT}/${name}`);
}
const ELEMENT_KEY = 'element-6066-11e4-a52e-4f735466cecf';
async function find(css) {
  const element = await wd(`/session/${id}/element`, 'POST', { using: 'css selector', value: css });
  return element[ELEMENT_KEY];
}
async function clickEl(css) {
  const element = await find(css);
  await wd(`/session/${id}/element/${element}/click`, 'POST', {});
}
async function typeEl(css, text) {
  const element = await find(css);
  await wd(`/session/${id}/element/${element}/clear`, 'POST', {});
  await wd(`/session/${id}/element/${element}/value`, 'POST', { text });
}
async function clickXPath(xpath) {
  const element = await wd(`/session/${id}/element`, 'POST', { using: 'xpath', value: xpath });
  await wd(`/session/${id}/element/${element[ELEMENT_KEY]}/click`, 'POST', {});
}

try {
  await wd(`/session/${id}/url`, 'POST', { url: `${BASE}/editor/` });
  await waitUntil(`return !!document.querySelector('.editor-view')`, 30000, 'editor');
  await waitUntil(`return document.querySelectorAll('.scene-row').length === 15`, 30000, '15 objects');
  console.log('scene rows', await execute(`return document.querySelectorAll('.scene-row').length`));
  await screenshot('editor-arena.png');

  const errors = await execute(`return [...document.querySelectorAll('.console-row.error')].map(n=>n.textContent)`);
  console.log('console errors', errors);

  await execute(`const r=document.querySelector('.scene-row[data-name="player"]'); if(r) r.dispatchEvent(new MouseEvent('click',{bubbles:true})); return !!r;`);
  await waitUntil(`return document.querySelector('.inspector-object-name')?.textContent === 'player'`, 20000, 'player inspector');
  await waitUntil(`return document.querySelectorAll('.component-card').length >= 6`, 20000, 'player components');
  console.log('player components', await execute(`return [...document.querySelectorAll('.component-card .component-name')].map(n=>n.textContent)`));
  console.log('inheritance badges', await execute(`return document.querySelectorAll('.component-card .badge').length`));
  const layout = await execute(`
    const inspector=document.querySelector('.inspector-panel .panel-body');
    const project=document.querySelector('.project-panel');
    const projectHost=document.querySelector('[data-panel="project"]');
    const footer=document.querySelector('.project-panel .panel-footer');
    return {
      inspectorClient: inspector?.clientHeight ?? 0,
      inspectorScroll: inspector?.scrollHeight ?? 0,
      inspectorOverflow: inspector ? getComputedStyle(inspector).overflowY : '',
      projectHeight: project?.getBoundingClientRect().height ?? 0,
      projectHostHeight: projectHost?.getBoundingClientRect().height ?? 0,
      footerBottom: footer?.getBoundingClientRect().bottom ?? 0,
      projectBottom: project?.getBoundingClientRect().bottom ?? 0,
    };
  `);
  console.log('layout', layout);
  if (layout.inspectorScroll <= layout.inspectorClient) throw new Error(`el inspector no tiene contenido scrolleable: ${JSON.stringify(layout)}`);
  if (layout.inspectorOverflow !== 'auto') throw new Error(`el inspector no usa overflow auto: ${JSON.stringify(layout)}`);
  if (layout.projectHeight < layout.projectHostHeight - 2) throw new Error(`el panel de proyecto no llena su host: ${JSON.stringify(layout)}`);
  if (layout.projectBottom - layout.footerBottom > 2) throw new Error(`el footer del proyecto no está al fondo: ${JSON.stringify(layout)}`);

  const changed = await execute(`
    const input=document.querySelector('[data-scope="object"][data-key="x"]');
    if(!input) return false;
    input.value='222';
    input.dispatchEvent(new Event('change',{bubbles:true}));
    return true;
  `);
  if (!changed) throw new Error('no se encontró el campo x');
  await new Promise((resolve) => setTimeout(resolve, 900));
  const savedScene = await fileJSON('scenes/arena.json');
  const savedPlayer = savedScene.objects.find((object) => object.name === 'player');
  console.log('saved player x', savedPlayer?.x);
  if (savedPlayer?.x !== 222) throw new Error(`x no persistió: ${savedPlayer?.x}`);

  const runtimeErrors = await execute(`return [...document.querySelectorAll('.console-row.error')].map(n=>n.textContent)`);
  console.log('runtime errors', runtimeErrors);
  if (runtimeErrors.length) throw new Error(`errores en consola: ${runtimeErrors.join(' | ')}`);
  await screenshot('editor-arena-edited.png');

  // Undo / redo del cambio de X.
  await execute(`document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ',ctrlKey:true,bubbles:true})); return true;`);
  await new Promise((resolve) => setTimeout(resolve, 900));
  const undoPlayer = (await fileJSON('scenes/arena.json')).objects.find((object) => object.name === 'player');
  if (undoPlayer?.x !== 160) throw new Error(`undo no restauró x: ${undoPlayer?.x}`);
  await execute(`document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ',ctrlKey:true,shiftKey:true,bubbles:true})); return true;`);
  await new Promise((resolve) => setTimeout(resolve, 900));
  const redoPlayer = (await fileJSON('scenes/arena.json')).objects.find((object) => object.name === 'player');
  if (redoPlayer?.x !== 222) throw new Error(`redo no restauró x: ${redoPlayer?.x}`);
  console.log('undo/redo', undoPlayer?.x, redoPlayer?.x);

  // Guardar como prefab desde el menú del inspector.
  await clickEl('[data-object-menu]');
  await waitUntil(`return !!document.querySelector('.context-menu')`, 3000, 'menú contextual');
  await clickXPath(`//button[contains(@class,'context-item')][contains(., 'Guardar como prefab')]`);
  await waitUntil(`return !!document.querySelector('.dialog input[name="value"]')`, 5000, 'prompt de prefab');
  await typeEl('.dialog input[name="value"]', 'player-custom');
  await clickEl('.dialog-actions .button.primary');
  await new Promise((resolve) => setTimeout(resolve, 1400));
  const sceneAfterPrefab = await fileJSON('scenes/arena.json');
  const playerAfterPrefab = sceneAfterPrefab.objects.find((object) => object.name === 'player');
  const prefab = await fileJSON('objects/player-custom.json');
  const prefabInfo = {
    sceneUse: playerAfterPrefab?.use,
    x: playerAfterPrefab?.x,
    prefabUse: prefab.use,
    prefabComponents: Object.keys(prefab.components ?? {}),
  };
  console.log('prefab', prefabInfo);
  if (!prefabInfo.sceneUse?.includes('player-custom.json')) throw new Error(`la escena no apunta al prefab: ${JSON.stringify(prefabInfo)}`);
  if (prefabInfo.x !== 222) throw new Error(`la instancia perdió x: ${JSON.stringify(prefabInfo)}`);
  if (prefabInfo.prefabUse !== './player.json') throw new Error(`el prefab no conservó la herencia: ${JSON.stringify(prefabInfo)}`);

  // Crear escena desde selección múltiple (player + boss).
  await execute(`const r=document.querySelector('.scene-row[data-name="boss"]'); r.dispatchEvent(new MouseEvent('click',{bubbles:true,ctrlKey:true})); return true;`);
  await waitUntil(`return !!document.querySelector('[data-multi="scene"]')`, 10000, 'resumen multi-selección');
  await execute(`document.querySelector('[data-multi="scene"]').click(); return true;`);
  await waitUntil(`return !!document.querySelector('.dialog input[name="name"]')`, 5000, 'diálogo escena desde selección');
  await typeEl('.dialog input[name="name"]', 'seleccion');
  await clickEl('.dialog-actions .button.primary');
  await waitUntil(`return location.hash.includes('seleccion.json')`, 15000, 'navegación a escena nueva');
  await waitUntil(`return document.querySelectorAll('.scene-row').length === 2`, 15000, 'escena nueva con 2 objetos');
  const selectedScene = await fileJSON('scenes/seleccion.json');
  console.log('selection scene', { hash: await execute('return location.hash'), objects: selectedScene.objects.map((o) => ({ name: o.name, use: o.use })) });
  if (selectedScene.objects.length !== 2) throw new Error(`la escena de selección no tiene 2 objetos`);
  if (!selectedScene.objects.find((object) => object.name === 'player')?.use?.includes('player-custom.json')) throw new Error('la escena nueva perdió la referencia al prefab');

  // Volver a la arena para el Run.
  const hash = await execute(`return location.hash`);
  const activeProjectId = decodeURIComponent(hash.split('/')[2]);
  await execute(`location.hash = '#/p/' + ${JSON.stringify(activeProjectId)} + '/scene/' + encodeURIComponent('scenes/arena.json'); return location.hash;`);
  await waitUntil(`return !!document.querySelector('.tab') && location.hash.includes('arena.json')`, 10000, 'volver a arena');
  await waitUntil(`return document.querySelectorAll('.scene-row').length === 15`, 15000, 'arena de nuevo');

  // Run: abrir el demo real con la escena del proyecto.
  await clickEl('[data-action="run"]');
  let handles = [];
  for (let i = 0; i < 60; i++) {
    handles = await wd(`/session/${id}/window/handles`);
    if (handles.length > 1) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (handles.length < 2) throw new Error('Run no abrió una pestaña nueva');
  const editorHandle = await wd(`/session/${id}/window`);
  const demoHandle = handles.find((handle) => handle !== editorHandle);
  await wd(`/session/${id}/window`, 'POST', { handle: demoHandle });
  await waitUntil(`return !!window.world`, 20000, 'demo world');
  await waitUntil(`return window.world.state === 'ready' || window.world.state === 'partial'`, 20000, 'demo ready');
  const demoInfo = await execute(`return { url: location.href, state: window.world.state, entities: window.world.entities.length, player: !!window.world.entities.find(e => e.id === 'player') }`);
  console.log('demo', demoInfo);
  if (!demoInfo.player || demoInfo.entities < 15) throw new Error(`el demo no cargó la escena del proyecto: ${JSON.stringify(demoInfo)}`);
  await wd(`/session/${id}/window`, 'DELETE');
  await wd(`/session/${id}/window`, 'POST', { handle: editorHandle });

  // Editor visual de sprite: grilla + tabla de animaciones sobre el componente real.
  await execute(`location.hash = '#/p/' + ${JSON.stringify(activeProjectId)} + '/component/' + encodeURIComponent('components/player.json'); return location.hash;`);
  await waitUntil(`return document.querySelector('.sprite-cell-info')?.textContent.includes('Fila')`, 20000, 'grilla de sprite');
  const animRows = await execute(`return document.querySelectorAll('.anim-table tbody tr').length`);
  console.log('sprite anim rows', animRows);
  if (animRows < 9) throw new Error(`la tabla de animaciones no cargó: ${animRows}`);
  const gridClick = await execute(`
    const canvas=document.querySelector('.sprite-grid');
    if(!canvas) return false;
    const rect=canvas.getBoundingClientRect();
    canvas.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rect.left+rect.width*.3,clientY:rect.top+rect.height*.4}));
    return { width: canvas.width, height: canvas.height, rect: { width: rect.width, height: rect.height } };
  `);
  console.log('sprite grid', gridClick);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const playerComponent = await fileJSON('components/player.json');
  const savedAnim = playerComponent.animations?.['idle-down'];
  console.log('sprite saved', { animations: Object.keys(playerComponent.animations || {}).length, first: savedAnim });
  if (!savedAnim || savedAnim.row < 1 || savedAnim.from < 1) throw new Error(`la grilla no actualizó la animación: ${JSON.stringify(savedAnim)}`);
  const spriteErrors = await execute(`return [...document.querySelectorAll('.console-row.error')].map(n=>n.textContent)`);
  if (spriteErrors.length) throw new Error(`errores en sprite editor: ${spriteErrors.join(' | ')}`);
  await screenshot('editor-sprite.png');

  // Volver a la escena para probar sprites, error de asset y recuperación.
  await execute(`location.hash = '#/p/' + ${JSON.stringify(activeProjectId)} + '/scene/' + encodeURIComponent('scenes/arena.json'); return location.hash;`);
  await waitUntil(`return document.querySelectorAll('.scene-row').length === 15`, 15000, 'arena para sprites');

  async function addSpriteObject(name, type, rows, src = '../assets/sprites/player.png') {
    await clickEl('.scene-panel [data-add]');
    await waitUntil(`return !!document.querySelector('.dialog input[name="name"]')`, 5000, `diálogo ${name}`);
    await typeEl('.dialog input[name="name"]', name);
    await clickEl('.dialog-actions .button.primary');
    await waitUntil(`return document.querySelectorAll('.scene-row').length === ${rows}`, 10000, `objeto ${name}`);
    await execute(`
      const select=document.querySelector('[data-add-component]');
      select.value='${type}';
      select.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('[data-add-component-button]').click();
      return true;
    `);
    await waitUntil(`return document.querySelectorAll('.component-card').length === 1`, 10000, `componente ${name}`);
    await execute(`
      const input=document.querySelector('[data-scope="component"][data-key="src"]');
      if(!input) return false;
      input.value=${JSON.stringify(src)};
      input.dispatchEvent(new Event('change',{bubbles:true}));
      return true;
    `);
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  await addSpriteObject('test-anim', 'pyrus-animated-sprite', 16);
  await addSpriteObject('test-static', 'pyrus-static-sprite', 17);
  const spriteObjects = await execute(`
    function info(id, tag) {
      const object=document.querySelector('pyrus-object[id="'+id+'"]');
      const comp=object?.querySelector(tag);
      const canvas=comp?.shadowRoot?.querySelector('canvas');
      if (!canvas || !comp.sheetReady) return { ready: false, found: !!comp };
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      let alpha=0;
      for (let i=3;i<data.length;i+=4) if (data[i]) alpha++;
      return { ready: true, alpha, width: canvas.width, height: canvas.height, anim: comp._anim ?? null, animations: Object.keys(comp.animations ?? {}).length, src: comp._a?.src ?? null };
    }
    return { anim: info('test-anim','pyrus-animated-sprite'), stat: info('test-static','pyrus-static-sprite') };
  `);
  console.log('sprite objects', spriteObjects);
  if (!spriteObjects.anim.ready || spriteObjects.anim.alpha <= 0) throw new Error(`el sprite animado sin animation no dibuja: ${JSON.stringify(spriteObjects)}`);
  if (!spriteObjects.stat.ready || spriteObjects.stat.alpha <= 0) throw new Error(`el sprite estático no dibuja: ${JSON.stringify(spriteObjects)}`);

  // Error de carga: el objeto con imagen inexistente debe mostrar detalle accionable.
  await addSpriteObject('test-bad', 'pyrus-animated-sprite', 18, '../assets/sprites/missing.png');
  await waitUntil(`return document.querySelector('.preview-status')?.textContent.includes('no cargaron')`, 12000, 'estado de entidades fallidas');
  const previewStatus = await execute(`return { text: document.querySelector('.preview-status')?.textContent, title: document.querySelector('.preview-status')?.title }`);
  console.log('preview error status', previewStatus);
  if (!previewStatus.text.includes('missing.png')) throw new Error(`el estado no muestra la causa: ${JSON.stringify(previewStatus)}`);
  await clickEl('.preview-status');
  await waitUntil(`return !!document.querySelector('.dialog .preview-error-details')`, 5000, 'detalle de errores');
  const errorDetail = await execute(`return document.querySelector('.preview-error-details')?.textContent`);
  console.log('preview error detail', errorDetail);
  if (!errorDetail.includes('missing.png')) throw new Error(`el detalle no incluye la imagen: ${errorDetail}`);
  await clickEl('.dialog-actions .button');
  await execute(`document.querySelector('.console-tab[data-tab="output"]').click(); return true;`);
  await waitUntil(`return [...document.querySelectorAll('.console-row')].some(n=>n.textContent.includes('missing.png'))`, 5000, 'error en Salida');

  // Importar el asset faltante debe refrescar el preview y recuperar el objeto.
  await executeAsync(`
    const done=arguments[arguments.length-1];
    (async()=>{
      const blob=await (await fetch('/demo/assets/sprites/player.png')).blob();
      const file=new File([blob],'missing.png',{type:'image/png'});
      const dt=new DataTransfer(); dt.items.add(file);
      const input=document.querySelector('[data-asset-input]');
      input.files=dt.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
      done(true);
    })();
  `);
  await waitUntil(`return !!document.querySelector('pyrus-object[id="test-bad"]')`, 12000, 'objeto recuperado tras importar asset');
  await waitUntil(`return !document.querySelector('.preview-status')?.textContent.includes('no cargaron')`, 12000, 'preview sin errores tras importar asset');
  const recovered = await execute(`
    const object=document.querySelector('pyrus-object[id="test-bad"]');
    const comp=object?.querySelector('pyrus-animated-sprite');
    const canvas=comp?.shadowRoot?.querySelector('canvas');
    const data=canvas?.getContext('2d')?.getImageData(0,0,canvas.width,canvas.height).data;
    let alpha=0; if(data) for(let i=3;i<data.length;i+=4) if(data[i]) alpha++;
    return { found: !!object, ready: !!comp?.sheetReady, alpha, src: comp?._a?.src ?? null };
  `);
  console.log('recovered sprite', recovered);
  if (!recovered.ready || recovered.alpha <= 0) throw new Error(`el objeto no se recuperó al importar el asset: ${JSON.stringify(recovered)}`);
  const projectErrors = await execute(`return [...document.querySelectorAll('.console-row.error')].map(n=>n.textContent).filter(t=>!t.includes('missing.png'))`);
  if (projectErrors.length) throw new Error(`errores en el proyecto: ${projectErrors.join(' | ')}`);
  await screenshot('editor-sprites.png');
  console.log('E2E OK');
} finally {
  await wd(`/session/${id}`, 'DELETE').catch((error) => console.error('delete session', error.message));
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(temp, { recursive: true, force: true });
}
