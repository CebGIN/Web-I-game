# `<animated-sprite>` — API

Componente visual del engine y continuación de la A2. Dibuja celdas de un sprite sheet
en un `<canvas>` dentro de su Shadow DOM. No conoce teclado, física ni escenario.

## Uso standalone (A2)

```html
<animated-sprite id="player" src="./assets/sprites/player.png"
  cell-width="32" cell-height="32" scale="3"></animated-sprite>
```

```js
const sprite = document.querySelector('#player');
sprite.animations = {
  idle: { row: 0, from: 0, to: 3, fps: 6 },
  jump: { row: 2, from: 0, to: 1, fps: 8, loop: false },
};

await sprite.load();
sprite.play('idle');
sprite.flip = true;
```

`play()` puede llamarse antes de que termine la carga. Una animación con `loop: false`
queda en su último frame; volver a llamar `play()` con el mismo nombre no la reinicia.
Para repetirla: `play(name, { restart: true })`.

## Uso con recursos del engine

```html
<animated-sprite resource="player" scale="2"
  animation="idle-down" offset-x="-20" offset-y="-30"></animated-sprite>
```

`resource` tiene prioridad sobre `src` y resuelve la imagen, el tamaño de celda y las
animaciones desde un `sprite-resource` registrado en `world.resources`.

## Atributos

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `src` | string | — | URL del sprite sheet (modo directo). |
| `resource` | string | — | Id de un `sprite-resource`; prioridad sobre `src`. |
| `cell-width` | number | `32` | Ancho de celda. |
| `cell-height` | number | `32` | Alto de celda. |
| `scale` | number | `1` | Escala del canvas. |
| `flip` | boolean | `false` | Espeja horizontalmente. |
| `pixelated` | boolean | `true` | Desactiva el suavizado. |
| `offset-x` | number | `0` | Desplazamiento visual horizontal. |
| `offset-y` | number | `0` | Desplazamiento visual vertical. |
| `animation` | string | — | Animación inicial. |
| `autoplay` | boolean | `true` | Arranca al cargar. |
| `paused` | boolean | `false` | Detiene el avance de frames. |

## Propiedades y métodos

```js
sprite.animations = { idle: { row, from, to, fps, loop, hold } };
sprite.animation        // nombre actual
sprite.currentFrame     // frame actual
sprite.isPlaying
sprite.flip
sprite.play(name, { restart = false, ignoreIfSame = true })
sprite.stop()
sprite.pause()
sprite.resume()
sprite.setFrame(index)
sprite.toDataURL()
await sprite.load()
```

- `pause()` cancela el `rAF` interno y conserva el frame dibujado; `resume()` lo reanuda.
- El `RenderSystem` pausa/reanuda los sprites cuando el mundo cambia de pausa.
- El loop interno usa `deltaTime` con `MAX_DELTA = 100 ms`.

## Descriptor de animación

| Campo | Obligatorio | Defecto | Descripción |
|---|---|---|---|
| `row` | sí | — | Fila de la grilla. |
| `from` | sí | — | Columna inicial. |
| `to` | no | `from` | Columna final. |
| `fps` | no | `12` | Fotogramas por segundo. |
| `loop` | no | `true` | Repite o se detiene al final. |
| `hold` | no | `0` | ms que sostiene el último frame antes de `animation-complete`. |

## Eventos

| Evento | `detail` |
|---|---|
| `sprite-load` | `{}` |
| `sprite-error` | `{ error }` |
| `animation-change` | `{ from, to }` |
| `frame` | `{ name, frame }` |
| `animation-loop` | `{ name }` |
| `animation-complete` | `{ name }` |

`sprite-load`, `sprite-error` y `animation-change` son eventos DOM; `frame` y
`animation-loop` se emiten sin burbujeo para evitar tráfico en el mundo.
