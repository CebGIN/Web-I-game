# Memoria de diseño — Motor de componentes y micro-aventura

> Documento de contexto y decisiones. Sirve para que cualquier integrante (o agente)
> entienda **qué** se va a construir, **por qué** y **qué se descartó**, sin tener que
> reconstruir la conversación de diseño.

| Campo | Valor |
|---|---|
| Curso | Web I |
| Entrega | Asignación 3 (continuación de la Asignación 2) |
| Equipo | 3 integrantes (los mismos de la A2) |
| Duración estimada | 2–3 semanas (fecha exacta a confirmar) |
| Stack | HTML5, CSS3, JavaScript ES2022, Canvas 2D, Custom Elements, Shadow DOM |
| Restricciones | Sin frameworks, sin dependencias, sin build |
| Serving | HTTP (los módulos ES no funcionan desde `file://`) |
| Estado | Diseño cerrado; implementación pendiente |
| Fecha de esta memoria | 2026-10-22 |

## Índice

1. [Resumen ejecutivo](#1-resumen-ejecutivo)
2. [Contexto y punto de partida](#2-contexto-y-punto-de-partida)
3. [Objetivos y no objetivos](#3-objetivos-y-no-objetivos)
4. [Decisiones de diseño](#4-decisiones-de-diseño)
5. [Arquitectura general](#5-arquitectura-general)
6. [Modelo de ejecución](#6-modelo-de-ejecución)
7. [Modelo de entidades y componentes](#7-modelo-de-entidades-y-componentes)
8. [Escenas, prefabs y recursos](#8-escenas-prefabs-y-recursos)
9. [El juego](#9-el-juego)
10. [Editor](#10-editor)
11. [Alcance y prioridades](#11-alcance-y-prioridades)
12. [Equipo y cronograma](#12-equipo-y-cronograma)
13. [Riesgos](#13-riesgos)
14. [Decisiones abiertas](#14-decisiones-abiertas)
15. [Glosario](#15-glosario)

---

## 1. Resumen ejecutivo

La Asignación 3 expande la demo de la A2 hacia un **motor de componentes reutilizable**
y un juego corto. La arquitectura elegida es un **ECS híbrido, nativo del DOM**:

- `<game-world>` es el orquestador: un solo `requestAnimationFrame`, paso fijo para
  simulación y sistemas globales en JavaScript.
- `<game-object>` es la entidad y el `Transform` (posición `x`, `y`, pivote superior
  izquierda, `y` hacia abajo).
- Los **componentes** son custom elements hijos directos del `game-object`
  (`game-character-body`, `game-trigger`, `animated-sprite`, `game-health`, …).
- Los **sistemas** son módulos JS que se registran en el mundo
  (`PhysicsSystem`, `CollisionSystem`, `CombatSystem`, `CameraSystem`, `RenderSystem`).
- Los **componentes tienen lógica local** (hooks) y los **sistemas resuelven lo global**
  (colisiones, cámara, combate). Es el híbrido acordado.
- Las escenas y los prefabs comparten un mismo formato JSON, estilo *PackedScene* de
  Godot. Los recursos (sprite sheets + animaciones) viven separados y son reutilizables.
- Todo el formato está pensado para un **editor model-first** que importe/exporte JSON.

El juego es una **micro-aventura top-down con un jefe final**. Una arena, movimiento en
4/8 direcciones, ataque, vida, tres ataques de jefe y condición de victoria/derrota. Sin
gravedad: colisiones AABB puras, que es lo que la cursada va a trabajar.

---

## 2. Contexto y punto de partida

La Asignación 2 entregó:

- `<animated-sprite>`: Web Component vanilla que carga un sprite sheet, recorta celdas
  con `drawImage`, reproduce animaciones nombradas, espeja, escala y emite eventos.
- Una demo de plataformas con teclado, gravedad, salto y cámara.
- Documentación de API y decisiones en `README.md` y `docs/animated-sprite.md`.

La A2 dejó explícitamente **fuera de alcance** enemigos, niveles, puntaje, vidas,
pantallas, sonido y guardado. La A3 los recupera parcialmente.

El profesor anunció que la A3 será un juego y que explicará colisiones, pero todavía no
lo hizo. Por eso el diseño **aísla la colisión detrás de un sistema** y no depende de una
implementación particular: si su enfoque difiere, se cambia `CollisionSystem` sin tocar
componentes ni escenas.

---

## 3. Objetivos y no objetivos

### Objetivos

- Construir una **suite de componentes** reutilizable, documentada y desacoplada del juego.
- Separar datos, comportamiento local y sistemas globales.
- Escenas declarativas en HTML y serializables en JSON.
- Un formato de escena/prefab único y compatible con un editor.
- Un juego corto, jugable y **defendible**: una arena, un jefe, victoria/derrota.
- Reutilizar `<animated-sprite>` como componente visual, sin reescribirlo.
- Mantener el estilo de la A1/A2: vanilla, auto-registro, API documentada, HTTP.

### No objetivos

- ECS puro de alto rendimiento (arquetipos, SoA, workers).
- Motor 3D, WebGL, físicas realistas.
- Editor visual completo con drag-and-drop o tilemap (queda como extensión).
- Guardado de partida en `localStorage` (no es prioridad).
- Multijugador, sonido, narrativa extensa.
- Muchos niveles o contenido masivo.

---

## 4. Decisiones de diseño

| ID | Decisión | Alternativas descartadas |
|---|---|---|
| D01 | ECS híbrido nativo del DOM | ECS puro; GameObject/Component con clases |
| D02 | Componentes = custom elements en light DOM; sistemas = módulos JS | Sistemas como elementos HTML; componentes en Shadow DOM |
| D03 | Mundo plano (Opción C): sin `game-object` anidados | Opción A con wrappers; Opción B con Shadow DOM |
| D04 | Híbrido: hooks locales en componentes + sistemas globales | Todo en componentes; todo en sistemas |
| D05 | `<game-world>` orquesta, un solo `rAF`, paso fijo 60 Hz | Un `rAF` por componente; loop en un objeto JS externo |
| D06 | Taxonomía de cuerpos: static / character / rigid / trigger | `velocity` + `collider` como componentes separados |
| D07 | Reutilizar `<animated-sprite>`; `<static-sprite>` con base compartida; pivote superior izquierda | Wrapper `game-sprite`; duplicar el componente; pivote centro-abajo |
| D08 | Escena y prefab comparten formato (PackedScene) | Formatos distintos; prefabs solo en JS |
| D09 | Recursos de sprite separados de la escena | Animaciones embebidas en cada `animated-sprite` |
| D10 | JSON con `type` + `attrs` + `components` + `children` | JSON semántico (`components: { sprite: … }`); JSON con atributos planos |
| D11 | `static schema` por componente como fuente única | Esquemas duplicados en loader/editor; validación ad-hoc |
| D12 | Editor model-first; P1 editor de sprites + inspector de escena | Edición directa del DOM; editor visual completo desde el inicio |
| D13 | Juego: micro-aventura top-down con jefe; sin gravedad | Plataformas con combate; puzzle; shooter |
| D14 | Vanilla, sin build, servido por HTTP | Bundler, TypeScript, framework |

### D01 — ECS híbrido nativo del DOM

**Decisión.** Las entidades son elementos `<game-object>`; los componentes son custom
elements; los sistemas son módulos JS que iteran el mundo.

**Motivo.** Aprovecha lo aprendido en la A2 (Web Components), deja la escena visible en
el HTML y en DevTools, y evita la complejidad de un ECS data-oriented. La composición
resuelve los mismos problemas que Unity/Godot sin herencia.

**Costo.** El DOM es el registro de componentes: hay que cuidar consultas, orden y
performance. Para decenas de entidades es más que suficiente.

### D02 — Componentes en light DOM, sistemas en JS

**Decisión.** Los componentes son hijos directos del `game-object` en light DOM. Los
sistemas no son elementos: se registran con `world.use(...)`.

**Motivo.** El light DOM permite que el mundo consulte entidades y componentes con
`querySelector`, y que el editor inspeccione el árbol. Los sistemas como elementos HTML
mezclan entidades con procesos globales y hacen depender el orden del DOM.

### D03 — Mundo plano (Opción C)

**Decisión.** En esta entrega no hay `game-object` anidados. Todos los `game-object` son
hijos directos de `<game-world>`; los componentes son hijos directos del `game-object`.

**Motivo.** Evita mezclar dos conceptos en el mismo nivel del DOM (hijos-entidad vs
hijos-componente), reduce el alcance y simplifica el editor y el JSON.

**Puerta abierta.** Si el juego necesitara objetos compuestos, se migra a la Opción A:
`<game-components>` + `<game-children>` (simetría) y cálculo de transforms jerárquicos.
Los componentes no cambiarían; solo el loader y el Transform.

**Consecuencia.** El campo `children` existe en el esquema JSON pero en v1 solo se usa
bajo `game-world`. Un `game-object` con `children` es un error de validación.

### D04 — Híbrido de comportamiento

**Decisión.** Los componentes pueden implementar `fixedUpdate`, `update` y `lateUpdate`
para lógica local. Los sistemas resuelven lo transversal: input, física, colisión,
combate, cámara y render.

**Motivo.** Es la forma más natural de escribir un controller o una IA sin convertir cada
componente en un sistema. El orden global queda garantizado por el scheduler.

### D05 — `<game-world>` como orquestador

**Decisión.** `<game-world>` corre un único `rAF`, acumula tiempo y ejecuta pasos fijos
de simulación. `animated-sprite` conserva su `rAF` interno, pero el mundo lo pausa y
reanuda.

**Motivo.** Un solo reloj, orden determinista y control de pausa. Evita que cada
componente tenga su propio loop.

### D06 — Taxonomía de cuerpos

**Decisión.** Se reemplazan `velocity` + `collider` por cuerpos especializados:

- `<game-static-body>`: sólido inmóvil.
- `<game-character-body>`: sólido movido por su controller; el sistema integra y resuelve.
- `<game-rigid-body>`: sólido integrado por física (proyectiles, cajas).
- `<game-trigger>`: sensor, no resuelve; emite eventos.

**Motivo.** Modela mejor las decisiones de movimiento y evita que la física tenga que
adivinar si una entidad es jugador, enemigo o proyectil. `velocity` pasa a ser una
propiedad del cuerpo; “grounded” pasa a ser un flag del cuerpo.

**Alcance.** `static`, `character` y `trigger` son P0. `rigid` se implementa con la misma
base y se usa para proyectiles si hace falta; no se agregan fuerzas ni fricción reales.

### D07 — Sprites

**Decisión.** `<animated-sprite>` se usa directo como componente visual. Se extrae una
base `SpriteSheetElement` (carga, recorte, escala, flip, offsets) y se agrega
`<static-sprite>` para elementos sin animación. El pivote del `game-object` es la
esquina superior izquierda.

**Motivo.** Reutiliza el entregable de la A2, mantiene una sola tubería de render y evita
duplicar la carga/recorte. La variante estática demuestra composición y ahorra el `rAF`.

### D08 — Escena y prefab unificados

**Decisión.** Un archivo `game-scene` describe un subárbol. Si la raíz es `game-world`, se
carga como escena; si es `game-object`, se instancia como prefab. `scene-instance` permite
insertar un prefab dentro de una escena y pisar atributos de su raíz.

**Motivo.** Es el modelo *PackedScene* de Godot: un solo formato, dos usos. Reduce el
código del loader y del editor.

### D09 — Recursos separados

**Decisión.** Las animaciones y el sprite sheet viven en un `sprite-resource` JSON. La
escena referencia `"resource": "player"`.

**Motivo.** Reutilización y editor: el editor de sprites edita el recurso, no cada
instancia. El juego resuelve el recurso por id.

### D10 — Forma del JSON

**Decisión.** Cada nodo es
`{ "type", "attrs", "components"?, "children"?, "resource"? }`. Los componentes no tienen
hijos. `scene-instance` es un nodo especial.

**Motivo.** Se mapea 1:1 a `document.createElement` + atributos, pero separa
explícitamente componentes de entidades. Es genérico para el editor y legible a mano.

### D11 — Schema por componente

**Decisión.** Cada clase de componente declara `static schema` con atributos, tipos,
defaults y metadatos. El loader valida, el serializer exporta y el editor genera el
inspector con esa misma información.

**Motivo.** Una sola fuente de verdad. Sin esto, el editor y el runtime se desincronizan.

### D12 — Editor model-first

**Decisión.** El editor edita un modelo JSON y previsualiza instanciándolo con el mismo
runtime. No edita el DOM vivo. Alcance P1: editor de sprites + inspector de escena plano.
P2: edición visual/drag-and-drop, tilemap, undo/redo avanzado.

**Motivo.** Round-trip confiable, undo/redo posible y menos acoplamiento. El formato se
diseña desde el inicio para soportarlo, aunque la UI completa quede para después.

### D13 — El juego

**Decisión.** Micro-aventura top-down con un jefe final. Una arena, sin gravedad,
colisiones AABB. Victoria al derrotar al jefe; derrota al perder toda la vida.

**Motivo.** Es un paso más allá del plataformero sin la complejidad de un motor de
plataformas con saltos, coyote time y one-way platforms. Ejercita cuerpos, triggers,
IA, salud, escenas, prefabs y editor.

### D14 — Restricciones

**Decisión.** JavaScript vanilla, módulos ES, sin dependencias ni build. Se sirve por
HTTP. Los componentes se auto-registran al importarse.

---

## 5. Arquitectura general

```mermaid
flowchart TD
    HTML[HTML declarativo] --> WORLD[game-world]
    JSON[Escenas / Prefabs JSON] --> LOADER[SceneLoader]
    EDITOR[Editor model-first] --> JSON
    RES[Sprite resources JSON] --> REG[ResourceRegistry]
    LOADER --> REG
    LOADER --> WORLD
    WORLD --> ENT[game-object · entidad + Transform]
    ENT --> COMP[Componentes · custom elements]
    WORLD --> SYS[Sistemas JS]
    SYS --> COMP
    COMP --> SPR[animated-sprite / static-sprite]
    WORLD --> CAM[CameraSystem]
    WORLD --> RENDER[RenderSystem · DOM/CSS]
    CAM --> RENDER
```

Capas:

1. **Runtime del mundo:** `<game-world>`, scheduler, sistemas, input, eventos.
2. **Entidades y componentes:** `<game-object>` + componentes custom elements.
3. **Presentación:** `<animated-sprite>`, `<static-sprite>`, CSS transforms, cámara.
4. **Datos:** escenas, prefabs y recursos JSON.
5. **Herramientas:** editor de sprites, inspector de escenas, debug overlay.

---

## 6. Modelo de ejecución

Un solo `rAF` en `<game-world>`. El tiempo real se acumula y se ejecutan pasos fijos de
`1 / fixedHz` (60 Hz por defecto), con un máximo de pasos por frame para evitar la
“spiral of death”.

Pipeline de un paso de simulación:

| Fase | Quién | Ejemplo |
|---|---|---|
| input | sistemas (`InputSystem`) | teclas → acciones |
| fixedUpdate | componentes | controllers y boss AI escriben `velocity` |
| fixedUpdate | sistemas | `PhysicsSystem`, `CollisionSystem`, `CombatSystem` |
| update | componentes | timers, animación, invulnerabilidad |
| update | sistemas | lógica global de gameplay |
| lateUpdate | componentes | lo que depende de la posición final |
| lateUpdate | sistemas | `CameraSystem`, `RenderSystem` |
| render | sistemas | culling, debug |
| flush | world | destrucción diferida, limpieza de eventos |

Reglas:

- Los componentes **no** crean su propio loop.
- `animated-sprite` conserva su `rAF`, pero el mundo lo pausa/reanuda.
- La destrucción es diferida: `world.destroy(entity)` marca y se libera al final del paso.
- `world.step(dt)` permite pausa, avance frame a frame y tests sin `rAF`.
- `document.hidden` detiene la simulación y reinicia el acumulador al volver.

---

## 7. Modelo de entidades y componentes

### Entidad

`<game-object>`:

- `x`, `y` (números, píxeles), `rotation` (grados), `scale`, `z-index`, `hidden`, `id`.
- Aplica `style.transform = translate(x px, y px) rotate(...) scale(...)`.
- Es `position: absolute` y pivote superior izquierda.
- Contiene componentes como hijos directos. **No** contiene otros `game-object`.
- Expone `components`, `getComponent(name)`, `body`, `sprite`, `health`, `addComponent`,
  `removeComponent`, `world`.

### Componente

Un custom element que extiende `GameComponent`:

- Datos en atributos/propiedades; el estado runtime puede vivir en propiedades.
- Implementa hooks opcionales: `onAttach`, `onDetach`, `fixedUpdate`, `update`,
  `lateUpdate`, `dispose`.
- Declara `static schema`.
- Es plano: no contiene otros componentes. Puede usar Shadow DOM internamente.
- Se registra automáticamente con el `game-object` al conectarse.

### Sistema

Un módulo JS registrado con `world.use(system)`:

- Tiene `name`, `stage` (`input`, `fixedUpdate`, `update`, `lateUpdate`, `render`) y
  `order`.
- Implementa `init`, `fixedUpdate`, `update`, `lateUpdate`, `render`, `dispose`.
- Trabaja sobre `world.entities`, no sobre un componente en particular.
- No conoce el juego salvo los sistemas específicos de gameplay.

### Comunicación

- **Por frame / datos:** acceso directo a componentes (`entity.body.velocity`,
  `entity.sprite.play(...)`).
- **Señales:** eventos DOM que burbujean (`trigger-enter`, `health-change`, `died`,
  `picked`, `scene-loaded`).
- **Estado global:** recursos del mundo (`world.resources`, `world.input`,
  `world.events`, `world.camera`).
- Un componente no busca a otro por `querySelector` en cada frame; el `game-object` le
  da acceso directo a sus hermanos.

### Catálogo de componentes

**Motor y gameplay reutilizable**

| Tag | Rol |
|---|---|
| `<game-object>` | Entidad + Transform. |
| `<game-static-body>` | Sólido inmóvil (paredes). |
| `<game-character-body>` | Sólido movido por su controller; expone `velocity` y flags. |
| `<game-rigid-body>` | Sólido integrado por física (proyectiles, cajas). |
| `<game-trigger>` | Sensor genérico; emite `trigger-enter` / `trigger-exit`. |
| `<game-attack>` | Trigger especializado con daño, cooldown y knockback. |
| `<game-pickup>` | Trigger especializado que consume el objeto y emite `picked`. |
| `<game-health>` | HP, daño, curación, invulnerabilidad y `died`. |
| `<game-animation-state>` | Elige animación y `flip` según velocidad/ataque. |
| `<animated-sprite>` | Sprite animado (A2), con soporte de `resource`. |
| `<static-sprite>` | Sprite estático de una celda, sin `rAF`. |

**Capa de juego (no engine)**

| Tag / módulo | Rol |
|---|---|
| `<game-player-controller>` | Input → `velocity` + ataque. |
| `<game-boss-ai>` | Máquina de estados, fases y ataques del jefe. |
| `game-projectile` (módulo) | TTL, impacto y destrucción de proyectiles. |
| `hud.js` | Corazones, barra del jefe, pausa/victoria/derrota. |

Los sistemas (`InputSystem`, `PhysicsSystem`, `CollisionSystem`, `CombatSystem`,
`CameraSystem`, `RenderSystem`, `DebugSystem`) no son componentes: se registran con
`world.use(...)`.

---

## 8. Escenas, prefabs y recursos

Resumen; la especificación completa está en [`engine-spec.md`](./engine-spec.md).

- **Escena:** raíz `game-world` + `children` planos de `game-object`.
- **Prefab:** raíz `game-object` + `components`; se inserta con `scene-instance`.
- **Recurso de sprite:** `format: "sprite-resource"` con `src`, `cellWidth`,
  `cellHeight` y `animations`; se referencia con `"resource": "player"`.
- **Loader:** valida, precarga recursos, hidrata a un `DocumentFragment` y hace swap
  atómico; cachea escenas/prefabs y detecta ciclos.
- **IDs y referencias:** `id` único en el mundo cargado; `world.resolve('#id')`.
- **Round-trip:** `world.toJSON()` exporta de forma determinista y preserva campos
  desconocidos.
- **Editor:** modelo JSON → preview con el mismo loader; inspector generado por schemas.

---

## 9. El juego

### Concepto

Micro-aventura top-down con un jefe. Una arena cerrada, cámara con scroll, combate
cuerpo a cuerpo y proyectiles.

### Jugador

- Movimiento en 4 u 8 direcciones, sin gravedad.
- Ataque con espada: un trigger activo durante pocos milisegundos, con cooldown.
- 5 corazones, invulnerabilidad breve y knockback.
- Animaciones por dirección: `idle-down/up/side`, `walk-down/up/side`,
  `attack-side` (o por dirección).
- `flip` para el lado izquierdo.

### Jefe

- Cuerpo `game-character-body` + `game-health` + `game-boss-ai`.
- Tres ataques:
  1. Emboscada/embestida hacia el jugador.
  2. Abanico de proyectiles (prefab instanciado).
  3. Golpe AoE telegrafiado (trigger grande).
- Tres fases según HP (100–67 %, 66–34 %, 33–0 %), con más velocidad o más proyectiles.
- Barra de vida en el HUD y telegrafía visual clara.

### Condiciones

- **Victoria:** HP del jefe en 0 → `boss-defeated` → pantalla de victoria.
- **Derrota:** HP del jugador en 0 → `player-died` → pantalla de derrota.
- **Reinicio:** `world.loadScene('./scenes/arena.json')` sin recargar la página.
- **Pausa:** `Escape`/`P`; el mundo se pausa y los sprites también.

### Fuera del MVP

- Segunda sala, minions, llave/puerta, guardado, sonido, múltiples jefes.
- La escena de la A2 como demo secundaria (decisión abierta).

---

## 10. Editor

- **Model-first:** el editor edita JSON, no el DOM vivo.
- **Editor de sprites (P1):** cargar imagen, definir tamaño de celda, ver grilla,
  seleccionar frames por animación, previsualizar, importar/exportar `sprite-resource`.
- **Inspector de escena (P1):** cargar escena, árbol plano de entidades, seleccionar,
  editar atributos con formularios generados por `static schema`, agregar/quitar
  componentes, exportar.
- **Preview:** instancia el modelo con el mismo loader, en modo pausado.
- **P2:** drag-and-drop, undo/redo completo, editor de tilemaps, validación inline.
- **Persistencia:** File System Access API si está disponible; si no, `<input type=file>`
  + descarga.

---

## 11. Alcance y prioridades

### P0 — Sin esto no hay entrega

- Motor: `<game-world>`, `<game-object>`, scheduler, input, sistema de sprites.
- Bodies `static`, `character`, `trigger` y colisión AABB.
- Jugador con movimiento, ataque, salud e invulnerabilidad.
- Jefe con 3 ataques, 3 fases, victoria/derrota/reinicio.
- Una arena jugable.
- Documentación y README.

### P1 — Lo que hace fuerte la entrega

- Loader JSON de escenas y prefabs + recursos de sprite.
- Editor de sprites.
- Inspector de escena.
- Debug overlay (AABB, FPS, pausa/step).
- Tests del motor.

### P2 — Stretch

- Segunda sala, minions, llave/puerta.
- Escena de la A2 como demo secundaria.
- `game-rigid-body` con proyectiles físicos.
- Drag-and-drop y tilemap en el editor.

---

## 12. Equipo y cronograma

### Reparto sugerido (sin silos)

- **A:** núcleo del motor, `GameWorld`, `GameObject`, scheduler, sprites/render.
- **B:** física/colisión, loader JSON, recursos, editor.
- **C:** player, combate, boss AI, HUD, arte y documentación.

Todos integran, testean y preparan la defensa.

### Semanas

**Semana 1**

- Motor mínimo + movimiento + render con `animated-sprite`.
- Bodies, colisión AABB, paredes, triggers.
- Loader JSON + recurso de sprite + primera escena.

**Semana 2**

- Ataque, salud, invulnerabilidad, feedback.
- Boss AI y proyectiles.
- Victoria/derrota/reinicio + HUD.
- Editor de sprites.

**Semana 3 (buffer)**

- Inspector de escena, tests, docs, pulido, ensayo de defensa.
- Stretch.

> El plan está dimensionado para 3 semanas. Con 2 semanas, el editor pasa a P2 y se
> recorta a una sola fase del jefe.

---

## 13. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| El editor consume el tiempo del juego | Entrega incompleta | P0 primero; el formato se diseña para el editor, la UI espera |
| Arte insuficiente (4 direcciones + jefe) | Se ve pobre | Placeholders primero; un solo estilo pixel-art; el editor de sprites ayuda |
| Doble `rAF` (sprite vs mundo) | La animación sigue en pausa | `RenderSystem` pausa/reanuda sprites; `animated-sprite.pause()` |
| Colisión con tunneling | Atraviesa paredes | Paso fijo 60 Hz, límite de velocidad; swept opcional para `rigid` |
| El profe plantea otro enfoque de colisiones | Retrabajo | `CollisionSystem` aislado; componentes no conocen el algoritmo |
| Sobrecarga de DOM | Caída de FPS | Límite de entidades/proyectiles, culling, no leer layout por frame |
| Round-trip del editor rompe JSON | Archivos inconsistentes | Serialización determinista, preservar desconocidos, tests |
| Scope creep (más salas, sonido, guardado) | No se termina | P0/P1/P2 explícitos; una arena pulida vale más que tres a medias |

---

## 14. Decisiones abiertas

1. Fecha exacta de entrega y disponibilidad semanal.
2. ¿Se conserva la escena de la A2 como demo secundaria?
3. ¿Ataques exactos del jefe? (embestida + proyectiles + AoE es la propuesta)
4. ¿El editor queda en P1 (sprite + inspector) o se recorta?
5. ¿Quién hace el arte y con qué nivel de detalle?
6. ¿Se usa `game-rigid-body` en el MVP o solo `character`/`static`/`trigger`?
7. ¿El profesor espera algún entregable o formato particular de colisiones?

---

## 15. Glosario

| Término | Significado |
|---|---|
| **Entidad** | `<game-object>`; nodo del mundo con Transform. |
| **Componente** | Custom element hijo de una entidad; datos + hooks locales. |
| **Sistema** | Módulo JS que procesa el mundo en una fase del frame. |
| **Body** | Componente que define forma, capa y comportamiento físico. |
| **Trigger** | Sensor sin respuesta física; emite eventos de entrada/salida. |
| **Escena** | Archivo `game-scene` con raíz `game-world`. |
| **Prefab** | Archivo `game-scene` con raíz `game-object`, instanciable. |
| **Recurso** | JSON reutilizable (por ahora, `sprite-resource`). |
| **Hidratar** | Convertir JSON en elementos DOM y registrarlos. |
| **Paso fijo** | Simulación con `dt` constante (1/60 s). |
| **Pivote** | Origen del Transform; en este proyecto, esquina superior izquierda. |

---

_Fin de la memoria de diseño._
