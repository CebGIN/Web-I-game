// Corre tests/ en Node con jsdom (opcional, para CI sin navegador).
// Uso:  npm install --no-save jsdom && node tools/node-tests.mjs
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/tests/index.html', pretendToBeVisual: true });
const w = dom.window;
for (const k of ['window','document','HTMLElement','customElements','CustomEvent','Event','Node','DocumentFragment','MutationObserver','requestAnimationFrame','cancelAnimationFrame','location','navigator','HTMLCanvasElement','URLSearchParams']) {
  Object.defineProperty(globalThis, k, { value: w[k] ?? globalThis[k], configurable: true, writable: true });
}
Object.defineProperty(globalThis, 'window', { value: w, configurable: true });
w.HTMLCanvasElement.prototype.getContext = () => null;
globalThis.Image = class { set src(v) { this._s = v; queueMicrotask(() => this.onload?.()); } get src() { return this._s; } };
globalThis.fetch = async (url) => {
  const u = new URL(url);
  const file = u.protocol === 'file:' ? fileURLToPath(u) : path.join(ROOT, u.pathname);
  if (!fs.existsSync(file)) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
};
const { run } = await import(pathToFileURL(ROOT + '/tests/test-runner.js'));
for (const f of ['world','physics','combat','json','document','editor-model','sprite','game']) await import(pathToFileURL(`${ROOT}/tests/${f}.test.js`));
const { failed } = await run();
process.exit(failed ? 1 : 0);
