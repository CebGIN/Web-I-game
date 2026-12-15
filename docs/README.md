# Documentación — Pyrus Engine

Índice de documentos. El README principal tiene el quick start.

## Editor

| Documento | Para quién | Contenido |
|---|---|---|
| [`editor.md`](./editor.md) | Usuarios | Crear/abrir proyectos, UI, edición, sprites, preview, atajos, tests y límites. |
| [`editor-server.md`](./editor-server.md) | Usuarios y mantenedores | Servidor local, CLI, API, seguridad y versionado. |
| [`editor-maintenance.md`](./editor-maintenance.md) | Mantenedores | Arquitectura, módulos, invariantes, tareas comunes, debug y checklist. |
| [`editor-troubleshooting.md`](./editor-troubleshooting.md) | Usuarios y mantenedores | Problemas frecuentes: arranque, assets, servidor, Run, referencias. |
| [`project-format.md`](./project-format.md) | Usuarios y mantenedores | Manifiesto `pyrus-project` y estructura del proyecto versionado. |

## Motor y formatos

| Documento | Contenido |
|---|---|
| [`engine-spec.md`](./engine-spec.md) | Contrato técnico del motor, componentes, sistemas, loader y editor. |
| [`scene-format.md`](./scene-format.md) | `game-scene`, `game-object`, `game-component`, `use`, merge y serialización. |
| [`design-memory.md`](./design-memory.md) | Decisiones de diseño, por qué y qué se descartó. |
| [`components.md`](./components.md) | Referencia generada de componentes y atributos (no editar a mano). |
| [`animated-sprite.md`](./animated-sprite.md) | API de `pyrus-animated-sprite`, animaciones, eventos y fallback de frame. |

## Herramientas

| Archivo | Uso |
|---|---|
| `tools/editor-server.mjs` | Servidor local / binario `pyrus-editor`. |
| `tools/new-project.mjs` | Crea un proyecto / binario `pyrus-new`. |
| `tools/server-test.mjs` | Tests del servidor y de la API. |
| `tools/editor-smoke.mjs` | Smoke de la SPA en jsdom contra el servidor real. |
| `tools/editor-e2e.mjs` | E2E en Firefox real con `geckodriver`. |
| `tools/node-tests.mjs` | Suite del engine + modelo del editor. |
| `tools/gen-docs.mjs` | Regenera `docs/components.md` desde el registro. |
| `tools/make_sprites.py` | Genera los PNG placeholder del demo (Pillow). |
