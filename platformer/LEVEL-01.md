# Nivel 01 — diseño y contrato

Documento de referencia para el nivel que vive en `scenes/level.json`. La demo se juega
con el gato naranja; las ramas de habilidad del gato negro y del calicó quedan
reservadas hasta que existan sus movimientos.

## Objetivo

- Ruta principal universal, sin habilidades especiales.
- Recompensas coleccionables y dos puntos de control.
- Tres ramas opcionales con un pez dorado cada una.

## Mundo

| Propiedad | Valor |
| --- | --- |
| Tamaño | `3400 × 720` |
| Gravedad | `1500` |
| Suelo base | `y = 500`, alto `40` |
| Paredes | `24` de ancho, alto `720` |
| Objetos aproximados | `64` (el motor resuelve colisiones en O(n²)) |

Paredes:

- `wall-left`: `x = 0`.
- `wall-right`: `x = 3376`.

## Zonas

| Zona | Objetos | Qué prueba |
| --- | --- | --- |
| 1. Entrada | `ground-left`, `step-L1`, `step-L2` | Movimiento y saltos cortos |
| 2. Hueco y puente | `ground-right`, `bridge-0…7`, `plate-L`, `plate-R` | Riesgo, placas y puente reactivo |
| 3. Hub | `ground-hub`, `main-a`, `main-b`, `main-c` | Saltos a distinta altura y rama de doble salto |
| 4. Patio | `ground-hub-2`, `dash-ledge` | Rama de dash |
| 5. Torre | `v1` … `v5`, `glide-ledge`, `goal` | Escalada final y meta |

### Ruta principal

Coordenadas en píxeles; losas de `128 × 24` salvo donde se indique.

| Objeto | `x` | `y` | Notas |
| --- | --- | --- | --- |
| `ground-hub` | `1600` | `500` | Losa de `320 × 40` |
| `main-a` | `1960` | `440` | Salto vertical de `60` |
| `main-b` | `2120` | `500` | Bajada; base de la rama de doble salto |
| `main-c` | `2290` | `440` | Salto de `60` |
| `ground-hub-2` | `2460` | `500` | Losa de `240 × 40` |
| `v1` | `2740` | `440` | Inicio de la torre |
| `v2` | `2860` | `380` | Salto de `60` |
| `v3` | `2980` | `320` | Salto de `60` |
| `v4` | `3100` | `260` | Salto de `60` |
| `v5` | `3220` | `200` | Meta |
| `goal` | `3248` | `120` | Trigger de `72 × 80` |

## Recompensas

- `20` peces azules (`pez.json`, `kind: score`).
- `2` botellas de leche (`leche.json`, `kind: heal`).
- `3` peces dorados (`pez-dorado.json`, `kind: collectible`).

La leche está en `x = 1350` y `x = 2600`, sobre el suelo. Los peces azules están
repartidos por la entrada, el puente, el hub, el patio y la torre.

## Puntos de control y meta

| Objeto | `x` | `y` | Layer del trigger |
| --- | --- | --- | --- |
| `checkpoint-1` | `1240` | `440` | `checkpoint` |
| `checkpoint-2` | `2500` | `440` | `checkpoint` |
| `goal` | `3248` | `120` | `goal` |

Los tres usan componentes de reglas del juego: `game-checkpoint`, `game-goal` y
`game-hazard` (extienden `pyrus-trigger`). `game-checkpoint` guarda la posición del
jugador como nuevo respawn; `game-goal` emite `level-complete` (pausa y muestra el HUD
de fin); `game-hazard` devuelve al jugador a su respawn. Al completar este nivel
aparece **Siguiente nivel** y se carga `level-2` con el mismo gato y los peces
acumulados.

## Ramas de habilidad

Son opcionales y cada una tiene un pez dorado. La ruta principal no depende de ellas.

| Rama | Objeto | `x` / `y` | Pez dorado | Estado |
| --- | --- | --- | --- | --- |
| Dash | `dash-ledge` (`96 × 24`) | `2532` / `380` | `golden-dash` en `2580` / `400` | Prueba manual cerrada |
| Doble salto | `high-ledge` (`96 × 24`) | `2140` / `355` | `golden-jump` en `2188` / `270` | Reservada; falta el movimiento del gato negro |
| Planeo | — | — | `golden-glide` en `3200` / `125` | Sin plataforma dedicada; el pez queda como recompensa de la torre |

`dash-ledge` está a `114` px del borde de `main-c` y a `60` px por encima. En el papel,
un salto normal alcanza unos `109` px a esa altura, así que el hueco queda fuera del
salto normal pero se cubre con salto + dash. La prueba manual de salto + dash se da
por cerrada. Las otras dos ramas siguen reservadas hasta que existan sus movimientos;
sus posiciones registradas arriba reflejan la escena actual.

## Contrato de componentes

- Plataformas: `mask-collision` (`layer: world`, `mask: player`) + `game-platform-visual`.
- Recompensas: `game-pickup` (`layer: pickup`, `mask: player`) + visual.
- Checkpoints, meta y peligros: `game-checkpoint` / `game-goal` / `game-hazard`
  (extienden `pyrus-trigger`) + visual; capas `checkpoint`, `goal` y `hazard`.
- El gato conserva `pyrus-character-body`; las plataformas son sólidos estáticos.
- No hay plataformas one-way, pendientes ni móviles.
- Los prefabs nuevos están en `objects/` y la escena los referencia con `use`.

`game-pickup` no forma parte del platformer original: se registra importando
`demo/js/gameplay.js` desde `js/main.js`. El componente emite el evento `picked`; no
incluye HUD ni puntaje.

## Archivos

- `scenes/level.json`: fuente de verdad del nivel.
- `objects/suelo-320.json`, `suelo-240.json`: suelos del hub.
- `objects/plataforma-128.json`, `plataforma-96.json`: losas de la ruta y las ramas.
- `objects/pez.json`, `pez-dorado.json`, `leche.json`: recompensas.
- `objects/checkpoint.json`, `meta.json`, `peligro.json`: triggers placeholder.
- `js/game.js`: controlador del gato, animación y visual de plataformas.
- `js/reactive.js`: placas, puente y respawn.
- `js/main.js`: sistemas, cámara y carga de la escena.

## Ejecutar y verificar

```bash
python3 -m http.server 8000
# http://localhost:8000/platformer/
```

Controles: A/D o flechas para moverte, Espacio/W para saltar, J/Shift para la
habilidad del gato (dash del naranja, humo del negro, planeo del calicó), K para
atacar, F1 debug, F2 pausa, F3 paso a paso. Con el cambio de habilidades, la rama
`dash-ledge` de este nivel ahora solo la puede completar el gato naranja.

Checklist manual:

1. Llegar al final sin usar dash.
2. Probar `dash-ledge` con salto + dash.
3. Confirmar que los peces desaparecen y que `picked` se emite.
4. Revisar que el puente reactivo sigue funcionando.
5. Confirmar que el gato reaparece al caer en el hueco.
6. Revisar que no se puede atravesar `wall-right`.

## Limitaciones conocidas

- La selección de gato, dificultad y vidas se agregó después y vive en `js/menu.js` y
  `js/main.js`; este documento describe el nivel, no el HUD.
- La rama de dash necesita una pasada de tuning en navegador para confirmar que el
  salto normal no llega asomándose por el borde.
- `html-scene.html` es un ejemplo mínimo y no replica este nivel.

## Puente en ambas direcciones

El derrumbe arranca **desde el lado de la última placa pisada** (`lastEntryX`): si
cruzás de izquierda a derecha cae desde la placa izquierda y viceversa, así siempre
desaparece detrás de quien cruza. Hay un `hazard` de ejemplo (48×24) en `x = 1500`;
se salta con un salto normal y, al tocarlo, devuelve al checkpoint.
