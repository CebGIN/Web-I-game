// Tests del servidor local del editor.
// Uso: node tools/server-test.mjs

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, assert, assertEq, run } from '../tests/test-runner.js';
import { createEditorServer, projectIdFor } from './server/server.mjs';
import { createProject } from './new-project.mjs';
import { normalizeManifest } from '../editor/js/project/format.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'pyrus-server-'));
const projectDir = path.join(temp, 'juego');
const outside = path.join(temp, 'secreto.txt');
await fs.writeFile(outside, 'no debería leerse');
await createProject({ dir: projectDir, name: 'Proyecto Test', width: 640, height: 360, engineRoot: ROOT });
const realProject = await fs.realpath(projectDir);
const manifest = normalizeManifest(JSON.parse(await fs.readFile(path.join(realProject, 'project.json'), 'utf8')), 'Proyecto Test');
const projectId = projectIdFor(realProject);
const server = createEditorServer({
  projectRoot: realProject,
  packageRoot: ROOT,
  manifest,
  projectId,
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}`;

async function api(pathname, { method = 'GET', body, headers = {} } = {}) {
  return fetch(`${BASE}${pathname}`, {
    method,
    cache: 'no-store',
    headers: {
      ...(method !== 'GET' && method !== 'HEAD' ? { 'X-Pyrus-Editor': '1' } : {}),
      ...headers,
    },
    body,
  });
}

test('health y sesión devuelven el proyecto activo', async () => {
  const health = await api('/api/health');
  assertEq(health.status, 200);
  const healthBody = await health.json();
  assertEq(healthBody.project.id, projectId);
  assertEq(healthBody.project.name, 'Proyecto Test');

  const session = await api('/api/session');
  assertEq(session.status, 200);
  const body = await session.json();
  assertEq(body.project.id, projectId);
  assertEq(body.project.path, realProject);
  assertEq(body.project.manifest.name, 'Proyecto Test');
});

test('sirve el editor, el proyecto y oculta infraestructura', async () => {
  const editor = await fetch(`${BASE}/editor/`);
  assertEq(editor.status, 200);
  assert((await editor.text()).includes('Pyrus Editor'), 'no se sirvió editor/index.html');

  const project = await fetch(`${BASE}/p/${projectId}/project.json`);
  assertEq(project.status, 200);
  assertEq((await project.json()).name, 'Proyecto Test');

  const tree = await api('/api/project/tree');
  const files = (await tree.json()).files.map((file) => file.path);
  assert(files.includes('project.json'), 'falta project.json en el árbol');
  assert(files.includes('scenes/escena.json'), 'falta la escena inicial');
  assert(!files.some((file) => file === 'package.json' || file.startsWith('node_modules/')), 'el árbol muestra infraestructura');
});

test('lee, escribe, renombra y borra archivos', async () => {
  const target = 'objects/test.json';
  const content = '{"format":"game-object","version":1,"name":"test"}\n';
  const write = await api(`/api/project/file?path=${encodeURIComponent(target)}`, {
    method: 'PUT',
    body: content,
    headers: { 'Content-Type': 'application/json' },
  });
  assertEq(write.status, 200);

  const read = await api(`/api/project/file?path=${encodeURIComponent(target)}`);
  assertEq(read.status, 200);
  assertEq(await read.text(), content);

  const head = await api(`/api/project/file?path=${encodeURIComponent(target)}`, { method: 'HEAD' });
  assertEq(head.status, 200);

  const renamed = await api('/api/project/rename', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: target, to: 'objects/renamed.json' }),
  });
  assertEq(renamed.status, 200);
  assertEq((await api(`/api/project/file?path=${encodeURIComponent('objects/renamed.json')}`)).status, 200);

  const deleted = await api(`/api/project/file?path=${encodeURIComponent('objects/renamed.json')}`, { method: 'DELETE' });
  assertEq(deleted.status, 200);
  assertEq((await api(`/api/project/file?path=${encodeURIComponent('objects/renamed.json')}`)).status, 404);
});

test('rechaza traversal, infraestructura y symlinks', async () => {
  const traversal = await api(`/api/project/file?path=${encodeURIComponent('../secreto.txt')}`);
  assertEq(traversal.status, 403);

  const absolute = await api(`/api/project/file?path=${encodeURIComponent('/etc/passwd')}`);
  assertEq(absolute.status, 400);

  const infra = await api(`/api/project/file?path=${encodeURIComponent('package.json')}`, {
    method: 'PUT',
    body: '{}',
  });
  assertEq(infra.status, 403);

  await fs.symlink(outside, path.join(realProject, 'link.txt')).catch(() => {});
  const link = await api(`/api/project/file?path=${encodeURIComponent('link.txt')}`);
  assert([403, 404].includes(link.status), `el symlink devolvió ${link.status}`);
});

test('crea un proyecto con manifiesto, package.json y gitignore', async () => {
  const created = await createProject({
    dir: path.join(temp, 'nuevo'),
    name: 'Nuevo Juego',
    width: 800,
    height: 600,
    engineRoot: ROOT,
  });
  assertEq(created.manifest.name, 'Nuevo Juego');
  assertEq(created.manifest.world.width, 800);
  const pkg = JSON.parse(await fs.readFile(path.join(created.dir, 'package.json'), 'utf8'));
  assertEq(pkg.scripts.dev, 'pyrus-editor');
  assert(pkg.devDependencies['pyrus-engine'].startsWith('file:'), 'falta la dependencia local del motor');
  const ignore = await fs.readFile(path.join(created.dir, '.gitignore'), 'utf8');
  assert(ignore.includes('node_modules/'), 'falta node_modules en .gitignore');
});

const { failed } = await run();
await new Promise((resolve) => server.close(resolve));
await fs.rm(temp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
