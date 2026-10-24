/**
 * HUD en DOM (no es un componente). Escucha eventos del mundo y dibuja corazones, barra del jefe,
 * puntaje y los overlays de pausa / victoria / derrota con su botón de reinicio.
 */
export function createHUD(world, root, { onRestart, onResume } = {}) {
  root.innerHTML = `
    <div class="hud-top">
      <div class="hearts" aria-label="Vida del jugador"></div>
      <div class="score" aria-live="polite">Monedas <b>0</b></div>
    </div>
    <div class="boss-bar" hidden>
      <span class="boss-name">Guardián de la arena</span>
      <div class="boss-track"><div class="boss-fill"></div><div class="boss-tick t2"></div><div class="boss-tick t3"></div></div>
    </div>
    <div class="overlay" hidden role="dialog" aria-modal="true">
      <h2></h2><p></p>
      <button type="button" class="primary"></button>
    </div>`;
  const $ = (s) => root.querySelector(s);
  const hearts = $('.hearts'), scoreEl = $('.score b'), bossBar = $('.boss-bar'), fill = $('.boss-fill');
  const overlay = $('.overlay'), title = overlay.querySelector('h2'), text = overlay.querySelector('p'), button = overlay.querySelector('button');
  let score = 0, mode = 'playing';

  const drawHearts = (hp, max) => {
    if (hearts.children.length !== max) hearts.innerHTML = '<i></i>'.repeat(max);
    [...hearts.children].forEach((h, i) => h.classList.toggle('empty', i >= hp));
  };

  const readHealth = (id) => world.query(`#${id}`)[0]?.health ?? null;

  function refresh() {
    score = 0; scoreEl.textContent = '0';
    const p = readHealth('player'), b = readHealth('boss');
    if (p) drawHearts(p.hp, p.max);
    bossBar.hidden = !b;
    if (b) fill.style.width = `${(b.hp / b.max) * 100}%`;
  }

  world.addEventListener('health-change', (e) => {
    const id = e.target.gameObject?.id;
    if (id === 'player') drawHearts(e.detail.hp, e.detail.max);
    else if (id === 'boss') { bossBar.hidden = false; fill.style.width = `${(e.detail.hp / e.detail.max) * 100}%`; }
  });
  world.addEventListener('boss-phase', (e) => { bossBar.dataset.phase = String(e.detail.phase); });
  world.addEventListener('picked', (e) => { if (e.detail.kind === 'score') { score += e.detail.value; scoreEl.textContent = String(score); } });
  for (const name of ['scene-ready', 'scene-partial']) {
    world.addEventListener(name, () => { delete bossBar.dataset.phase; refresh(); });
  }

  function setMode(next) {
    mode = next;
    overlay.hidden = next === 'playing';
    overlay.dataset.mode = next;
    if (next === 'paused') { title.textContent = 'En pausa'; text.textContent = 'Esc o P para seguir.'; button.textContent = 'Continuar'; }
    if (next === 'victory') { title.textContent = 'Jefe derrotado'; text.textContent = `Monedas recogidas: ${score}`; button.textContent = 'Jugar de nuevo'; }
    if (next === 'defeat') { title.textContent = 'Has caído'; text.textContent = 'El guardián sigue en pie.'; button.textContent = 'Reintentar'; }
    if (next !== 'playing') button.focus();
  }
  button.addEventListener('click', () => (mode === 'paused' ? onResume?.() : onRestart?.()));

  return { setMode, refresh };
}
