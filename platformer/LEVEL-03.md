# Nivel 03 — el cierre vertical

Documento de referencia para `scenes/level-3.json`. Se carga directo con
`?scene=level-3` o al completar `level-2` y pulsar **Siguiente nivel**.

## Objetivo

- Nivel final vertical con una ruta principal universal y tres peces dorados.
- Los tres peces dorados se pueden recoger con cualquier gato.
- El naranja puede dashear; el negro se vuelve invulnerable con humo; el calicó planea.
- Al completar el nivel se muestra **¡Juego completado!** con el total de peces.

## Habilidades

Una sola acción (`J` o `Shift`) hace el poder del gato elegido:

| Gato | Habilidad | Efecto |
| --- | --- | --- |
| Naranja | `dash` | Impulso horizontal de ~74 px, congela la caída 0.16 s. Cooldown 0.45 s. |
| Negro | `smoke` | 2.5 s invulnerable a peligros. Cooldown extra 1.2 s. |
| Calicó | `glide` | Planeo controlable: ~150 px/s horizontal y caída lenta (~100 px/s) hasta aterrizar. |

## Mundo

| Propiedad | Valor |
| --- | --- |
| Tamaño | `2000 × 2000` |
| Gravedad | `1500` |
| Suelo base | `y = 1900`, alto `40` |
| Paredes | `24` de ancho, alto `2000` |
| Spawn del gato | `120 / 1860` |
| Meta | `1600 / 160` |
| Objetos | `77` |

## Zonas

| Zona | Altura aproximada | Qué prueba |
| --- | --- | --- |
| 1. Entrada | `y = 1900…1480` | Suelo, escalones y primer peligro |
| 2. Tramo B | `y = 1480…1060` | Escalera derecha, giro a la izquierda y peces |
| 3. Ascenso C | `y = 1060…640` | Escalera izquierda, humo y dash |
| 4. Planeo | `y = 720…560` | Repisa alta, hueco y acceso universal |
| 5. Torre final | `y = 660…160` | Zigzag derecho, techo y meta |

El nivel se recorre de abajo hacia arriba y alterna de lado: entrada a la derecha,
tramo B a la derecha, ascenso C a la izquierda, planeo a la derecha y torre final.

### 1. Entrada

El gato aparece en `120/1860`. La escalera `step-a1…a7` sube de `240/1840` a
`840/1480`, con peces en `280/1800`, `480/1680` y `680/1560`. En el suelo hay
`hazard-1` (`700/1876`), `milk-1` (`600/1876`) y `checkpoint-1` cerca del final de
la subida (`1000/1420`).

Al terminar la escalera se llega a `floor-1` (`920/1480`, `480 × 24`), con
`fish-04` y `fish-05`.

### 2. Tramo B

La escalera `step-b1…b5` sube hacia la derecha:

| Objeto | `x` / `y` | Tamaño |
| --- | --- | --- |
| `step-b1` | `1440/1420` | `80 × 60` |
| `step-b2` | `1540/1360` | `80 × 60` |
| `step-b3` | `1640/1300` | `80 × 60` |
| `step-b4` | `1740/1240` | `80 × 60` |
| `step-b5` | `1840/1180` | `80 × 60` |

Desde `step-b5` se salta hacia la izquierda a `step-b6` (`1700/1120`) y luego a
`step-b7` (`1640/1060`). `step-b6` está desplazado a `x = 1700` para dejar libre
el salto desde `step-b4`; con la posición anterior (`1740`) se bloqueaba la ruta.

En esta zona están `golden-smoke` (`1300/1440`), `hazard-smoke` (`1160/1440`),
`golden-dash` (`1320/1020`) y los peces `fish-06…fish-10`. La salida superior es
`floor-2-left` (`1000/1060`, `240 × 24`) y `floor-2-right` (`1400/1060`, `240 × 24`),
separadas por un hueco que se cruza con dash o por los bypass `bypass-2a/2b`
(`1180/1140` y `1300/1140`, `100 × 20`).

### 3. Ascenso C

La escalera `step-c1…c7` sube hacia la izquierda de `960/1000` a `360/640`.
En el camino están `checkpoint-2` (`1040/1000`), `fish-11…fish-14` y la salida
`floor-3` (`440/640`, `600 × 24`).

Sobre `floor-3` están `checkpoint-3` (`500/580`), `fish-15…fish-17` y `milk-2`
(`1120/1036`). Desde aquí se accede a la zona de planeo.

### 4. Planeo

`glide-ledge` (`1060/560`, `160 × 24`) queda sobre la izquierda y
`glide-landing` (`1440/720`, `240 × 24`) al otro lado del hueco. El calicó cruza
planeando; cualquier gato puede usar los bypass `bypass-3a/3b/3c` en `y = 800`
(`1060`, `1180` y `1300`, `100 × 20`).

`golden-glide` está en `1560/680`, sobre la zona de aterrizaje. No hay `glide-wall`:
la salida queda abierta para caminar o saltar.

### 5. Torre final

La escalera `step-r1…r8` sube en zigzag hacia la derecha y luego hacia la izquierda,
desde `1720/660` hasta `1380/240`. Arriba está `roof` (`1460/240`, `516 × 24`) y,
sobre ella, la meta `goal` (`1600/160`). En el ascenso están `fish-18…fish-21`.

## Recompensas y control

- `21` peces azules, `2` botellas de leche y `3` peces dorados
  (`golden-smoke`, `golden-dash`, `golden-glide`).
- Checkpoints en `1000/1420`, `1040/1000` y `500/580`.
- Peligros: `hazard-1` en el suelo de entrada y `hazard-smoke` en el tramo B.

## Progresión

Este es el último nivel de la cadena actual. Al tocar la meta se pausa el juego,
se muestran los peces acumulados y el título **¡Juego completado!**; no aparece
**Siguiente nivel**, solo **Jugar de nuevo** y **Salir**.

Al completar `level-2` y pulsar **Siguiente nivel**, se carga este nivel conservando
el gato elegido, la dificultad, las vidas restantes y los peces acumulados.

## Controles

- Mover: `A/D` o flechas.
- Saltar: `Espacio`, `W` o flecha arriba.
- Habilidad del gato: `J` o `Shift`.
- Atacar (fireball): `K`.
- Pausa `F2`, debug `F1`, paso `F3`.

## Verificación

```bash
python3 -m json.tool scenes/level-3.json
node tools/node-tests.mjs
python3 -m http.server 8000
# http://localhost:8000/platformer/?scene=level-3
```

Checklist manual:

1. Completar el nivel con naranja, negro y calicó **sin** usar la habilidad.
2. Subir la escalera B y saltar de `step-b4` a `step-b5`, luego a `step-b6` y `step-b7`.
3. Cualquier gato salta el muro de humo; el negro lo cruza caminando con humo.
4. Cualquier gato usa los bypass de planeo; el calicó cruza directo planeando.
5. Los tres peces dorados se recogen con cualquier gato.
6. Al completar el nivel aparece **¡Juego completado!** con el total de peces.
7. Al completar `level-2`, **Siguiente nivel** carga este nivel con el mismo gato,
   dificultad, vidas y peces.
