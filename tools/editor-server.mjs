#!/usr/bin/env node
// Arranca el editor Pyrus para el proyecto del directorio actual.
// Uso: pyrus-editor [--port 8000] [--host 127.0.0.1] [--open]

import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createEditorServer, projectIdFor } from './server/server.mjs';
import { normalizeManifest, validateManifest } from '../editor/js/project/format.js';

const VERSION = '0.1.0';
const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function help() {
  console.log(`Pyrus Editor ${VERSION}

Uso:
  pyrus-editor [opciones]

Se ejecuta dentro de la carpeta de un proyecto Pyrus (debe tener project.json).

Opciones:
  --port, -p <n>   Puerto HTTP (por defecto 8000)
  --host <host>    Interfaz (por defecto 127.0.0.1)
  --open           Abrir el navegador al arrancar
  --help, -h       Mostrar esta ayuda

Crear un proyecto:
  pyrus-new <carpeta> [--name "Mi juego"]
`);
}

function parseArgs(argv) {
  const options = { port: 8000, host: '127.0.0.1', open: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') { help(); process.exit(0); }
    if (arg === '--open') { options.open = true; continue; }
    if (arg === '--port' || arg === '-p') {
      const value = argv[++i];
      if (!value || !/^\d+$/.test(value)) throw new Error('El puerto debe ser un número.');
      options.port = Number(value);
      continue;
    }
    if (arg === '--host') {
      const value = argv[++i];
      if (!value) throw new Error('Falta el valor de --host.');
      options.host = value;
      continue;
    }
    if (arg.startsWith('-')) throw new Error(`Opción desconocida: ${arg}`);
    throw new Error(`Este comando usa el directorio actual como proyecto. Argumento inesperado: ${arg}`);
  }
  return options;
}

async function readProject(root) {
  const manifestPath = path.join(root, 'project.json');
  let raw;
  try { raw = JSON.parse(await fsp.readFile(manifestPath, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') {
      console.error(`No se encontró project.json en ${root}\n`);
      console.error('Este comando debe ejecutarse dentro de un proyecto Pyrus.');
      console.error('Para crear uno:  pyrus-new <carpeta>');
      console.error('Para abrir otro: cd <carpeta> && pyrus-editor');
      process.exit(1);
    }
    console.error(`No se pudo leer ${manifestPath}: ${error.message}`);
    process.exit(1);
  }
  const validation = validateManifest(raw);
  if (!validation.ok) {
    console.error(`project.json inválido en ${root}:`);
    for (const error of validation.errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  return normalizeManifest(raw, path.basename(root));
}

function openBrowser(url) {
  const command = process.platform === 'darwin' ? 'open'
    : process.platform === 'win32' ? 'cmd'
      : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch { /* el usuario abre la URL a mano */ }
}

async function main() {
  let options;
  try { options = parseArgs(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exit(1); }

  const cwd = await fsp.realpath(process.cwd());
  const manifest = await readProject(cwd);
  const projectId = projectIdFor(cwd);
  const allowRemote = !['127.0.0.1', 'localhost', '::1'].includes(options.host);
  const server = createEditorServer({
    projectRoot: cwd,
    packageRoot,
    manifest,
    projectId,
    allowRemote,
    version: VERSION,
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`El puerto ${options.port} ya está ocupado. Probá con --port ${options.port + 1}.`);
    } else {
      console.error(`No se pudo iniciar el servidor: ${error.message}`);
    }
    process.exit(1);
  });

  server.listen(options.port, options.host, () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : options.port;
    const host = options.host === '0.0.0.0'
      ? 'localhost'
      : options.host.includes(':') ? `[${options.host}]` : options.host;
    const url = `http://${host}:${port}/editor/`;
    console.log(`Pyrus Editor ${VERSION}`);
    console.log(`Proyecto: ${cwd}`);
    console.log(`Editor:   ${url}`);
    console.log('Ctrl+C para detener.');
    if (options.open) openBrowser(url);
  });

  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error) => {
  console.error(`No se pudo iniciar el editor: ${error.message}`);
  process.exit(1);
});
