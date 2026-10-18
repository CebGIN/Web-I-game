/**
 * Demo de plataformas — consumidor de la API publica de <animated-sprite>.
 */
import './animated-sprite.js';

const sprite = document.querySelector('#player');
const status = document.querySelector('#status');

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
