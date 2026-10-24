# Formato `game-scene` — escenas y prefabs

Una **escena** y un **prefab** usan el mismo documento JSON. No son formatos distintos:
la raíz decide cómo se usa el documento.

| `root.type` | Uso |
|---|---|
| `game-world` | Escena: el mundo completo y sus entidades. |
| `game-object` | Prefab: una entidad reutilizable con sus componentes. |
| `scene-instance` | Alias de prefab: la raíz se hidrata desde otro archivo. |

## Envoltorio

```json
{
  "format": "game-scene",
  "version": 1,
  "id": "arena",
  "resources": ["../resources/sprites/player.json"],
  "root": {}
}
```

| Campo | Obligatorio | Descripción |
|---|---|---|
| `format` | sí | `"game-scene"`. |
| `version` | sí | Versión del formato; actualmente `1`. |
| `id` | no | Identificador del documento para el editor/debug. |
| `resources` | no | Recursos a precargar, relativos a este archivo. |
| `root` | sí | Raíz `game-world`, `game-object` o `scene-instance`. |
| `extra` | no | Campos desconocidos preservados. |

## Escena

```json
{
  "format": "game-scene",
  "version": 1,
  "root": {
    "type": "game-world",
    "attrs": { "world-width": 1280, "world-height": 720, "gravity": 0 },
    "children": [
      { "type": "game-object", "attrs": { "id": "player", "x": 160, "y": 346 } }
    ]
  }
}
```

Solo `game-world` admite `children`, y sus hijos son entidades planas
(`game-object`) o `scene-instance`.

## Prefab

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
      { "type": "game-character-body", "attrs": { "width": 64, "height": 64 } },
      { "type": "animated-sprite", "resource": "boss" }
    ]
  }
}
```

El prefab se inserta con `scene-instance` o se previsualiza directamente con
`world.loadDocumentData(json, baseURL)`. En runtime, `world.instantiate(url, overrides)`
crea una instancia nueva.

## Nodos

```json
{
  "type": "game-object",
  "attrs": { "id": "player", "x": 120, "y": 360 },
  "resource": "player",
  "components": [
    { "type": "animated-sprite", "resource": "player", "attrs": { "scale": 2 } }
  ]
}
```

- `attrs` contiene atributos HTML tipados por el `static schema` del componente.
- `resource` es un id de recurso; se aplica como atributo `resource` del elemento.
- `components` solo existe en `game-object`.
- `children` solo existe en `game-world`.
- `scene-instance` usa `src`, no admite `components`/`children`/`resource` y se
  reemplaza por la raíz hidratada.

## Recursos

Los `sprite-resource` son archivos separados:

```json
{
  "format": "sprite-resource",
  "version": 1,
  "id": "player",
  "src": "../../assets/sprites/player.png",
  "cellWidth": 32,
  "cellHeight": 32,
  "animations": {
    "idle-down": { "row": 0, "from": 0, "to": 3, "fps": 6, "loop": true }
  }
}
```

`src` se resuelve relativo al archivo del recurso. Con los recursos en
`src/resources/sprites/`, la imagen vive en `../../assets/sprites/`.

## Carga y validación

- `world.loadScene(url)` carga una escena desde una URL.
- `world.loadDocumentData(json, baseURL)` carga una escena o prefab ya parseado; es el
  mismo loader y es atómico.
- `world.instantiate(url, overrides)` instancia un prefab en el mundo actual.
- `world.toJSON()` serializa el mundo como escena (`game-world`); el editor exporta el
  modelo original para preservar la raíz y los `scene-instance`.

Los errores de validación incluyen una ruta, por ejemplo
`root.children[0].components[1].attrs.width`.
