# Especificación Técnica — Asignación 2

## Web Component `<animated-sprite>` · sprite animado en Canvas

---

## 1. Información general

| Campo | Valor |
|---|---|
| **Curso** | Web I |
| **Asignación** | Asignación 2 — Sprite animado en Canvas |
| **Integrantes** | _[COMPLETAR: nombre 1]_, _[COMPLETAR: nombre 2]_, _[COMPLETAR: nombre 3]_ |
| **Fecha de entrega** | Miércoles 21/10/2026 |
| **Stack** | HTML5, CSS3 y JavaScript vanilla (ES6+) — Canvas 2D API + Web Components (Custom Elements + Shadow DOM) |
| **Restricciones** | Sin frameworks, sin dependencias y sin paso de build |
| **Repositorio / entrega** | _[COMPLETAR: URL o medio de entrega]_ |

---

## 2. Objetivo y enfoque

La consigna pide un **sprite animado dibujado en un `<canvas>`** (dentro de un `<div>`), compuesto por fragmentos de un **sprite sheet**, que responde al movimiento con las **flechas del teclado**.

Dado que la parte "de juego" es acotada y se ampliará en entregas futuras, esta entrega concentra su valor técnico en un **Web Component reutilizable y desacoplado**: `<animated-sprite>`. El componente encapsula:

- Carga y lectura del *sprite sheet*.
- Recorte y dibujo de cada fotograma en el canvas (`drawImage`).
- Reproducción de animaciones nombradas (`fps`, bucle, retención de frame).
- Transiciones configurables entre animaciones.
- Espejado (izquierda/derecha) y escalado con render pixelado.
- Eventos custom de ciclo de vida.

El movimiento (física, gravedad, colisiones, cámara) **no** vive en el componente: lo consume una **demo de plataformas** que demuestra cómo usar la API.

> **Idea rectora:** el componente es infraestructura reutilizable y **agnóstica**; la demo es un simple consumidor de su API pública.

### 2.1 Relación con la Asignación 1

Se mantienen las mismas convenciones que en la Asignación 1 (`<custom-tabs>` / `<custom-panel>`):

- Componentes **vanilla**, **desacoplados** y **auto-registrados** al importarse como módulo ES.
- API documentada por **Atributos / Propiedades / Métodos / Eventos**.
- **Serving por HTTP** (los `import` de módulos no funcionan desde `file://`).
- Misma estructura de carpetas (`/src`, `/docs`, `README.md`).

---

## 3. Alcance

### 3.1 Dentro del alcance

- Custom Element `<animated-sprite>` con Shadow DOM.
- API declarativa (atributos HTML) e imperativa (propiedades y métodos JS).
- Descriptor de animaciones configurable.
- Bucle interno de animación con `requestAnimationFrame` basado en tiempo (`deltaTime`).
- Transiciones configurables entre animaciones.
- Espejado horizontal y escalado con render pixelado.
- Eventos custom de ciclo de vida.
- **Demo mínima de plataformas** que mueve el sprite con las flechas (gravedad + salto + cámara con scroll horizontal).
- Sprite sheet creado por el equipo.
- Documentación de la API (`README.md` + `docs/animated-sprite.md`).

### 3.2 Fuera del alcance (entregas futuras)

- Puntaje, vidas, niveles, enemigos, recolectables.
- Pantallas de inicio, pausa y *game over*.
- Sonido y música.
- Guardado de progreso (`localStorage`).
- Varios personajes simultáneos en una misma instancia.

---

## 4. Interpretación de la consigna

La consigna pide: *"un `<div>` `<canvas>` donde el canvas dibuje fragmentos de una imagen para animar mediante un sprite sheet, de acuerdo al movimiento del div con las flechas"*.

| Punto de la consigna | Cómo se resuelve |
|---|---|
| Estructura `<div><canvas>` | El componente crea esa estructura dentro de su **Shadow DOM**. El usuario escribe `<animated-sprite>`. |
| Dibujo por fragmentos | `ctx.drawImage(imagen, sx, sy, sw, sh, dx, dy, dw, dh)` recorta cada celda del sheet. |
| Movimiento con las flechas | La **demo** escucha el teclado (`←`/`→` caminar, `↑`/`Espacio` saltar), calcula la física y actualiza posición + animación vía la API. |
| "Movimiento del div" | El sprite vive en un mundo más ancho que el viewport; la cámara desplaza el contenedor del mundo (transformación CSS) siguiendo al personaje. |

---

## 5. Arquitectura general

```mermaid
flowchart TD
    subgraph DOM[Documento HTML - src/index.html]
        VP[div.viewport]
        W[div.world - ancho mayor al viewport]
        SPR[animated-sprite]
        VP --> W --> SPR
    end

    subgraph GAME[Demo · src/js/script.js]
        IN[input: teclado]
        PH[physics: gravedad, salto]
        CAM[camera: scroll]
        CTL[orquesta y llama a la API]
        IN --> CTL
        PH --> CTL
        CAM --> CTL
    end

    subgraph COMP[Web Component · src/js/animated-sprite.js]
        SH[Shadow DOM: div > canvas]
        EN[engine: drawImage + rAF]
        SH --> EN
    end

    CTL -->|play, flip, setPosition| SPR
    SPR -.->|eventos custom| CTL
```

**Desacoplamiento:** el componente no conoce el mundo, ni las teclas, ni la gravedad. Solo expone una API de presentación; la demo decide *qué* animación reproducir y *dónde* ubicar el sprite.

---

## 6. Estructura del proyecto

```
/
├── README.md                     # Documentación general (estilo Asignación 1)
├── docs/
│   └── animated-sprite.md        # Documentación detallada de la API del componente
└── src/
    ├── index.html                # Demo de plataformas
    ├── css/
    │   └── styles.css            # Estilos de la demo (viewport, mundo, plataformas)
    ├── assets/
    │   └── sprites/
    │       └── player.png        # Sprite sheet (192×96)
    └── js/
        ├── animated-sprite.js    # Web Component (núcleo de la entrega, se auto-registra)
        └── script.js             # Lógica de la demo (input, física, cámara)
```

> La lógica de la demo puede separarse en módulos (`input.js`, `physics.js`, `camera.js`) si aporta claridad; `script.js` los orquesta.

---

## 7. Especificación del Web Component `<animated-sprite>`

### 7.1 Inclusión y registro

El archivo se **auto-registra** al importarlo (igual que `custom-tabs.js`):

```html
<script type="module" src="./js/animated-sprite.js"></script>
```

```js
// animated-sprite.js (al final del archivo)
class AnimatedSprite extends HTMLElement { /* … */ }
customElements.define('animated-sprite', AnimatedSprite);
```

### 7.2 Shadow DOM y partes

Estructura interna (Shadow DOM `mode: 'open'`):

```html
<!-- Dentro del Shadow DOM -->
<div class="stage" part="stage">
  <canvas class="canvas" part="canvas"></canvas>
</div>
```

- El `<canvas>` tiene el tamaño real del componente (`cellWidth × scale`).
- Con `pixelated`, se aplica `image-rendering: pixelated`.

### 7.3 Atributos (API declarativa)

Todos los atributos observados se reflejan en propiedades vía `attributeChangedCallback`.

| Atributo | Tipo | Descripción | Defecto |
|---|---|---|---|
| `src` | string | URL del sprite sheet. | — |
| `cell-width` | number | Ancho de cada celda (fotograma), en px. | `32` |
| `cell-height` | number | Alto de cada celda, en px. | `32` |
| `columns` | number | Columnas de la grilla. | _inferido_ |
| `rows` | number | Filas de la grilla. | _inferido_ |
| `scale` | number | Factor de escala del dibujo (1 = original). | `1` |
| `pixelated` | boolean | Activa el render pixelado (sin suavizado). | `true` |
| `flip` | boolean | Espeja horizontalmente el sprite. | `false` |
| `animation` | string | Animación actual (declarativa). | — |
| `autoplay` | boolean | Inicia la animación al cargar. | `true` |
| `paused` | boolean | Pausa el bucle interno. | `false` |

> Las animaciones se definen por propiedad/método (requieren estructura), no por atributo, salvo el caso simple de un atributo `animations` con JSON serializado.

### 7.4 Propiedades (API imperativa)

| Propiedad | Tipo | Descripción |
|---|---|---|
| `sheet` | `HTMLImageElement \| ImageBitmap` | Imagen ya cargada (alternativa a `src`). |
| `frameSize` | `{ width, height }` | Tamaño de celda (equivale a `cell-width`/`cell-height`). |
| `grid` | `{ columns, rows }` | Dimensiones de la grilla. |
| `animations` | `Record<string, AnimationDef>` | Descriptor de animaciones (ver 7.5). |
| `currentAnimation` | `string` (get) | Animación en curso. |
| `currentFrame` | `number` (get) | Frame actual dentro de la animación. |
| `isPlaying` | `boolean` (get) | Si el bucle está activo. |
| `ready` | `boolean` (get) | Si el sprite sheet terminó de cargar. |

### 7.5 Descriptor de animaciones

La grilla es **uniforme**: cada animación ocupa una fila y un rango de columnas.

```js
sprite.animations = {
  //         fila  desde  hasta  fps  loop  transición(ms)
  idle: { row: 0, from: 0, to: 3, fps: 6,  loop: true,  transition: 0  },
  run:  { row: 1, from: 0, to: 5, fps: 12, loop: true,  transition: 80 },
  jump: { row: 2, from: 0, to: 1, fps: 8,  loop: false, hold: 1 },
  fall: { row: 2, from: 2, to: 2, fps: 1,  loop: true },
};
```

| Campo | Tipo | Oblig. | Descripción |
|---|---|---|---|
| `row` | number | sí | Fila de la grilla (0-based). |
| `from` | number | sí | Columna inicial (0-based, inclusive). |
| `to` | number | sí | Columna final (0-based, inclusive). |
| `fps` | number | no | Fotogramas por segundo (defecto `12`). |
| `loop` | boolean | no | Si se repite (defecto `true`). |
| `hold` | number | no | Repeticiones extra del último frame en animaciones sin loop (defecto `0`). |
| `transition` | number | no | Milisegundos de transición al entrar (defecto `0` = corte seco). |
| `frames` | number[] | no | Alternativa a `from`/`to` para frames no contiguos (tiene prioridad). |

### 7.6 Métodos

| Método | Devuelve | Descripción |
|---|---|---|
| `load()` | `Promise<void>` | Carga el sprite sheet desde `src`; resuelve cuando está listo. |
| `play(name, options?)` | `this` | Reproduce la animación `name`. `options`: `{ restart = false, ignoreIfSame = true }`. |
| `stop()` | `this` | Detiene el bucle y deja el frame actual. |
| `pause()` / `resume()` | `this` | Pausa / reanuda el bucle conservando el frame. |
| `setFrame(index)` | `this` | Fija manualmente un frame (depuración). |
| `setAnimations(defs)` | `this` | Reemplaza/agrega el descriptor de animaciones. |
| `setFlip(value)` | `this` | Espeja (`true`) o restaura (`false`). |
| `setPosition(x, y)` | `this` | Posiciona el componente (aplica `translate(x, y)`). |
| `toDataURL()` | `string` | Devuelve el canvas como PNG (depuración / exportación). |
| `destroy()` | — | Detiene el bucle, libera listeners y recursos. |

**Ejemplo (imperativo):**

```js
const fox = document.querySelector('#player');

fox.animations = {
  idle: { row: 0, from: 0, to: 3, fps: 6,  loop: true },
  run:  { row: 1, from: 0, to: 5, fps: 12, transition: 80 },
  jump: { row: 2, from: 0, to: 1, fps: 8,  loop: false, hold: 1 },
  fall: { row: 2, from: 2, to: 2, fps: 1,  loop: true },
};

await fox.load();
fox.setPosition(120, 300).setFlip(false).play('run');
```

### 7.7 Eventos

Todos con `bubbles: true` y `composed: true` (igual que en la Asignación 1).

| Evento | `detail` | Cuándo |
|---|---|---|
| `sprite-load` | `{}` | El sprite sheet terminó de cargar. |
| `sprite-error` | `{ error }` | Falló la carga de la imagen. |
| `animation-change` | `{ from, to }` | Cambió la animación. |
| `frame` | `{ name, index }` | Cambió el fotograma. |
| `animation-loop` | `{ name }` | Una animación con loop volvió a empezar. |
| `animation-complete` | `{ name }` | Terminó una animación sin loop. |

```js
fox.addEventListener('animation-complete', (e) => {
  if (e.detail.name === 'jump') fox.play('fall');
});
```

### 7.8 Bucle de animación y transiciones

- **Loop interno** con `requestAnimationFrame`.
- Avance basado en **tiempo real** (`deltaTime`), para velocidad constante sin importar los FPS del monitor:

  ```js
  this._accum += deltaTime;
  const frameDuration = 1000 / anim.fps;
  while (this._accum >= frameDuration) {
    this._accum -= frameDuration;
    this._advanceFrame();
  }
  ```

- **Transiciones:** si la animación destino tiene `transition > 0`, al entrar se hace un *crossfade* dibujando el último frame anterior con `ctx.globalAlpha` decreciente. Si es `0`, el cambio es instantáneo.
- **Pausa automática:** el bucle se pausa cuando `document.hidden` es `true` (pestaña oculta).

### 7.9 Espejado y escalado pixelado

```js
// flip
ctx.save();
ctx.translate(flip ? w : 0, 0);
ctx.scale(flip ? -1 : 1, 1);
ctx.drawImage(sheet, sx, sy, sw, sh, 0, 0, w, h);
ctx.restore();
```

- Tamaño de dibujo: `cellWidth × scale` y `cellHeight × scale`.
- Con `pixelated`: `ctx.imageSmoothingEnabled = false` + `image-rendering: pixelated`.
- Se recomienda **escala entera** (2×, 3×…) para nitidez.

### 7.10 Tematización (variables CSS + `::part()`)

Los estilos internos quedan **encapsulados en el Shadow DOM** y se personalizan desde afuera con los dos mecanismos estándar (mismo criterio que la Asignación 1).

**Variables CSS (design tokens):**

| Variable | Por defecto | Afecta a |
|---|---|---|
| `--sprite-image-rendering` | `pixelated` | Suavizado del escalado. |
| `--sprite-background` | `transparent` | Fondo del área del canvas. |
| `--sprite-width` | `auto` | Ancho de presentación del componente. |
| `--sprite-height` | `auto` | Alto de presentación del componente. |

**Partes (`::part`):**

| Parte | Nodo |
|---|---|
| `stage` | `<div>` contenedor interno. |
| `canvas` | El `<canvas>` de dibujo. |

```css
animated-sprite          { --sprite-background: #0f172a; }
animated-sprite::part(canvas) { border-radius: 4px; box-shadow: 0 8px 24px rgba(0,0,0,.35); }
```

> El **host** (`<animated-sprite>`) además se estiliza como cualquier elemento (`class`, `style`, selector de etiqueta).

---

## 8. Demo consumidora: plataformas mínimo

La demo demuestra la API y la consigna (movimiento con flechas + mundo con scroll horizontal). La mecánica es **libre** según la consigna; se elige plataformas con gravedad y salto.

### 8.1 Controles

| Tecla | Acción |
|---|---|
| `←` | Caminar a la izquierda (activa `flip = true`). |
| `→` | Caminar a la derecha (activa `flip = false`). |
| `↑` o `Espacio` | Saltar (solo si está en el suelo). |

### 8.2 Física (parámetros de referencia, ajustables)

| Parámetro | Valor | Descripción |
|---|---|---|
| `GRAVITY` | `2000 px/s²` | Aceleración hacia abajo. |
| `JUMP_SPEED` | `700 px/s` | Impulso vertical al saltar. |
| `MOVE_SPEED` | `220 px/s` | Velocidad horizontal. |
| `MAX_FALL` | `1200 px/s` | Velocidad terminal de caída. |

**Selección de animación según estado:**

```
si  no enSuelo  y  vy < 0   -> play('jump')
si  no enSuelo  y  vy >= 0  -> play('fall')
si  enSuelo  y  |vx| > 0    -> play('run')
si  enSuelo  y  vx == 0     -> play('idle')
```

### 8.3 Cámara y mundo

- `.viewport`: `overflow: hidden`, tamaño fijo (p. ej. `960 × 360`).
- `.world`: ancho mayor (p. ej. `3000 px`) con las plataformas.
- La cámara sigue al personaje (centrado o con *deadzone*) y se limita a los bordes del mundo.
- Desplazamiento: `world.style.transform = translateX(-cameraX)`.

### 8.4 Sprite sheet (propuesta — lo crea el equipo)

- **Personaje propuesto:** un zorro explorador en *pixel-art* (pocos colores, fácil de dibujar). _Sujeto a confirmación del equipo._
- **Tamaño de celda:** `32 × 32 px`.
- **Grilla:** `6 columnas × 3 filas` → imagen de `192 × 96 px`.

| Fila | Animación | Frames (columnas) | fps | Loop |
|---|---|---|---|---|
| 0 | `idle` | 0–3 (4) | 6 | sí |
| 1 | `run` | 0–5 (6) | 12 | sí |
| 2 | `jump` | 0–1 (2) | 8 | no |
| 2 | `fall` | 2 (1) | 1 | sí |

---

## 9. Requerimientos y normas

1. **Web Component desacoplado**, implementado como clase `HTMLElement`, registrado con `customElements.define`.
2. **HTML o JavaScript:** el sprite sheet y la configuración pueden declararse por atributos HTML o asignarse por JS (propiedades y métodos).
3. **Modularidad:** el componente no conoce detalles del juego (nada de "plataformas", "gravedad" ni teclas en su lógica).
4. **Encapsulamiento:** Shadow DOM; personalización desde afuera con **variables CSS** y **`::part()`**.
5. **Animación obligatoria:** el dibujo de frames y las transiciones se resuelven en el canvas con `drawImage`, controlados por JS.
6. **Vanilla:** sin frameworks, sin dependencias, sin build.

### 9.1 Requisitos funcionales (RF)

| ID | Requisito |
|---|---|
| RF-01 | El componente debe registrarse como Custom Element y auto-registrarse al importarse. |
| RF-02 | Debe encapsular un `<div>` con un `<canvas>` en Shadow DOM. |
| RF-03 | Debe cargar un sprite sheet desde `src` y avisar por `Promise`/evento al terminar. |
| RF-04 | Debe dibujar fotogramas recortados con `drawImage`. |
| RF-05 | Debe reproducir animaciones nombradas con `fps`, `loop` y `hold` configurables. |
| RF-06 | Debe permitir cambiar de animación por `play()`, por propiedad y por atributo. |
| RF-07 | Debe soportar transiciones configurables entre animaciones. |
| RF-08 | Debe espejar horizontalmente el sprite (`flip`). |
| RF-09 | Debe escalar el dibujo con render pixelado. |
| RF-10 | Debe emitir los eventos definidos en 7.7. |
| RF-11 | La demo debe mover al personaje con las flechas (caminar + saltar) con gravedad. |
| RF-12 | La demo debe desplazar la cámara en un mundo más ancho que el viewport. |

### 9.2 Requisitos no funcionales (RNF)

| ID | Requisito |
|---|---|
| RNF-01 | JavaScript vanilla: sin librerías ni frameworks externos. |
| RNF-02 | Animación independiente de la tasa de refresco (basada en `deltaTime`). |
| RNF-03 | Componente desacoplado: sin dependencias de la demo ni del DOM global. |
| RNF-04 | Código modular, comentado (JSDoc en la cabecera del componente) y con responsabilidades separadas. |
| RNF-05 | Estilos encapsulados en Shadow DOM (sin filtrar CSS al documento). |
| RNF-06 | Sin *memory leaks*: `destroy()` cancela el `rAF` y remueve listeners. |
| RNF-07 | Documentación de la API con ejemplos declarativos e imperativos. |

---

## 10. Criterios de aceptación

- [ ] `<animated-sprite>` funciona importando el módulo (`<script type="module">`).
- [ ] El canvas interno recorta correctamente cada celda del sprite sheet.
- [ ] `idle`, `run`, `jump` y `fall` se reproducen a la velocidad configurada.
- [ ] El paso `run → jump → fall → run` se ve fluido (con transición donde corresponde).
- [ ] El sprite se espeja al caminar hacia la izquierda.
- [ ] El escalado se ve nítido (pixelado) con escala entera.
- [ ] `sprite-load`, `animation-change` y `animation-complete` se disparan.
- [ ] La apariencia se ajusta desde afuera con variables CSS y `::part()`.
- [ ] El personaje camina con `←`/`→` y salta con `↑`/`Espacio`.
- [ ] La cámara sigue al personaje y respeta los límites del mundo.
- [ ] El proyecto corre sirviéndolo por HTTP sin dependencias externas.

---

## 11. Plan de trabajo (3 integrantes · ~1 semana)

> Reparto **propuesto** (trabajo sin roles fijos); se busca que todos toquen el componente.

| Día | Foco | Entregable |
|---|---|---|
| Dom 18 – Lun 19 | Diseño de la API + esqueleto del componente + boceto del sprite sheet | `animated-sprite.js` con carga y dibujo de frames |
| Lun 19 – Mar 20 | Descriptor de animaciones, `play()`, bucle con `deltaTime`, eventos | Animaciones funcionando |
| Mar 20 | Transiciones, `flip`, escala pixelada, tematización, `destroy()` | Componente completo |
| Mié 21 (mañana) | Demo: input, física, colisiones | Personaje moviéndose |
| Mié 21 (mañana) | Cámara + scroll + pulido visual | Demo terminada |
| Mié 21 | `docs/animated-sprite.md`, `README.md`, checklist y entrega | Entrega final |

**Reparto sugerido:**

- **Persona A:** núcleo del componente (Shadow DOM, canvas, `drawImage`, bucle).
- **Persona B:** API (descriptor, `play`/eventos, transiciones, flip/escala, tematización).
- **Persona C:** sprite sheet, demo de plataformas (input, física, cámara) y documentación.

---

## 12. Riesgos y mitigación

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Sprite sheet desalineado de la grilla | Animación "cortada" | Definir la grilla primero; validar celdas de 32×32; helper de depuración con límites de celda. |
| Saltos de frames por `rAF` sin `deltaTime` | Velocidad irregular | Implementar el acumulador de tiempo desde el inicio. |
| Transiciones complejas consumen tiempo | Retraso | Empezar con corte seco; el crossfade es incremental. |
| Acoplar la física dentro del componente | Deuda técnica / menor nota | Contrato claro: el componente no conoce teclado ni gravedad. |
| Colisiones imprecisas en plataformas | Salto/borde defectuoso | Empezar con AABB simple y ajustar. |
| Deadline ajustado (miércoles) | Entrega incompleta | Priorizar RF-01…RF-06 y RF-12; los extras al final. |

---

## 13. Anexos

### 13.1 Ejemplo de uso declarativo

```html
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Demo — animated-sprite</title>
  <link rel="stylesheet" href="./css/styles.css" />
</head>
<body>
  <div class="viewport">
    <div class="world">
      <animated-sprite
        id="player"
        src="./assets/sprites/player.png"
        cell-width="32"
        cell-height="32"
        columns="6"
        rows="3"
        scale="3"
        pixelated
        animation="idle"
      ></animated-sprite>
    </div>
  </div>

  <script type="module" src="./js/animated-sprite.js"></script>
  <script type="module" src="./js/script.js"></script>
</body>
</html>
```

### 13.2 Documento de la API (extracto de `docs/animated-sprite.md`)

```js
// 1. Cargar
const sprite = document.querySelector('#player');
await sprite.load();

// 2. Configurar animaciones
sprite.setAnimations({
  idle: { row: 0, from: 0, to: 3, fps: 6 },
  run:  { row: 1, from: 0, to: 5, fps: 12, transition: 80 },
  jump: { row: 2, from: 0, to: 1, fps: 8, loop: false },
  fall: { row: 2, from: 2, to: 2, fps: 1 },
});

// 3. Reproducir y transformar
sprite.play('run').setFlip(true).setPosition(240, 300);

// 4. Escuchar eventos
sprite.addEventListener('animation-change', (e) => {
  console.log(`${e.detail.from} → ${e.detail.to}`);
});
```

### 13.3 Cabecera JSDoc del componente (convención de la Asignación 1)

```js
/**
 * <animated-sprite> — Web Component de sprite animado en Canvas.
 *
 * Dibuja fotogramas de un sprite sheet (grilla uniforme) en un <canvas> dentro
 * de su Shadow DOM. Reproduce animaciones nombradas, con transiciones, flip,
 * escalado pixelado y eventos. Es agnostico al juego: no conoce teclado,
 * fisica ni escenario.
 *
 * HTML:
 *   <animated-sprite src="./sprites/player.png" cell-width="32"
 *     cell-height="32" columns="6" rows="3" scale="3" pixelated></animated-sprite>
 *
 * JS:
 *   await sprite.load();
 *   sprite.animations = { idle: { row:0, from:0, to:3, fps:6 }, ... };
 *   sprite.play('idle');
 *
 * Atributos:   src, cell-width, cell-height, columns, rows, scale, pixelated,
 *              flip, animation, autoplay, paused
 * Propiedades: sheet, frameSize, grid, animations, currentAnimation,
 *              currentFrame, isPlaying, ready
 * Metodos:     load(), play(name, opts), stop(), pause(), resume(),
 *              setFrame(i), setAnimations(defs), setFlip(v), setPosition(x,y),
 *              toDataURL(), destroy()
 * Eventos:     sprite-load, sprite-error, animation-change, frame,
 *              animation-loop, animation-complete
 * Tema:        variables CSS --sprite-image-rendering, --sprite-background,
 *              --sprite-width, --sprite-height;
 *              Partes: ::part(stage), ::part(canvas)
 */
```

### 13.4 Wireframe de la demo

```
┌──────────────────────────── viewport (960×360) ────────────────────────────┐
│                                                                             │
│          ▄▄▄            ▄▄▄▄▄            ▄▄▄▄▄▄▄▄▄                          │
│     🦊  (personaje)                                  ▄▄▄                     │
│  ▀▀▀▀▀▀▀▀▀▀▀    ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀   │
└─────────────────────────────────────────────────────────────────────────────┘
    ← →  caminar          ↑ / Espacio  saltar          (cámara con scroll)
```

### 13.5 Cómo ejecutar

Los `import` de módulos requieren servir por **HTTP** (no `file://`):

```bash
cd src && python3 -m http.server
```

- Abrir `http://localhost:8000/index.html`

---

_Fin del documento._
