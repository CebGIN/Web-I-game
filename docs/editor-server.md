# Pyrus Editor — servidor local

> El editor se ejecuta con un servidor Node que sirve la SPA y escribe el proyecto
> directamente en disco. No hay OPFS, service worker ni import/export de proyectos.

## 1. Modelo

Cada proyecto es una carpeta con `project.json`. El servidor se lanza **dentro de esa
carpeta**:

```bash
cd mi-juego
npm run dev
```

`npm run dev` ejecuta el binario `pyrus-editor` instalado como dependencia del proyecto:

```json
{
  "scripts": { "dev": "pyrus-editor" },
  "devDependencies": { "pyrus-engine": "file:../pyrus-engine" }
}
```

El servidor usa `process.cwd()` como raíz. Si no existe `project.json`, termina con un
error. No hay una pantalla de proyectos ni una carpeta global.

## 2. Crear un proyecto

Desde el repo del motor:

```bash
npm run new -- ../mi-juego
cd ../mi-juego
npm install
npm run dev
```

`pyrus-new` genera `project.json`, `package.json`, `.gitignore`, `scenes/escena.json` y
las carpetas `objects/`, `components/`, `assets/`. No ejecuta `npm install`.

## 3. CLI

### `pyrus-editor`

```bash
pyrus-editor [--port 8000] [--host 127.0.0.1] [--open]
```

- `--port`, `-p`: puerto HTTP. Por defecto `8000`.
- `--host`: interfaz. Por defecto `127.0.0.1`.
- `--open`: abre el navegador.
- No acepta una ruta: el proyecto es el directorio actual.

### `pyrus-new`

```bash
pyrus-new <carpeta> [--name "Mi juego"] [--width 1280] [--height 720]
```

- La carpeta no debe tener archivos de proyecto; se permiten `.git` y `.gitignore`.
- Calcula la dependencia `file:` relativa al repo del motor.
- Imprime los pasos siguientes.

## 4. URLs

```text
http://localhost:8000/editor/                 SPA
http://localhost:8000/demo/                   juego
http://localhost:8000/src/                    motor
http://localhost:8000/p/<hash>/project.json   proyecto activo
http://localhost:8000/p/<hash>/assets/...     assets del proyecto
```

`<hash>` es un SHA-1 corto de la ruta real del proyecto. No expone la ruta absoluta y
hace que los enlaces viejos fallen si el servidor se reinicia con otro proyecto.

## 5. API

Solo existe el proyecto activo. No hay endpoints para abrir rutas arbitrarias ni para
listar/crear/borrar proyectos.

| Método | Ruta | Uso |
|---|---|---|
| `GET` | `/api/health` | Estado y datos básicos del proyecto. |
| `GET` | `/api/session` | Proyecto activo y manifiesto. |
| `GET` | `/api/project/tree` | Lista recursiva de archivos. |
| `GET` | `/api/project/file?path=...` | Leer un archivo. |
| `PUT` | `/api/project/file?path=...` | Escribir un archivo (body binario). |
| `DELETE` | `/api/project/file?path=...` | Borrar un archivo. |
| `POST` | `/api/project/rename` | `{ "from": "...", "to": "..." }` |
| `POST` | `/api/project/mkdir` | `{ "path": "..." }` |

Las escrituras requieren la cabecera `X-Pyrus-Editor: 1`. El cliente la envía
automáticamente.

## 6. Seguridad

- Escucha en `127.0.0.1` por defecto.
- Valida `Host`, `Origin` y `Sec-Fetch-Site`.
- Rechaza rutas absolutas, `..`, bytes nulos y symlinks que salgan del proyecto.
- No edita `package.json`, lockfiles, `.gitignore`, `.git` ni `node_modules`.
- Escritura atómica: archivo temporal + `rename`.
- Límite de body: 128 MB para archivos, 1 MB para JSON.
- `Cache-Control: no-store` para evitar previews con archivos viejos.

Si usás `--host 0.0.0.0`, el servidor queda accesible en la red local. No hay
autenticación: usalo solo en una red de confianza.

## 7. Versionado

El editor no genera archivos de caché. El proyecto se versiona normalmente:

```bash
git add project.json package.json package-lock.json scenes objects components assets
git commit -m "Escena inicial"
```

`node_modules/` se ignora. No hay ZIP ni importación: el backup es git o una copia de la
carpeta.

## 8. Distribución

El `package.json` del motor expone:

```json
"bin": {
  "pyrus-editor": "./tools/editor-server.mjs",
  "pyrus-new": "./tools/new-project.mjs"
}
```

En desarrollo local, un proyecto puede depender del motor con `file:../pyrus-engine`.
Para publicar, reemplazá esa ruta por una versión semver y agregá los archivos del
editor al campo `files`.

## 9. Diagnóstico

```bash
# Ver si el servidor responde
curl http://localhost:8000/api/health

# Ver el proyecto activo
curl http://localhost:8000/api/session

# Ver el árbol
curl http://localhost:8000/api/project/tree
```

Si `npm run dev` dice `pyrus-editor: not found`, falta `npm install` en el proyecto.
Si dice que no hay `project.json`, estás en la carpeta equivocada.
