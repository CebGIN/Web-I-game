import { CHARACTERS } from './characters.js';

// Menú de selección de personaje y dificultad: los tres gatos se muestran
// como tarjetas debajo del logo. Flechas ←/→ cambian, M cambia dificultad,
// Enter/Empezar arranca.

const MODES = {
  normal: { lives: 7 },
  hard: { lives: 3 },
};

export function createMenu({ root, onStart, mode: initialMode = 'normal' } = {}) {
  if (!root) return { show() {}, hide() {} };

  const choicesEl = root.querySelector('#menu-choices');
  const nameEl = root.querySelector('#menu-name');
  const abilityEl = root.querySelector('#menu-ability');
  const modeButtons = [...root.querySelectorAll('.mode-btn')];
  let index = 0;
  let mode = initialMode === 'hard' ? 'hard' : 'normal';
  const cardSprites = [];

  const cards = CHARACTERS.map((def, i) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'cat-card';
    card.dataset.index = String(i);
    card.setAttribute('role', 'option');

    const stage = document.createElement('span');
    stage.className = 'cat-sprite';
    const sprite = document.createElement('pyrus-animated-sprite');
    sprite.setAttribute('cell-width', '32');
    sprite.setAttribute('cell-height', '32');
    sprite.setAttribute('scale', '3');
    sprite.setAttribute('animation', 'idle-side');
    sprite.animations = def.animations;
    sprite.setAttribute('src', def.src);
    cardSprites.push(sprite);
    stage.append(sprite);

    const name = document.createElement('span');
    name.className = 'cat-name';
    name.textContent = def.name;

    card.append(stage, name);
    card.addEventListener('click', () => { index = i; render(); });
    choicesEl?.append(card);
    return card;
  });

  function render() {
    for (let i = 0; i < cards.length; i++) {
      const on = i === index;
      cards[i].classList.toggle('on', on);
      cards[i].setAttribute('aria-selected', String(on));
    }
    if (nameEl) nameEl.textContent = CHARACTERS[index].name;
    if (abilityEl) abilityEl.textContent = CHARACTERS[index].desc ?? '';
    renderMode();
  }

  function renderMode() {
    for (const btn of modeButtons) btn.classList.toggle('on', btn.dataset.mode === mode);
  }

  function move(delta) {
    index = (index + delta + CHARACTERS.length) % CHARACTERS.length;
    render();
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
  for (const btn of modeButtons) btn.addEventListener('click', () => setMode(btn.dataset.mode));
  root.querySelector('#menu-start')?.addEventListener('click', start);

  render();

  return {
    show() {
      root.hidden = false;
      for (const sprite of cardSprites) sprite.resume?.();
      render();
    },
    hide() {
      root.hidden = true;
      for (const sprite of cardSprites) sprite.pause?.();
      window.removeEventListener('keydown', onKey);
    },
    get selected() { return CHARACTERS[index]; },
    get mode() { return mode; },
  };
}
