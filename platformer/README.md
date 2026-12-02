# Gato naranja — demo de plataformas

Demo de plataformas construida sobre Pyrus Engine usando el sprite sheet del gato
(`demo/assets/sprites/cat.png`, copiado a `platformer/assets/sprites/cat.png`).

```bash
python3 -m http.server 8000
# escena JSON:  http://localhost:8000/platformer/
# nivel 1:      http://localhost:8000/platformer/?scene=level
# nivel 2:      http://localhost:8000/platformer/?scene=level-2
# nivel 3:      http://localhost:8000/platformer/?scene=level-3
# escena HTML:  http://localhost:8000/platformer/html-scene.html
```

Controles: A/D o flechas para moverte, Espacio/W para saltar, J/Shift para la
habilidad del gato (dash del naranja, humo del negro, planeo del calicó), K para
atacar, F1 debug, F2 pausa, F3 paso a paso.

Música: al empezar la partida suena **El Ferry** y después el reproductor recorre
el resto de las canciones en orden aleatorio. El panel está arriba a la derecha:
◀/▶ hacen un fundido de 220 ms, cambian de tema y vuelven a subir; el altavoz
silencia y **+** despliega el volumen horizontal (40 % por defecto). El volumen
y el mute no se guardan entre recargas.

## Qué se construyó

La demo sigue el mismo modelo de documentos del proyecto (escena + objetos + componentes):

- `components/cat.json` — recurso del sprite: define las 6 animaciones del gato
  (`idle-side`, `walk-side`, `jump-side`, `fall-side`, `land-side`, `dash-side`).
- `objects/cat.json` — objeto del gato: `pyrus-character-body` (colisión) +
  `pyrus-animated-sprite` (visual) + los componentes de reglas del controlador,
  la animación y el respawn.
- `scenes/level.json` — el `game-world` con `gravity`, entrada con escalones y placas,
  puente reactivo, hub de habilidad, patio, torre final, checkpoints, meta y
  recompensas. El diseño y las coordenadas están en `LEVEL-01.md`.
- `scenes/level-2.json` — nivel de las tres bóvedas de habilidad; se documenta en
  `LEVEL-02.md`.
- `scenes/level-3.json` — nivel final vertical con tres peces dorados, torre y meta;
  se documenta en `LEVEL-03.md`.
- `objects/` — prefabs del nivel: suelos, losas, peces, leche, checkpoint, meta y
  peligro placeholder.
- `demo/js/gameplay.js` — se importa desde `js/main.js` para registrar `game-pickup`,
  el componente de las recompensas. No se agregó HUD ni puntaje.
- `html-scene.html` — ejemplo mínimo de escena declarada directamente en HTML: gato,
  suelo, paredes y 5 plataformas. No incluye el hueco, las placas, el puente ni el
  respawn de `level.json`; para la demo completa usar `scenes/level.json`. Usa
  `js/html-main.js`, que cablea los sistemas y arranca con `startWhenSettled()` sin
  cargar ningún JSON de escena. El script importa `reactive.js` porque el gato usa
  `game-respawn`, aunque este ejemplo no use placas ni puente.
- `js/game.js` — reglas de la demo (la capa de juego, no el motor):
  - `game-cat-controller`: corre, salta (coyote time + buffer + salto variable) y dash.
  - `game-cat-animation`: elige la animación según el estado (dash > jump/fall > land > walk > idle).
  - `game-platform-visual`: relleno decorativo de las plataformas.
- `js/main.js` — cablea sistemas (input, física, colisión, cámara, render, debug), importa
  `demo/js/gameplay.js`, carga la escena y encadena niveles.
- `index.html`, `css/styles.css` — contenedor y estilos arcade (marco CRT, HUD,
  tarjetas de gatos y teclas pixeladas).
- `assets/fonts/` — Press Start 2P y VT323 con sus licencias SIL OFL; se cargan
  localmente, sin depender de Google Fonts.
- `js/music.js` — reproductor del HUD: cola aleatoria después de El Ferry, cambio
  de pista, mute y volumen por pasos. Usa los MP3 de `assets/music/`.

## Carga y rendimiento

- Al abrir el juego, una pantalla de carga precarga los sprites/fuentes que usa
  la partida y espera a que la escena y sus fondos estén listos. Recién entonces
  hace un fade in al menú.
- El viewport usa hasta 1152 px de ancho (con 8 px de margen para el marco).
- Solo las entidades móviles conservan `will-change: transform`; las estáticas
  comparten la capa del mundo. Las animaciones fuera de cámara y las del nivel
  mientras se ve el menú quedan pausadas.
- Los fondos de `level.json`, `level-2.json` y `level-3.json` están embebidos
  como `data:` base64. Los más pesados son el PNG de 5600×1040 del nivel 2 y el
  GIF de 2000×2040 del nivel 3. Externalizarlos y reducirlos a la resolución de
  pantalla es la siguiente optimización pendiente para GPU/paint.

## Progresión

El juego arranca en el nivel 1 (`level.json`, `id: level-1`) y encadena
`level-1 → level-2 → level-3`. Al tocar la meta, el juego se pausa y muestra los peces
acumulados. Si hay un nivel siguiente, aparece el botón **Siguiente nivel**: carga la
escena nueva conservando el gato elegido, la dificultad, las vidas y el contador de
peces. `level-3` es el final:
muestra **¡Juego completado!** y deja **Jugar de nuevo**. La URL se actualiza al
cambiar de nivel para que **Jugar de nuevo** reinicie el nivel actual. También se puede
entrar directo con `?scene=level`, `?scene=level-2` o `?scene=level-3`.

Todo el escenario sólido colisiona con `mask-collision` (`mask: "player"`): suelo,
paredes y plataformas chocan por máscara con el gato (`layer: "player"`). El gato
conserva su `pyrus-character-body` porque `mask-collision` es un sólido estático
(inmóvil).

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

- `platePressed = computed(() => platesActive() > 0)` — derivado reactivo: `true` si hay
  al menos una placa pisada (hay dos, una por lado; un contador las suma/resta).
- `game-reactive-plate` (un `pyrus-trigger`) — suma/resta al contador al pisarse/soltarse
  y se ilumina mientras la pisás.
- `game-reactive-bridge` — reacciona con un `effect`: mientras haya alguna placa pisada
  restaura los tramos; al soltarlas, tras `release-delay` derrumba un tramo cada
  `crumb-interval`, siempre de izquierda a derecha, **por timer** (sin mirar al jugador).
  Cada tramo que cae se **desvanece y baja** (`fade-time`, `fall-distance`) antes de
  ocultarse. `update(dt)` lleva el tiempo del derrumbe.
- `game-bridge-segment` — marca los tramos; el manager los junta por tag y los ordena por `x`.
- `game-respawn` — devuelve al gato a su spawn si cae fuera del mundo (hueco abajo).

La primera zona de `scenes/level.json` es simétrica: escalera de dos escalones y placa
en **cada lado**, unidas por un hueco largo (8 tramos de puente) a la altura de las
escaleras. Los tramos están ocultos e inactivos hasta que se pisa alguna placa. Después
del puente, el nivel continúa con el hub de habilidad, el patio y la torre final; el
detalle está en `LEVEL-01.md`.

## Verificación

Sin build ni dependencias; para probarlo rápido se usó un smoke test con jsdom
(crea el mundo, carga la escena, avanza pasos fijos) que confirmó: aterrizaje en el
suelo, salto/caída/aterrizaje con sus animaciones, dash, que el gato no atraviesa
la pared lateral, y que el puente aparece al pisar la placa y se derrumba detrás al
soltarla (con respawn si cae). `node tools/node-tests.mjs` pasa los 43 tests. Los
niveles extendidos se validaron además con `python3 -m json.tool` y revisión de las
rutas `use`; el nivel 3 se probó con jsdom para carga, cadena `level-1 → level-2 →
level-3`, conservación de peces, vidas y dificultad, y título final. La ruta B se
validó por saltos con las posiciones actuales de `step-b4…b7`.
