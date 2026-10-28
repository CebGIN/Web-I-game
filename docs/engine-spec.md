# Pyrus Engine — especificación

> Contrato técnico del motor, los componentes, los documentos y la demo.
> Complementa [`design-memory.md`](./design-memory.md) (por qué) y
> [`scene-format.md`](./scene-format.md) (formato JSON).

| Campo | Valor |
|---|---|
| Versión del formato | `game-scene`: 2 · `game-object`/`game-component`: 1 |
| Runtime | Navegador, ES2022, sin build |
| Dependencias | Ninguna en runtime; jsdom solo para tests |
| Alcance | Motor + componentes genéricos + demo |

## 1. Estructura

```text
src/js/engine/       núcleo y loader (incluye math y scheduler)
src/js/components/   mecanismos: bodies.js y sprites.js
src/js/systems/      sistemas globales (física/colisión, cámara, render, debug)
demo/                juego, reglas y datos
tests/               suite
tools/               tests Node y docs
docs/                documentación
```

Los componentes y mecanismos del engine usan el prefijo `pyrus-`; los componentes de la
demo conservan el prefijo `game-`. `src/js/index.js` registra `pyrus-object`, `pyrus-world` y
los mecanismos del engine (cuerpos y sprites). Las reglas de la demo (`game-health`, `game-attack`, `game-pickup`,
`game-animation-state`, combate y knockback) viven en `demo/js/` y se registran al
importar sus módulos.

## 2. `<pyrus-world>`

Contenedor del loop, los sistemas, el input y el estado de carga.

```js
world.loadScene(url)                 // fetch + replace
world.loadDocumentData(json, base)   // replace/append
world.instantiate(url, overrides)    // append + overrides al primer objeto
world.whenSettled()                  // espera a los objetos iniciales
world.startWhenSettled()             // whenSettled + start
world.start() / stop() / pause() / resume()
world.step(dt)                       // paso fijo manual
world.toJSON()                       // game-scene v2
world.clear()
```

Propiedades: `entities` (todas), `activeEntities` (solo `ready`), `query`, `resolve`,
`input`, `events`, `camera`, `worldWidth`, `worldHeight`, `gravity`, `fixedHz`,
`viewWidth`, `viewHeight`, `state`, `ready`, `paused`, `debug`.

Atributos: `world-width`, `world-height`, `gravity`, `fixed-hz`, `view-width`,
`view-height`, `paused`, `debug`.

## 3. `<pyrus-object>`

Entidad plana con transform. Sus hijos directos son componentes.

Atributos: `id`, `x`, `y`, `rotation`, `scale`, `z-index`, `hidden`, `use`.

Propiedades/métodos: `x`, `y`, `rotation`, `scale`, `zIndex`, `body`, `sprite`,
`health`, `components`, `getComponent(name)`, `hasComponent`, `addComponent`,
`removeComponent`, `whenSettled()`, `ready`, `state`, `error`.

- `use` resuelve un `pyrus-object` y aplica sus props/componentes antes de liberar a los
  componentes locales.
- Un `pyrus-object` anidado es rechazado por el validador y advertido en runtime.
- Si un componente falla, el objeto se elimina y emite `object-error`.

## 4. Base de componentes (`GameComponent`)

Clase base de todos los componentes.

```js
static schema = {
  tag: 'game-health',
  category: 'combat',
  attributes: {
    max: { type: 'number', default: 1, min: 1 },
  },
  data: {
    animations: { type: 'object' },
  },
};
```

- Los atributos se cachean en `this._a` (camelCase).
- `static schema.data` declara campos que no son atributos HTML.
- `connectedCallback` inicia `_init()` una sola vez.
- `use` se resuelve antes de `onInit`.
- Hooks: `onAttach`, `onDetach`, `onInit`, `fixedUpdate`, `update`, `lateUpdate`,
  `dispose`.
- `whenSettled()` resuelve `{ ok, error? }`; `ready` indica si terminó bien.

### Orden de inicialización

```text
conexión → onAttach → gate del objeto → onInit → component-ready
```

El gate del objeto permite aplicar el `use` del objeto antes de que sus componentes
empiecen a inicializarse.

## 5. Sistemas

```js
class MiSistema extends System {
  static name = 'mi-sistema';
  stage = 'fixedUpdate'; // input | fixedUpdate | update | lateUpdate | render
  order = 0;
  fixedUpdate(world, dt) {}
}
world.use(new MiSistema());
```

Sistemas del engine:

| Sistema | Stage | Rol |
|---|---|---|
| `InputSystem` | input | adjunta el teclado |
| `PhysicsSystem` | fixedUpdate | integra velocidad y gravedad |
| `CollisionSystem` | fixedUpdate | resuelve AABB y triggers |
| `CameraSystem` | lateUpdate | sigue un target |
| `RenderSystem` | render | culling, y-sort, pausa de sprites |
| `DebugSystem` | render | overlay F1/F2/F3 |

Los sistemas de simulación deben iterar `world.activeEntities`.

La demo agrega sus propios sistemas en `demo/js/gameplay.js`: `KnockbackSystem`
(fixedUpdate, order 25) y `CombatSystem` (fixedUpdate, order 30).

## 6. Documentos

Ver [`scene-format.md`](./scene-format.md). Resumen:

- `game-scene`: `world?` + `objects[]`.
- `game-object`: objeto reutilizable; cargable como escena mínima.
- `game-component`: fragmento de componente; no cargable solo.
- `use` en objetos y componentes; merge superficial; `null` elimina.
- Sin `resources`, `resource` ni `sprite-resource`.
- `version` 2 para escenas y 1 para fragmentos. No hay migración automática desde el
  formato viejo: los archivos se reescribieron.

## 7. Loader y validación

`loadDocumentData(json, baseURL, options)`:

1. Detecta el formato.
2. Valida envelope, mundo, objetos y componentes con rutas.
3. Hidrata objetos y componentes locales en un `DocumentFragment`.
4. En `replace`, resetea readiness, limpia el mundo y aplica `world`.
5. Agrega el fragmento; cada objeto inicia su carga.
6. Emite `scene-loaded`.

`loadScene(url)` hace fetch y llama al loader en modo `replace`.

Errores de validación: `SceneValidationError` con `path` y `detail`. El mundo anterior
queda intacto si falla la validación o la hidratación antes del swap.

## 8. Readiness y errores

- `pyrus-world[data-state="loading"]` está oculto.
- `whenSettled()` espera a los objetos iniciales (no a los dinámicos).
- Estado final: `ready` (todo bien) o `partial` (algún objeto eliminado).
- Un objeto con error se elimina y se loguea:
  `[scene] object "coin-3" failed: <pyrus-animated-sprite> (use="..."): ...`
- Los sistemas saltean entidades no listas.
- Las entidades dinámicas se integran cuando terminan.

## 9. Sprites

`<pyrus-animated-sprite>` y `<pyrus-static-sprite>` comparten `SpriteSheetElement`.

Atributos comunes: `src`, `cell-width`, `cell-height`, `scale`, `flip`, `pixelated`,
`offset-x`, `offset-y`.

`pyrus-animated-sprite` agrega `animation`, `autoplay`, `paused` y el dato `animations`.
`pyrus-static-sprite` agrega `row` y `column`.

`src` se resuelve relativo al archivo que lo declara. Un fragmento `use` puede aportar
`src`, celdas y `animations`; los atributos locales tienen prioridad.

## 10. Demo

- `demo/index.html`: escenario y HUD.
- `demo/js/main.js`: importa el engine y las reglas del juego, registra sistemas,
  carga `scenes/arena.json`, espera `whenSettled()` y arranca.
- `demo/js/player.js`: controlador del jugador y selección de animación.
- `demo/js/boss.js`: IA del jefe y proyectiles.
- `demo/js/gameplay.js`: vida, ataques, recogida, combate y knockback.
- `demo/js/ui.js`: HUD y relleno visual de paredes.
- `demo/objects/`: player, boss, coin, projectile, walls, pillar.
- `demo/components/`: fragmentos de sprite.

## 11. Tests

```bash
npm install --no-save jsdom
node tools/node-tests.mjs
# o http://localhost:8000/tests/
```

Cubren formatos, loader, fragments, readiness, sprites y la arena. La suite vieja fue
eliminada porque asumía `root`, `resource` y carga síncrona.

## 12. Criterios de aceptación

- [x] La demo carga la arena y arranca oculta hasta estar lista.
- [x] Movimiento, ataque, daño, proyectiles, pausa, victoria, derrota y reinicio.
- [x] Escena y objeto mínimo cargables; componente solo por `use`/HTML.
- [x] `use` en objetos y componentes, con merge y guard de ciclos.
- [x] Objetos con error eliminados y reportados; escena parcial.
- [x] Tests en Node y navegador.
- [x] Sin dependencias de runtime ni build.
- [ ] Editor nuevo (fuera de esta iteración).
