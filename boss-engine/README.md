# Arena del Guardián — engine y juego

Engine 2D top-down con Web Components y Canvas 2D, más un juego de jefe con tres fases.
JavaScript ES2022, **sin build y sin dependencias**: sirve cualquier servidor HTTP.

```bash
python3 -m http.server 8000
# juego:    http://localhost:8000/            (redirige a src/index.html)
# tests:    http://localhost:8000/tests/
# editor:   http://localhost:8000/editor/
# debug:    http://localhost:8000/src/index.html?debug=1   (F1 overlay · F2 pausa · F3 paso)
```

Controles: WASD o flechas para moverte, Espacio o J para atacar, Esc o P para pausar.

## Qué hay

| Hito | Estado |
|---|---|
| M0–M1 estructura, `GameWorld`, `GameObject`, `GameComponent`, scheduler, `step()` | hecho |
| M2 sprites (`animated-sprite`, `static-sprite`) | hecho |
| M3–M4 cuerpos, triggers, AABB, input, física, colisión | hecho |
| M5 recursos, loader atómico, validación con rutas, `toJSON` determinista | hecho |
| M6 salud, ataque, `CombatSystem` | hecho |
| M7–M8 controller, animation-state, cámara, render, jefe, proyectiles, HUD, estados de juego | hecho |
| M9 editor de sprites + inspector de documentos (escenas y prefabs) | hecho (primera versión, ver límites) |
| M10 debug y tests | hecho |

Los documentos `game-scene` son uno solo: una raíz `game-world` se abre como **escena** y una raíz `game-object`/`scene-instance` como **prefab** (`world.loadDocumentData`).

`tests/` tiene 67 casos que cubren la lista de §11.2 y los documentos unificados. `docs/components.md` se genera desde los `static schema` con `tools/gen-docs.mjs`.

## Herramientas opcionales

El proyecto no tiene dependencias. Para correr los tests sin navegador (CI) o regenerar docs hace falta jsdom, solo como herramienta de desarrollo:

```bash
npm install --no-save jsdom
node tools/node-tests.mjs     # los mismos 67 tests de tests/, en Node
node tools/gen-docs.mjs       # regenera docs/components.md
```

## Arte

Los PNG de `src/assets/sprites/` son placeholders procedurales (`python3 tools/make_sprites.py`, requiere Pillow).
Reemplazalos por arte propio manteniendo el tamaño de celda, o editá los recursos de `src/resources/sprites/`
(el editor de sprites ayuda a armar las animaciones).

## Decisiones y desviaciones respecto de la spec

- **Rutas de recursos:** `src` de un `sprite-resource` se resuelve relativo al archivo del recurso. Como los recursos viven en
  `src/resources/sprites/`, la ruta correcta es `../../assets/sprites/x.png` (el ejemplo de §7.6 usa `../assets/...`, que no apunta a la carpeta real).
- **Booleanos en JSON:** `false` elimina el atributo, salvo que el default del schema sea `true` (por ejemplo `active`): en ese caso se escribe `"false"`; si no, borrar el atributo lo reactivaría.
- **Raíz de prefab:** además de `game-object`, un prefab puede tener un `scene-instance` como raíz (alias). Es la única forma de que existan ciclos en un mundo plano, y así §7.3 («ciclos DEBEN detectarse») es verificable.
- **`toJSON` expande instancias:** las entidades creadas desde un `scene-instance` se serializan como `game-object` completos (round-trip lógico, no estructural). `toJSON` no incluye estado runtime: la posición inicial sale del atributo `x`/`y`, no de la posición actual.
- **Extras agregados:** `world.loadDocumentData(json, baseURL)` (carga una escena o un prefab ya parseado; la usa el preview del editor), `world.loadSceneData(json, baseURL)` (atajo restringido a escenas) y `input.vector(..., normalize = true)`.
- **`game-attack` con `duration ≤ 0`:** el hitbox queda activo hasta `cancel()` (lo usan los proyectiles). `attack(direction, { duration })` permite un override puntual (el jefe lo usa en la embestida).
- **Capa de juego:** `game-wall-visual` dibuja el relleno de paredes y pilares; el cuerpo de colisión sigue siendo un `game-static-body`.

## Límites conocidos

- **Sin swept AABB** (`continuous` se acepta pero no hace nada): con velocidades altas hay tunneling. Se mitiga con `max-speed`; los proyectiles van a ≤ ~330 px/s contra cuerpos de 12 px.
- Broadphase O(n²): suficiente para ~20 cuerpos (§12), no para cientos.
- El **editor** no tiene drag-and-drop ni edición de entidades (P1); abre escenas y prefabs, edita atributos/componentes y exporta JSON. No usa File System Access API: descarga el archivo.
- Verificado en Firefox headless: carga del juego, movimiento/ataque/proyectiles/pausa/victoria/derrota/reinicio, cámara, overlay de debug, tests del navegador y apertura de escena/prefab en el editor. No se hizo un benchmark formal de 60 fps.
- Decisiones abiertas de §14 sin resolver (arte final, set de ataques definitivo, escena de la A2 como demo).
