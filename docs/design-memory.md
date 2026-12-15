# Memoria de diseño — Pyrus Engine y demo

> Documento de contexto y decisiones. Explica **qué** se construyó, **por qué** y **qué
> se descartó**, para que cualquier integrante pueda retomar el proyecto sin reconstruir
> la conversación de diseño.

| Campo | Valor |
|---|---|
| Curso | Web I |
| Entrega | Asignación 3 (continuación de la A2) |
| Stack | HTML5, CSS3, JavaScript ES2022, Canvas 2D, Custom Elements |
| Restricciones | Sin frameworks, sin dependencias de runtime, sin build |
| Serving | HTTP (los módulos ES no funcionan desde `file://`) |
| Estado | Implementado y verificado en Firefox headless |
| Fecha de esta memoria | 2026-10-24 |

## 1. Resumen ejecutivo

La A3 convierte la demo de la A2 en un **motor de componentes reutilizable** más una
micro-aventura top-down con un jefe.

- `<pyrus-world>` es el contenedor de runtime y el dueño del loop.
- `<pyrus-object>` es una entidad plana con transform.
- Los componentes son custom elements hijos del `pyrus-object`.
- Los sistemas son módulos JS registrados con `world.use(...)`.
- Los documentos JSON describen objetos y componentes; no hay árbol de escena.
- Cada componente resuelve su `use` y sus recursos; el objeto espera a sus componentes;
  el mundo espera a los objetos iniciales.
- El juego vive en `demo/`; el motor y los componentes genéricos viven en `src/js/`.

## 2. Principios

1. **Vanilla y sin build.** Módulos ES, Custom Elements, Canvas 2D. Se sirve por HTTP.
2. **Composición, no herencia.** Una entidad es lo que sus componentes hacen.
3. **Mundo plano.** No hay `pyrus-object` anidados en esta entrega.
4. **Datos declarativos, runtime explícito.** JSON para documentos; DOM para el runtime.
5. **Una sola fuente de verdad por schema.** `static schema` alimenta validación, loader
   y documentación.
6. **Falla visible.** Un objeto que no puede cargar se elimina y deja un error en consola;
   la escena arranca con lo que sí cargó.
7. **Sin dependencias de runtime.** jsdom es solo una herramienta de test.

## 3. Decisiones

### D01 — ECS híbrido nativo del DOM

Las entidades son `<pyrus-object>`; los componentes son custom elements; los sistemas son
módulos JS. Se aprovecha el DOM como registro visible y se evita un ECS data-oriented.

**Costo:** las consultas y el orden del DOM importan; para decenas de entidades alcanza.

### D02 — Light DOM y sistemas en JS

Los componentes viven en light DOM para que el mundo y el editor puedan inspeccionarlos.
Los sistemas no son elementos HTML: se registran con `world.use(...)`.

### D03 — Mundo plano

No hay `pyrus-object` dentro de `pyrus-object`. Todos son hijos directos de `pyrus-world`.
Esto simplifica transform, física, render y serialización. Un `pyrus-object` con
`children` es un error de validación.

**Puerta abierta:** si el juego necesitara objetos compuestos, se migra a una jerarquía
explícita; los componentes no cambiarían.

### D04 — Readiness jerárquico

La carga es asíncrona y se coordina de abajo hacia arriba:

```text
componente → pyrus-object → pyrus-world
```

- Cada componente expone `whenSettled()`.
- El objeto espera a todos sus componentes.
- El mundo espera a todos los objetos iniciales.
- La escena está oculta con `pyrus-world[data-state="loading"]`.
- Al terminar queda `ready` o `partial`; recién ahí arranca el juego.

**Motivo:** permite HTML directo, componentes standalone, `use` asíncrono y carga
progresiva sin un coordinador central que conozca cada tipo.

**Costo:** estados de carga, errores parciales y sistemas que deben saltear entidades no
listas.

### D05 — Un solo loop

`<pyrus-world>` corre un único `requestAnimationFrame`, acumula tiempo y ejecuta pasos
fijos de `1 / fixed-hz`. `pyrus-animated-sprite` conserva su `rAF` interno, pero el mundo lo
pausa y reanuda.

### D06 — Taxonomía de cuerpos

- `<pyrus-static-body>`: sólido inmóvil.
- `<pyrus-character-body>`: sólido movido por su controller.
- `<pyrus-rigid-body>`: sólido integrado por física.
- `<pyrus-trigger>`: sensor; emite `trigger-enter` / `trigger-exit`.

`game-attack` y `game-pickup` son especializaciones de `pyrus-trigger` que viven en la
capa de juego (`demo/js/`), no en el engine. `velocity` es una propiedad del cuerpo;
`onFloor` es un flag.

### D07 — Sprites

`<pyrus-animated-sprite>` y `<pyrus-static-sprite>` comparten `SpriteSheetElement` (carga, recorte,
escala, flip, offsets). El pivote del `pyrus-object` es la esquina superior izquierda.
`pyrus-animated-sprite` es el único componente con `rAF` propio.

El sprite ya no usa `resource` ni un registro global: su `use` es su definición.

### D08 — Tres formatos, un modelo

- `game-scene`: documento cargable con `world?` y `objects[]`.
- `game-object`: objeto reutilizable; también es una escena mínima de un objeto.
- `game-component`: definición de componente; no es cargable sola.

No hay “prefab” como tipo de documento. Un prefab es un `game-object` cargado como
escena de un objeto. La operación (`replace` o `append`) decide cómo se usa la lista.

**Motivo:** el mundo es plano; no hay raíz de árbol que justifique un tipo de documento
distinto.

### D09 — `use` en lugar de un registro de recursos

Un objeto o componente puede apuntar a un fragmento con `use`. El fragmento trae props,
`src`, celdas y animaciones. El loader resuelve la URL relativa al archivo que la declara
y hace un merge superficial.

**Descartado:** `sprite-resource`, el array `resources`, el atributo `resource` y el
`ResourceRegistry` como camino obligatorio. Cada componente resuelve lo suyo.

**Motivo:** menos indirección; el fragmento es la definición completa y se puede
componer. El costo es que un componente aislado en HTML necesita su propio `src` o su
`use`; no hay un manifiesto global.

### D10 — JSON directo y componentes con nombre

```json
{
  "name": "boss",
  "x": 900,
  "y": 300,
  "components": {
    "health": { "type": "game-health", "max": 20 }
  }
}
```

- Las claves de `components` son nombres de instancia; `type` es el tag.
- No hay `attrs`: las props van directo.
- `name` del objeto es su `id` en el DOM.
- `animations` es un campo de datos, declarado en `static schema.data`.

### D11 — Schema por componente

Cada componente declara `static schema` con atributos, tipos, defaults y metadatos
(`min`, `max`, `values`, `url`, `required`). El validador, el loader y el generador de
docs usan esa misma información. Los campos que no son atributos se declaran en
`schema.data`.

### D12 — Editor con servidor local

El editor se ejecuta con un servidor Node local (`pyrus-editor`) que sirve la SPA y
escribe el proyecto directamente en disco. El proyecto es una carpeta versionada con
`project.json`; no hay OPFS, service worker, import/export ni pantalla de proyectos.

Se eligió este modelo para que los archivos sean reales, diffables y compatibles con git,
y para eliminar la caché espejo y los errores de assets desincronizados. La herramienta se
instala como dependencia del proyecto y se abre con `npm run dev`, al estilo de Astro.

### D13 — El juego

Micro-aventura top-down, una arena, sin gravedad, colisiones AABB. Jugador con espada,
vida e invulnerabilidad; jefe con tres fases y tres ataques; monedas; victoria, derrota,
pausa y reinicio sin recargar la página.

### D14 — Restricciones

JavaScript vanilla, módulos ES, sin dependencias ni build. Los componentes se
auto-registran al importarse. Todo se sirve por HTTP.

## 4. Arquitectura

```text
src/js/
  engine/
    game-world.js       loop, sistemas, readiness, estado
    game-object.js      entidad, transform, gate de componentes
    game-component.js   base, schema, atributos, readiness
    scene-loader.js     validación, hidratación, replace/append, toJSON
    fragments.js        use, caché, merge, guard de ciclos
    validation.js       envelope y nodos
    scheduler.js        stages, orden y constantes del loop
    input.js            teclado + InputSystem
    events.js           eventos DOM
    math.js             vec2 + aabb
  components/
    bodies.js           cuerpos: estático, character, rigid, trigger
    sprites.js          sprite sheet, pyrus-static-sprite, pyrus-animated-sprite
  systems/
    physics.js          física + colisión
    camera-system.js    cámara
    render-system.js    culling, y-sort, pausa
    debug-system.js     overlay
  index.js              registro y exports

demo/
  index.html            escenario y HUD
  js/                   main, player, boss, gameplay, ui
  scenes/               arena.json
  objects/              player, boss, coin, projectile, walls, pillar
  components/           fragmentos de sprite
  assets/sprites/       PNG
  css/styles.css
```

El motor expone mecanismos; la demo concentra las reglas. `demo/js/gameplay.js` reúne
`game-health`, `game-attack`, `game-pickup`, `CombatSystem` y `KnockbackSystem`.

`pyrus-world` es el contenedor; no se serializa como nodo del documento. El documento
describe la lista de objetos y, opcionalmente, la configuración del mundo.

## 5. Pipeline de un paso

| Fase | Quién | Ejemplo |
|---|---|---|
| input | sistemas | teclas → acciones |
| fixedUpdate | componentes | controller y boss AI escriben `velocity` |
| fixedUpdate | sistemas | física, colisión, knockback (demo), combate (demo) |
| update | componentes | timers, animación, invulnerabilidad |
| update | sistemas | lógica global |
| lateUpdate | componentes | lo que depende de la posición final |
| lateUpdate | sistemas | cámara |
| render | sistemas | culling, y-sort, debug |
| flush | mundo | destrucción diferida |

Los sistemas de simulación usan `world.activeEntities`; las entidades que todavía no
terminaron de cargar no participan.

## 6. Carga y errores

1. `world.loadScene(url)` hace fetch y valida.
2. El loader hidrata objetos y componentes locales; los `use` quedan como referencias.
3. En `replace`, se limpia el mundo y se aplica `world` si existe.
4. Se agrega el fragmento y cada objeto inicia su `_init()`.
5. El objeto resuelve su `use`, espera a sus componentes y queda `ready` o se elimina.
6. `world.whenSettled()` espera a todos los objetos iniciales.
7. La escena pasa a `ready` o `partial` y el juego arranca.

Un error de documento (JSON inválido, formato incorrecto) impide cargar. Un error de
objeto (fragmento o imagen faltante) se loguea con el nombre del objeto, se elimina la
entidad y la escena sigue parcial.

## 7. Pruebas

`tests/` corre en Node con jsdom y en el navegador. Cubre:

- validación de los tres formatos;
- carga de escena y de escena mínima;
- `replace` / `append`, prefijos y colisiones de nombre;
- `use`, merge, `null`, URLs y ciclos;
- readiness, errores y entidades dinámicas;
- sprites y compatibilidad A2;
- movimiento, ataque, daño y reinicio de la arena;
- servidor local (API, paths, escritura atómica);
- smoke y E2E del editor sobre proyectos reales.

## 8. Descartado / abierto

- **OPFS, Cache Storage y service worker:** descartados. El editor usa un servidor local
  y archivos reales.
- **Importar carpeta / Exportar ZIP:** descartados. El proyecto se versiona con git.
- **Pantalla de proyectos:** descartada. El proyecto es el `cwd` de `npm run dev`.
- **Jerarquía de `pyrus-object`:** fuera de alcance; el mundo es plano.
- **`sprite-resource` y `resource`:** eliminados.
- **Sonido, segundo nivel:** fuera del MVP.
- **Benchmark formal de 60 fps:** pendiente.
- **Runner genérico:** Run sigue usando las reglas del demo.
