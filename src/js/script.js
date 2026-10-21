/**
 * Demo mínima — consumidor de la API publica de <animated-sprite>.
 *
 * Solo input, gravedad, salto y camara. El escenario es un suelo plano:
 * no hay plataformas, pozos ni colisiones.
 */
import './animated-sprite.js';

// ------------------------------------------------------------ Parametros
const GRAVITY = 2000;     // px/s²
const JUMP_SPEED = 700;   // px/s
const MOVE_SPEED = 380;   // px/s
const MAX_FALL = 1200;    // px/s
const CAMERA_LERP = 8;    // suavidad de la camara (mayor = mas rapida)
const GROUND_H = 60;      // debe coincidir con .ground en styles.css

// Hitbox del personaje dentro del sprite renderizado (32px × scale 3 = 96px).
const HITBOX = { w: 48, h: 66, offX: 24, offY: 24 };

// ------------------------------------------------------------------ DOM
const viewport = document.querySelector('.viewport');
const world = document.querySelector('.world');
const sprite = document.querySelector('#player');
const status = document.querySelector('#status');

const WORLD_W = world.offsetWidth;
const GROUND_Y = world.offsetHeight - GROUND_H;

// -------------------------------------------------------------- Teclado
const keys = new Set();
const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'];

window.addEventListener('keydown', (e) => {
  if (!GAME_KEYS.includes(e.code)) return;
  e.preventDefault(); // evita que flechas/espacio hagan scroll de la pagina
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ------------------------------------------------------------ Personaje
const player = { x: 80, y: GROUND_Y - HITBOX.h, w: HITBOX.w, h: HITBOX.h, vx: 0, vy: 0 };
let onGround = true;
let camX = 0;

// Seleccion de animacion segun estado (ver especificacion 8.2).
function pickAnimation() {
  if (!onGround) return player.vy < 0 ? 'jump' : 'fall';
  return player.vx !== 0 ? 'run' : 'idle';
}

function update(dt) {
  // Horizontal
  const dir = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  player.vx = dir * MOVE_SPEED;
  if (dir !== 0) sprite.flip = dir < 0;

  // Salto (solo desde el suelo)
  if (onGround && (keys.has('ArrowUp') || keys.has('Space'))) {
    player.vy = -JUMP_SPEED;
    onGround = false;
  }

  // Gravedad e integracion en cada eje
  player.vy = Math.min(player.vy + GRAVITY * dt, MAX_FALL);
  player.x = Math.min(Math.max(player.x + player.vx * dt, 0), WORLD_W - player.w);
  player.y += player.vy * dt;

  // Suelo plano: aterriza al tocarlo y no lo atraviesa
  onGround = false;
  if (player.y + player.h >= GROUND_Y && player.vy >= 0) {
    player.y = GROUND_Y - player.h;
    player.vy = 0;
    onGround = true;
  }

  // Le dice al componente QUE animacion y DONDE (nada mas).
  sprite.play(pickAnimation());
  sprite.style.transform =
    `translate(${Math.round(player.x - HITBOX.offX)}px, ${Math.round(player.y - HITBOX.offY)}px)`;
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
sprite.animations = {
  idle: { row: 0, from: 0, to: 3, fps: 6, loop: true },
  run:  { row: 1, from: 0, to: 5, fps: 12, loop: true },
  jump: { row: 2, from: 0, to: 1, fps: 8, loop: false },
  fall: { row: 2, from: 2, to: 2, fps: 1, loop: true },
};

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
