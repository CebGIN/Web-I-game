# Componentes

> Generado desde `static schema` de cada componente (`node` + jsdom, ver `tools/`). No editar a mano: si cambia un schema, regenerar.

Pyrus Engine aporta los mecanismos (`src/js/`). Las reglas de la demo viven en `demo/js/` (player, boss, gameplay, ui) y se registran al importar esos módulos.

## `<pyrus-world>`

Contenedor del mundo y del loop de simulación.

Categoría: `core`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `world-width` | number | `960` | mín 1 |
| `world-height` | number | `540` | mín 1 |
| `gravity` | number | `0` |  |
| `fixed-hz` | number | `60` | mín 1 |
| `view-width` | number | `0` | mín 0 |
| `view-height` | number | `0` | mín 0 |
| `paused` | boolean | `false` |  |
| `debug` | boolean | `false` |  |

## `<pyrus-object>`

Entidad del mundo con posición y componentes.

Categoría: `core`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `id` | string | — |  |
| `x` | number | `0` |  |
| `y` | number | `0` |  |
| `rotation` | number | `0` |  |
| `scale` | number | `1` |  |
| `z-index` | number | `0` |  |
| `hidden` | boolean | `false` |  |

## `<pyrus-animated-sprite>`

Sprite animado desde un sprite sheet.

Categoría: `sprite`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `src` | string | — | URL; URL del sprite sheet. |
| `cell-width` | number | `32` | mín 1 |
| `cell-height` | number | `32` | mín 1 |
| `scale` | number | `1` | mín 0.01 |
| `flip` | boolean | `false` |  |
| `pixelated` | boolean | `true` |  |
| `offset-x` | number | `0` |  |
| `offset-y` | number | `0` |  |
| `animation` | string | — | Animación inicial. |
| `autoplay` | boolean | `true` |  |
| `paused` | boolean | `false` |  |

Datos (no son atributos HTML):

| Campo | Tipo | Notas |
|---|---|---|
| `animations` | object | Mapa de animaciones nombradas. |

## `<pyrus-static-sprite>`

Dibuja una celda fija de un sprite sheet.

Categoría: `sprite`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `src` | string | — | URL; URL del sprite sheet. |
| `cell-width` | number | `32` | mín 1 |
| `cell-height` | number | `32` | mín 1 |
| `scale` | number | `1` | mín 0.01 |
| `flip` | boolean | `false` |  |
| `pixelated` | boolean | `true` |  |
| `offset-x` | number | `0` |  |
| `offset-y` | number | `0` |  |
| `row` | number | `0` | mín 0 |
| `column` | number | `0` | mín 0 |

## `<pyrus-static-body>`

Sólido inmóvil.

Categoría: `physics`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `width` | number | `32` | mín 1 |
| `height` | number | `32` | mín 1 |
| `offset-x` | number | `0` |  |
| `offset-y` | number | `0` |  |
| `layer` | string | `"default"` | Capa(s), separadas por coma. |
| `mask` | string | `""` | Capas con las que interactúa; "*" = todas. |
| `active` | boolean | `true` |  |
| `gravity-scale` | number | `1` |  |
| `max-speed` | number | `1200` | mín 0 |
| `max-fall` | number | `1200` | mín 0 |
| `continuous` | boolean | `false` | Swept AABB (no implementado en v1). |

## `<pyrus-character-body>`

Cuerpo sólido movido por su controller.

Categoría: `physics`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `width` | number | `32` | mín 1 |
| `height` | number | `32` | mín 1 |
| `offset-x` | number | `0` |  |
| `offset-y` | number | `0` |  |
| `layer` | string | `"default"` | Capa(s), separadas por coma. |
| `mask` | string | `""` | Capas con las que interactúa; "*" = todas. |
| `active` | boolean | `true` |  |
| `gravity-scale` | number | `1` |  |
| `max-speed` | number | `1200` | mín 0 |
| `max-fall` | number | `1200` | mín 0 |
| `continuous` | boolean | `false` | Swept AABB (no implementado en v1). |

## `<pyrus-rigid-body>`

Cuerpo movido por la física.

Categoría: `physics`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `width` | number | `32` | mín 1 |
| `height` | number | `32` | mín 1 |
| `offset-x` | number | `0` |  |
| `offset-y` | number | `0` |  |
| `layer` | string | `"default"` | Capa(s), separadas por coma. |
| `mask` | string | `""` | Capas con las que interactúa; "*" = todas. |
| `active` | boolean | `true` |  |
| `gravity-scale` | number | `1` |  |
| `max-speed` | number | `1200` | mín 0 |
| `max-fall` | number | `1200` | mín 0 |
| `continuous` | boolean | `false` | Swept AABB (no implementado en v1). |

## `<pyrus-trigger>`

Sensor de solapamiento.

Categoría: `physics`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `width` | number | `32` | mín 1 |
| `height` | number | `32` | mín 1 |
| `offset-x` | number | `0` |  |
| `offset-y` | number | `0` |  |
| `layer` | string | `"default"` | Capa(s), separadas por coma. |
| `mask` | string | `""` | Capas con las que interactúa; "*" = todas. |
| `active` | boolean | `true` |  |
| `gravity-scale` | number | `1` |  |
| `max-speed` | number | `1200` | mín 0 |
| `max-fall` | number | `1200` | mín 0 |
| `continuous` | boolean | `false` | Swept AABB (no implementado en v1). |
| `name` | string | — | Para getComponent(name). |

## `<game-attack>`

Hitbox de ataque con cooldown.

Categoría: `combat`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `width` | number | `28` | mín 1 |
| `height` | number | `24` | mín 1 |
| `offset-x` | number | `0` |  |
| `offset-y` | number | `0` |  |
| `layer` | string | `"player-attack"` |  |
| `mask` | string | `"enemy"` |  |
| `active` | boolean | `true` |  |
| `gravity-scale` | number | `1` |  |
| `max-speed` | number | `1200` | mín 0 |
| `max-fall` | number | `1200` | mín 0 |
| `continuous` | boolean | `false` | Swept AABB (no implementado en v1). |
| `name` | string | — | Para getComponent(name). |
| `damage` | number | `1` | mín 0 |
| `cooldown` | number | `350` | mín 0 |
| `duration` | number | `120` |  |
| `reach` | number | `24` |  |
| `knockback` | number | `0` | mín 0 |

## `<game-pickup>`

Objeto recogible.

Categoría: `gameplay`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `width` | number | `32` | mín 1 |
| `height` | number | `32` | mín 1 |
| `offset-x` | number | `0` |  |
| `offset-y` | number | `0` |  |
| `layer` | string | `"pickup"` |  |
| `mask` | string | `"player"` |  |
| `active` | boolean | `true` |  |
| `gravity-scale` | number | `1` |  |
| `max-speed` | number | `1200` | mín 0 |
| `max-fall` | number | `1200` | mín 0 |
| `continuous` | boolean | `false` | Swept AABB (no implementado en v1). |
| `name` | string | — | Para getComponent(name). |
| `value` | number | `1` |  |
| `kind` | string | `"score"` |  |
| `once` | boolean | `true` |  |

## `<game-health>`

Puntos de vida con invulnerabilidad.

Categoría: `combat`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `max` | number | `1` | mín 1 |
| `invulnerability` | number | `0` | mín 0; ms tras recibir daño. |
| `start-full` | boolean | `true` |  |

## `<game-animation-state>`

Selecciona animaciones por estado.

Categoría: `gameplay`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `idle` | string | `"idle"` |  |
| `walk` | string | `"walk"` |  |
| `attack` | string | `"attack"` |  |
| `directions` | enum | `"4"` | valores: 2 \| 4 |
| `threshold` | number | `5` | mín 0 |

## `<game-player-controller>`

Control del jugador (movimiento y ataque).

Categoría: `game`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `speed` | number | `220` | mín 0 |
| `diagonal` | boolean | `true` |  |
| `attack-action` | string | `"attack"` |  |

## `<game-boss-ai>`

Comportamiento del jefe en tres fases.

Categoría: `game`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `speed` | number | `90` | mín 0 |
| `charge-speed` | number | `380` | mín 0 |
| `attack-cooldown` | number | `1800` | mín 0 |
| `telegraph` | number | `600` | mín 0 |
| `phase-2` | number | `0.66` | mín 0; máx 1 |
| `phase-3` | number | `0.33` | mín 0; máx 1 |
| `projectile-prefab` | string | `"./objects/projectile.json"` | URL |
| `projectile-count` | number | `5` | mín 1 |
| `target` | string | `"#player"` |  |

## `<game-projectile>`

Proyectil con tiempo de vida.

Categoría: `game`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `ttl` | number | `4000` | mín 1; ms de vida. |

## `<game-wall-visual>`

Rectángulo decorativo para paredes.

Categoría: `game`

| Atributo | Tipo | Defecto | Notas |
|---|---|---|---|
| `width` | number | `32` | mín 1 |
| `height` | number | `32` | mín 1 |
| `color` | color | `"#2a2538"` |  |
