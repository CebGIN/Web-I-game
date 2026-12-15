# Pyrus Editor

> Editor visual de Pyrus Engine: proyectos, escenas, objetos, componentes y sprites.
> Cada proyecto es una carpeta real y versionable. Se abre con `npm run dev`.

![Editor](./media/editor-arena.png)

## 1. Requisitos

- Node.js 20 o superior.
- Firefox reciente (recomendado), Chrome o Safari.
- El editor se sirve por HTTP local; no funciona con `file://`.

No hay build, ni framework, ni dependencias de runtime. El servidor usa solo módulos
nativos de Node.

## 2. Crear un proyecto

Desde el repositorio del motor:

```bash
npm run new -- ../mi-juego
```

Eso crea:

```text
mi-juego/
  package.json          scripts y dependencia del motor
  .gitignore            node_modules/
  project.json          manifiesto Pyrus
  scenes/escena.json    escena inicial
  objects/
  components/
  assets/
```

Después:

```bash
cd ../mi-juego
npm install
npm run dev
```

`npm run dev` ejecuta `pyrus-editor`, que toma la carpeta actual como proyecto y abre:

```text
http://localhost:8000/editor/
```

También podés abrir el proyecto demo que ya existe en el repo:

```bash
cd demo
npm install
npm run dev
```

Si la carpeta no tiene `project.json`, el servidor se detiene y lo indica. No hay una
pantalla de proyectos: el proyecto es el directorio actual.

## 3. Proyecto versionado

El proyecto es una carpeta normal. Se versiona con git como cualquier otro código:

```bash
cd mi-juego
git init
git add .
git commit -m "Proyecto inicial"
```

Se versionan:

- `project.json`
- `package.json` y `package-lock.json`
- `scenes/`, `objects/`, `components/`, `assets/`

Se ignora:

- `node_modules/`

El editor no genera caché ni índices dentro del proyecto. Todo lo que escribe es un
archivo normal que git puede mostrar en un diff.

## 4. Estructura de la SPA

```text
editor/
  index.html
  css/                 tokens, base, layout, componentes y vistas
  js/
    app.js             bootstrap, router, acciones
    router.js          hash routing
    session.js         documentos abiertos, historial, autosave, herencia
    preview.js         <pyrus-world> pausado con el motor real
    catalog.js         catálogo de componentes registrados
    model/             documentos, historial y paths (puro, testeable)
    project/           fuente HTTP, proyecto activo y formato
    ui/                vistas, paneles, viewport, inspector, diálogos
tools/
  editor-server.mjs    CLI `pyrus-editor`
  new-project.mjs      CLI `pyrus-new`
  server/              servidor HTTP, API y acceso seguro al disco
```

El editor importa `src/js/index.js` y `demo/js/components.js`; nunca `demo/js/main.js`,
porque arrancaría el juego.

## 5. Interfaz

- **Proyecto**: árbol de archivos, crear escenas/objetos/componentes e importar imágenes.
- **Escena**: jerarquía plana de objetos.
- **Viewport**: preview pausado, selección, arrastre, zoom y pan.
- **Inspector**: propiedades del objeto, componentes, overrides y editor de sprites.
- **Consola**: problemas de validación, errores de preview y mensajes.
- **Tabs**: documentos abiertos.
- **Toolbar**: guardar, undo/redo, ajustar vista, zoom, refrescar preview y Run.
- **Menús**: Archivo, Editar, Ver, Objeto y Componente.

Atajos:

| Acción | Atajo |
|---|---|
| Guardar | `Ctrl+S` |
| Deshacer / rehacer | `Ctrl+Z` / `Ctrl+Shift+Z` |
| Duplicar selección | `Ctrl+D` |
| Seleccionar todo | `Ctrl+A` |
| Eliminar | `Supr` |
| Ajustar vista | `F` |
| Pan | espacio + arrastrar |
| Zoom | rueda |

## 6. Edición

### Escenas y objetos

- **Nueva escena** crea `scenes/<nombre>.json`.
- **Nuevo objeto** crea `objects/<nombre>.json`.
- Los objetos nuevos de una escena son inline por defecto.
- **Guardar como prefab** extrae el objeto a `objects/` y lo reemplaza por `use`.
- **Crear escena desde selección** copia los objetos a una escena nueva.
- La jerarquía es plana: no hay escenas anidadas ni instancias de escena.

### Componentes

- El inspector se genera desde el `static schema` del componente.
- **Agregar componente** crea una instancia con un nombre local.
- **Usar componente existente** agrega `use: "../components/..."`.
- Los componentes heredados se pueden overridear; `null` elimina uno heredado.
- Al cambiar un `src`, la ruta se guarda relativa al documento.

### Assets

- El botón **↑** del panel Proyecto importa una imagen a `assets/sprites/`.
- También podés arrastrar una imagen sobre un objeto con sprite.
- Al importar un asset, el preview se refresca.
- Los archivos se escriben directamente en el proyecto.

![Editor de sprites](./media/editor-sprite.png)

## 7. Preview

El viewport usa el motor real con `paused` y `RenderSystem({ pauseSprites: false })`:

- no corre física, IA ni input;
- las animaciones de sprites siguen reproduciéndose;
- `use`, `src` e imágenes se resuelven con URLs HTTP del proyecto;
- un objeto que falla se elimina y se muestra el error.

Click en el estado del preview abre el detalle. Los mismos errores quedan en **Salida**.

**Refrescar preview** vuelve a cargar el documento activo. Es útil si un archivo cambió
fuera del editor (por ejemplo, desde VS Code).

## 8. Run

**Run** abre el demo con la escena activa:

```text
http://localhost:8000/demo/index.html?scene=<url-del-proyecto>
```

El demo lee `?scene=` y carga esa escena. Sigue usando las reglas, HUD y componentes de
la demo; para proyectos con reglas propias todavía no hay un runner genérico.

## 9. Guardado

- Los cambios se autoguardan a los 350 ms.
- `Ctrl+S` guarda el documento activo.
- El estado muestra “Guardado” o “Cambios sin guardar”.
- Toda escritura pasa por la API del servidor y termina en un archivo real.
- Si el servidor se cae, el guardado falla y se muestra el error; no se simula éxito.

## 10. Formato de proyecto

Ver [`project-format.md`](./project-format.md). Resumen:

```json
{
  "format": "pyrus-project",
  "version": 1,
  "name": "Mi juego",
  "startScene": "scenes/escena.json",
  "paths": { "scenes": "scenes", "objects": "objects", "components": "components", "assets": "assets" },
  "world": { "width": 1280, "height": 720, "gravity": 0, "fixed-hz": 60 }
}
```

## 11. Tests

```bash
npm test              # modelo + servidor
npm run test:editor   # smoke de la SPA en jsdom contra el servidor real
npm run test:e2e      # Firefox real + geckodriver
npm run docs          # regenera docs/components.md
```

El E2E requiere `geckodriver --port 4444` y un Firefox disponible. El servidor y el
proyecto temporal los levanta el propio test.

## 12. Límites actuales

- El preview recarga el documento completo después de cada cambio (debounce de 140 ms).
- El historial guarda snapshots completos (máximo 200).
- El árbol y la jerarquía renderizan todos los nodos; no hay virtualización.
- El motor usa broadphase O(n²) y no tiene swept AABB.
- Run es específico del demo.
- No hay watcher de archivos: los cambios externos se ven con **Refrescar preview**.
- Varias pestañas o editores externos pueden pisarse; el último guardado gana.

## 13. Mantenimiento y problemas

- Arquitectura y tareas: [`editor-maintenance.md`](./editor-maintenance.md).
- Problemas frecuentes: [`editor-troubleshooting.md`](./editor-troubleshooting.md).
- Servidor y API: [`editor-server.md`](./editor-server.md).
- Índice: [`README.md`](./README.md).
