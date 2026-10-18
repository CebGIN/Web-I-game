# `<animated-sprite>` — Documentación de la API

Web Component vanilla que dibuja fotogramas de un *sprite sheet* en un `<canvas>` dentro de su Shadow DOM. Es **agnóstico al juego**: no conoce teclado, física ni escenario.

## Inclusión

```html
<script type="module" src="./js/animated-sprite.js"></script>
```

El módulo se **auto-registra** (`customElements.define('animated-sprite', …)`). Hay que servirlo por **HTTP** (los `import` no funcionan desde `file://`).

## Uso rápido

**Declarativo**

```html
<animated-sprite src="./assets/sprites/player.png"
  cell-width="32" cell-height="32" columns="6" rows="3"
  scale="3" pixelated animation="idle"
  animations='{"idle":{"row":0,"from":0,"to":3,"fps":6}}'></animated-sprite>
```

**Imperativo**

```js
const sprite = document.querySelector('#player');

sprite.setAnimations({
  idle: { row: 0, from: 0, to: 3, fps: 6 },
  run:  { row: 1, from: 0, to: 5, fps: 12, transition: 80 },
  jump: { row: 2, from: 0, to: 1, fps: 8, loop: false, hold: 1 },
  fall: { row: 2, from: 2, to: 2, fps: 1 },
});
await sprite.load();

sprite.play('run').setFlip(true).setPosition(240, 300);

sprite.addEventListener('animation-change', (e) => {
  console.log(`${e.detail.from} → ${e.detail.to}`);
});
```

> `load()` es idempotente: si el elemento tiene `src`, la carga arranca sola al conectarse al DOM y `load()` devuelve esa misma promesa.

## Atributos

Los atributos son la fuente de verdad de la configuración: las propiedades homónimas los leen y escriben.

| Atributo | Tipo | Descripción | Defecto |
|---|---|---|---|
| `src` | string | URL del sprite sheet. | — |
| `cell-width` | number | Ancho de cada celda (px). | `32` |
| `cell-height` | number | Alto de cada celda (px). | `32` |
| `columns` | number | Columnas de la grilla. | inferido de la imagen |
| `rows` | number | Filas de la grilla. | inferido de la imagen |
| `scale` | number | Factor de escala (1 = original). | `1` |
| `pixelated` | boolean | Render sin suavizado. `pixelated="false"` lo desactiva. | `true` |
| `flip` | boolean | Espeja horizontalmente. | `false` |
| `animation` | string | Animación actual. Se refleja al llamar `play()`. | — |
| `autoplay` | boolean | Inicia la animación declarada al cargar. `autoplay="false"` muestra solo el primer frame. | `true` |
| `paused` | boolean | Pausa el bucle interno. | `false` |
| `animations` | JSON | Descriptor de animaciones serializado (caso simple). | — |

Los booleanos siguen la convención HTML: presencia = `true`; el valor literal `"false"` = `false`.

## Propiedades

| Propiedad | Tipo | Descripción |
|---|---|---|
| `sheet` | `HTMLImageElement \| ImageBitmap` | Imagen ya cargada (alternativa a `src`). Dispara `sprite-load`. |
| `frameSize` | `{ width, height }` | Equivale a `cell-width` / `cell-height`. |
| `grid` | `{ columns, rows }` | Equivale a `columns` / `rows`. |
| `animations` | `Record<string, AnimationDef>` | Descriptor. Asignarlo **reemplaza** el anterior. |
| `currentAnimation` | `string` (solo lectura) | Animación en curso. |
| `currentFrame` | `number` (solo lectura) | Posición del frame dentro de la secuencia de la animación (incluye los repetidos por `hold`). |
| `isPlaying` | `boolean` (solo lectura) | `true` si hay animación reproduciéndose (no detenida, pausada ni terminada). |
| `ready` | `boolean` (solo lectura) | `true` si el sprite sheet terminó de cargar. |

También existen `src`, `cellWidth`, `cellHeight`, `columns`, `rows`, `scale`, `pixelated`, `flip`, `autoplay` y `paused` como propiedades de lectura/escritura.

## Descriptor de animaciones

Grilla **uniforme**: cada animación ocupa una fila y un rango de columnas.

| Campo | Tipo | Oblig. | Descripción |
|---|---|---|---|
| `row` | number | sí | Fila (0-based). |
| `from` | number | sí* | Columna inicial (inclusive). |
| `to` | number | no | Columna final (inclusive). Por defecto, igual a `from`. Si `to < from`, se reproduce en reversa. |
| `fps` | number | no | Fotogramas por segundo (defecto `12`). |
| `loop` | boolean | no | Se repite (defecto `true`). |
| `hold` | number | no | Repeticiones extra del último frame en animaciones **sin loop** (defecto `0`). |
| `transition` | number | no | Milisegundos de *crossfade* al **entrar** a esta animación (defecto `0` = corte seco). |
| `frames` | number[] | no | Columnas no contiguas, p. ej. `[0, 2, 1]`. Tiene prioridad sobre `from`/`to` (y entonces `from` no es obligatorio). |

Un descriptor inválido se ignora con un `console.warn`.

## Métodos

Los que no devuelven un valor devuelven `this` (encadenables).

| Método | Descripción |
|---|---|
| `load()` → `Promise<void>` | Carga el sprite sheet desde `src`. Rechaza (y emite `sprite-error`) si falla. |
| `play(name, options?)` | Reproduce `name`. `options`: `{ restart = false, ignoreIfSame = true }`. Si ya es la actual y `ignoreIfSame`, no la reinicia (pero la reactiva si estaba detenida). |
| `stop()` | Detiene el bucle y deja el frame actual. |
| `pause()` / `resume()` | Pausa / reanuda conservando el frame (equivale al atributo `paused`). |
| `setFrame(index)` | Fija un frame de la animación actual (depuración). |
| `setAnimations(defs)` | **Agrega o reemplaza** animaciones del descriptor. |
| `setFlip(value)` | Espeja (`true`) o restaura (`false`). |
| `setPosition(x, y)` | Aplica `transform: translate(x px, y px)` al host. |
| `toDataURL()` → `string` | El canvas como PNG. |
| `destroy()` | Cancela el `requestAnimationFrame`, remueve listeners y libera la imagen. El componente queda inutilizable. |

> `setPosition` usa `transform`, por lo que el host debe estar posicionado (`position: absolute` en un contenedor `relative`) para que las coordenadas tengan sentido. La demo lo hace en `styles.css`.

## Eventos

Todos con `bubbles: true` y `composed: true` (atraviesan el Shadow DOM).

| Evento | `detail` | Cuándo |
|---|---|---|
| `sprite-load` | `{}` | Terminó de cargar el sprite sheet. Se emite **antes** del primer `animation-change`. |
| `sprite-error` | `{ error }` | Falló la carga de la imagen. |
| `animation-change` | `{ from, to }` | Cambió la animación (`from` es `null` la primera vez). |
| `frame` | `{ name, index }` | Cambió el fotograma (`index` = posición en la secuencia). |
| `animation-loop` | `{ name }` | Una animación con loop volvió a empezar. |
| `animation-complete` | `{ name }` | Terminó una animación sin loop. |

```js
sprite.addEventListener('animation-complete', (e) => {
  if (e.detail.name === 'jump') sprite.play('fall');
});
```

## Bucle de animación y transiciones

- El bucle usa `requestAnimationFrame` y avanza por **tiempo real**: acumula `deltaTime` y avanza un frame cada `1000 / fps` ms, así la velocidad no depende de los Hz del monitor. El `deltaTime` se limita a 100 ms para evitar saltos tras una pausa larga.
- El bucle **solo corre** si el componente está conectado, cargado, reproduciendo, sin `paused` y con la pestaña visible (`document.hidden === false`).
- **Transición:** si la animación destino tiene `transition > 0`, se dibuja el frame nuevo y encima el último frame anterior con `globalAlpha` decreciente (de 1 a 0 durante `transition` ms). Con `0`, el cambio es instantáneo.

## Espejado y escalado

- El canvas mide `cellWidth × scale` por `cellHeight × scale` píxeles reales.
- `flip` espeja con `ctx.translate` + `ctx.scale(-1, 1)` antes de `drawImage`. El sprite sheet debe dibujarse **mirando a la derecha**.
- Con `pixelated` (por defecto): `imageSmoothingEnabled = false` + `image-rendering: pixelated`. Usá **escala entera** (2, 3, …) para máxima nitidez.

## Tematización

Los estilos están encapsulados; se personalizan desde afuera con variables CSS y `::part()`.

| Variable | Defecto | Afecta a |
|---|---|---|
| `--sprite-image-rendering` | `pixelated` | Suavizado del escalado (con `pixelated` activo). |
| `--sprite-background` | `transparent` | Fondo del área del canvas. |
| `--sprite-width` | `auto` | Ancho de presentación del canvas. |
| `--sprite-height` | `auto` | Alto de presentación del canvas. |

| Parte | Nodo |
|---|---|
| `stage` | `<div>` contenedor interno. |
| `canvas` | El `<canvas>` de dibujo. |

```css
animated-sprite { --sprite-background: #0f172a; }
animated-sprite::part(canvas) { border-radius: 4px; box-shadow: 0 8px 24px rgba(0,0,0,.35); }
```

## Estructura interna (Shadow DOM, `mode: 'open'`)

```html
<div class="stage" part="stage">
  <canvas class="canvas" part="canvas"></canvas>
</div>
```

## Cómo hacer tu propio sprite sheet

1. Grilla uniforme de celdas del mismo tamaño (la demo usa 32×32, 6 columnas × 3 filas = 192×96 px).
2. Una animación por fila; dibujá mirando a la **derecha**.
3. PNG con transparencia. Si algo se ve "cortado", revisá que `cell-width`/`cell-height` coincidan con la grilla real.

El sprite de la demo se genera con `python3 tools/make_sprite.py` (requiere Pillow); podés editar ese script o reemplazar `player.png` por tu propio arte.
