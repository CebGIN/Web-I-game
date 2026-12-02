import { CHARACTERS } from './characters.js';

// Menú de selección de personaje y dificultad: flechas ←/→ cambian el gato,
// M cambia la dificultad, Enter/Empezar arranca.
// Muestra la animación de idle del gato elegido con un <pyrus-animated-sprite>.

const MODES = {
  normal: { lives: 7 },
  hard: { lives: 3 },
};

export function createMenu({ root, onStart, mode: initialMode = 'normal' } = {}) {
  if (!root) return { show() {}, hide() {} };

  const preview = root.querySelector('#menu-preview');
  const nameEl = root.querySelector('#menu-name');
  const abilityEl = root.querySelector('#menu-ability');
  const dotsEl = root.querySelector('#menu-dots');
  const modeButtons = [...root.querySelectorAll('.mode-btn')];
  let index = 0;
  let mode = initialMode === 'hard' ? 'hard' : 'normal';

  if (dotsEl) {
    dotsEl.innerHTML = '';
    for (let i = 0; i < CHARACTERS.length; i++) dotsEl.append(document.createElement('i'));
  }

  const sprites = CHARACTERS.map((def) => {
    const el = document.createElement('pyrus-animated-sprite');
    el.setAttribute('cell-width', '32');
    el.setAttribute('cell-height', '32');
    el.setAttribute('scale', '5.5');
    el.setAttribute('animation', 'idle-side');
    el.animations = def.animations;
    el.setAttribute('src', def.src);
    el.style.display = 'none';
    preview?.append(el);
    return el;
  });

  function renderCharacter() {
    for (let i = 0; i < sprites.length; i++) sprites[i].style.display = i === index ? 'block' : 'none';
    if (nameEl) nameEl.textContent = CHARACTERS[index].name;
    if (abilityEl) abilityEl.textContent = CHARACTERS[index].desc ?? '';
    if (dotsEl) [...dotsEl.children].forEach((d, i) => d.classList.toggle('on', i === index));
  }

  function renderMode() {
    for (const btn of modeButtons) btn.classList.toggle('on', btn.dataset.mode === mode);
  }

  function move(delta) {
    index = (index + delta + CHARACTERS.length) % CHARACTERS.length;
    renderCharacter();
  }

  function setMode(next) {
    mode = next === 'hard' ? 'hard' : 'normal';
    renderMode();
  }

  function toggleMode() {
    setMode(mode === 'hard' ? 'normal' : 'hard');
  }

  function start() {
    onStart?.(CHARACTERS[index], mode, MODES[mode]);
  }

  const onKey = (e) => {
    if (root.hidden) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); move(-1); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); move(1); }
    else if (e.code === 'KeyM') { e.preventDefault(); toggleMode(); }
    else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); start(); }
  };
  window.addEventListener('keydown', onKey);
  root.querySelector('#menu-prev')?.addEventListener('click', () => move(-1));
  root.querySelector('#menu-next')?.addEventListener('click', () => move(1));
  for (const btn of modeButtons) btn.addEventListener('click', () => setMode(btn.dataset.mode));
  root.querySelector('#menu-start')?.addEventListener('click', start);

  renderCharacter();
  renderMode();

  return {
    show() { root.hidden = false; renderCharacter(); renderMode(); },
    hide() { root.hidden = true; window.removeEventListener('keydown', onKey); },
    get selected() { return CHARACTERS[index]; },
    get mode() { return mode; },
  };
}
