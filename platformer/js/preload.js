// Precarga de assets gráficos y fuentes. La pantalla de carga (index.html) se
// queda visible hasta que termina esto, el nivel y las imágenes de fondo.

const SPRITE_ASSETS = [
  'balancin_4x.png',
  'blackcat_sheet_1x.png',
  'cactus_4x.png',
  'calico_sheet_1x.png',
  'cat.png',
  'cepillado_1x.png',
  'enemigos_4x.png',
  'escena_costas_1x.gif',
  'fireball_fire.png',
  'fireball_ice.png',
  'fireball_purple.png',
  'peces_1x.png',
  'pote_leche_1x.png',
  'puente-arco_4x.png',
  'puente-banco_4x.png',
  'puente-base_4x.png',
  'puente-cables-a_4x.png',
  'puente-cables-b_4x.png',
  'puente-faro_4x.png',
  'puente-salvavidas_4x.png',
  'puente-tablero-a_4x.png',
  'puente-tablero-b_4x.png',
  'puente-tablero-c_4x.png',
];

const assetURL = (file) => new URL(`./assets/sprites/${file}`, document.baseURI).href;

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    const done = () => {
      // decode() asegura que el primer frame esté listo antes de entrar al juego.
      const decoded = img.decode?.();
      if (decoded?.then) decoded.catch(() => {}).finally(resolve);
      else resolve();
    };
    img.onload = done;
    img.onerror = resolve;
    img.src = src;
  });
}

/** Precarga todos los sprites, los GIFs y las fuentes de la interfaz. */
export async function preloadAssets({ onProgress } = {}) {
  const total = SPRITE_ASSETS.length + 1;
  let done = 0;
  const tick = () => {
    done++;
    onProgress?.(Math.min(1, done / total));
  };

  const images = SPRITE_ASSETS.map((file) =>
    loadImage(assetURL(file)).finally(tick)
  );

  const fonts = (async () => {
    try {
      if (document.fonts?.load) {
        await Promise.all([
          document.fonts.load('16px "Press Start 2P"'),
          document.fonts.load('16px "VT323"'),
        ]);
        await document.fonts.ready;
      }
    } catch {
      // Si una fuente falla, el juego sigue con la fuente de respaldo.
    }
    tick();
  })();

  await Promise.all([...images, fonts]);
}

/** Espera a que las <img> del mundo (incluidos shadow roots) decodifiquen. */
export async function waitForImages(root, { timeout = 6000 } = {}) {
  if (!root) return;
  const images = [];
  const collect = (node) => {
    for (const img of node.querySelectorAll?.('img') ?? []) images.push(img);
    for (const el of node.querySelectorAll?.('*') ?? []) {
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(root);
  if (!images.length) return;

  const waitOne = (img) => new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      const decoded = img.decode?.();
      if (decoded?.then) decoded.catch(() => {}).finally(resolve);
      else resolve();
    };
    if (img.complete) finish();
    else {
      img.addEventListener('load', finish, { once: true });
      img.addEventListener('error', finish, { once: true });
    }
  });

  const timer = new Promise((resolve) => setTimeout(resolve, timeout));
  await Promise.race([Promise.all(images.map(waitOne)), timer]);
}
