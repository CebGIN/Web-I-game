import { test, assert, assertEq } from './test-runner.js';
import {
  dirname, basename, relativePath, toRelativeURL, rewriteDocumentURLs,
} from '../editor/js/model/paths.js';
import {
  detectKind, createScene, createObject, addObject, duplicateObjects, removeObjects,
  setObjectProp, addComponent, setComponentProp, removeComponent, buildPrefab, instanceOfPrefab,
  entitiesOf, serializeDoc,
} from '../editor/js/model/document.js';
import { History } from '../editor/js/model/history.js';
import {
  createManifest, validateManifest, normalizeManifest, starterScene, slugify,
} from '../editor/js/project/format.js';

test('rutas POSIX y URLs relativas', () => {
  assertEq(dirname('scenes/arena.json'), 'scenes');
  assertEq(basename('scenes/arena.json'), 'arena.json');
  assertEq(relativePath('scenes', 'objects/player.json'), '../objects/player.json');
  assertEq(relativePath('scenes', 'scenes/arena.json'), 'arena.json');
  assertEq(toRelativeURL('./player.json', 'scenes', 'scenes'), './player.json');
  assertEq(toRelativeURL('../assets/sprites/player.png', 'scenes', 'objects'), '../assets/sprites/player.png');
  assertEq(toRelativeURL('../../objects/x.json', 'scenes/sub', 'scenes'), '../objects/x.json');
});

test('rewriteDocumentURLs rebasa use y src', () => {
  const scene = {
    format: 'game-scene', version: 2,
    objects: [{
      name: 'hero', use: '../objects/hero.json', x: 10, y: 20,
      components: {
        sprite: { type: 'pyrus-animated-sprite', use: '../components/hero.json', src: '../assets/sprites/hero.png' },
        gone: null,
      },
    }],
  };
  const out = rewriteDocumentURLs(scene, 'scenes/arena.json', 'objects/hero.json', () => null);
  assertEq(out.objects[0].use, './hero.json');
  assertEq(out.objects[0].components.sprite.use, '../components/hero.json');
  assertEq(out.objects[0].components.sprite.src, '../assets/sprites/hero.png');
  assertEq(out.objects[0].components.gone, null);
  assertEq(scene.objects[0].use, '../objects/hero.json');
});

test('detectKind y creación de documentos', () => {
  assertEq(detectKind(createScene()), 'scene');
  assertEq(detectKind(createObject()), 'object');
  assertEq(detectKind({ format: 'game-component', version: 1 }), 'component');
  assertEq(detectKind({}), null);
});

test('alta, duplicado y borrado de objetos con nombres únicos', () => {
  let scene = createScene();
  let result = addObject(scene, { name: 'hero', x: 0, y: 0, components: {} });
  scene = result.doc;
  result = addObject(scene, { name: 'hero', components: {} });
  scene = result.doc;
  assertEq(entitiesOf(scene).length, 2);
  assertEq(scene.objects[1].name, 'hero-2');
  const dup = duplicateObjects(scene, [0]);
  assertEq(dup.doc.objects[2].name, 'hero-3');
  assertEq(dup.doc.objects[2].x, 16);
  const removed = removeObjects(dup.doc, [0, 1]);
  assertEq(removed.objects.length, 1);
  assertEq(removed.objects[0].name, 'hero-3');
});

test('props, componentes y overrides', () => {
  let scene = createScene();
  scene = addObject(scene, { name: 'hero', components: { body: { type: 'pyrus-character-body', width: 32 } } }).doc;
  scene = setObjectProp(scene, 0, 'x', 120);
  assertEq(scene.objects[0].x, 120);
  let added = addComponent(scene, 0, 'game-health', 'health');
  scene = added.doc;
  assertEq(added.name, 'health');
  scene = setComponentProp(scene, 0, 'health', 'game-health', 'max', 5);
  assertEq(scene.objects[0].components.health.max, 5);
  scene = removeComponent(scene, 0, 'body', { inherited: true });
  assertEq(scene.objects[0].components.body, null);
  assertEq(JSON.parse(serializeDoc(scene)).objects[0].x, 120);
});

test('buildPrefab e instanceOfPrefab preservan transform', () => {
  const node = {
    name: 'hero', x: 10, y: 20, rotation: 90, scale: 2, 'z-index': 4,
    components: { body: { type: 'pyrus-character-body', width: 32 } },
  };
  const prefab = buildPrefab(node);
  assertEq(prefab.format, 'game-object');
  assert(!('x' in prefab), 'el prefab no guarda x');
  assertEq(prefab.rotation, 90);
  assertEq(prefab.components.body.width, 32);
  const instance = instanceOfPrefab(node, '../objects/hero.json');
  assertEq(instance.name, 'hero');
  assertEq(instance.x, 10);
  assertEq(instance.rotation, 90);
  assertEq(instance.use, '../objects/hero.json');
  assert(!('components' in instance), 'la instancia no duplica componentes');
});

test('History deshace y rehace snapshots', () => {
  const history = new History({ n: 1 });
  history.push({ n: 2 });
  history.push({ n: 3 });
  assertEq(history.current.n, 3);
  assertEq(history.undo().n, 2);
  assertEq(history.undo().n, 1);
  assertEq(history.canUndo, false);
  assertEq(history.redo().n, 2);
  assertEq(history.current.n, 2);
});

test('manifiesto de proyecto y escena inicial', () => {
  const manifest = createManifest({ name: 'Mi Juego', width: 800, height: 600 });
  assertEq(validateManifest(manifest).ok, true);
  assertEq(manifest.world.width, 800);
  assertEq(slugify('Arena del Guardián'), 'arena-del-guardian');
  const normalized = normalizeManifest({ name: 'X', world: { width: 320 } });
  assertEq(normalized.world.width, 320);
  assertEq(normalized.world.height, 720);
  const scene = starterScene(manifest);
  assertEq(scene.format, 'game-scene');
  assertEq(scene.objects.length, 0);
});
