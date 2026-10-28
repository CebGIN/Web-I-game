// Regenera docs/components.md desde los `static schema`.
// Uso:  npm install --no-save jsdom && node tools/gen-docs.mjs
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
for (const k of ['window','document','HTMLElement','customElements','CustomEvent','Event','Node','DocumentFragment','MutationObserver','requestAnimationFrame','cancelAnimationFrame','location','navigator','HTMLCanvasElement','URLSearchParams']) Object.defineProperty(globalThis,k,{value:w[k]??globalThis[k],configurable:true,writable:true});
w.HTMLCanvasElement.prototype.getContext = () => null;
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await import(pathToFileURL(ROOT + '/src/js/index.js'));
for (const f of ['player','boss','gameplay','ui']) await import(pathToFileURL(ROOT + `/demo/js/${f}.js`));
const tags = ['pyrus-world','pyrus-object','pyrus-animated-sprite','pyrus-static-sprite','pyrus-static-body','pyrus-character-body','pyrus-rigid-body','pyrus-trigger','game-attack','game-pickup','game-health','game-animation-state','game-player-controller','game-boss-ai','game-projectile','game-wall-visual'];
let md = '# Componentes\n\n> Generado desde `static schema` de cada componente (`node` + jsdom, ver `tools/`). No editar a mano: si cambia un schema, regenerar.\n\nPyrus Engine aporta los mecanismos (`src/js/`). Las reglas de la demo viven en `demo/js/` (player, boss, gameplay, ui) y se registran al importar esos módulos.\n';
for (const t of tags) {
  const s = customElements.get(t).schema;
  md += `\n## \`<${t}>\`\n\n${s.description ?? ''}\n\nCategoría: \`${s.category}\`\n\n| Atributo | Tipo | Defecto | Notas |\n|---|---|---|---|\n`;
  for (const [n, d] of Object.entries(s.attributes)) {
    const notes = [d.min !== undefined && `mín ${d.min}`, d.max !== undefined && `máx ${d.max}`, d.values && `valores: ${d.values.join(' \\| ')}`, d.url && 'URL', d.description].filter(Boolean).join('; ');
    md += `| \`${n}\` | ${d.type} | ${d.default === undefined ? '—' : '`' + JSON.stringify(d.default) + '`'} | ${notes} |\n`;
  }
  if (s.data && Object.keys(s.data).length) {
    md += '\nDatos (no son atributos HTML):\n\n| Campo | Tipo | Notas |\n|---|---|---|\n';
    for (const [n, d] of Object.entries(s.data)) md += `| \`${n}\` | ${d.type} | ${d.description ?? ''} |\n`;
  }
}
fs.writeFileSync(ROOT + '/docs/components.md', md);
console.log('docs ok', md.length);
process.exit(0);
