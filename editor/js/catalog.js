// Catálogo de componentes registrados por el engine y la demo.
// El editor importa este módulo una sola vez para que los tags existan.

import '../../src/js/index.js';
import '../../demo/js/components.js';
import { listComponents } from '../../src/js/index.js';

const HIDDEN = new Set(['pyrus-world', 'pyrus-object']);

export function componentCatalog() {
  return listComponents().filter((entry) => !HIDDEN.has(entry.tag));
}

export function catalogByCategory() {
  const groups = new Map();
  for (const entry of componentCatalog()) {
    const list = groups.get(entry.category) ?? [];
    list.push(entry);
    groups.set(entry.category, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([category, items]) => ({ category, items }));
}

export function schemaFor(tag) {
  return customElements.get(tag)?.schema ?? null;
}

export function componentLabel(tag) {
  return tag?.replace(/^pyrus-/, '').replace(/^game-/, '');
}

const DEFAULT_NAMES = {
  'pyrus-static-body': 'body',
  'pyrus-character-body': 'body',
  'pyrus-rigid-body': 'body',
  'pyrus-trigger': 'trigger',
  'pyrus-animated-sprite': 'sprite',
  'pyrus-static-sprite': 'sprite',
  'game-health': 'health',
  'game-attack': 'attack',
  'game-pickup': 'pickup',
  'game-animation-state': 'state',
  'game-player-controller': 'controller',
  'game-boss-ai': 'ai',
  'game-projectile': 'projectile',
  'game-wall-visual': 'visual',
};

/** Nombre corto por defecto para una instancia de componente. */
export function defaultComponentName(tag) {
  return DEFAULT_NAMES[tag] ?? componentLabel(tag) ?? 'componente';
}
