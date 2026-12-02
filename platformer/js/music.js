// Reproductor de música del juego.
//
// - La primera canción siempre es El Ferry (primer nivel).
// - Después se recorre una cola aleatoria; al terminarla se vuelve a mezclar.
// - El volumen y el mute se guardan en localStorage.
// - El panel vive en el HUD y es discreto: título, anterior/siguiente, mute y
//   un botón + que despliega el volumen horizontal.

const TRACKS = [
  { file: 'gaiteros del pillopo- el ferry.mp3', title: 'El Ferry', artist: 'Gaiteros del Pillopo' },
  { file: 'Chino y Nacho - El poeta.mp3', title: 'El Poeta', artist: 'Chino y Nacho' },
  { file: 'Guaco - Cuatro estaciones .mp3', title: 'Cuatro Estaciones', artist: 'Guaco' },
  { file: 'Guaco - Vivo .mp3', title: 'Vivo', artist: 'Guaco' },
  { file: 'Maracaibo 15 - Amparito .mp3', title: 'Amparito', artist: 'Maracaibo 15' },
];

const FIRST_TRACK_FILE = 'gaiteros del pillopo- el ferry.mp3';
const VOLUME_STEPS = 10;
const DEFAULT_VOLUME = 0.4;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Cola inicial: en el nivel 1 El Ferry primero; el resto se baraja. */
function initialQueue(startWithFerry) {
  if (!startWithFerry) return shuffle(TRACKS.map((_, index) => index));
  const first = Math.max(0, TRACKS.findIndex((track) => track.file === FIRST_TRACK_FILE));
  const rest = TRACKS.map((_, index) => index).filter((index) => index !== first);
  return [first, ...shuffle(rest)];
}

export function createMusicPlayer({ root = document.querySelector('#hud'), startWithFerry = true } = {}) {
  if (!root) return { start() {}, stop() {} };

  let volume = DEFAULT_VOLUME;
  let muted = false;
  let queue = initialQueue(startWithFerry);
  let position = 0;
  let started = false;
  let volumeOpen = false;
  let errorStreak = 0;
  let switching = false;
  let fade = 1;
  let fadeTimer = 0;
  const SWITCH_FADE_MS = 220;

  const player = document.createElement('div');
  player.id = 'music-player';
  player.className = 'music-player';
  player.setAttribute('role', 'group');
  player.setAttribute('aria-label', 'Música del juego');
  player.innerHTML = `
    <span class="music-note" aria-hidden="true">♪</span>
    <span class="music-title" id="music-title" aria-live="polite">Música</span>
    <div class="music-volume" id="music-volume" hidden>
      <button type="button" class="music-btn" data-music="down" aria-label="Bajar volumen" title="Bajar volumen">-</button>
      <div class="music-bars" id="music-bars" aria-hidden="true"></div>
      <button type="button" class="music-btn" data-music="up" aria-label="Subir volumen" title="Subir volumen">+</button>
      <span class="music-volume-label" id="music-volume-label" aria-hidden="true">40%</span>
    </div>
    <div class="music-controls">
      <button type="button" class="music-btn" data-music="prev" aria-label="Canción anterior" title="Canción anterior">◀</button>
      <button type="button" class="music-btn" data-music="next" aria-label="Siguiente canción" title="Siguiente canción">▶</button>
      <button type="button" class="music-btn music-mute" id="music-mute" data-music="mute" aria-label="Silenciar música" aria-pressed="false" title="Silenciar música">
        <svg class="music-icon" viewBox="0 0 14 14" width="13" height="13" shape-rendering="crispEdges" aria-hidden="true">
          <path fill="currentColor" d="M1 5h3l3-3v10L4 9H1z"/>
          <path fill="currentColor" d="M9 4h1v6H9zM11 1h1v12h-1z"/>
        </svg>
      </button>
      <button type="button" class="music-btn music-expand" id="music-expand" data-music="expand" aria-label="Mostrar volumen" aria-expanded="false" title="Mostrar volumen">+</button>
    </div>
  `;
  root.append(player);

  const audio = new Audio();
  audio.id = 'music-audio';
  audio.preload = 'auto';
  audio.hidden = true;
  player.append(audio);

  const titleEl = player.querySelector('#music-title');
  const volumeEl = player.querySelector('#music-volume');
  const barsEl = player.querySelector('#music-bars');
  const volumeLabel = player.querySelector('#music-volume-label');
  const muteBtn = player.querySelector('#music-mute');
  const expandBtn = player.querySelector('#music-expand');
  const bars = [];

  for (let i = 0; i < VOLUME_STEPS; i++) {
    const bar = document.createElement('span');
    barsEl.append(bar);
    bars.push(bar);
  }

  function applyVolume() {
    audio.volume = clamp(volume * fade, 0, 1);
    audio.muted = muted;
  }

  function renderVolume() {
    const active = Math.round(volume * VOLUME_STEPS);
    for (let i = 0; i < bars.length; i++) bars[i].classList.toggle('on', i < active);
    volumeLabel.textContent = `${Math.round(volume * 100)}%`;
    volumeLabel.title = `Volumen ${Math.round(volume * 100)}%`;
    player.classList.toggle('muted', muted);
    applyVolume();
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', muted ? 'Activar música' : 'Silenciar música');
    muteBtn.title = muted ? 'Activar música' : 'Silenciar música';
  }

  /** Baja o sube el volumen de la pista actual sin tocar el volumen maestro. */
  function fadeTo(target, duration, done) {
    clearInterval(fadeTimer);
    const from = fade;
    const start = performance.now();
    fadeTimer = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / duration);
      fade = from + (target - from) * t;
      applyVolume();
      if (t >= 1) {
        clearInterval(fadeTimer);
        fadeTimer = 0;
        done?.();
      }
    }, 20);
  }

  function renderTrack() {
    const track = TRACKS[queue[position]] ?? TRACKS[0];
    titleEl.textContent = track.title;
    titleEl.title = `${track.artist} · ${track.title}`;
    player.dataset.track = track.file;
    return track;
  }

  function play(trackIndex) {
    position = trackIndex;
    const track = renderTrack();
    const src = new URL(`./assets/music/${track.file}`, document.baseURI);
    if (audio.src !== src.href) audio.src = src.href;
    audio.currentTime = 0;
    audio.play().catch(() => {
      // El navegador puede bloquear el autoplay hasta que haya un gesto.
    });
  }

  function stepNext() {
    if (queue.length < 2) { play(position); return; }
    position++;
    if (position >= queue.length) {
      // Al terminar la vuelta, la canción actual queda de referencia y el
      // resto vuelve a barajarse para que el próximo tema sea aleatorio.
      const current = queue[queue.length - 1];
      const rest = TRACKS.map((_, index) => index).filter((index) => index !== current);
      queue = [current, ...shuffle(rest)];
      position = 1;
    }
    play(position);
  }

  function stepPrev() {
    position = (position - 1 + queue.length) % queue.length;
    play(position);
  }

  function switchWithDelay(step) {
    if (!started) { start(); return; }
    if (switching) return;
    switching = true;
    player.classList.add('switching');
    player.setAttribute('aria-busy', 'true');
    // Fundido de salida, cambio de pista y fundido de entrada. El pequeño
    // delay evita cortes secos y que dos clics salten varias canciones.
    fadeTo(0, SWITCH_FADE_MS, () => {
      step();
      fadeTo(1, SWITCH_FADE_MS, () => {
        switching = false;
        player.classList.remove('switching');
        player.removeAttribute('aria-busy');
      });
    });
  }

  function nextTrack() { switchWithDelay(stepNext); }
  function prevTrack() { switchWithDelay(stepPrev); }

  function setVolume(next) {
    volume = Math.round(clamp(next, 0, 1) * VOLUME_STEPS) / VOLUME_STEPS;
    renderVolume();
  }

  function toggleMute() {
    muted = !muted;
    renderVolume();
  }

  /** Si el navegador bloqueó el primer play, cualquier gesto lo reintenta. */
  function resume() {
    if (started && audio.paused && audio.src) audio.play().catch(() => {});
  }

  function toggleVolume() {
    volumeOpen = !volumeOpen;
    volumeEl.hidden = !volumeOpen;
    expandBtn.textContent = volumeOpen ? '×' : '+';
    expandBtn.classList.toggle('on', volumeOpen);
    expandBtn.setAttribute('aria-expanded', String(volumeOpen));
    expandBtn.setAttribute('aria-label', volumeOpen ? 'Ocultar volumen' : 'Mostrar volumen');
    expandBtn.title = volumeOpen ? 'Ocultar volumen' : 'Mostrar volumen';
  }

  function start() {
    if (!started) {
      started = true;
      play(position);
    } else if (audio.paused) {
      audio.play().catch(() => {});
    }
  }

  player.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-music]');
    if (!button) return;
    const action = button.dataset.music;
    if (action === 'prev') prevTrack();
    else if (action === 'next') nextTrack();
    else if (action === 'mute') toggleMute();
    else if (action === 'expand') toggleVolume();
    else if (action === 'down') setVolume(volume - 0.1);
    else if (action === 'up') setVolume(volume + 0.1);
    // Si el navegador había bloqueado el play inicial, este gesto lo reintenta.
    resume();
    // Al usar el mouse, devolvemos el foco al juego para que Espacio/Enter
    // sigan saltando en vez de activar otra vez el botón.
    if (event.detail > 0) button.blur();
  });

  // Si el foco está en el reproductor, las teclas no deben mover al gato.
  player.addEventListener('keydown', (event) => event.stopPropagation());
  window.addEventListener('pointerdown', resume);
  window.addEventListener('keydown', resume);

  audio.addEventListener('ended', () => { if (!switching) stepNext(); });
  audio.addEventListener('playing', () => { errorStreak = 0; });
  audio.addEventListener('error', () => {
    if (!started || switching) return;
    errorStreak++;
    if (errorStreak >= TRACKS.length) {
      titleEl.textContent = 'Música no disponible';
      titleEl.title = 'No se pudieron cargar las canciones';
      return;
    }
    stepNext();
  });

  renderVolume();
  renderTrack();

  return {
    el: player,
    audio,
    start,
    next: nextTrack,
    prev: prevTrack,
    setVolume,
    toggleMute,
    get volume() { return volume; },
    get muted() { return muted; },
    get track() { return TRACKS[queue[position]] ?? TRACKS[0]; },
    get tracks() { return TRACKS; },
  };
}
