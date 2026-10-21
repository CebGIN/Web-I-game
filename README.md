# Asignación 2 — `<animated-sprite>`

Web Component vanilla que dibuja un **sprite animado en Canvas** a partir de un *sprite sheet*, más una **demo simple** que lo mueve con las flechas del teclado.

| | |
|---|---|
| **Curso** | Web I |
| **Entrega** | Miércoles 21/10/2026 |
| **Stack** | HTML5, CSS3, JavaScript ES6+ · Canvas 2D + Custom Elements + Shadow DOM |
| **Restricciones** | Sin frameworks, sin dependencias, sin build |

## Ejecutar

Los `import` de módulos requieren servir por **HTTP** (no `file://`):

```bash
cd src && python3 -m http.server
```

Abrir <http://localhost:8000/index.html>.

**Controles:** `←` `→` caminar · `↑` / `Espacio` saltar.

## Idea rectora

El componente es **infraestructura reutilizable y agnóstica**; la demo es un simple consumidor de su API pública.

```
src/js/animated-sprite.js   Web Component: carga, recorte (drawImage), animaciones,
                            flip, escala pixelada, evento de cambio.
src/js/script.js            Demo: teclado, gravedad, salto, cámara.
                            Solo le dice al componente QUÉ animación y DÓNDE.
```

El componente no conoce teclado, gravedad ni escenario (RNF-03). Se comunican por:

- **Hacia el componente:** `play()`, `flip`, `style.transform`.
- **Desde el componente:** evento `animation-change`.

## Cómo se resuelve la consigna

| Consigna | Solución |
|---|---|
| `<div>` + `<canvas>` | El componente los crea en su **Shadow DOM**: `div.stage > canvas.canvas`. El usuario escribe `<animated-sprite>`. |
| Fragmentos de un sprite sheet | `ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh)` recorta cada celda. |
| Movimiento con las flechas | La demo lee el teclado, calcula física y actualiza posición + animación vía la API. |
| "Movimiento del div" | El sprite vive en un `.world` de 3000 px; la cámara lo desplaza con `translateX(-camX)` dentro de un `.viewport` de 960×360. |

## Estructura

```
/
├── README.md
├── docs/animated-sprite.md      API completa (atributos, props, métodos, eventos, tema)
├── tools/make_sprite.py         Genera el sprite sheet (opcional; requiere Pillow)
└── src/
    ├── index.html               Demo
    ├── css/styles.css           Estilos de la demo
    ├── assets/sprites/player.png  Sprite sheet 192×96 (celdas 32×32, 6×3)
    └── js/
        ├── animated-sprite.js   Web Component (se auto-registra)
        └── script.js            Lógica de la demo
```

## API en una mirada

```html
<animated-sprite src="./assets/sprites/player.png" cell-width="32" cell-height="32"
  scale="3"></animated-sprite>
```

```js
sprite.animations = {
  idle: { row: 0, from: 0, to: 3, fps: 6 },
  run:  { row: 1, from: 0, to: 5, fps: 12 },
  jump: { row: 2, from: 0, to: 1, fps: 8, loop: false },
  fall: { row: 2, from: 2, to: 2, fps: 1 },
};
await sprite.load();
sprite.play('run');
sprite.flip = true;
sprite.style.transform = 'translate(240px, 300px)';
```

| | |
|---|---|
| **Atributos** | `src`, `cell-width`, `cell-height`, `scale`, `flip` |
| **Propiedades** | `animations` (solo escritura), `animation` (solo lectura), `src`, `cellWidth`, `cellHeight`, `scale`, `flip` |
| **Métodos** | `load()`, `play()` |
| **Eventos** | `animation-change` |

Referencia detallada: [`docs/animated-sprite.md`](docs/animated-sprite.md).

## Decisiones de diseño

- **Atributos como fuente de verdad.** Las propiedades (`scale`, `flip`, …) leen y escriben atributos; así el estado declarativo y el imperativo nunca se desincronizan.
- **Animación por `deltaTime`.** Un acumulador avanza frames cada `1000/fps` ms, independiente de los Hz del monitor. El bucle se cancela al desconectarse del DOM (RNF-02, RNF-06).
- **Componente mínimo.** Solo expone lo necesario: cargar, elegir animación, espejar y escalar. La posición y el resto de la lógica quedan en la demo.
- **Física mínima.** La demo se limita a caminar y saltar con gravedad sobre un suelo plano; sin plataformas, pozos ni colisiones. La cámara sigue al personaje con suavizado y respeta los límites del mundo.

## Estado de los requisitos

| | |
|---|---|
| RF-01 … RF-10 | Componente completo (registro, Shadow DOM, carga, `drawImage`, animaciones, flip, escala, evento de cambio). |
| RF-11 | Demo: caminar y saltar con gravedad. |
| RF-12 | Demo: cámara con scroll horizontal y límites del mundo. |
| RNF-01 … RNF-07 | Vanilla, `deltaTime`, desacoplado, JSDoc, estilos encapsulados, documentación. |
