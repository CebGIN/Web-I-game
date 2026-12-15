# Pyrus Editor — troubleshooting

> Problemas frecuentes del editor. Para la guía de uso ver [`editor.md`](./editor.md);
> para la arquitectura interna, [`editor-maintenance.md`](./editor-maintenance.md);
> para el servidor, [`editor-server.md`](./editor-server.md).

## Diagnóstico rápido

| Síntoma | Causa probable | Acción |
|---|---|---|
| `pyrus-editor: not found` | El proyecto no tiene `node_modules` | `npm install` en la carpeta del proyecto |
| “No se encontró project.json” | `npm run dev` se ejecutó en otra carpeta | `cd` a la carpeta del proyecto |
| “El puerto 8000 ya está ocupado” | Otro servidor está usando el puerto | `npm run dev -- --port 8001` |
| El editor no abre | El servidor no está corriendo o la URL es incorrecta | Revisar la terminal y abrir `/editor/` |
| “N entidad(es) no cargaron” | Una imagen o un `use` no resuelve | Click en el estado del preview; leer Salida |
| “No se pudo cargar la imagen” | Falta el asset, la ruta está mal o el archivo es inválido | Verificar `src`, importar la imagen, refrescar preview |
| El asset está en disco y el preview no cambia | El navegador tiene el documento anterior | **Refrescar preview** |
| Sprite animado invisible | No hay `animation` ni `animations` y la celda `(0,0)` es transparente | Configurar una animación o usar sprite estático |
| El guardado falla | El servidor se detuvo o no tiene permisos de escritura | Revisar la terminal; reiniciar `npm run dev` |
| Cambios externos no aparecen | No hay watcher de archivos | **Refrescar preview** o recargar la página |
| Un proyecto no aparece | No hay lista de proyectos | Abrir su carpeta con `npm run dev` |

## `npm run dev` no arranca

### `pyrus-editor: not found`

El binario viene de la dependencia `pyrus-engine` del proyecto. Ejecutá:

```bash
npm install
```

Verificá que `package.json` tenga:

```json
{
  "scripts": { "dev": "pyrus-editor" },
  "devDependencies": { "pyrus-engine": "file:../pyrus-engine" }
}
```

Si el proyecto se movió, la ruta `file:` dejó de ser válida. Corregila o volvé a crear el
proyecto con `npm run new`.

### “No se encontró project.json”

El servidor usa el directorio actual. Tenés que estar dentro de la carpeta del proyecto:

```bash
cd mi-juego
npm run dev
```

No se acepta `--path`; el proyecto es el `cwd`.

### Puerto ocupado

```bash
npm run dev -- --port 8001
```

También podés cerrar el proceso anterior. En Linux:

```bash
lsof -i :8000
```

### El servidor arranca pero el navegador no abre

Abrí manualmente:

```text
http://localhost:8000/editor/
```

Si usaste `--host 0.0.0.0`, probá con la IP de la máquina.

## “N entidad(es) no cargaron”

El motor **elimina** las entidades que fallan al cargar. Por eso no aparecen en el
viewport y queda el conteo.

1. Hacé click en el estado del preview.
2. Leé el detalle. Ejemplo:

```text
<pyrus-animated-sprite>: no se pudo cargar la imagen
http://localhost:8000/p/<hash>/assets/sprites/projectile.png
```

3. Si menciona una imagen, revisá la sección siguiente.
4. Si menciona `use="..."`, el fragmento no existe, fue renombrado o declara otro `type`.
5. Los mismos errores quedan en **Salida**. Un objeto fallido cuenta una sola vez.

## “No se pudo cargar la imagen”

La URL apunta al proyecto activo. El problema suele ser el archivo o la ruta.

### El archivo no está en el proyecto

Las imágenes de `demo/` no están automáticamente en otro proyecto. Si copiaste un
objeto del demo, copiá también sus assets.

1. En el panel **Proyecto**, expandí `assets/sprites`.
2. Usá el botón **↑** del footer para importar la imagen.
3. Elegí el archivo desde el disco.
4. El editor lo escribe en `assets/sprites/`, actualiza el árbol y refresca el preview.

También podés arrastrar la imagen sobre un objeto con sprite.

### El archivo está, pero el error persiste

- **Preview viejo.** Usá **Refrescar preview**.
- **Ruta absoluta a otro proyecto/demo.** Un `src` como
  `/demo/assets/sprites/projectile.png` funciona solo si ese archivo existe. Para un
  proyecto autocontenido, usá `../assets/sprites/...`.
- **Mayúsculas/minúsculas.** En Linux `projectile.png` y `Projectile.png` son distintos.
- **Archivo inválido.** Un `.png` de 0 bytes o con contenido que no es imagen falla en
  `new Image().onerror`. Reimportá el PNG original.
- **El servidor no está sirviendo el proyecto.** Probá abrir la URL directamente en el
  navegador. Si da 404, revisá que el archivo exista.

### Imagen única vs sprite sheet

- **Imagen única:** usá `pyrus-static-sprite` con `cell-width`/`cell-height` iguales al
  tamaño de la imagen y `row`/`column` en `0`.
- **Sprite sheet:** definí la grilla y las animaciones. Si la celda `(0,0)` está vacía,
  el fallback puede verse transparente hasta que configures una animación con arte.

## Sprite animado invisible

`pyrus-animated-sprite` dibuja:

1. el frame activo si hay `animation`;
2. el primer frame de la primera animación si no hay `animation`;
3. la celda `(0,0)` si no hay animaciones.

Si sigue invisible:

- La celda elegida puede ser transparente: configurá una animación con celdas con arte,
  o usá un sprite estático con `row`/`column` correctos.
- Verificá `cell-width`/`cell-height`; si no coinciden con la grilla, recorta mal.
- Un `scale` muy chico o offsets enormes pueden sacarlo de la vista.
- El objeto puede estar `hidden` o detrás de otro; revisá la jerarquía y el z-index.

## El asset está en el proyecto y el preview no cambia

1. Usá **Refrescar preview** en la toolbar.
2. Si no, recargá la página.
3. Si el archivo cambió fuera del editor, el servidor ya sirve la versión nueva; el
   preview solo necesita recargar el documento.
4. Mirá **Salida**; si el error desapareció pero el objeto no está, puede que el preview
   tenga una versión vieja del documento. Cambiar de tab y volver también recarga.

No hay caché de service worker que limpiar.

## 404 en `/p/<hash>/...`

- El proyecto activo no tiene ese archivo.
- La ruta tiene mayúsculas distintas.
- El archivo está en `node_modules`, `.git` o es un lockfile: el servidor los bloquea.
- El servidor se reinició con otro proyecto y el hash cambió: recargá el editor.

## El guardado falla

- Revisá la terminal del servidor: un error de permisos o de disco aparece ahí.
- Si el servidor se cayó, reiniciá `npm run dev`.
- Si el archivo está abierto por otro programa con bloqueo exclusivo, cerralo.
- El editor no simula guardados: si la API falla, muestra el error.

### Varias pestañas

Dos pestañas editando el mismo proyecto pueden pisarse: cada una tiene su copia en
memoria y autosave. Evitá edición paralela. Si necesitás comparar, usá git o duplicá la
carpeta.

## Run no funciona

- **Run** abre `demo/index.html?scene=<url-del-proyecto>`.
- El demo lee `?scene=` y espera `#player`, `#boss`, HUD y componentes `game-*`.
- Un proyecto nuevo sin esas reglas puede cargar la escena pero no el juego completo.
- Para proyectos propios, el runner genérico sigue en roadmap.
- Verificá que el servidor esté activo y que la escena tenga `startScene` o esté abierta.

## Referencias rotas tras renombrar/borrar

El editor **no reescribe** referencias `use`/`src` automáticamente.

1. Abrí el archivo que falla (el detalle muestra la ruta).
2. Corregí el `src`/`use` en el inspector o abrí el fragmento.
3. Si renombraste una imagen, actualizá todos los componentes que la usaban.
4. Si borraste un archivo por error, recuperalo desde git o un backup.

El roadmap incluye un buscador/reescritor de referencias.

## El editor no arranca

- Tiene que servirse por HTTP local; `file://` no funciona con módulos ES.
- Node 20+.
- Navegador: Firefox reciente, Chrome/Edge recientes o Safari moderno.
- Mirá la consola del navegador y la terminal del servidor.
- Si el servidor falla, el editor muestra una pantalla de error con la causa.

## Inspector cortado o panel de proyecto con espacio vacío

El layout usa `[data-panel] { display:flex }` y `.panel { height:100% }`. Si lo ves mal,
recargá con `Ctrl+Shift+R`; el inspector tiene scroll interno y el footer del proyecto
queda al fondo.

## Cómo reportar un bug

Incluí:

- Navegador y versión.
- Node y sistema operativo.
- URL del editor.
- Pasos exactos.
- Texto del detalle del preview y de **Salida**.
- JSON del objeto/componente afectado.
- Si es un asset: ruta, tamaño y tipo.
- Salida de la terminal del servidor.

Con eso se puede reproducir en `tools/editor-smoke.mjs` o `tools/editor-e2e.mjs`.
