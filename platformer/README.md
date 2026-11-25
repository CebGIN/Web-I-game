# Gato naranja — demo de plataformas

Demo de plataformas construida sobre Pyrus Engine usando el sprite sheet del gato
(`demo/assets/sprites/cat.png`, copiado a `platformer/assets/sprites/cat.png`).

```bash
python3 -m http.server 8000
# escena JSON:  http://localhost:8000/platformer/
# escena HTML:  http://localhost:8000/platformer/html-scene.html
```

Controles: A/D o flechas para moverte, Espacio/W para saltar, Shift/J para dash,
F1 debug, F2 pausa, F3 paso a paso.

## Qué se construyó

La demo sigue el mismo modelo de documentos del proyecto (escena + objetos + componentes):

- `components/cat.json` — recurso del sprite: define las 6 animaciones del gato
  (`idle-side`, `walk-side`, `jump-side`, `fall-side`, `land-side`, `dash-side`).
- `objects/cat.json` — objeto del gato: `pyrus-character-body` (colisión) +
  `pyrus-animated-sprite` (visual) + dos componentes nuevos de reglas.
- `scenes/level.json` — el `game-world` con `gravity` y las plataformas (suelo,
  paredes laterales y una escalera de plataformas flotantes).
- `html-scene.html` — la misma escena declarada directamente en HTML: el `<pyrus-world>`
  con los atributos del mundo y cada `<pyrus-object>` con sus componentes
  (`mask-collision` y `game-platform-visual`) como hijos. Usa `js/html-main.js`, que
  cablea los sistemas y arranca con `startWhenSettled()` sin cargar ningún JSON de escena.
- `js/game.js` — reglas de la demo (la capa de juego, no el motor):
  - `game-cat-controller`: corre, salta (coyote time + buffer + salto variable) y dash.
  - `game-cat-animation`: elige la animación según el estado (dash > jump/fall > land > walk > idle).
  - `game-platform-visual`: relleno decorativo de las plataformas.
- `js/main.js` — cablea sistemas (input, física, colisión, cámara, render, debug) y carga la escena.
- `index.html`, `css/styles.css` — contenedor y estilos.

Todo el escenario colisiona con `mask-collision` (`mask: "player"`): suelo, paredes y
plataformas chocan por máscara con el gato (`layer: "player"`). El gato conserva su
`pyrus-character-body` porque `mask-collision` es un sólido estático (inmóvil).

## Cambio en el motor (colisiones)

### `mask-collision` (nuevo componente)

`src/js/components/bodies.js` agrega `<mask-collision>`, un sólido estático que
colisiona **solo por máscara**: choca con cualquier cuerpo cuya `layer` figure en su
`mask` (sin mirar la `layer` propia ni la `mask` ajena). `mask="*"` colisiona con
todo. Convive con los cuerpos estándar (`pyrus-static-body`, etc.), que se mantienen
sin cambios.

### Fix de resolución (MTV)

El `CollisionSystem` resolvía siempre X antes que Y. Eso funciona en el juego
top-down (gravedad 0), pero rompe el aterrizaje en un platformer: al caer sobre un
piso ancho, el solape horizontal es el ancho completo del cuerpo, así que
`_resolveX` empujaba al personaje fuera del piso (hacia un costado) y dejaba
`overlapX == 0`, con lo que `_resolveY` nunca llegaba a corregir la caída.

**Fix** (`src/js/systems/physics.js`): resolver el eje de menor penetración (MTV).

- `_resolveX` cede a `_resolveY` cuando `oy < ox`.
- `_resolveY` cede a `_resolveX` cuando `ox <= oy`.

Resultado: al aterrizar se resuelve el eje vertical (y `onFloor` se fija), y al
chocar contra una pared se resuelve el eje horizontal. La suite del proyecto sigue
verde.

## Reactividad (signals) — placa y puente

`src/js/components/reactivity.js` agrega un sistema reactivo minimalista:

- `signal(valor)` — valor observable: `s()` lee (registra dependencia), `s(v)` escribe.
  Además `s.peek()` (leer sin suscribir) y `s.subscribe(fn)`.
- `computed(fn)` — derivado perezoso y cacheado.
- `effect(fn)` — se re-ejecuta al cambiar lo que leyó; devuelve `dispose()` (y admite
  un cleanup devuelto por `fn`).
- `batch(fn)` — agrupa escrituras y notifica una sola vez.
- `untrack(fn)` — lee signals sin registrar dependencia.

Se re-exportan desde `src/js/index.js`.

La demo lo usa en `js/reactive.js`:

- `platePressed = signal(false)` — estado compartido entre objetos.
- `game-reactive-plate` (un `pyrus-trigger`) — escribe `platePressed` al pisarse/soltarse.
- `game-reactive-bridge` — reacciona con un `effect`: al pisar la placa restaura los
  tramos; al soltarla, tras `release-delay` derrumba un tramo cada `crumb-interval`,
  desde el lado de la placa hacia el otro, **por timer** (sin mirar al jugador). Cada
  tramo que cae se **desvanece y baja** (`fade-time`, `fall-distance`) antes de
  ocultarse. `update(dt)` lleva el tiempo del derrumbe.
- `game-bridge-segment` — marca los tramos; el manager los junta por tag y los ordena por `x`.
- `game-respawn` — devuelve al gato a su spawn si cae fuera del mundo (hueco abajo).

`scenes/level.json` tiene una pequeña escalera de dos escalones que sube al puente;
el puente queda elevado sobre un hueco y sus 6 tramos están ocultos e inactivos hasta
pisar la placa.

## Verificación

Sin build ni dependencias; para probarlo rápido se usó un smoke test con jsdom
(crea el mundo, carga la escena, avanza pasos fijos) que confirmó: aterrizaje en el
suelo, salto/calda/aterrizaje con sus animaciones, dash, que el gato no atraviesa
la pared lateral, y que el puente aparece al pisar la placa y se derrumba detrás al
soltarla (con respawn si cae). `node tools/node-tests.mjs` pasa los 43 tests.
