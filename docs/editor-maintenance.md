# Pyrus Editor — guía de mantenimiento

> Documento para quien modifica el editor. Para usarlo, ver [`editor.md`](./editor.md).
> Para problemas de uso, [`editor-troubleshooting.md`](./editor-troubleshooting.md).
> Servidor y API: [`editor-server.md`](./editor-server.md).

## 1. Modelo mental

Hay que sostener cuatro ideas al tocar el editor:

1. **El JSON es la fuente de verdad.** El documento que se edita es el JSON original.
   No se usa `world.toJSON()` como fuente: expande los `use` y pierde procedencia.
2. **El proyecto es una carpeta real.** El servidor usa `process.cwd()` como raíz y
   escribe con `fs`. No hay OPFS ni Cache Storage.
3. **La sesión coordina documentos, historial y autosave.** `Session` mantiene los
   documentos abiertos, snapshots de undo/redo y la resolución de herencia `use`.
4. **El preview es una copia hidratada con el motor real.** Se carga con
   `world.loadDocumentData(doc, project.pathURL(path))`; no se edita el DOM del runtime.

```text
project.json + docs JSON + assets
        │
        ├── Session ──> documento activo / historial / validación
        │       │
        │       └── autosave ──> API HTTP ──> archivos reales
        │
        └──────────────> Preview (<pyrus-world paused>) ┘
                              │
                              └── fetch /p/<hash>/...
```

## 2. Arranque

1. El usuario ejecuta `npm run dev` dentro de la carpeta del proyecto.
2. npm resuelve `node_modules/.bin/pyrus-editor`.
3. `tools/editor-server.mjs` usa `process.cwd()` y exige `project.json` válido.
4. Calcula un `id` estable con SHA-1 de la ruta real.
5. Sirve la SPA desde el paquete (`editor/`, `src/`, `demo/`) y el proyecto en
   `/p/<id>/...`.
6. El navegador carga `/editor/` y `app.js` llama a `GET /api/session`.
7. `openActiveProject()` crea un `Project` con `HttpProjectSource`.
8. `Session` abre la escena inicial y monta `EditorView`.

Si no hay `project.json`, el servidor no arranca. No hay pantalla de proyectos.

## 3. Servidor

`tools/server/server.mjs`:

- `createEditorServer({ projectRoot, packageRoot, manifest, projectId, allowRemote })`.
- Sirve `/editor/`, `/src/`, `/demo/`, `/tests/`, `/platformer/`.
- Sirve el proyecto en `/p/<id>/...`.
- API en `/api/...`.
- `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.
- Validación de `Host`, `Origin` y `Sec-Fetch-Site`.
- Escrituras con `X-Pyrus-Editor: 1`.
- Path safety: rechaza `..`, rutas absolutas, bytes nulos y symlinks que salgan de la
  raíz. Resuelve `realpath` antes de leer.
- Escritura atómica: `${file}.tmp-${pid}-${Date.now()}` + `rename`.
- Ignora y protege `package.json`, lockfiles, `.gitignore`, `.git` y `node_modules`.
- `walkProject()` devuelve los archivos visibles para el árbol.

La API está limitada al proyecto activo. No existe un endpoint para abrir rutas
arbitrarias desde el navegador.

## 4. Cliente HTTP

`editor/js/project/http.js` implementa la interfaz de fuente:

- `walk`, `list`, `readText`, `readJSON`, `readBytes`
- `writeText`, `writeBytes`, `writeJSON`
- `exists`, `remove`, `rename`, `mkdir`

`editor/js/project/project.js` es el proyecto activo:

- `pathURL(path)` → `/p/<id>/<path>`.
- Delega lecturas/escrituras en la fuente.
- No hay caché ni sincronización.

`editor/js/project/open.js` pide `/api/session` y construye el `Project`.

## 5. Guardado y autosave

`Session.updateDoc(path, next)`:

1. Hace snapshot en `History` (máximo 200 entradas).
2. Actualiza `state.doc`, incrementa `revision` y limpia la caché de herencia efectiva.
3. Valida con el validador del motor y guarda `problems`/`warnings`.
4. Marca `dirty` comparando el JSON serializado con el último guardado.
5. Programa un autoguardado a los **350 ms**.

`Session.save(path)`:

1. Serializa con `serializeDoc` (2 espacios + newline).
2. `project.writeText(path, text)` hace `PUT` a la API.
3. Actualiza `saved`, limpia `dirty` y llama a `clearFragmentCache()`.
4. Emite `saved`/`doc`; la UI se actualiza.

**Invariante:** toda escritura de un documento o asset debe pasar por `Project` y su
fuente HTTP. Escribir con `fs` desde otro lado del cliente no es posible; en el servidor,
toda escritura debe usar la ruta segura y la escritura atómica.

## 6. Preview, herencia y errores

### Carga

`Preview.load(doc, { path, kind })`:

- **scene**: usa el documento tal cual.
- **object**: lo envuelve en una escena mínima.
- **component**: lo envuelve en un objeto sintético con un componente.

El `baseURL` es `project.pathURL(path)`, por lo que `use`, `src` e imágenes resuelven a
URLs HTTP del proyecto.

El mundo se crea con `paused` y `RenderSystem({ pauseSprites:false })`: no corre
física/IA/input, pero las animaciones siguen. Si se cambia a `pauseSprites:true`, los
sprites se congelan.

### Herencia `use`

`Session.effectiveEntity(path, index)`:

- Resuelve `use` de objeto con `resolveUse(..., 'game-object')`.
- Mezcla componentes base y locales; `null` elimina un heredado.
- Resuelve `use` de componentes con `resolveUse(..., 'game-component')`.
- Devuelve `{ effective, base, local, meta }` para que el inspector marque
  heredado/local/override.
- Cachea por `path:revision:index`; `updateDoc` incrementa `revision`.

### Errores de carga

`world.whenSettled()` devuelve `{ ok, errors }`:

- Un objeto con error se elimina del preview.
- Los errores se deduplican por objeto (un objeto = un error).
- `describePreviewError()` arma el texto, incluyendo `failures`.
- El viewport muestra el conteo y la primera causa; click abre el detalle.
- `EditorView._reportPreviewErrors()` registra el detalle en **Salida**.

Si se agrega un nuevo tipo de error, extender `describePreviewError` y verificar que el
mensaje incluya la URL o el `use` responsable.

### Fallback de sprites animados

`AnimatedSprite._redraw()` dibuja:

- el frame activo si hay `animation`;
- el primer frame de la primera animación si no hay `animation`;
- la celda `(0,0)` si no hay animaciones.

No cambiar sin actualizar `docs/animated-sprite.md`, `tests/sprite.test.js` y el E2E.

## 7. Mapa de módulos

| Archivo | Responsabilidad |
|---|---|
| `editor/js/app.js` | Bootstrap, rutas, acciones globales, diálogos. |
| `router.js` | Parseo/armado de hashes. Sin History API. |
| `store.js` | Store observable mínimo (no se usa como framework). |
| `session.js` | Documentos abiertos, historial, autosave, validación, herencia. |
| `preview.js` | Preview pausado, cámara/zoom/pan, overlays, errores. |
| `catalog.js` | Catálogo de componentes registrados y nombres por defecto. |
| `model/document.js` | Mutaciones puras: objetos, componentes, prefabs, escenas. |
| `model/history.js` | Snapshots undo/redo. |
| `model/paths.js` | POSIX paths, URLs relativas, reescritura de URLs. |
| `project/http.js` | Fuente HTTP (`fetch`) contra la API. |
| `project/project.js` | Proyecto activo y `pathURL`. |
| `project/open.js` | Abre `/api/session`. |
| `project/format.js` | Manifiesto, slug, MIME, rutas convencionales. |
| `ui/editor-view.js` | Shell, tabs, toolbar, menús, splitters, atajos. |
| `ui/viewport.js` | Pointer events, selección, drag, pan, zoom, drop. |
| `ui/inspector-panel.js` | Inspector schema-driven, overrides, sprite sheet. |
| `ui/scene-panel.js` | Jerarquía plana y menú contextual. |
| `ui/project-panel.js` | Árbol de archivos, assets y contexto. |
| `ui/console-panel.js` | Problemas y Salida. |
| `ui/dialog.js` | Modales, formularios y confirmaciones. |
| `ui/context-menu.js` | Menús contextuales con teclado. |
| `ui/icons.js` | SVG inline. |
| `ui/dom.js` | Helpers de escape, formato y DOM. |
| `tools/editor-server.mjs` | CLI `pyrus-editor`. |
| `tools/new-project.mjs` | CLI `pyrus-new`. |
| `tools/server/server.mjs` | HTTP, estáticos, API y filesystem seguro. |
| `src/js/registry.js` | Registro de componentes del engine. |
| `demo/js/components.js` | Registra componentes de la demo sin arrancar el juego. |

## 8. Invariantes

- **No usar `world.toJSON()` para editar.** Serializar el JSON original.
- **No importar `demo/js/main.js`** desde el editor: arranca el juego.
- **Toda escritura pasa por `HttpProjectSource`/API.** El servidor usa escritura atómica.
- **El servidor solo expone el proyecto de `cwd`.** No agregar endpoints que abran rutas
  arbitrarias sin una decisión de seguridad explícita.
- **Validar paths en el servidor.** No confiar en el cliente para `..`/symlinks.
- **El preview no simula.** No agregar `InputSystem`, física, IA o combate al viewport.
- **El mundo es plano.** No hay `pyrus-object` anidados ni instancias de escena.
- **No romper la deduplicación de errores.** Un objeto fallido debe contar una vez.
- **No editar `package.json` desde la API.** Es infraestructura del proyecto.
- **Los documentos se guardan con 2 espacios + newline** para diffs estables.
- **El layout depende de `[data-panel] { display:flex }` y `.panel { height:100% }`.**
- **El estado del preview es clickeable** (`.preview-status` con `pointer-events:auto`).

## 9. Tareas comunes

### Agregar un componente

1. Crear la clase con `static schema` (tag, categoría, atributos, data).
2. Registrarla con `defineComponent(Class)` o `registerComponent(Class)`.
3. Importar el módulo desde `src/js/index.js` o `demo/js/components.js`.
4. El inspector se genera solo desde el schema. Si necesita un editor especial (como el
   sprite sheet), agregarlo en `inspector-panel.js`.
5. Regenerar `docs/components.md` con `npm run docs`.

`defineComponent` registra la clase en `src/js/registry.js`; `listComponents()` alimenta
el catálogo del editor y el generador de docs.

### Agregar un tipo de campo al inspector

- `fieldHTML()` decide el widget según `def.type`, `def.values`, `def.url`, etc.
- Los campos se leen con `parseField()` y se escriben con `actions.setComponentProp`,
  `setObjectProp`, `setWorld` o `setComponentDocProp`.
- Si el valor necesita transformación (JSON, color, animaciones), manejar el parseo y el
  error en `change`.

### Agregar una acción del editor

1. Implementar la función en `app.js` (o en la sesión si es una mutación pura).
2. Exponerla en `editorActions`.
3. Agregar botón/atajo/menú en `editor-view.js`.
4. Si modifica el documento, pasar por `session.updateDoc` y refrescar el preview.
5. Si crea/borra archivos, actualizar el árbol y pensar el undo.
6. Agregar un test de modelo y, si es UI, al smoke/E2E.

### Agregar un panel

1. Crear `editor/js/ui/mi-panel.js` con `createMiPanel(container, { actions })` y `update()`.
2. Agregar el host en `EditorView` con `data-panel="mi-panel"`.
3. Montarlo en `mount()` y actualizarlo en `update()`.
4. Agregar estilos con tokens en `components.css`/`views.css`.
5. Respetar `[data-panel]` y `.panel` para el alto correcto.

### Agregar una ruta

1. Extender `parseHash`/helpers en `router.js`.
2. Manejar la ruta en `route()` de `app.js`.
3. Si abre un documento, usar `docHash` para tabs y back/forward.
4. Recordar que el servidor es local; no usar History API sin fallback.

### Cambiar el formato de proyecto

1. Cambiar `PROJECT_FORMAT`/`PROJECT_VERSION` en `project/format.js`.
2. Actualizar `validateManifest`/`normalizeManifest` y, si hace falta, migrar en
   `tools/editor-server.mjs`.
3. Actualizar `docs/project-format.md`.
4. Agregar tests de validación/migración.
5. Probar `npm run new`, `npm run dev` y el E2E.

### Cambiar el servidor o la API

Checklist:

- Rutas en `tools/server/server.mjs`.
- Cliente en `editor/js/project/http.js`.
- Seguridad de paths (`cleanRelative`, `assertRealInside`).
- `checkRequest` (Host/Origin/header).
- Tests en `tools/server-test.mjs`.
- Smoke/E2E.
- Documentar en `docs/editor-server.md`.

### Agregar un MIME/asset

- Agregar la extensión a `mimeFor()` en `project/format.js`.
- Si es una imagen, `SpriteSheetElement` la carga con `Image`.
- Si es un asset del demo, agregarlo a `demo/project.json.files` solo como índice; el
  editor recorre el disco.

### Actualizar el demo como proyecto

- `demo/project.json` debe tener `startScene`, `paths`, `world`.
- Los componentes de la demo se registran en `demo/js/components.js`.
- No agregar `main.js` a `components.js`.
- `demo/package.json` permite `cd demo && npm install && npm run dev`.
- Probar `Run` sobre `scenes/arena.json`.

### Agregar tests

| Suite | Archivo | Entorno |
|---|---|---|
| Engine + modelo | `tests/*.test.js` vía `tools/node-tests.mjs` | Node + jsdom |
| Servidor | `tools/server-test.mjs` | Node + HTTP real |
| Smoke SPA | `tools/editor-smoke.mjs` | jsdom + servidor real |
| E2E | `tools/editor-e2e.mjs` | Firefox + geckodriver + servidor |

- Modelo puro: agregar a `tests/editor-model.test.js` (o un archivo nuevo importado en
  `tools/node-tests.mjs` y `tests/index.html`).
- Servidor: usar un directorio temporal y `createEditorServer`.
- Smoke: copiar `demo/` a un temporal, iniciar el servidor y montar jsdom.
- E2E: el test inicia el servidor y usa Firefox real.

## 10. Debug

### En el editor

- **Salida** muestra errores de preview y acciones.
- Click en el estado del preview abre el detalle completo.
- **Problemas** muestra validación/warnings del documento.
- **Refrescar preview** recarga el documento activo.

### En DevTools

```js
// Proyecto activo
await (await fetch('/api/session', { cache: 'no-store' })).json()

// Árbol
await (await fetch('/api/project/tree', { cache: 'no-store' })).json()

// Leer un archivo
await (await fetch('/api/project/file?path=' + encodeURIComponent('scenes/arena.json'))).text()
```

### En el servidor

- Errores de permisos, puerto ocupado y paths inválidos se imprimen en la terminal.
- `GET /api/health` confirma que el servidor está vivo.
- Los logs de errores 500 incluyen el stack en la terminal.

## 11. Performance y límites

- `project.sync()` ya no existe: no se copia el proyecto.
- El árbol hace una petición a `/api/project/tree`; para proyectos enormes convendría
  paginar o cachear.
- El preview recarga el documento completo después de cada cambio (debounce de 140 ms).
- `History` guarda snapshots completos (máximo 200).
- `Session.save` hace un `PUT` por documento; no hay batching.
- El motor usa broadphase O(n²) y no tiene swept AABB.
- No hay watcher de archivos; **Refrescar preview** cubre cambios externos.
- Varias pestañas/Editores externos: último guardado gana.

## 12. Checklist antes de cerrar un cambio

- [ ] `npm test` pasa (modelo + servidor).
- [ ] `npm run test:editor` pasa.
- [ ] `npm run test:e2e` pasa en Firefox (si toca UI/API).
- [ ] `npm run docs` si cambió un schema.
- [ ] Crear proyecto con `npm run new` → `npm install` → `npm run dev`.
- [ ] Abrir `demo/` y editar una escena; verificar autosave en disco.
- [ ] Importar un asset → preview se actualiza.
- [ ] Exportar/abrir en git: el diff es legible.
- [ ] Actualizar `editor.md`, `editor-server.md`, `editor-troubleshooting.md`,
      `project-format.md` o este documento si cambió el comportamiento.

## 13. Deuda técnica y roadmap

- Watcher de archivos (SSE) para refrescar el árbol/preview automáticamente.
- Reescritura automática de referencias al renombrar/borrar archivos.
- Buscador de assets faltantes en Problemas.
- Command palette (`Ctrl+K`).
- Docking libre y layouts por proyecto.
- Preview incremental en lugar de recarga completa.
- Runner genérico por proyecto (hoy Run es específico del demo).
- Instancias de escena anidadas (requiere cambio de motor).
- Edición de scripts o integración con editor externo.
- ETag/If-Match para evitar pisadas entre pestañas.
