/**
 * Demo de plataformas — consumidor de la API publica de <animated-sprite>.
 *
 * Aqui vive TODO lo que el componente no sabe: teclado, gravedad, colisiones,
 * nivel y camara. El componente solo recibe: play(), setFlip(), setPosition().
 */
import './animated-sprite.js';

// ------------------------------------------------------------ Parametros
const GRAVITY = 2000;     // px/s²
const JUMP_SPEED = 700;   // px/s
const MOVE_SPEED = 220;   // px/s
const MAX_FALL = 1200;    // px/s
const COYOTE_TIME = 0.08; // s de gracia para saltar tras dejar una plataforma
const JUMP_BUFFER = 0.1;  // s que se recuerda un salto pedido justo antes de aterrizar
const CAMERA_LERP = 8;    // suavidad de la camara (mayor = mas rapida)

// Hitbox del personaje dentro del sprite renderizado (32px × scale 3 = 96px).
const HITBOX = { w: 48, h: 66, offX: 24, offY: 24 };

// ------------------------------------------------------------------ DOM
const viewport = document.querySelector('.viewport');
const world = document.querySelector('.world');
const sprite = document.querySelector('#player');
const status = document.querySelector('#status');

const WORLD_W = world.offsetWidth;
const WORLD_H = world.offsetHeight;
const GROUND_H = 60;
const GROUND_Y = WORLD_H - GROUND_H;

// ---------------------------------------------------------------- Nivel
// Suelo con dos pozos + plataformas flotantes (up = altura sobre el suelo).
const ground = [[0, 640], [760, 640], [1520, 780], [2420, 580]]; // [x, ancho]
const floating = [
  [300, 70, 140], [520, 130, 120], [900, 65, 160], [1120, 125, 140], [1340, 185, 120],
  [1650, 75, 200], [1950, 140, 140], [2250, 70, 120], [2560, 100, 160], [2780, 160, 140],
]; // [x, up, ancho]

const solids = [];
function addSolid(x, y, w, h, cls) {
  const el = document.createElement('div');
  el.className = cls;
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  world.append(el);
  solids.push({ x, y, w, h });
}
ground.forEach(([x, w]) => addSolid(x, GROUND_Y, w, GROUND_H, 'ground'));
floating.forEach(([x, up, w]) => addSolid(x, GROUND_Y - up, w, 16, 'platform'));

// -------------------------------------------------------------- Teclado
const keys = new Set();
const JUMP_KEYS = ['ArrowUp', 'Space'];
const GAME_KEYS = ['ArrowLeft', 'ArrowRight', ...JUMP_KEYS];
let jumpBuffer = 0;

window.addEventListener('keydown', (e) => {
  if (!GAME_KEYS.includes(e.code)) return;
  e.preventDefault(); // evita que flechas/espacio hagan scroll de la pagina
  if (!e.repeat && JUMP_KEYS.includes(e.code)) jumpBuffer = JUMP_BUFFER;
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ------------------------------------------------------------ Personaje
const player = { x: 80, y: GROUND_Y - HITBOX.h, w: HITBOX.w, h: HITBOX.h, vx: 0, vy: 0 };
let onGround = false;
let coyote = 0;
let camX = 0;

const overlaps = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function moveX(dx) {
  player.x = Math.min(Math.max(player.x + dx, 0), WORLD_W - player.w);
  for (const s of solids) {
    if (!overlaps(player, s)) continue;
    player.x = dx > 0 ? s.x - player.w : s.x + s.w;
  }
}

function moveY(dy) {
  const prevTop = player.y;
  const prevBottom = player.y + player.h;
  player.y += dy;
  onGround = false;
  for (const s of solids) {
    if (player.x >= s.x + s.w || player.x + player.w <= s.x) continue; // sin solape en X
    if (dy >= 0 && prevBottom <= s.y + 0.01 && player.y + player.h > s.y) {
      player.y = s.y - player.h; // aterriza
      player.vy = 0;
      onGround = true;
    } else if (dy < 0 && prevTop >= s.y + s.h - 0.01 && player.y < s.y + s.h) {
      player.y = s.y + s.h;      // golpea el techo
      player.vy = 0;
    }
  }
}

function respawn() {
  Object.assign(player, { x: 80, y: GROUND_Y - HITBOX.h, vx: 0, vy: 0 });
  camX = 0;
}

// Seleccion de animacion segun estado (ver especificacion 8.2).
function pickAnimation() {
  if (!onGround) return player.vy < 0 ? 'jump' : 'fall';
  return player.vx !== 0 ? 'run' : 'idle';
}

function update(dt) {
  // Horizontal
  const dir = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  player.vx = dir * MOVE_SPEED;
  if (dir !== 0) sprite.setFlip(dir < 0);

  // Salto (con coyote time y buffer)
  coyote = onGround ? COYOTE_TIME : Math.max(0, coyote - dt);
  jumpBuffer = Math.max(0, jumpBuffer - dt);
  if (jumpBuffer > 0 && coyote > 0) {
    player.vy = -JUMP_SPEED;
    jumpBuffer = 0;
    coyote = 0;
    onGround = false;
  }

  // Gravedad y movimiento por ejes
  player.vy = Math.min(player.vy + GRAVITY * dt, MAX_FALL);
  moveX(player.vx * dt);
  moveY(player.vy * dt);

  if (player.y > WORLD_H + 150) respawn(); // cayo a un pozo

  // Le dice al componente QUE animacion y DONDE (nada mas).
  sprite.play(pickAnimation());
  sprite.setPosition(Math.round(player.x - HITBOX.offX), Math.round(player.y - HITBOX.offY));
}

function updateCamera(dt) {
  const viewW = viewport.clientWidth;
  const target = player.x + player.w / 2 - viewW / 2;
  camX += (target - camX) * Math.min(1, CAMERA_LERP * dt);
  camX = Math.min(Math.max(camX, 0), Math.max(0, WORLD_W - viewW));
  const x = Math.round(camX);
  world.style.transform = `translateX(${-x}px)`;
  viewport.style.setProperty('--cam', x); // parallax del fondo (CSS)
}

// ------------------------------------------------------------- Arranque
sprite.setAnimations({
  idle: { row: 0, from: 0, to: 3, fps: 6, loop: true },
  run:  { row: 1, from: 0, to: 5, fps: 12, loop: true, transition: 80 },
  jump: { row: 2, from: 0, to: 1, fps: 8, loop: false, hold: 1 },
  fall: { row: 2, from: 2, to: 2, fps: 1, loop: true },
});

sprite.addEventListener('animation-change', (e) => {
  status.textContent = `animación: ${e.detail.to}`;
});

try {
  await sprite.load();
} catch (err) {
  status.textContent = 'No se pudo cargar el sprite sheet. ¿Estás sirviendo por HTTP?';
  throw err;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  update(dt);
  updateCamera(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
