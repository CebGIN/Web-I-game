import { CHARACTERS } from './characters.js';

// Menú de selección de personaje: flechas ←/→ cambian, Enter/Empezar arranca.
// Muestra la animación de idle del gato elegido con un <pyrus-animated-sprite>.

export function createMenu({ root, onStart } = {}) {
  if (!root) return { show() {}, hide() {} };

  const preview = root.querySelector('#menu-preview');
  const nameEl = root.querySelector('#menu-name');
  let index = 0;

  const sprites = CHARACTERS.map((def) => {
    const el = document.createElement('pyrus-animated-sprite');
    el.setAttribute('cell-width', '32');
    el.setAttribute('cell-height', '32');
    el.setAttribute('scale', '5');
    el.setAttribute('animation', 'idle-side');
    el.animations = def.animations;
    el.setAttribute('src', def.src);
    el.style.display = 'none';
    preview?.append(el);
    return el;
  });

  function render() {
    for (let i = 0; i < sprites.length; i++) sprites[i].style.display = i === index ? 'block' : 'none';
    if (nameEl) nameEl.textContent = CHARACTERS[index].name;
  }

  function move(delta) {
    index = (index + delta + CHARACTERS.length) % CHARACTERS.length;
    render();
  }

  function start() {
    onStart?.(CHARACTERS[index]);
  }

  const onKey = (e) => {
    if (root.hidden) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); move(-1); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); move(1); }
    else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); start(); }
  };
  window.addEventListener('keydown', onKey);
  root.querySelector('#menu-prev')?.addEventListener('click', () => move(-1));
  root.querySelector('#menu-next')?.addEventListener('click', () => move(1));
  root.querySelector('#menu-start')?.addEventListener('click', start);

  render();

  return {
    show() { root.hidden = false; render(); },
    hide() { root.hidden = true; window.removeEventListener('keydown', onKey); },
    get selected() { return CHARACTERS[index]; },
  };
}
