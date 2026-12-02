# Nivel 02 — tres poderes, una ruta

Documento de referencia para `scenes/level-2.json`. Se carga con `?scene=level-2` o al
completar `level-1` y pulsar **Siguiente nivel**; el juego arranca en `level.json`
(nivel 1) por defecto.

## Objetivo

- La **ruta principal es universal**: se completa con correr y saltar, sin usar la
  habilidad de ningún gato.
- Tres **bóvedas opcionales** con un pez dorado cada una, más un cuarto pez dorado
  (`golden-g`) sobre la repisa de planeo. Los poderes son atajos: los cuatro peces se
  pueden recoger con cualquier gato.
- El naranja puede dashear; el negro se vuelve invulnerable con humo; el calicó planea.

## Habilidades

Una sola acción (`J` o `Shift`) hace el poder del gato elegido:

| Gato | Habilidad | Efecto |
| --- | --- | --- |
| Naranja | `dash` | Impulso horizontal de ~74 px, congela la caída 0.16 s. Cooldown 0.45 s. |
| Negro | `smoke` | 2.5 s invulnerable a peligros. Cooldown extra 1.2 s. |
| Calicó | `glide` | Planeo controlable: ~150 px/s horizontal y caída lenta (~100 px/s) hasta aterrizar. |

Medidas de referencia del controlador: salto ~90 px de alto y ~138 px de alcance
horizontal a la misma altura.

## Mundo

| Propiedad | Valor |
| --- | --- |
| Tamaño | `5600 × 720` |
| Gravedad | `1500` |
| Suelo base | `y = 500`, alto `40` |
| Paredes | `24` de ancho, alto `720` |
| Objetos | `90` |

Suelo continuo en el patio (`x = 2300…4400`) para que la ruta principal nunca quede
debajo de una estructura baja.

## Zonas

| Zona | Rango `x` | Qué prueba |
| --- | --- | --- |
| 1. Entrada | `0…980` | Escalones y saltos cortos |
| 2. Puente | `980…1980` | Placas, puente reactivo y caída al vacío |
| 3. Patio de bóvedas | `2300…4540` | Dash, humo y planeo; ruta universal por el suelo |
| 4. Torre | `4800…5400` | Escalones de 60 px y meta |

### Bóveda dash (atajo naranja)

Pasarela cerrada con techo. El techo impide saltar; el piso tiene un hueco de `48` px
que solo cruza el dash. Los otros gatos caen al patio, pero pueden llegar al pez
dorado desde la derecha saltando desde `step-s1`.

| Objeto | `x` / `y` | Tamaño |
| --- | --- | --- |
| `step-d1…d3` | `2300/470`, `2380/440`, `2460/410` | `80 × 30` |
| `tunnel-left` | `2540/400` | `100 × 24` |
| hueco | `2640…2688` | `48` px |
| `tunnel-right` | `2688/400` | `112 × 24` |
| `dash-ceiling` | `2540/0` | `260 × 354` (techo macizo) |
| `golden-dash` | `2730/360` | pez dorado |

### Bóveda humo (atajo negro)

Repisa elevada con un muro de peligro bajo (`40` px). Cualquier gato puede saltarlo;
el humo permite cruzarlo caminando sin riesgo.

| Objeto | `x` / `y` | Tamaño |
| --- | --- | --- |
| `step-s1…s2` | `2820/470`, `2900/440` | `80 × 30` |
| `smoke-ledge` | `2980/400` | `420 × 24` |
| `hazard-smoke` | `3120/360` | `48 × 40` |
| `golden-smoke` | `3300/360` | pez dorado |

Salida: se cae al suelo del patio en `x = 3400` (sin volver a cruzar el peligro).

### Bóveda planeo (atajo calicó)

Repisa alta, foso de `400` px y plataforma de aterrizaje con pared al fondo para
frenar el planeo. El planeo cruza directo; para cualquier gato hay una escalera de
acceso por la izquierda (`glide-access-a/b`).

| Objeto | `x` / `y` | Tamaño |
| --- | --- | --- |
| `step-g1…g5` | `3480/430`, `3540/360`, `3600/290`, `3660/220`, `3720/150` | `60 × 20` |
| `glide-ledge` | `3780/120` | `160 × 24` |
| `golden-g` | `3840/80` | pez dorado extra sobre la repisa |
| foso | `3940…4340` | `400` px |
| `glide-access-a` | `4200/460` | `60 × 20` |
| `glide-access-b` | `4280/400` | `60 × 20` |
| `glide-landing` | `4340/400` | `200 × 24` |
| `glide-wall` | `4540/0` | `48 × 400` |
| `golden-glide` | `4380/360` | pez dorado |

### Ruta principal y torre

Desde `ground-hub` (`2300…4400`) se camina por el suelo, se salta `hazard-2`
(`4040/476`, `48 × 24`) y se sube la torre:

| Objeto | `x` / `y` |
| --- | --- |
| `ground-tower` | `4400/500` (`400 × 40`) |
| `v1…v5` | `4800/460`, `4920/400`, `5040/340`, `5160/280`, `5280/220` |
| `goal-platform` | `5400/160` (`176 × 24`) |
| `goal` | `5440/80` |

## Recompensas y control

- `21` peces azules, `2` botellas de leche y `4` peces dorados (tres de bóveda y
  `golden-g` sobre la repisa de planeo).
- Checkpoints en `2100`, `3440` y `4700` (todos sobre suelo firme).
- Peligros: `hazard-1` (`2220/476`) y `hazard-2` (`4040/476`) saltables por cualquier
  gato; `hazard-smoke` (`3120/360`, `48 × 40`) también se salta, y el humo permite
  cruzarlo caminando sin riesgo.

## Progresión

Al tocar la meta se pausa el juego y se muestra el total de peces. Como este nivel
tiene continuación, aparece el botón **Siguiente nivel**, que carga `level-3`
conservando el gato elegido, la dificultad, las vidas y los peces acumulados. El
nivel 3 es el final de la cadena y se documenta en `LEVEL-03.md`.

## Controles

- Mover: `A/D` o flechas.
- Saltar: `Espacio`, `W` o flecha arriba.
- Habilidad del gato: `J` o `Shift`.
- Atacar (fireball): `K`.
- Pausa `F2`, debug `F1`, paso `F3`.

## Verificación

```bash
python3 -m json.tool scenes/level-2.json
node tools/node-tests.mjs
python3 -m http.server 8000
# http://localhost:8000/platformer/?scene=level-2
```

Checklist manual:

1. Completar el nivel con naranja, negro y calicó **sin** usar la habilidad.
2. Naranja cruza la bóveda dash; los otros gatos caen al patio y llegan al pez
   dorado desde la derecha saltando desde `step-s1`.
3. Cualquier gato salta el muro de humo; el negro lo cruza caminando con humo.
4. Cualquier gato sube por `glide-access-a/b`; el calicó cruza directo planeando.
5. `J`/`Shift` activan dash, humo o planeo según el gato elegido.
6. Negro y calicó no pueden dashear; el naranja no puede fumar ni planear.
7. Completar el nivel muestra **Siguiente nivel** y carga `level-3` con el mismo
   gato, dificultad, vidas y peces acumulados.
8. Checkpoints, respawn por peligro y puente reactivo siguen funcionando.
9. Los 4 peces dorados se pueden recoger con cualquier gato.

## Limitaciones

- Las compuertas se verificaron con simulaciones headless; conviene una pasada visual
  final en navegador (F1) para confirmar los márgenes.
- El ataque con fireball no destruye nada; no se usa como mecánica de nivel.
- El nivel incluye enemigos y obstáculos terrestres del sistema de dificultad; no hay
  plataformas móviles ni one-way.
