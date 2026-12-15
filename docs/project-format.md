# Formato de proyecto — `pyrus-project`

> Documento del **editor**, no del motor. Pyrus Engine consume `game-scene`,
> `game-object` y `game-component`; el manifiesto solo indica al editor cómo abrir y
> organizar un proyecto.

| Campo | Valor |
|---|---|
| Formato | `pyrus-project` |
| Versión | `1` |
| Ubicación | `<proyecto>/project.json` |
| Consumidor | Pyrus Editor |

## Ejemplo

```json
{
  "format": "pyrus-project",
  "version": 1,
  "name": "Arena del Guardián",
  "startScene": "scenes/arena.json",
  "paths": {
    "scenes": "scenes",
    "objects": "objects",
    "components": "components",
    "assets": "assets"
  },
  "world": {
    "width": 1280,
    "height": 720,
    "gravity": 0,
    "fixed-hz": 60
  }
}
```

## Campos

| Campo | Tipo | Obligatorio | Rol |
|---|---|---|---|
| `format` | `"pyrus-project"` | Sí | Identifica el manifiesto. |
| `version` | `1` | Sí | Versión del manifiesto. |
| `name` | string | Sí | Nombre visible del proyecto. |
| `startScene` | string | No | Escena que se abre al entrar y que usa Run. |
| `paths` | object | No | Carpetas convencionales para crear documentos. |
| `world` | object | No | Valores por defecto para escenas nuevas. |
| `files` | string[] | No | Índice opcional heredado; el editor actual recorre el disco. |

### `paths`

```json
{
  "scenes": "scenes",
  "objects": "objects",
  "components": "components",
  "assets": "assets"
}
```

El editor usa estas carpetas como destino por defecto. El árbol muestra todos los
archivos del proyecto, no solo estas rutas.

### `world`

Acepta las mismas claves que el `world` de `game-scene`:

```json
{ "width": 1280, "height": 720, "gravity": 0, "fixed-hz": 60 }
```

Se usa al crear escenas y como fallback del preview de objetos/componentes.

## Estructura de un proyecto

```text
mi-juego/
  package.json          scripts y dependencia del motor
  package-lock.json
  .gitignore
  project.json
  scenes/
    escena.json
  objects/
    player.json
  components/
    player.json
  assets/
    sprites/
      player.png
  node_modules/         ignorado por git
```

- `scenes/`: documentos `game-scene`.
- `objects/`: documentos `game-object` reutilizables (prefabs).
- `components/`: documentos `game-component`.
- `assets/`: imágenes y otros recursos.

`package.json` no forma parte del modelo de datos: existe para instalar `pyrus-editor`
y ejecutar `npm run dev`. El editor no lo muestra en el árbol ni lo edita.

## Proyecto real en disco

El proyecto es una carpeta normal. El servidor local la sirve y escribe en ella:

```text
http://localhost:8000/p/<hash>/scenes/escena.json
http://localhost:8000/p/<hash>/assets/sprites/player.png
```

- No hay OPFS.
- No hay Cache Storage ni service worker.
- No hay importar carpeta ni exportar ZIP.
- Para abrir otro proyecto: `cd <otra-carpeta> && npm run dev`.
- Para backup: git o una copia de la carpeta.

El `<hash>` es un identificador estable de la ruta real, generado por el servidor. No se
guarda en `project.json`.

## Versionado

Se versionan `project.json`, `package.json`, `package-lock.json`, `.gitignore`,
`scenes/`, `objects/`, `components/` y `assets/`.

Se ignora `node_modules/`. El editor no genera caché ni archivos temporales dentro del
proyecto; la escritura es atómica y el resultado es un archivo normal.

## Validación

El editor valida que `format` y `version` sean correctos, que `name` exista y que
`world`/`paths` tengan tipos razonables. El servidor rechaza el arranque si
`project.json` no existe o no es válido.

## Relación con el motor

```text
pyrus-project  ──> editor (árbol, ajustes, preview, Run)
game-scene     ──> <pyrus-world> (runtime)
game-object    ──> prefab / escena mínima
game-component ──> definición de componente
```

El manifiesto no se carga con `world.loadScene`. El motor no necesita saber que existe.
