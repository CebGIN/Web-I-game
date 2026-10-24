# Especificación de implementación — Engine y suite de componentes

> Requerimientos técnicos para implementar el motor, los componentes, los sistemas,
> el formato JSON y el contrato con el editor. Complementa
> [`design-memory.md`](./design-memory.md), que explica el **por qué** de las decisiones.

| Campo | Valor |
|---|---|
| Estado | Especificación para implementación |
| Versión del formato | `1` |
| Stack | JavaScript ES2022, Web Components, Canvas 2D, sin build |
| Serving | HTTP |
| Alcance | Motor + componentes + escenas/prefabs/recursos + contrato de editor |
| Fuera de alcance | ECS puro, WebGL, editor visual completo, guardado, sonido |

Convenciones normativas: **DEBE** es obligatorio, **DEBERÍA** es recomendado y **PUEDE**
es opcional. Los identificadores de código van en inglés; la documentación y los
comentarios, en español.

---

## Índice

1. [Estructura de archivos](#1-estructura-de-archivos)
2. [Convenciones generales](#2-convenciones-generales)
3. [Principios de integración](#3-principios-de-integración)
4. [Núcleo del motor](#4-núcleo-del-motor)
5. [Componentes del engine](#5-componentes-del-engine)
6. [Sistemas](#6-sistemas)
7. [Formato JSON](#7-formato-json)
8. [Loader, validación y serialización](#8-loader-validación-y-serialización)
9. [Contrato del editor](#9-contrato-del-editor)
10. [Capa de juego](#10-capa-de-juego)
11. [Testing y aceptación](#11-testing-y-aceptación)
12. [Performance y debug](#12-performance-y-debug)
13. [Orden de implementación](#13-orden-de-implementación)
14. [Decisiones abiertas](#14-decisiones-abiertas)

---

## 1. Estructura de archivos

```text
src/
  index.html
  css/
    styles.css
  assets/
    sprites/
      player.png
      boss.png
      coin.png
      projectile.png
  scenes/
    arena.json
  prefabs/
    boss.json
    projectile.json
    coin.json
  resources/
    sprites/
      player.json
      boss.json
      coin.json
      projectile.json
  js/
    engine/
      game-world.js
      game-object.js
      game-component.js
      scheduler.js
      input.js
      resources.js
      scene-loader.js
      validation.js
      events.js
      time.js
      math/
        aabb.js
        vec2.js
    components/
      sprites/
        sprite-sheet-element.js
        animated-sprite.js
        static-sprite.js
      bodies/
        body-element.js
        game-static-body.js
        game-character-body.js
        game-rigid-body.js
        game-trigger.js
        game-attack.js
        game-pickup.js
      gameplay/
        game-health.js
        game-animation-state.js
    systems/
      input-system.js
      physics-system.js
      collision-system.js
      combat-system.js
      camera-system.js
      render-system.js
      debug-system.js
    game/
      main.js
      player-controller.js
      boss-ai.js
      projectile.js
      hud.js
    index.js              # importa y registra todos los componentes
editor/
  index.html
  document-model.js
  sprite-editor.js
  scene-inspector.js
  editor.css
tests/
  index.html
  test-runner.js
  *.test.js
docs/
  design-memory.md
  engine-spec.md
  animated-sprite.md
  components.md
  scene-format.md
```

Reglas de estructura:

- `engine/` DEBE ser genérico: no conoce jugadores, jefes ni teclas concretas.
- `components/` contiene componentes reutilizables.
- `systems/` contiene sistemas globales.
- `game/` contiene la lógica específica del juego (controller, boss AI, HUD).
- `src/js/index.js` es el punto de registro: importa todos los módulos de componentes
  para que `customElements.define` se ejecute antes de hidratar escenas.

---

## 2. Convenciones generales

- Módulos ES con rutas relativas y extensión `.js`.
- Cada componente se auto-registra al final de su archivo con `customElements.define`.
- Los tags del motor usan el prefijo `game-`; los sprites conservan `animated-sprite`
  y `static-sprite` por continuidad con la A2.
- Atributos HTML en `kebab-case`; propiedades JS en `camelCase`.
- Los componentes DEBEN funcionar sin conocer la clase concreta de otros componentes.
- Ningún componente DEBE arrancar `requestAnimationFrame`, salvo `animated-sprite`
  (que además puede pausarse desde afuera).
- Ningún componente DEBE leer layout (`getBoundingClientRect`) en cada frame.
- Los errores de carga DEBEN incluir la ruta del nodo (`root.children[2]...`).

---

## 3. Principios de integración

1. **El DOM es el registro de entidades y componentes.** `<game-world>` contiene
   `game-object`; cada `game-object` contiene componentes.
2. **Mundo plano (v1).** Un `game-object` NO DEBE contener otro `game-object`. El
   validador DEBE rechazarlo. El campo `children` existe solo para `game-world`.
3. **Componentes planos.** Un componente NO DEBE contener otros componentes. Puede usar
   Shadow DOM internamente (como `animated-sprite`).
4. **Un solo loop.** `<game-world>` corre el `rAF`; los componentes exponen hooks.
5. **Híbrido.** Lógica local en componentes; lo transversal en sistemas.
6. **Destrucción diferida.** `world.destroy(entity)` marca; se libera al final del paso.
7. **Escenas atómicas.** Se hidrata en un `DocumentFragment` y se hace swap solo si todo
   valida; si falla, el mundo anterior queda intacto.
8. **Datos serializables.** Los componentes guardan estado runtime en propiedades, pero
   los datos de escena DEBEN poder expresarse con atributos y recursos.

---

## 4. Núcleo del motor

### 4.1 `GameWorld` (`<game-world>`)

#### Atributos

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `world-width` | number | `960` | Ancho lógico del mundo. |
| `world-height` | number | `540` | Alto lógico del mundo. |
| `gravity` | number | `0` | px/s² aplicado a cuerpos con `gravity-scale`. En top-down: `0`. |
| `fixed-hz` | number | `60` | Pasos de simulación por segundo. |
| `view-width` | number | `0` | Ancho de cámara; `0` = tamaño del contenedor. |
| `view-height` | number | `0` | Alto de cámara; `0` = tamaño del contenedor. |
| `paused` | boolean | `false` | Pausa la simulación (el render sigue). |
| `debug` | boolean | `false` | Activa overlay de debug. |

#### Propiedades

| Propiedad | Tipo | Descripción |
|---|---|---|
| `worldWidth`, `worldHeight` | number | Lectura/escritura de los atributos. |
| `gravity` | number | Gravedad del mundo. |
| `fixedHz` | number | Frecuencia de simulación. |
| `viewWidth`, `viewHeight` | number | Tamaño de cámara resuelto. |
| `paused` | boolean | Estado de pausa. |
| `running` | boolean (get) | Si el `rAF` está activo. |
| `time` | number (get) | Tiempo simulado acumulado (s). |
| `frame` | number (get) | Cantidad de pasos fijos ejecutados. |
| `entities` | `GameObject[]` (get) | `game-object` hijos directos, en orden DOM. |
| `systems` | `System[]` (get) | Sistemas registrados, ordenados. |
| `resources` | `ResourceRegistry` (get) | Registro de recursos. |
| `input` | `InputAPI` (get) | Acciones de input. |
| `events` | `EventBus` (get) | Bus interno de eventos. |
| `camera` | `{ x, y }` (get) | Posición actual de cámara. |

#### Métodos

```js
start(): void
stop(): void
pause(): void
resume(): void
step(dt?: number): void          // un paso fijo manual (para debug/tests)
use(system): this                // registra e inicializa un sistema
removeSystem(name): boolean
getSystem(name): system | null
async loadScene(url): Promise<void>
async loadSceneData(json, baseURL?, options?): Promise<void>
async loadDocumentData(json, baseURL?, options?): Promise<void>
async instantiate(url, overrides?): Promise<GameObject>
destroy(entity, { immediate = false } = {}): void
clear(): void
query(selector): GameObject[]
resolve(selector): Element | null
toJSON(options?): SceneJSON
```

Comportamiento:

- `start()` DEBE iniciar el `rAF` una sola vez, inicializar sistemas si hace falta y
  emitir `world-start`. Si no hay escena, el mundo corre vacío.
- `stop()` DEBE cancelar el `rAF`, pausar sprites y emitir `world-stop`. Los sistemas
  conservan su estado; `dispose()` se llama al desconectar el elemento.
- `pause()` DEBE detener la simulación pero mantener el render. `resume()` la reanuda y
  reinicia el acumulador. Ambos emiten eventos.
- `step(dt)` DEBE ejecutar exactamente un paso fijo (aunque esté pausado) y un render.
- `loadScene(url)` DEBE ser atómico (ver §8.1).
- `instantiate(url, overrides)` DEBE cargar un prefab y devolver su raíz. Si se llama
  durante un paso, la entidad se agrega al DOM y los sistemas la ven en el siguiente paso.
- `destroy(entity)` DEBE marcar para eliminación; si `immediate`, elimina en el acto.
  La eliminación diferida DEBE ocurrir al final del paso o del frame.
- `clear()` DEBE destruir todas las entidades y llamar `dispose()` en sus componentes.
  No DEBE borrar recursos ni sistemas.
- `query(selector)` DEBE restringirse a `game-object` dentro del mundo.
- `toJSON()` DEBE serializar el estado de escena (ver §8.6).

#### Eventos del mundo

Todos `CustomEvent`, `bubbles: true`, `composed: true`.

| Evento | `detail` |
|---|---|
| `world-start` | `{}` |
| `world-stop` | `{}` |
| `world-paused` | `{}` |
| `world-resumed` | `{}` |
| `scene-loading` | `{ url }` |
| `scene-loaded` | `{ url, scene }` |
| `scene-error` | `{ url, error }` |
| `entity-destroyed` | `{ entity }` |

#### Loop

```text
_frame(ts):
  rawDt = min((ts - last) / 1000, MAX_FRAME_DT)   // MAX_FRAME_DT = 0.25
  last = ts
  if document.hidden or paused:
      render(rawDt)
      requestAnimationFrame(_frame)
      return
  accumulator += rawDt
  steps = 0
  while accumulator >= fixedDt and steps < MAX_STEPS:   // MAX_STEPS = 5
      simulate(fixedDt)
      accumulator -= fixedDt
      steps++
  if steps == MAX_STEPS:
      accumulator = 0
  render(rawDt)
  requestAnimationFrame(_frame)
```

`simulate(dt)`:

```text
systems.input        → update(world, dt)
componentes          → fixedUpdate(dt)   (en orden DOM)
systems.fixedUpdate  → fixedUpdate(world, dt) (orden por stage+order)
componentes          → update(dt)
systems.update       → update(world, dt)
componentes          → lateUpdate(dt)
systems.lateUpdate   → lateUpdate(world, dt)
flushDestroyed()
input.endStep()
frame++; time += dt
```

`render(dt)`:

```text
systems.render → render(world, dt)
```

`document.hidden`: al volver, DEBE reiniciar `last` y `accumulator` para evitar un salto.

### 4.2 `GameObject` (`<game-object>`)

#### Atributos

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `id` | string | — | Identificador único en el mundo cargado. |
| `x` | number | `0` | Posición horizontal en píxeles. |
| `y` | number | `0` | Posición vertical en píxeles (`y` hacia abajo). |
| `rotation` | number | `0` | Rotación en grados. |
| `scale` | number | `1` | Escala uniforme del nodo. |
| `z-index` | number | `0` | Orden de apilado CSS. |
| `hidden` | boolean | `false` | Oculta el nodo y sus componentes visuales. |

#### Transform

- El origen es la **esquina superior izquierda** del área de la entidad.
- `style.position = absolute`, `left: 0`, `top: 0`, `will-change: transform`.
- `style.transform = translate(x px, y px) rotate(rotation deg) scale(scale)`.
- `hidden` solo afecta la presentación: DEBE aplicar `display: none` al nodo. La
  colisión se controla exclusivamente con `active` en el body/trigger, no con `hidden`.
- En v1 no hay jerarquía: `worldX === x`, `worldY === y`.

#### API

```js
get components(): GameComponent[]
get body(): BodyElement | null            // static | character | rigid, el primero
get sprite(): SpriteSheetElement | null
get health(): GameHealth | null
get world(): GameWorld | null
get worldX(): number
get worldY(): number
getComponent(name): GameComponent | null  // por tag o por atributo name
hasComponent(name): boolean
addComponent(tag, attrs?): GameComponent
removeComponent(name): boolean
```

#### Registro de componentes

- `GameComponent.connectedCallback()` DEBE registrarse en su `game-object`.
- `GameObject` DEBE mantener un `Set` de componentes en orden DOM y actualizarlo ante
  altas/bajas con un `MutationObserver`.
- El `GameObject` DEBE emitir `component-added` / `component-removed` para debug/editor.
- Un hijo directo que no sea un componente registrado DEBE producir un `console.warn` y
  ser ignorado por el motor (nunca debe romper el loop).
- Un `game-object` hijo directo DEBE ser rechazado por el validador de escenas y advertido
  en runtime (v1 plano).

### 4.3 `GameComponent` (base)

```js
export class GameComponent extends HTMLElement {
  static schema = { tag: '', category: 'misc', attributes: {} };

  connectedCallback() {
    this.gameObject?._register(this);
    this.onAttach?.();
  }

  disconnectedCallback() {
    this.onDetach?.();
    this.gameObject?._unregister(this);
  }

  get gameObject() { /* closest game-object */ }
  get world() { /* closest game-world */ }

  onAttach() {}
  onDetach() {}
  fixedUpdate(dt) {}
  update(dt) {}
  lateUpdate(dt) {}
  dispose() {}
}
```

Reglas:

- `onAttach` se llama al conectarse a un `game-object` (o al DOM si se usa standalone).
- `onDetach` se llama al desconectarse. `dispose` se llama cuando el mundo destruye la
  entidad o al hacer `clear()`/`stop()` definitivo.
- Los hooks DEBEN ser tolerantes a `gameObject === null` para permitir el uso standalone
  de `animated-sprite` en la demo de la A2.
- Un componente DEBE poder leerse sin `world` (solo con sus atributos).
- Los componentes con estado runtime DEBEN exponer propiedades; los datos de escena
  DEBEN vivir en atributos.
- **Orden de upgrade:** `GameWorld` y `GameObject` DEBEN registrarse antes que los demás
  componentes. `GameComponent` DEBE tolerar que su `game-object` todavía no esté
  upgradeado (por ejemplo, con `customElements.whenDefined('game-object')` o un
  microtask) y no debe asumir que `_register` existe en el primer `connectedCallback`.

#### `static schema`

```js
static schema = {
  tag: 'game-character-body',
  category: 'physics',
  description: 'Cuerpo sólido movido por su controller.',
  attributes: {
    width:  { type: 'number', default: 32, min: 1 },
    height: { type: 'number', default: 32, min: 1 },
    layer:  { type: 'string', default: 'default' },
    mask:   { type: 'string', default: '' },
    active: { type: 'boolean', default: true },
  },
};
```

Tipos soportados: `number`, `string`, `boolean`, `enum` (con `values`), `color` (string).
El schema DEBE incluir `default` cuando el atributo sea opcional y `required: true`
cuando no lo sea.

### 4.4 Scheduler y tiempo

- `fixedDt = 1 / fixedHz`.
- `MAX_FRAME_DT = 0.25` s; `MAX_STEPS = 5`.
- Sistemas ordenados por `stage` y luego `order` ascendente; empate: orden de registro.
- Componentes en orden DOM; dentro de un `GameObject`, orden de registro.
- `world.step()` usa `fixedDt` salvo que se pase otro valor.

### 4.5 Eventos

- **Bus interno:** `world.events.on(name, fn)`, `off`, `emit(name, payload)`, `clear()`.
  Es síncrono y para comunicación entre sistemas.
- **Eventos DOM:** para señales de entidad y UI. Todos `bubbles: true`,
  `composed: true`. El `detail` PUEDE contener referencias a elementos.
- Los eventos DOM NO DEBEN usarse para el flujo por frame.
- Excepción: `frame` y `animation-loop` de `animated-sprite` se emiten sin burbujeo para
  no generar tráfico en el mundo; el resto de los eventos del engine burbujea.

| Evento | Emisor | `detail` |
|---|---|---|
| `trigger-enter` | trigger | `{ trigger, entity, other, otherBody }` |
| `trigger-exit` | trigger | ídem |
| `collision-enter` | body sólido | `{ body, entity, other, otherBody }` |
| `collision-exit` | body sólido | ídem |
| `health-change` | `game-health` | `{ hp, max, delta }` |
| `damaged` | `game-health` | `{ amount, source }` |
| `died` | `game-health` | `{ entity }` |
| `attack-start` | `game-attack` | `{ direction }` |
| `attack-end` | `game-attack` | `{}` |
| `picked` | `game-pickup` | `{ by, value, kind }` |
| `animation-change` | `animated-sprite` | `{ from, to }` |
| `animation-complete` | `animated-sprite` | `{ name }` |
| `sprite-load` / `sprite-error` | sprite | `{}` / `{ error }` |
| `component-added` / `component-removed` | entity | `{ component }` |

### 4.6 Input

`InputSystem` crea `world.input`:

```js
input.bind({
  left:   ['ArrowLeft', 'KeyA'],
  right:  ['ArrowRight', 'KeyD'],
  up:     ['ArrowUp', 'KeyW'],
  down:   ['ArrowDown', 'KeyS'],
  attack: ['Space', 'KeyJ'],
  pause:  ['Escape', 'KeyP'],
});

input.down(action): boolean
input.pressed(action): boolean     // flanco, válido durante un paso fijo
input.released(action): boolean
input.axis(negative, positive): -1 | 0 | 1
input.vector(xNeg, xPos, yNeg, yPos): { x, y }  // normalizado
input.endStep()                    // limpia flancos; lo llama el world
```

Requisitos:

- `preventDefault()` solo para teclas bindeadas.
- `blur` y `visibilitychange` DEBEN limpiar el estado para evitar teclas “pegadas”.
- No DEBE consultar el DOM en cada frame: escucha eventos y mantiene sets.
- `pressed` DEBE consumirse una sola vez por paso fijo, incluso si el frame corre
  varios pasos.

### 4.7 Recursos (`ResourceRegistry`)

```js
world.resources.load(url): Promise<Resource>
world.resources.preload(urls, baseURL): Promise<void>
world.resources.get(id): Resource | null
world.resources.getURL(id): string | null
world.resources.has(id): boolean
world.resources.clear(): void
```

- Los recursos se indexan por `id`.
- Un `id` duplicado DEBE ser error.
- `src` de un recurso se resuelve relativo al archivo del recurso.
- Si un recurso no está disponible al hidratar una escena, `loadScene` DEBE precargarlo
  antes de crear los componentes.
- En uso standalone (sin mundo), `<animated-sprite>` PUEDE seguir usando `src` y
  `animations` como en la A2.

---

## 5. Componentes del engine

### 5.1 `SpriteSheetElement` (base, no registrada)

Responsabilidades: cargar el sheet, dimensionar el canvas, recortar y dibujar una celda,
escala, flip, offsets y tematización. NO conoce animaciones ni `rAF`.

Atributos compartidos:

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `src` | string | — | URL del sprite sheet (modo directo). |
| `resource` | string | — | Id de un `sprite-resource`; tiene prioridad sobre `src`. |
| `cell-width` | number | `32` | Ancho de celda. |
| `cell-height` | number | `32` | Alto de celda. |
| `scale` | number | `1` | Escala del canvas. |
| `flip` | boolean | `false` | Espeja horizontalmente. |
| `pixelated` | boolean | `true` | Sin suavizado. |
| `offset-x` | number | `0` | Desplazamiento visual relativo al `game-object`. |
| `offset-y` | number | `0` | Ídem vertical. |

API:

```js
await sprite.load(): Promise<void>
sprite.sheet: HTMLImageElement | null
sprite.ready: boolean
sprite.frameSize: { width, height }
```

- El canvas mide `cellWidth * scale` × `cellHeight * scale`.
- `offset` se aplica con `style.transform = translate(offsetX, offsetY)`; el
  `game-object` aplica su propio transform.
- `resource` resuelve `src`, `cellWidth`, `cellHeight` y, para `animated-sprite`,
  `animations`. Si el recurso falta, DEBE advertir y mantener los atributos directos.
- La base NO DEBE registrar un custom element.

### 5.2 `<animated-sprite>`

Conserva la API de la A2 y agrega lo necesario para el motor.

Atributos extra:

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `animation` | string | — | Animación declarativa inicial. |
| `autoplay` | boolean | `true` | Arranca al cargar. |
| `paused` | boolean | `false` | Detiene el avance de frames. |

Propiedades/métodos:

```js
sprite.animations = { idle: { row, from, to, fps, loop, hold } };
sprite.animation: string | null
sprite.currentFrame: number
sprite.isPlaying: boolean
sprite.play(name, { restart = false, ignoreIfSame = true } = {}): this
sprite.stop(): this
sprite.pause(): this
sprite.resume(): this
sprite.setFrame(index): this
sprite.toDataURL(): string
```

- Mantiene `load()`, `play()`, `flip`, `scale`, eventos `sprite-load`, `sprite-error`,
  `animation-change`, `frame`, `animation-loop`, `animation-complete`.
- `pause()` DEBE cancelar el `rAF` interno y dejar el último frame dibujado;
  `resume()` lo reanuda.
- El `world` DEBE pausar/reanudar todos los sprites al pausar/reanudar el juego
  (`RenderSystem` lo hace).
- El bucle interno sigue usando `deltaTime` y `MAX_DELTA = 100 ms`.
- Compatibilidad: si no hay `resource`, funciona exactamente como en la A2.

### 5.3 `<static-sprite>`

- Extiende `SpriteSheetElement`.
- Atributos: `row` (defecto `0`), `column` (defecto `0`) además de los compartidos.
- Dibuja una sola celda al cargar y cuando cambian atributos relevantes.
- NO usa `rAF`.
- Misma API de `load()`, `flip`, `scale`, offsets y `resource`.

### 5.4 `BodyElement` (base, no registrada)

Atributos compartidos:

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `width` | number | `32` | Ancho del AABB. |
| `height` | number | `32` | Alto del AABB. |
| `offset-x` | number | `0` | Offset del AABB respecto del `game-object`. |
| `offset-y` | number | `0` | Ídem vertical. |
| `layer` | string | `default` | Capa(s), separadas por coma. |
| `mask` | string | — | Capas con las que interactúa, separadas por coma. `*` = todas. |
| `active` | boolean | `true` | Si participa de colisiones. |
| `gravity-scale` | number | `1` | Multiplicador de gravedad (solo cuerpos móviles). |
| `max-speed` | number | `1200` | Límite de velocidad. |
| `max-fall` | number | `1200` | Límite de velocidad vertical. |
| `continuous` | boolean | `false` | Swept AABB para cuerpos rápidos (opcional). |

API:

```js
body.aabb: { x, y, w, h }         // coordenadas de mundo, sin rotación
body.layerSet: Set<string>
body.maskSet: Set<string>
body.collidesWith(other): boolean
body.entity: GameObject
```

Reglas:

- `aabb` se calcula con `entity.x + offsetX`, `entity.y + offsetY`.
- `collidesWith` es verdadero si `mask` incluye `other.layer`, o `other.mask` incluye
  `layer`, o alguno usa `*`.
- No se soporta rotación en colisiones en v1.

### 5.5 Cuerpos

#### `<game-static-body>`

- Sólido inmóvil.
- No se integra ni se mueve.
- Puede usarse para paredes y obstáculos.

#### `<game-character-body>`

- Sólido movido por su controller/sistema.
- Propiedades runtime:

```js
body.velocity = { x: 0, y: 0 };
body.blocked  = { x: false, y: false };
body.onFloor  = false;   // útil si se reutiliza para plataformas
```

- `PhysicsSystem` integra `velocity` y aplica gravedad si `gravity-scale !== 0`.
- `CollisionSystem` resuelve y marca `blocked` y `onFloor`.

#### `<game-rigid-body>`

- Igual que `character`, pero sin controller: la física lo mueve.
- Se usa para proyectiles/cajas. En top-down, `gravity-scale="0"`.
- `continuous` PUEDE activar swept AABB; si no se implementa, DEBE documentarse el límite.

#### `<game-trigger>`

- Sensor: no resuelve, no mueve.
- Atributos extra: `name` (para `getComponent(name)`).
- Emite `trigger-enter` / `trigger-exit` con el otro cuerpo/entidad.
- `active="false"` DEBE desactivarlo y emitir `trigger-exit` si tenía contactos.
- Trigger vs trigger NO genera eventos (v1).
- `game-attack` y `game-pickup` extienden esta base (son triggers especializados, no
  contenedores).

### 5.6 `<game-health>`

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `max` | number | `1` | Vida máxima. |
| `invulnerability` | number | `0` | ms de invulnerabilidad tras recibir daño. |
| `start-full` | boolean | `true` | Si arranca con `max`. |

API:

```js
health.hp: number
health.max: number
health.invulnerable: boolean
health.dead: boolean
health.damage(amount, source?): boolean
health.heal(amount): void
health.kill(): void
health.reset(): void
```

- `damage()` DEBE ignorar si está invulnerable o muerto, y devolver `false`.
- Al aplicar daño: actualiza `hp`, inicia invulnerabilidad, emite `damaged` y
  `health-change`; si llega a 0, emite `died` una sola vez.
- La invulnerabilidad se descuenta en `update(dt)`.

### 5.7 `<game-attack>`

Trigger especializado con comportamiento de ataque.

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `damage` | number | `1` | Daño por impacto. |
| `cooldown` | number | `350` | ms entre ataques. |
| `duration` | number | `120` | ms que el hitbox permanece activo. |
| `reach` | number | `24` | Distancia desde el centro del cuerpo. |
| `width`, `height` | number | `28`, `24` | Tamaño del hitbox. |
| `knockback` | number | `0` | Impulso aplicado al objetivo. |
| `layer` | string | `player-attack` | Capa del ataque. |
| `mask` | string | `enemy` | Capas objetivo. |

API:

```js
attack.attacking: boolean
attack.ready: boolean
attack.attack(direction?: { x, y }): boolean
attack.cancel(): void
```

- `attack()` DEBE fallar si está en cooldown o ya atacando.
- Al atacar: activa el trigger, calcula el AABB delante del cuerpo según `direction`
  (o el último `facing`), emite `attack-start` y programa el fin.
- `update(dt)` desactiva el hitbox al vencer `duration` y descuenta cooldown.
- El `CombatSystem` aplica el daño; el ataque no conoce el objetivo.
- Si no hay `game-character-body`, el centro es el origen del `game-object`.

### 5.8 `<game-pickup>`

Trigger especializado.

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `value` | number | `1` | Valor del pickup. |
| `kind` | string | `score` | `score`, `heart`, `key`, etc. |
| `once` | boolean | `true` | Se consume al recogerlo. |
| `width`, `height` | number | `32`, `32` | Tamaño del área de recogida. |
| `layer` | string | `pickup` | Capa del sensor. |
| `mask` | string | `player` | Capas que pueden recogerlo. |

- Escucha `trigger-enter`; si el otro tiene capa `player`, emite `picked` y, si `once`,
  pide `world.destroy(entity)`.
- El HUD/juego decide qué hacer con `kind`/`value`.

### 5.9 `<game-animation-state>`

| Atributo | Tipo | Defecto | Descripción |
|---|---|---|---|
| `idle` | string | `idle` | Prefijo de animación idle. |
| `walk` | string | `walk` | Prefijo de animación walk. |
| `attack` | string | `attack` | Prefijo de animación attack. |
| `directions` | number | `4` | `2` (side) o `4` (down/up/side). |
| `threshold` | number | `5` | Velocidad mínima para considerar movimiento. |

Comportamiento:

- Lee `gameObject.body.velocity` y `gameObject.getComponent('game-attack')?.attacking`.
- Dirección: eje dominante de la velocidad. `4` → `down`/`up`/`side`; `2` → `side`.
- Elige, en orden: `attack-{dir}` si ataca y existe; `walk-{dir}` si se mueve;
  `idle-{dir}` en reposo.
- Aplica `flip` al sprite si la dirección es izquierda.
- Si la animación no existe, cae a la variante `side` y advierte una sola vez.
- No crea animaciones: las recibe del recurso.

---

## 6. Sistemas

### 6.1 Contrato

```js
export class System {
  static name = 'system';
  stage = 'fixedUpdate';    // input | fixedUpdate | update | lateUpdate | render
  order = 0;

  init(world) {}
  fixedUpdate(world, dt) {}
  update(world, dt) {}
  lateUpdate(world, dt) {}
  render(world, dt) {}
  dispose() {}
}
```

- `world.use(system)` DEBE llamar `init(world)` y ordenar por `stage` + `order`.
- Un sistema con `name` duplicado DEBE reemplazar o lanzar error; se elige reemplazar
  con `console.warn`.
- Un error dentro de un sistema NO DEBE congelar el loop: se captura, se loguea y se
  desactiva ese sistema para el resto del frame (o se relanza en modo debug).

### 6.2 `InputSystem`

- `stage: 'input'`, `order: 0`.
- Crea `world.input`, bindea acciones y limpia flancos al final del paso.

### 6.3 `PhysicsSystem`

- `stage: 'fixedUpdate'`, `order: 10`.
- Para cada entidad con `game-character-body` o `game-rigid-body` activo:
  1. `vy += world.gravity * gravityScale * dt`.
  2. Clamp `velocity` a `maxSpeed` y `vy` a `maxFall`.
  3. `x += vx * dt`; `y += vy * dt`.
- No resuelve colisiones: eso lo hace `CollisionSystem`.
- Los `static` no se integran.
- En top-down `gravity = 0`, por lo que solo se aplica la velocidad del controller.

### 6.4 `CollisionSystem`

- `stage: 'fixedUpdate'`, `order: 20`.
- Recolecta cuerpos/triggers activos de `world.entities`.
- Broadphase: pares O(n²) para n bajo; PUEDE optimizarse después.
- Sólido vs sólido:
  - Si `collidesWith`, calcular solapamiento AABB.
  - Resolver por el eje de menor penetración (MTV).
  - Mover el cuerpo móvil (o repartir si ambos lo son), poner en cero la velocidad del
    eje y marcar `blocked`.
  - Emitir `collision-enter` / `collision-exit` a ambos `game-object`.
- Trigger vs sólido:
  - Si `collidesWith`, mantener un set de contactos por trigger.
  - Emitir `trigger-enter` al empezar y `trigger-exit` al terminar.
  - No mover nada.
- Trigger vs trigger: ignorar.
- Determinismo: iterar entidades en orden DOM y pares en orden estable.
- `active="false"` se excluye y genera exits.
- Tunneling: con velocidades altas, usar `continuous` en `rigid` o limitar `max-speed`.
  Documentar la limitación si no se implementa swept.

### 6.5 `CombatSystem`

- `stage: 'fixedUpdate'`, `order: 30`.
- Para cada `game-attack` activo:
  - Buscar entidades con `game-health` cuyo body/trigger se solape con el AABB del ataque
    y cuyas capas coincidan.
  - Aplicar daño una sola vez por activación y objetivo (set de impactos).
  - Aplicar knockback si corresponde.
- No procesa `game-pickup` (lo hace el propio componente).
- Al morir, `game-health` emite `died`; la capa de juego decide.

### 6.6 `CameraSystem`

- `stage: 'lateUpdate'`, `order: 10`.
- Configuración: `target` (selector o entidad), `lerp` (defecto `8`), `deadzone`,
  `margin`.
- Calcula el centro del target, clampea a `[0, worldWidth - viewWidth]` y
  `[0, worldHeight - viewHeight]`, suaviza y aplica
  `world.style.transform = translate(-camX, -camY)`.
- Si `viewWidth/Height` son `0`, usa el tamaño del contenedor padre.
- Recalcula bounds en `resize`.
- Emite `camera-change` si se necesita parallax.

### 6.7 `RenderSystem`

- `stage: 'lateUpdate'`, `order: 20` (o `render`).
- Culling: si el AABB visual está fuera de la vista + margen, oculta el sprite
  (`hidden` o `display:none`); al volver, lo muestra.
- Pausa/reanuda sprites cuando `world.paused` cambia.
- Z-order opcional: `y-sort` puede setear `z-index` según `y`.
- No sincroniza posición: el `game-object` ya lo hace por CSS.

### 6.8 `DebugSystem`

- `stage: 'render'`, `order: 100`.
- Activable con `world.debug` o `?debug=1`.
- Overlay: FPS, entidades, pasos, sistemas lentos.
- Dibuja AABB de bodies/triggers en un canvas overlay o con divs temporales.
- Atajos: `F1` overlay, `F2` pausa, `F3` step. No DEBE interferir con el input del juego.

---

## 7. Formato JSON

### 7.1 Envoltorio común

Todo archivo de escena/prefab:

```json
{
  "format": "game-scene",
  "version": 1,
  "id": "arena",
  "resources": [
    "../resources/sprites/player.json",
    "../resources/sprites/boss.json"
  ],
  "root": { }
}
```

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `format` | string | sí | `"game-scene"`. |
| `version` | number | sí | `1`. |
| `id` | string | no | Identificador de la escena/prefab (para editor y debug). |
| `resources` | string[] | no | URLs de recursos a precargar, relativas al archivo. |
| `root` | object | sí | Nodo raíz. |
| `extra` | object | no | Campos desconocidos preservados. |

### 7.2 Nodos

```json
{
  "type": "game-object",
  "attrs": { "id": "player", "x": 120, "y": 360 },
  "components": [
    { "type": "game-character-body", "attrs": { "width": 24, "height": 28 } },
    { "type": "animated-sprite", "resource": "player", "attrs": { "scale": 3 } }
  ]
}
```

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `type` | string | sí | Tag registrado o `scene-instance`. |
| `attrs` | object | no | Atributos HTML: string, number o boolean. |
| `resource` | string | no | Id de recurso; el loader lo aplica como atributo `resource`. |
| `components` | node[] | no | Solo en `game-object`. Componentes planos. |
| `children` | node[] | no | Solo en `game-world` (v1). |
| `extra` | object | no | Campos desconocidos preservados. |

Reglas:

- `attrs` con `true` setea el atributo vacío; `false` lo elimina; números se stringifican.
- Un componente NO DEBE tener `components` ni `children`.
- Un `game-object` NO DEBE tener `children` en v1.
- Un `game-world` NO DEBE tener `components` ni `resource`.
- Tipos desconocidos DEBEN fallar la validación.
- Atributos desconocidos DEBEN preservarse y aplicarse (para compatibilidad), con warning.

### 7.3 `scene-instance`

```json
{
  "type": "scene-instance",
  "src": "../prefabs/boss.json",
  "attrs": { "id": "boss", "x": 900, "y": 360 },
  "extra": {}
}
```

- `src` es obligatorio y relativo al archivo que lo contiene.
- `attrs` pisa atributos de la raíz instanciada (no de hijos internos).
- No admite `components`, `children` ni `resource`.
- El loader reemplaza el nodo por la raíz hidratada; no queda un `<scene-instance>`
  en el DOM.
- Ciclos DEBEN detectarse y fallar con error.

### 7.4 Escena (raíz `game-world`)

```json
{
  "format": "game-scene",
  "version": 1,
  "id": "arena",
  "resources": ["../resources/sprites/player.json", "../resources/sprites/boss.json"],
  "root": {
    "type": "game-world",
    "attrs": { "world-width": 1280, "world-height": 720, "gravity": 0 },
    "children": [
      {
        "type": "game-object",
        "attrs": { "id": "player", "x": 120, "y": 360 },
        "components": [
          { "type": "game-character-body", "attrs": { "width": 24, "height": 28, "layer": "player", "mask": "world,enemy" } },
          { "type": "animated-sprite", "resource": "player", "attrs": { "scale": 3 } },
          { "type": "game-attack", "attrs": { "width": 30, "height": 26, "reach": 24, "layer": "player-attack", "mask": "enemy" } },
          { "type": "game-health", "attrs": { "max": 5, "invulnerability": 900 } },
          { "type": "game-animation-state" },
          { "type": "game-player-controller", "attrs": { "speed": 220 } }
        ]
      },
      {
        "type": "scene-instance",
        "src": "../prefabs/boss.json",
        "attrs": { "id": "boss", "x": 980, "y": 360 }
      },
      {
        "type": "game-object",
        "attrs": { "id": "wall-north", "x": 0, "y": 0 },
        "components": [
          { "type": "game-static-body", "attrs": { "width": 1280, "height": 24, "layer": "world" } }
        ]
      }
    ]
  }
}
```

### 7.5 Prefab (raíz `game-object`)

```json
{
  "format": "game-scene",
  "version": 1,
  "id": "boss",
  "resources": ["../resources/sprites/boss.json"],
  "root": {
    "type": "game-object",
    "attrs": { "x": 0, "y": 0 },
    "components": [
      { "type": "game-character-body", "attrs": { "width": 64, "height": 64, "layer": "enemy", "mask": "world" } },
      { "type": "animated-sprite", "resource": "boss", "attrs": { "scale": 4 } },
      { "type": "game-attack", "attrs": { "width": 80, "height": 80, "reach": 0, "damage": 1, "layer": "enemy-attack", "mask": "player" } },
      { "type": "game-health", "attrs": { "max": 20, "invulnerability": 120 } },
      { "type": "game-boss-ai", "attrs": { "speed": 90, "attack-cooldown": 1800 } }
    ]
  }
}
```

### 7.6 `sprite-resource`

```json
{
  "format": "sprite-resource",
  "version": 1,
  "id": "player",
  "src": "../../assets/sprites/player.png",
  "cellWidth": 32,
  "cellHeight": 32,
  "animations": {
    "idle-down": { "row": 0, "from": 0, "to": 3, "fps": 6, "loop": true },
    "walk-down": { "row": 1, "from": 0, "to": 5, "fps": 10, "loop": true },
    "idle-side": { "row": 2, "from": 0, "to": 3, "fps": 6, "loop": true },
    "walk-side": { "row": 3, "from": 0, "to": 5, "fps": 10, "loop": true },
    "attack-side": { "row": 4, "from": 0, "to": 2, "fps": 12, "loop": false }
  }
}
```

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `format` | string | sí | `"sprite-resource"`. |
| `version` | number | sí | `1`. |
| `id` | string | sí | Id único en el registro; referenciado por `resource`. |
| `src` | string | sí | URL de la imagen, relativa al recurso. |
| `cellWidth`, `cellHeight` | number | sí | Tamaño de celda. |
| `animations` | object | no | Descriptores compatibles con `animated-sprite`. |
| `extra` | object | no | Campos desconocidos preservados. |

Las animaciones siguen el descriptor de la A2: `row`, `from`, `to`, `fps`, `loop`,
`hold`.

### 7.7 IDs y referencias

- `id` DEBE ser único en el mundo cargado. Duplicados: error de validación.
- Prefabs instanciados varias veces NO DEBERÍAN declarar `id` internos; usar `name` en
  componentes o atributos para búsquedas locales.
- Referencias en datos (`camera-target`, etc.) se expresan como selectores CSS
  (`#player`) y se resuelven después de hidratar. El loader DEBE validar que existan
  cuando el schema marque un atributo como `ref: true`.
- `world.resolve('#player')` devuelve el elemento o `null`.

### 7.8 Rutas

- `src` de `scene-instance` y `resources` se resuelven con `new URL(path, baseURL)`,
  donde `baseURL` es la URL del archivo actual.
- `src` del `sprite-resource` se resuelve relativo al archivo del recurso.
- No se permiten rutas absolutas de sistema de archivos.
- Los recursos se cachean por URL resuelta.

---

## 8. Loader, validación y serialización

### 8.1 `loadScene(url)`

1. Emitir `scene-loading`.
2. `fetch` + `JSON.parse`; error → `scene-error`, abortar.
3. Migrar versión y validar el envoltorio.
4. Validar que `root.type === 'game-world'`.
5. Precargar `resources` (y las de prefabs referenciados, recursivamente).
6. Hidratar `root.children` en un `DocumentFragment` (sin tocar el DOM actual).
7. Validar IDs duplicados y referencias.
8. Aplicar `root.attrs` a `<game-world>`.
9. Destruir las entidades actuales (`clear()`).
10. Append del fragment.
11. Emitir `scene-loaded`.

Si algo falla entre 2 y 7, el mundo anterior DEBE quedar intacto.

#### `loadDocumentData(json, baseURL, options?)`

Carga un documento `game-scene` ya parseado. Es el mismo loader de `loadSceneData`, pero
la raíz decide el uso:

- `game-world` → escena (aplica `root.attrs` al mundo).
- `game-object` o `scene-instance` → prefab (hidrata la raíz y la agrega al mundo de
  preview sin aplicar atributos de mundo).
- `allowedRoots` permite restringir los tipos aceptados.
- `scene-loaded.detail.kind` es `"scene"` o `"prefab"`.
- Es atómico: cualquier error deja el documento anterior intacto.
- El editor lo usa para previsualizar escenas y prefabs con una sola implementación.

`loadSceneData` se conserva como atajo restringido a `game-world`.

### 8.2 `instantiate(url, overrides)`

1. Cargar y validar el archivo (cacheado).
2. Exigir `root.type === 'game-object'` (o `scene-instance` como alias documentado).
3. Hidratar la raíz en un `DocumentFragment`.
4. Aplicar `overrides` (atributos) a la raíz.
5. Validar IDs contra el mundo actual.
6. Append al `<game-world>`.
7. Devolver la raíz.

Puede llamarse en runtime (proyectiles, monedas). Si se llama durante un paso, la entidad
se integra al DOM de inmediato y los sistemas la procesan en el paso siguiente.

### 8.3 Hidratación

```text
hydrateNode(node, baseURL, stack):
  if node.type === 'scene-instance':
      json = loadSceneFile(resolve(node.src, baseURL), stack)
      root = hydrateNode(json.root, resourceURL, stack)
      applyAttrs(root, node.attrs)
      return root
  el = document.createElement(node.type)
  applyAttrs(el, node.attrs)
  if node.resource: el.setAttribute('resource', node.resource)
  for component of node.components ?? []:
      comp = document.createElement(component.type)
      applyAttrs(comp, component.attrs)
      if component.resource: comp.setAttribute('resource', component.resource)
      preserveExtra(comp, component.extra)
      el.append(comp)
  for child of node.children ?? []:
      el.append(hydrateNode(child, baseURL, stack))
  preserveExtra(el, node.extra)
  return el
```

- La hidratación es recursiva y asíncrona solo por `scene-instance`/fetch; puede
  implementarse con `await` en profundidad.
- Cachear el JSON parseado, no los elementos: cada instancia DEBE tener componentes
  nuevos y hooks frescos.
- Los `extra` se guardan con un `Symbol` o `WeakMap` para re-emitirlos.

### 8.4 Validación

- Obtener el schema con `customElements.get(type)?.schema`.
- Tags permitidos: `game-world`, `game-object`, `scene-instance` y componentes
  registrados.
- Reglas:
  - `format`/`version` correctos.
  - `root.type` esperado.
  - `attrs` con tipos válidos según schema; requeridos presentes.
  - `children` solo en `game-world`; `components` solo en `game-object`.
  - Componentes sin hijos ni componentes.
  - `scene-instance` con `src` y sin `components`/`children`.
  - IDs únicos; no vacíos.
  - Recursos referenciados existentes.
  - Sin ciclos de `scene-instance`.
  - `layer`/`mask` con formato de lista separada por comas.
- Errores: clase `SceneValidationError` con `path` (por ejemplo
  `root.children[2].components[0].attrs.width`) y `message`.
- En modo estricto (defecto), cualquier error aborta la carga.
- Atributos desconocidos: se aplican y se advierte. Campos JSON desconocidos: se
  preservan en `extra`.

### 8.5 Migraciones

- `version` actual: `1`.
- Un mapa `migrations[n]` transforma `n → n+1` antes de validar.
- Si la versión es mayor a la soportada, error claro.
- El editor DEBE usar la misma tabla.

### 8.6 Serialización (`world.toJSON`)

```js
world.toJSON({
  includeDefaults = false,
  includeUnknown = true,
  pretty = true,
}): SceneJSON
```

- Atributos de `game-world` desde el elemento.
- Entidades en orden DOM; componentes en orden DOM.
- `attrs`: solo atributos propios; con `includeDefaults`, también los defaults del
  schema. Orden alfabético para determinismo.
- `resources`: URLs registradas/usadas por los recursos referenciados, en orden estable.
- `extra`: re-emitir campos desconocidos preservados.
- Formato: 2 espacios, LF, salto de línea final.
- `toJSON()` NO DEBE incluir estado runtime (hp, velocity, flags).
- Round-trip obligatorio: `load → toJSON → load` produce el mismo árbol lógico.

---

## 9. Contrato del editor

El editor es una app estática separada (`editor/`) que importa los mismos módulos de
`engine/` y `components/` para registrar los custom elements y leer los schemas.

### Requisitos

- **Model-first:** el editor mantiene un modelo JSON; no edita el DOM vivo.
- **Preview:** hidrata el modelo con el mismo loader, en un `<game-world>` pausado y
  escalado para que el documento completo entre en el panel.
- **Inspector:** se genera desde `static schema` (tipo, default, min/max, enum).
- **Editor de sprites (P1):**
  - Cargar imagen local (`File`/`URL.createObjectURL`).
  - Definir `cellWidth`/`cellHeight`; mostrar grilla.
  - Seleccionar rango de frames por animación (`row`, `from`, `to`, `fps`, `loop`).
  - Previsualizar y exportar `sprite-resource` JSON.
- **Inspector de documentos (P1):**
  - Cargar cualquier `game-scene`: escena (`game-world`) o prefab (`game-object`/
    `scene-instance`); la raíz decide el uso.
  - Árbol plano: hijos de la escena o la raíz única del prefab.
  - Agregar/quitar componentes desde una paleta basada en schemas.
  - Editar `attrs` y el campo de nodo `resource`; importar/exportar JSON preservando la
    raíz original.
  - Sin drag-and-drop en P1.
- **Persistencia:** File System Access API si está disponible; si no, `<input type=file>`
  y descarga.
- **Validación:** mostrar errores con el mismo `SceneValidationError` del runtime.
- **Sin dependencias ni build.**

### Lo que el formato debe garantizar al editor

1. `format` y `version` explícitos.
2. IDs estables para nodos y recursos.
3. Serialización determinista.
4. Recursos referenciados por id, no embebidos.
5. Preservación de campos desconocidos.
6. Schemas accesibles desde `customElements.get(tag).schema`.
7. Separación `components` / `children`.

---

## 10. Capa de juego

Esta capa NO es parte del engine y PUEDE cambiar sin romper el motor.

### 10.1 `main.js`

1. Importar `src/js/index.js` (registra componentes).
2. Obtener `<game-world>`.
3. Configurar `world.input` con el mapa de acciones.
4. `await world.resources.preload([...])` si hace falta.
5. `await world.loadScene('./scenes/arena.json')`.
6. `world.use(new InputSystem())`, `PhysicsSystem`, `CollisionSystem`, `CombatSystem`,
   `CameraSystem`, `RenderSystem`, `DebugSystem`.
7. Inicializar HUD y estados de juego.
8. `world.start()`.

### 10.2 Estados de juego

En `main.js` o `hud.js`:

```text
playing → paused → playing
playing → victory
playing → defeat
victory/defeat → restart (loadScene)
```

- `world.pause()` en `paused`, `victory` y `defeat`.
- `Escape`/`P` alterna pausa.
- Reinicio: `world.loadScene('./scenes/arena.json')` + `world.resume()`.

### 10.3 `<game-player-controller>` / `player-controller.js`

Atributos: `speed` (220), `diagonal` (true), `attack-action` (`attack`).

- `fixedUpdate`: lee `world.input.vector('left','right','up','down')`.
- Normaliza diagonal si `diagonal`.
- Escribe `body.velocity`.
- Actualiza `facing` (`left`/`right`/`up`/`down`).
- Si `input.pressed(attack-action)`, llama `attack.attack(facing)`.
- No mueve la posición directamente.

### 10.4 `<game-boss-ai>` / `boss-ai.js`

- Atributos: `speed`, `charge-speed`, `attack-cooldown`, `telegraph`, `phase-2`,
  `phase-3`, `projectile-prefab`, `projectile-count`.
- Estado: `idle`, `telegraph`, `charge`, `shoot`, `slam`, `recover`.
- Lee `game-health`; cambia de fase al cruzar umbrales.
- `fixedUpdate`: mueve según estado.
- `update`: timers, telegrafía, spawn de proyectiles.
- `world.instantiate(projectile-prefab, { x, y })`.
- Al morir: emite `boss-defeated` en `world`.

### 10.5 Proyectiles (`game-projectile`)

Componente de la capa de juego, no del engine.

- Prefab con `game-rigid-body` (`gravity-scale="0"`, `layer="projectile"`),
  `game-attack` (`layer="enemy-projectile"`, `mask="player"`) y `game-projectile`.
- `game-projectile` maneja `ttl` (ms), destrucción al impactar y, opcionalmente, el
  spawn de un efecto.
- Se destruye con `world.destroy(entity)` (diferido) al impactar o vencer.
- El límite de proyectiles activos DEBE respetarse (30 en el MVP).

### 10.6 `hud.js`

- No es componente ECS.
- Escucha `health-change`, `died`, `boss-phase`, `picked`.
- Dibuja corazones, barra del jefe y overlays de pausa/victoria/derrota.
- Botones de reinicio.

### 10.7 Eventos de gameplay

| Evento | `detail` |
|---|---|
| `boss-defeated` | `{ entity }` |
| `player-died` | `{ entity }` |
| `boss-phase` | `{ phase, hp, max }` |
| `picked` | `{ by, value, kind }` |

---

## 11. Testing y aceptación

### 11.1 Harness

- `tests/index.html` corre en el navegador, sin frameworks.
- `test(name, fn)` y `assert(condition, message)`.
- `world.step(dt)` permite simular sin `rAF`.
- Los tests DEBEN correr con `python3 -m http.server` (o equivalente).

### 11.2 Casos mínimos

**Mundo y ciclo de vida**

- `start`/`stop` no duplican `rAF`.
- `pause`/`resume` conservan estado y reinician el acumulador.
- `step` avanza exactamente un paso.
- `destroy` diferido elimina al final del paso.

**Entidades y componentes**

- Registro de componentes al conectar/desconectar.
- Orden de hooks: input → fixedUpdate componentes → sistemas → update → late → render.
- `getComponent` por tag y por `name`.
- Un `game-object` anidado es rechazado por el validador.

**Cuerpos y colisión**

- AABB correcto con offsets.
- Resolución de solapamiento y `blocked`.
- `trigger-enter` / `trigger-exit` al entrar, salir y desactivar.
- Layer/mask filtra pares.
- Trigger vs trigger no emite.

**Combate y salud**

- Daño aplica una vez por swing.
- Invulnerabilidad ignora daño.
- `died` se emite una sola vez.
- Knockback modifica la velocidad.

**JSON**

- Cargar escena, prefab y recurso.
- `scene-instance` aplica overrides.
- IDs duplicados, tipos desconocidos, ciclos y recursos faltantes fallan con path.
- `toJSON` round-trip.

**Juego**

- Victoria al bajar el HP del jefe a 0.
- Derrota al bajar el HP del jugador a 0.
- Reinicio funcional.
- Pausa detiene simulación y animaciones.

### 11.3 Criterios de aceptación

- [ ] `<game-world>` y `<game-object>` se registran y funcionan importando módulos.
- [ ] Un solo `rAF`; 60 Hz fijos; sin saltos tras pestaña oculta.
- [ ] Componentes planos, light DOM, sin anidar `game-object`.
- [ ] Sprites animados y estáticos con recursos.
- [ ] Colisión AABB sólida y triggers con enter/exit.
- [ ] Ataque, salud, invulnerabilidad y muerte.
- [ ] Escena, prefab y recursos cargan desde JSON.
- [ ] Validación con errores claros y round-trip.
- [ ] Editor de sprites exporta un recurso cargable por el juego.
- [ ] Jefe con 3 fases y victoria/derrota/reinicio.
- [ ] Sin dependencias ni build; corre por HTTP.

---

## 12. Performance y debug

### Objetivos

- 60 fps con ~100 entidades y ~20 cuerpos en 960×540.
- Proyectiles simultáneos: máximo 30 (límite de diseño).
- Sin lecturas de layout por frame.
- Sin `querySelectorAll` repetidos dentro del loop de sistemas: cachear la lista de
  entidades al inicio de cada paso.

### Reglas

- `world.entities` PUEDE cachearse por paso.
- Los sistemas DEBEN evitar alocaciones innecesarias (objetos de colisión reutilizables).
- El culling DEBE ocultar sprites fuera de cámara.
- `will-change: transform` en `game-object` y sprites.
- Destruir proyectiles fuera de pantalla o al impactar.

### Debug

- `?debug=1` o `world.debug`.
- Overlay: FPS, entidades, cuerpos, triggers, pasos, tiempo por sistema.
- AABB de cuerpos (verde) y triggers (amarillo).
- Pausa/step.
- Estado de sistemas y componentes seleccionados (opcional).

---

## 13. Orden de implementación

| Hito | Entregable | Depende de |
|---|---|---|
| M0 | Estructura de carpetas, `index.js`, registro de componentes | — |
| M1 | `GameWorld`, `GameObject`, `GameComponent`, scheduler, `step()` | M0 |
| M2 | `SpriteSheetElement`, `animated-sprite`, `static-sprite` | M1 |
| M3 | `BodyElement`, static/character/rigid/trigger, AABB | M1 |
| M4 | `InputSystem`, `PhysicsSystem`, `CollisionSystem` | M3 |
| M5 | `ResourceRegistry`, loader, validación, escena mínima | M1–M4 |
| M6 | `game-health`, `game-attack`, `CombatSystem`, daño | M4–M5 |
| M7 | `player-controller`, `game-animation-state`, cámara, render | M2–M6 |
| M8 | `game-boss-ai`, proyectiles, HUD, victoria/derrota/reinicio | M6–M7 |
| M9 | Editor de sprites + inspector de escena | M5 |
| M10 | Debug, tests, docs, pulido | M1–M9 |

Sugerencia: M0–M5 en la semana 1, M6–M8 en la semana 2, M9–M10 en la semana 3.

---

## 14. Decisiones abiertas

1. Fecha exacta y disponibilidad del equipo.
2. ¿Se conserva la escena de la A2 como demo secundaria?
3. Set final de ataques del jefe.
4. ¿Editor P1 completo o solo editor de sprites?
5. ¿Se usa `game-rigid-body` en el MVP?
6. ¿Se implementa swept AABB o se limita la velocidad?
7. ¿El profesor espera un enfoque de colisiones específico?
8. Arte: cantidad de direcciones del jugador y estilo del jefe.

---

_Fin de la especificación del engine._
