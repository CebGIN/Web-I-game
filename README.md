# Arena del Guardián — demo de Pyrus Engine

**Pyrus Engine** es un motor 2D top-down con Web Components y Canvas 2D, más una demo de jefe con tres fases.
Los componentes propios del motor usan el prefijo `pyrus-`; los de la demo conservan el prefijo `game-`.
JavaScript ES2022, **sin build y sin dependencias de runtime**.

> **In English:** Arena del Guardián is a demo of **Pyrus Engine**, a small 2D top-down engine built with vanilla Web Components and Canvas 2D — no build step and no runtime dependencies. It includes a three-phase boss fight, a platformer demo, a visual level editor, a local project server and a Node test suite. Team of 3: José Bello, Cebrián Iriarte and Vaneppv. My contribution: engine core, sprite animation, platformer/boss demos and the visual level editor.


## Juego y editor

```bash
# Juego
python3 -m http.server 8000
# http://localhost:8000/
# http://localhost:8000/demo/html-scene.html
# http://localhost:8000/tests/

# Editor (proyecto demo; sirve también el juego)
cd demo
npm install
npm run dev -- --port 8001
# http://localhost:8001/editor/
```

El editor también puede abrir cualquier proyecto versionado:

```bash
npm run new -- ../mi-juego
cd ../mi-juego
npm install
npm run dev
```

Cada proyecto es una carpeta con `project.json`; no hay OPFS, import/export ni pantalla
de proyectos. Ver [`docs/editor.md`](./docs/editor.md) y
[`docs/editor-server.md`](./docs/editor-server.md).

Controles del juego: WASD o flechas para moverte, Espacio o J para atacar, Esc o P para pausar.


## Estructura

```text
src/js/engine/       núcleo: world, object, component, loader, validación, fragmentos, math
src/js/components/   mecanismos: cuerpos y sprites
src/js/systems/      input, física/colisión, cámara, render, debug
demo/js/             reglas de la demo: player, boss, gameplay, ui y main
demo/                juego: HTML/JSON, escena, objetos, componentes, arte
platformer/          demo de plataformas con el sprite del gato (usa `mask-collision`)
tests/               suite del engine y de la integración con la demo
docs/                formato, memoria de diseño, especificación y guías del editor
tools/               servidor del editor, tests en Node y generación de docs
editor/              SPA del editor
```

El motor expone **mecanismos** (cuerpos, triggers, sprites, input, colisión, cámara);
la demo compone las **reglas** (vida, ataques, recogida, combate, knockback y animación
del jugador). Por eso los prefabs de la demo se cargan importando `demo/js/main.js` o
sus módulos: `src/js/index.js` por sí solo no registra `game-health`, `game-attack`,
`game-pickup`, etc.

`pyrus-world` es el contenedor de runtime. `demo/index.html` carga una escena JSON y
`demo/html-scene.html` declara la misma lista de objetos directamente en HTML.

## Colisión por máscara (`mask-collision`)

El componente `<mask-collision>` (en `src/js/components/bodies.js`) es un sólido
estático que colisiona **solo por máscara**: choca con cualquier cuerpo cuya `layer`
figure en su `mask`, sin mirar la `layer` propia ni la `mask` ajena. `mask="*"`
colisiona con todo. Convive con los cuerpos estándar (`pyrus-static-body`,
`pyrus-character-body`, `pyrus-trigger`), que usan el filtro `layer`/`mask` simétrico.

```json
{ "type": "mask-collision", "width": 180, "height": 24, "layer": "world", "mask": "player" }
```

La demo de plataformas (`platformer/`) usa `mask-collision` para el suelo, las paredes
y las plataformas.

## Modelo de documentos

Hay tres formatos JSON y todos son parte del mismo modelo:

| Formato | Rol | ¿Cargable? |
|---|---|---|
| `game-scene` | `world?` + `objects[]` | Sí. |
| `game-object` | Objeto reutilizable (escena mínima de un objeto). | Sí. |
| `game-component` | Definición de componente (`src`, `animations`, props). | No; solo vía `use` o HTML standalone. |

No hay “prefab” como tipo distinto: un prefab es un `game-object` cargado como escena de
un objeto. Tampoco hay `sprite-resource`, `resources` ni `resource`: el `use` de un
componente trae su `src`, celdas y animaciones.

```json
{
  "format": "game-scene",
  "version": 2,
  "id": "arena",
  "world": { "width": 1280, "height": 720, "gravity": 0 },
  "objects": [
    { "name": "player", "use": "../objects/player.json", "x": 160, "y": 346 },
    { "name": "boss", "use": "../objects/boss.json", "x": 960, "y": 330 }
  ]
}
```

```json
{
  "format": "game-component",
  "version": 1,
  "type": "pyrus-animated-sprite",
  "src": "../assets/sprites/boss.png",
  "cell-width": 48,
  "cell-height": 48,
  "animations": {
    "idle": { "row": 0, "from": 0, "to": 3, "fps": 5 }
  }
}
```

`use` aplica a objetos y componentes. El merge es superficial: los datos locales pisan
los del fragmento, los componentes se combinan por nombre, `null` elimina un componente
heredado y cambiar el `type` de un componente es error.

La misma escena en HTML no necesita template:

```html
<pyrus-world world-width="1280" world-height="720">
  <pyrus-object id="player" x="160" y="346" use="./objects/player.json"></pyrus-object>
  <pyrus-object id="boss" x="960" y="330" use="./objects/boss.json">
    <game-health name="health" max="20"></game-health>
  </pyrus-object>
</pyrus-world>
```

## Carga asíncrona

Cada componente resuelve su `use` y sus recursos en `onInit`; cada objeto espera a sus
componentes; el mundo espera a todos los objetos iniciales.

```js
await world.loadScene('./scenes/arena.json');
const result = await world.whenSettled();
world.start();
```

- Mientras carga, `pyrus-world[data-state="loading"]` está oculto.
- Al terminar queda `ready` o `partial`.
- Un objeto que falla se elimina y se reporta en consola; la escena arranca con el resto.
- Las entidades dinámicas se integran cuando están listas y los sistemas las saltean
  mientras tanto.

## Tests

```bash
npm install                 # jsdom para los tests
npm test                    # modelo + servidor
npm run test:editor         # smoke de la SPA contra el servidor real
npm run test:e2e            # Firefox + geckodriver
npm run docs                # regenera docs/components.md
# o abrir http://localhost:8000/tests/ en el navegador
```

La suite cubre formatos, loader, `use`, merge, readiness, errores, sprites, la
integración de la arena, el servidor local y la SPA.

La guía del editor está en [`docs/editor.md`](./docs/editor.md).

## Arte

Los PNG de `demo/assets/sprites/` son placeholders procedurales
(`python3 tools/make_sprites.py`, requiere Pillow). Las animaciones viven en
`demo/components/*.json`; los objetos en `demo/objects/`.

## Límites conocidos

- Sin swept AABB (`continuous` se acepta pero no hace nada).
- Broadphase O(n²): suficiente para la arena, no para cientos de cuerpos.
- No se hizo un benchmark formal de 60 fps.

## Depuración

`?debug=1` activa el overlay. F1 lo muestra/oculta, F2 pausa y F3 avanza un paso fijo.
`window.world` queda disponible en la consola.


## Equipo y aportes

Proyecto en equipo de la materia Desarrollo Web (2026):

- **José Bello** — vistas de la demo, contenido y parte del gameplay.
- **Cebrián Iriarte** — núcleo del motor, carga de escenas/prefabs, animación de sprites, demos de plataformas y jefe, editor visual de niveles y documentación técnica.
- **Vaneppv** — componentes de interfaz y apoyo en la demo.
