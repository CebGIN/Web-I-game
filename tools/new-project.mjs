#!/usr/bin/env node
// Crea un proyecto Pyrus autocontenido y versionable.
// Uso: pyrus-new <carpeta> [--name "Mi juego"] [--width 1280] [--height 720]

import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createManifest, slugify, starterScene } from '../editor/js/project/format.js';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function help() {
  console.log(`Pyrus New

Uso:
  pyrus-new <carpeta> [opciones]

Opciones:
  --name <nombre>    Nombre visible (por defecto, el nombre de la carpeta)
  --width <n>        Ancho del mundo (por defecto 1280)
  --height <n>       Alto del mundo (por defecto 720)
  --help, -h         Mostrar esta ayuda

Crea project.json, package.json, .gitignore, scenes/ y la escena inicial.
No ejecuta npm install.
`);
}

function parseArgs(argv) {
  const options = { dir: null, name: null, width: 1280, height: 720 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') { help(); process.exit(0); }
    if (arg === '--name') { options.name = argv[++i]; if (!options.name) throw new Error('Falta el valor de --name.'); continue; }
    if (arg === '--width') { options.width = Number(argv[++i]); continue; }
    if (arg === '--height') { options.height = Number(argv[++i]); continue; }
    if (arg.startsWith('-')) throw new Error(`Opción desconocida: ${arg}`);
    if (options.dir) throw new Error(`Solo se puede indicar una carpeta. Sobra: ${arg}`);
    options.dir = arg;
  }
  if (!options.dir) throw new Error('Falta la carpeta del proyecto.');
  for (const key of ['width', 'height']) {
    if (!Number.isFinite(options[key]) || options[key] <= 0) throw new Error(`--${key} debe ser un número positivo.`);
  }
  return options;
}

function packageNameFor(name) {
  return slugify(name).replace(/^-+|-+$/g, '') || 'juego';
}

async function assertEmptyOrMissing(dir) {
  try {
    const entries = (await fsp.readdir(dir)).filter((entry) => entry !== '.git' && entry !== '.gitignore');
    if (entries.length) throw new Error(`La carpeta ${dir} no está vacía. Elegí una carpeta nueva o vacía.`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function ensureGitignore(target) {
  const file = path.join(target, '.gitignore');
  let current = '';
  try { current = await fsp.readFile(file, 'utf8'); } catch { /* nuevo */ }
  const lines = new Set(current.split(/\r?\n/).filter(Boolean));
  for (const line of ['node_modules/', '.DS_Store']) {
    if (!lines.has(line)) current += `${current && !current.endsWith('\n') ? '\n' : ''}${line}\n`;
  }
  await fsp.writeFile(file, current);
}

export async function createProject({
  dir,
  name = path.basename(path.resolve(dir)),
  width = 1280,
  height = 720,
  engineRoot = packageRoot,
} = {}) {
  if (!dir) throw new Error('Falta la carpeta del proyecto.');
  const target = path.resolve(dir);
  await assertEmptyOrMissing(target);
  await fsp.mkdir(target, { recursive: true });
  for (const sub of ['scenes', 'objects', 'components', 'assets', 'assets/sprites']) {
    await fsp.mkdir(path.join(target, sub), { recursive: true });
  }

  const manifest = createManifest({ name, width, height });
  const scene = starterScene(manifest);
  await fsp.writeFile(path.join(target, 'project.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await fsp.writeFile(path.join(target, manifest.startScene), `${JSON.stringify(scene, null, 2)}\n`);

  const relativeEngine = path.relative(target, engineRoot).split(path.sep).join('/') || '.';
  const projectPackage = {
    name: packageNameFor(name),
    private: true,
    scripts: { dev: 'pyrus-editor' },
    devDependencies: { 'pyrus-engine': `file:${relativeEngine}` },
  };
  await fsp.writeFile(path.join(target, 'package.json'), `${JSON.stringify(projectPackage, null, 2)}\n`);
  await ensureGitignore(target);

  return { dir: target, manifest, package: projectPackage };
}

async function main() {
  let options;
  try { options = parseArgs(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exit(1); }

  try {
    const result = await createProject({
      dir: options.dir,
      name: options.name || path.basename(path.resolve(options.dir)),
      width: options.width,
      height: options.height,
    });
    const rel = path.relative(process.cwd(), result.dir) || '.';
    console.log(`Proyecto "${result.manifest.name}" creado en ${result.dir}`);
    console.log('');
    console.log('Siguiente paso:');
    console.log(`  cd ${rel}`);
    console.log('  npm install');
    console.log('  npm run dev');
  } catch (error) {
    console.error(`No se pudo crear el proyecto: ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1]) {
  const modulePath = fileURLToPath(import.meta.url);
  let invoked = path.resolve(process.argv[1]) === modulePath;
  if (!invoked) {
    try { invoked = fs.realpathSync(process.argv[1]) === fs.realpathSync(modulePath); }
    catch { /* no es un archivo accesible */ }
  }
  if (invoked) main();
}
