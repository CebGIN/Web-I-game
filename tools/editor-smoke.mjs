// Smoke test del editor contra el servidor local real.
// Uso: node tools/editor-smoke.mjs

import { JSDOM } from 'jsdom';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createEditorServer, projectIdFor } from './server/server.mjs';
import { normalizeManifest } from '../editor/js/project/format.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'pyrus-smoke-'));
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
  server.listen(0, '127.0.0.1', resolve);
});
const port = server.address().port;
const ORIGIN = `http://127.0.0.1:${port}`;

const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
  url: `${ORIGIN}/editor/index.html`,
  pretendToBeVisual: true,
});
const w = dom.window;
for (const key of ['window', 'document', 'HTMLElement', 'customElements', 'CustomEvent', 'Event', 'Node', 'DocumentFragment', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'location', 'navigator', 'HTMLCanvasElement', 'URLSearchParams', 'KeyboardEvent', 'HashChangeEvent', 'getComputedStyle', 'localStorage', 'Image', 'CSS', 'history']) {
  Object.defineProperty(globalThis, key, { value: w[key] ?? globalThis[key], configurable: true, writable: true });
}
globalThis.URL = URL;
globalThis.Response = Response;
globalThis.Blob = Blob;
globalThis.performance = performance;
globalThis.CSS = w.CSS ?? {};
if (!globalThis.CSS.escape) globalThis.CSS.escape = (value) => String(value).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
w.HTMLCanvasElement.prototype.getContext = () => null;
w.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.ResizeObserver = w.ResizeObserver;
globalThis.Image = class {
  set src(value) { this._src = value; queueMicrotask(() => this.onload?.()); }
  get src() { return this._src; }
};

w.location.hash = `#/p/${projectId}/scene/${encodeURIComponent('scenes/arena.json')}`;

const consoleErrors = [];
const originalError = console.error;
console.error = (...args) => { consoleErrors.push(args.map((a) => (a?.stack ?? String(a))).join(' ')); originalError(...args); };

async function waitUntil(check, timeout = 10000, label = 'condición') {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timeout esperando ${label}`);
}

const assert = (condition, message) => { if (!condition) throw new Error(message); };

try {
  await import(pathToFileURL(`${ROOT}/editor/js/app.js`));
  await waitUntil(() => w.document.querySelector('.editor-view'), 10000, 'editor');
  await waitUntil(() => w.document.querySelectorAll('.scene-row').length === 15, 10000, 'arena con 15 objetos');
  assert(w.document.querySelector('.tab')?.textContent.includes('arena.json'), 'no se abrió la pestaña de la arena');
  assert(w.document.querySelector('.viewport'), 'no se montó el viewport');
  assert(w.document.querySelector('.console-panel'), 'no se montó la consola');

  w.document.querySelector('.scene-row[data-name="player"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await waitUntil(() => w.document.querySelector('.inspector-object-name')?.textContent === 'player', 10000, 'inspector del player');
  await waitUntil(() => w.document.querySelectorAll('.component-card').length >= 6, 10000, 'componentes del player');
  const playerCards = [...w.document.querySelectorAll('.component-card .component-name')].map((node) => node.textContent);
  for (const name of ['body', 'sprite', 'attack', 'health', 'state', 'controller']) {
    assert(playerCards.includes(name), `falta el componente ${name}: ${playerCards.join(', ')}`);
  }

  const xInput = w.document.querySelector('[data-scope="object"][data-key="x"]');
  assert(xInput, 'no se renderizó el campo x');
  xInput.value = '222';
  xInput.dispatchEvent(new w.Event('change', { bubbles: true }));
  await waitUntil(async () => {
    const scene = JSON.parse(await fs.readFile(path.join(realProject, 'scenes/arena.json'), 'utf8'));
    return scene.objects.find((object) => object.name === 'player')?.x === 222;
  }, 10000, 'autosave de x en disco');

  w.location.hash = `#/p/${projectId}/object/${encodeURIComponent('objects/player.json')}`;
  await waitUntil(() => w.document.querySelector('.inspector-object-name')?.textContent === 'player', 10000, 'game-object');
  assert(w.document.querySelectorAll('.component-card').length >= 6, 'el game-object perdió componentes');

  w.location.hash = `#/p/${projectId}/component/${encodeURIComponent('components/player.json')}`;
  await waitUntil(() => w.document.querySelector('[data-scope="component-doc"][data-key="src"]'), 10000, 'game-component');
  assert(w.document.querySelector('.inspector-object-name')?.textContent === 'pyrus-animated-sprite', 'el game-component no muestra su tipo');

  if (consoleErrors.length) {
    throw new Error(`errores de consola:\n${consoleErrors.join('\n')}`);
  }
  console.log('Editor smoke OK');
} finally {
  console.error = originalError;
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(temp, { recursive: true, force: true });
}
process.exit(0);
