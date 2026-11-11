# Gato naranja — demo de plataformas

Demo de plataformas construida sobre Pyrus Engine usando el sprite sheet del gato
(`demo/assets/sprites/cat.png`, copiado a `platformer/assets/sprites/cat.png`).

```bash
python3 -m http.server 8000
# abrir: http://localhost:8000/platformer/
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
verde (33/33).

## Verificación

Sin build ni dependencias; para probarlo rápido se usó un smoke test con jsdom
(crea el mundo, carga la escena, avanza pasos fijos) que confirmó: aterrizaje en el
suelo, salto/calda/aterrizaje con sus animaciones, dash, y que el gato no atraviesa
la pared lateral. `node tools/node-tests.mjs` pasa los 33 tests.
