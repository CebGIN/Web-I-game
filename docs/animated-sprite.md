# `<pyrus-animated-sprite>` — API

Componente visual de Pyrus Engine y continuación de la A2. Dibuja celdas de un sprite sheet
en un `<canvas>` dentro de su Shadow DOM. No conoce teclado, física ni escenario.

## Uso standalone

```html
<pyrus-animated-sprite id="player" src="./assets/sprites/player.png"
  cell-width="32" cell-height="32" scale="3"></pyrus-animated-sprite>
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

## Uso con `use`

```html
<pyrus-animated-sprite use="../components/player.json" scale="2"></pyrus-animated-sprite>
```

El fragmento `game-component` puede contener `src`, `cell-width`, `cell-height` y
`animations`:

```json
{
  "format": "game-component",
  "version": 1,
  "type": "pyrus-animated-sprite",
  "src": "../assets/sprites/player.png",
  "cell-width": 32,
  "cell-height": 32,
  "animations": {
    "idle": { "row": 0, "from": 0, "to": 3, "fps": 6 }
  }
}
```

Los atributos locales pisan los del fragmento. `animations` se aplica antes de cargar la
imagen.

## Atributos

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `src` | string | — | URL del sprite sheet. |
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

## Datos

`animations` es una propiedad, no un atributo:

```js
sprite.animations = { idle: { row, from, to, fps, loop, hold } };
```

| Campo | Obligatorio | Defecto | Descripción |
|---|---|---|---|
| `row` | sí | — | Fila de la grilla. |
| `from` | sí | — | Columna inicial. |
| `to` | no | `from` | Columna final. |
| `fps` | no | `12` | Fotogramas por segundo. |
| `loop` | no | `true` | Repite o se detiene al final. |
| `hold` | no | `0` | ms que sostiene el último frame antes de `animation-complete`. |

## Propiedades y métodos

```js
sprite.animation        // nombre actual
sprite.currentFrame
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

`pause()` cancela el `rAF` interno y conserva el frame dibujado; `resume()` lo reanuda.
El `RenderSystem` pausa/reanuda los sprites cuando el mundo cambia de pausa.

## Fallback de dibujo

Si el sprite todavía no tiene `animation`:

1. dibuja el primer frame de la primera animación declarada;
2. si no hay animaciones, dibuja la celda `(0,0)`.

Así un sprite recién configurado sigue visible. La celda `(0,0)` puede ser transparente;
en ese caso configurá una animación con arte o usá `pyrus-static-sprite`.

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
