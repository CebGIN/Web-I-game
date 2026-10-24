import { test, assert, assertEq } from './test-runner.js';
import {
  documentKind, documentEntities, defaultBaseFolder, nodeResource, setNodeResource, spriteSource,
} from '../editor/document-model.js';
import { buildResource } from '../editor/sprite-resource.js';

test('documentKind distingue escena, prefab y raíz inválida', () => {
  assertEq(documentKind({ root: { type: 'game-world' } }), 'scene');
  assertEq(documentKind({ root: { type: 'game-object' } }), 'prefab');
  assertEq(documentKind({ root: { type: 'scene-instance' } }), 'prefab');
  assertEq(documentKind({ root: { type: 'game-health' } }), 'invalid');
  assertEq(documentKind(null), 'invalid');
});

test('documentEntities devuelve hijos para escena y la raíz para prefab', () => {
  const scene = { root: { type: 'game-world', children: [{ type: 'game-object' }, { type: 'game-object' }] } };
  const prefab = { root: { type: 'game-object' } };
  assertEq(documentEntities(scene).length, 2);
  assertEq(documentEntities(prefab).length, 1);
  assertEq(documentEntities(prefab)[0], prefab.root);
});

test('defaultBaseFolder resuelve la carpeta convencional', () => {
  assertEq(defaultBaseFolder('scene'), 'scenes');
  assertEq(defaultBaseFolder('prefab'), 'prefabs');
});

test('el recurso se lee y escribe en el nodo, migrando attrs antiguos', () => {
  const node = { attrs: { resource: 'viejo', scale: 2 } };
  assertEq(nodeResource(node), 'viejo');
  setNodeResource(node, 'nuevo');
  assertEq(node.resource, 'nuevo');
  assert(!('resource' in node.attrs), 'no duplica en attrs');
  assertEq(node.attrs.scale, 2);
  setNodeResource(node, '');
  assert(!('resource' in node));
  assert(!('resource' in node.attrs));
});

test('el editor de sprites exporta una ruta relativa al recurso', () => {
  const built = buildResource({
    id: 'editado', src: spriteSource('player.png'), cellWidth: 32, cellHeight: 32,
    animations: [{ name: 'idle', row: 0, from: 0, to: 3, fps: 6, loop: true }],
  });
  const resolved = new URL(built.src, 'http://localhost/src/resources/sprites/editado.json').pathname;
  assertEq(resolved, '/src/assets/sprites/player.png');
});
