# Formato de documentos — escenas, objetos y componentes

Un documento describe objetos planos y componentes. No hay árbol de `pyrus-object` ni
raíz de escena: `pyrus-world` es el contenedor de runtime.

Hay tres formatos:

| Formato | Contenido | Cargable |
|---|---|---|
| `game-scene` | `world?`, `objects[]` | Sí, con `replace` o `append`. |
| `game-object` | Props de objeto, `components`, `use?` | Sí, como escena de un objeto. |
| `game-component` | `type?`, props, `animations?`, `use?` | No; solo `use` o HTML standalone. |

## `game-scene`

```json
{
  "format": "game-scene",
  "version": 2,
  "id": "arena",
  "world": {
    "width": 1280,
    "height": 720,
    "gravity": 0,
    "fixed-hz": 60
  },
  "objects": [
    {
      "name": "player",
      "x": 160,
      "y": 346,
      "components": {
        "body": { "type": "pyrus-character-body", "width": 24, "height": 28 },
        "sprite": { "type": "pyrus-animated-sprite", "use": "../components/player.json", "scale": 2 }
      }
    },
    { "name": "boss", "use": "../objects/boss.json", "x": 960, "y": 330 }
  ]
}
```

- `world` es opcional. En `replace`, si está presente se aplican las claves indicadas;
  si no está, se conserva la configuración actual del mundo.
- `objects` es un arreglo ordenado. Cada objeto debe tener `name` único.
- Las props del objeto son `x`, `y`, `rotation`, `scale`, `z-index` y `hidden`.

## `game-object`

```json
{
  "format": "game-object",
  "version": 1,
  "components": {
    "body": { "type": "pyrus-character-body", "width": 64, "height": 64, "layer": "enemy" },
    "sprite": { "type": "pyrus-animated-sprite", "use": "../components/boss.json", "scale": 2 },
    "health": { "type": "game-health", "max": 20 }
  }
}
```

Puede tener `name`, `use` y props de objeto. Cargarlo con `loadScene` produce una escena
de un solo objeto.

## `game-component`

```json
{
  "format": "game-component",
  "version": 1,
  "type": "pyrus-animated-sprite",
  "src": "../assets/sprites/player.png",
  "cell-width": 32,
  "cell-height": 32,
  "animations": {
    "idle-down": { "row": 0, "from": 0, "to": 3, "fps": 6, "loop": true }
  }
}
```

- `type` es opcional; si está, debe coincidir con el tag que lo usa.
- `src` se resuelve relativo al archivo del fragmento.
- `animations` es un campo de datos, no un atributo HTML.

## Componentes y nombres

`components` es un mapa: la clave es el nombre de instancia y `type` es el tag.

```json
"components": {
  "body": { "type": "pyrus-character-body", "width": 64, "height": 64 },
  "sprite": { "type": "pyrus-animated-sprite", "use": "../components/boss.json" },
  "health": { "type": "game-health", "max": 20 }
}
```

El loader refleja la clave como `name` en el elemento. `getComponent('health')` funciona
por tag o por nombre.

## `use` y merge

`use` apunta a un fragmento del mismo nivel:

- en un objeto, a un `game-object`;
- en un componente, a un `game-component`.

Reglas:

- la URL se resuelve relativa al archivo que contiene el `use`;
- los datos locales pisan los del fragmento;
- los componentes se combinan por nombre;
- un componente local hereda el `type` del base; si cambia, es error;
- `null` elimina un componente heredado;
- los arrays se reemplazan;
- un ciclo de `use` corta con error.

Las URLs de atributos marcados `url: true` (por ejemplo `src` y `projectile-prefab`) se
resuelven relativas al fragmento que las declara.

## Carga

```js
await world.loadScene('./scenes/arena.json');
const result = await world.whenSettled();
world.start();
```

- `replace`: hidrata, espera la validación, limpia el mundo y agrega la lista.
- `append`: agrega la lista sin limpiar; devuelve los objetos creados.
- Los nombres que colisionan al hacer `append` reciben sufijos `-2`, `-3`, etc.;
  `prefix` permite prefijar todos.
- `instantiate(url, overrides)` es `append` y devuelve un arreglo.

### Readiness

```text
componente: loading → ready | error
objeto:     loading → ready | removed
mundo:      loading → ready | partial
```

- `connectedCallback` inicia `_init()`.
- `component.whenSettled()` y `object.whenSettled()` resuelven cuando terminaron.
- El objeto espera a todos sus componentes; el mundo espera a los objetos iniciales.
- La escena está oculta mientras `data-state="loading"`.
- Si un objeto falla, se registra en consola y se elimina. La escena queda `partial` y
  arranca con los objetos que sí cargaron.
- Las entidades dinámicas no bloquean el arranque; los sistemas las saltean hasta que
  estén listas.

## Serialización

`world.toJSON()` devuelve un `game-scene` v2 con el estado actual. Expande los `use`:
el JSON resultante es plano y no conserva la procedencia de cada componente.

## HTML

Un componente puede usarse solo como Web Component:

```html
<pyrus-animated-sprite src="./assets/sprites/player.png" cell-width="32" cell-height="32"></pyrus-animated-sprite>
```

En una escena HTML, cada objeto y componente puede usar `use`:

```html
<pyrus-object id="boss" x="900" y="300" use="../objects/boss.json">
  <game-health name="health" max="20"></game-health>
</pyrus-object>
```

El motor espera la resolución de `use` antes de dar por listo el objeto, así que no hace
falta un `<template>`.
