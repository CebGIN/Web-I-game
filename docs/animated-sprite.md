# `<animated-sprite>` — Documentación de la API

Web Component vanilla que dibuja fotogramas de un *sprite sheet* en un `<canvas>` dentro de su Shadow DOM. Es **agnóstico al juego**: no conoce teclado, física ni escenario.

## Inclusión

```html
<script type="module" src="./js/animated-sprite.js"></script>
```

El módulo se **auto-registra** (`customElements.define('animated-sprite', …)`). Hay que servirlo por **HTTP** (los `import` no funcionan desde `file://`).

## Uso rápido

```html
<animated-sprite src="./assets/sprites/player.png"
  cell-width="32" cell-height="32" scale="3"></animated-sprite>
```

```js
const sprite = document.querySelector('#player');

sprite.animations = {
  idle: { row: 0, from: 0, to: 3, fps: 6 },
  run:  { row: 1, from: 0, to: 5, fps: 12 },
  jump: { row: 2, from: 0, to: 1, fps: 8, loop: false },
  fall: { row: 2, from: 2, to: 2, fps: 1 },
};

await sprite.load();
sprite.play('run');
sprite.flip = true;                            // espejar horizontalmente
sprite.style.transform = 'translate(240px, 300px)';
```

> `load()` es idempotente: si el elemento tiene `src` y ya se está cargando, devuelve la misma promesa. `play()` se puede llamar antes de que termine la carga; la animación empieza cuando la imagen está lista.

## Atributos

| Atributo | Tipo | Descripción | Defecto |
|---|---|---|---|
| `src` | string | URL del sprite sheet. | — |
| `cell-width` | number | Ancho de cada celda (px). | `32` |
| `cell-height` | number | Alto de cada celda (px). | `32` |
| `scale` | number | Factor de escala (1 = original). | `1` |
| `flip` | boolean | Espeja horizontalmente. | `false` |

Cambiar `src` vuelve a cargar la imagen. Cambiar `cell-width`, `cell-height` o `scale` redimensiona el canvas.

## Propiedades

| Propiedad | Tipo | Descripción |
|---|---|---|
| `animations` | `Record<string, AnimationDef>` (solo escritura) | Define las animaciones. Asignarlo **reemplaza** el descriptor anterior y reinicia la animación actual. |
| `animation` | `string \| null` (solo lectura) | Nombre de la animación en curso. |

También existen `src`, `cellWidth`, `cellHeight`, `scale` y `flip` como propiedades de lectura/escritura que reflejan los atributos.

## Descriptor de animaciones

Grilla **uniforme**: cada animación ocupa una fila y un rango de columnas.

| Campo | Tipo | Oblig. | Descripción |
|---|---|---|---|
| `row` | number | sí | Fila (0-based). |
| `from` | number | sí | Columna inicial (inclusive). |
| `to` | number | no | Columna final (inclusive). Por defecto, igual a `from`. |
| `fps` | number | no | Fotogramas por segundo (defecto `12`). |
| `loop` | boolean | no | Se repite (defecto `true`). Sin loop se queda en el último frame. |

Un descriptor inválido (sin `row` o `from`) se ignora con un `console.warn`.

## Métodos

| Método | Descripción |
|---|---|
| `load()` → `Promise<void>` | Carga el sprite sheet desde `src`. Rechaza si falta `src` o falla la imagen. |
| `play(name)` | Reproduce `name`. Si ya es la actual, no hace nada. Devuelve el componente. |

`play()` no mueve ni posiciona el componente: eso lo decide quien lo usa (por ejemplo con `style.transform`).

## Eventos

Todos con `bubbles: true` y `composed: true` (atraviesan el Shadow DOM).

| Evento | `detail` | Cuándo |
|---|---|---|
| `animation-change` | `{ from, to }` | Cambió la animación (`from` es `null` la primera vez). |

```js
sprite.addEventListener('animation-change', (e) => {
  console.log(`${e.detail.from} → ${e.detail.to}`);
});
```

## Bucle de animación

- El bucle usa `requestAnimationFrame` y avanza por **tiempo real**: acumula `deltaTime` y avanza un frame cada `1000 / fps` ms, así la velocidad no depende de los Hz del monitor. El `deltaTime` se limita a 100 ms para evitar saltos tras una pausa larga.
- El bucle **solo corre** si el componente está conectado al DOM y la imagen terminó de cargar.
- Al desconectarse, el `requestAnimationFrame` se cancela; al reconectarse se reanuda.

## Espejado y escalado

- El canvas mide `cellWidth × scale` por `cellHeight × scale` píxeles reales.
- `flip` espeja con `ctx.translate` + `ctx.scale(-1, 1)` antes de `drawImage`. El sprite sheet debe dibujarse **mirando a la derecha**.
- El dibujo usa `imageSmoothingEnabled = false` e `image-rendering: pixelated`. Usá **escala entera** (2, 3, …) para máxima nitidez.

## Estructura interna (Shadow DOM, `mode: 'open'`)

```html
<div class="stage">
  <canvas class="canvas"></canvas>
</div>
```

## Cómo hacer tu propio sprite sheet

1. Grilla uniforme de celdas del mismo tamaño (la demo usa 32×32, 6 columnas × 3 filas = 192×96 px).
2. Una animación por fila; dibujá mirando a la **derecha**.
3. PNG con transparencia. Si algo se ve "cortado", revisá que `cell-width`/`cell-height` coincidan con la grilla real.

El sprite de la demo se genera con `python3 tools/make_sprite.py` (requiere Pillow); podés editar ese script o reemplazar `player.png` por tu propio arte.
