// Editor de niveles de Stray Cat: carga una escena, permite mover/crear/borrar
// plataformas, enemigos (con su zona de patrulla), obstáculos y objetos, y
// exporta un JSON válido para platformer/scenes/<nivel>.json.

const $ = (sel, root = document) => root.querySelector(sel);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const rnd = (v) => Math.round(Number(v) || 0);
const snapTo = (v, enabled) => (enabled ? Math.round(v / 10) * 10 : Math.round(v));
const clone = (v) => JSON.parse(JSON.stringify(v));
const camel = (s) => String(s).replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

const SCENES = {
  level: { label: 'Nivel 1', zoom: 0.6 },
  'level-2': { label: 'Nivel 2', zoom: 0.6 },
  'level-3': { label: 'Nivel 3', zoom: 0.4 },
};

const KIND_LABEL = {
  cat: 'Gato (spawn)', enemy: 'Enemigo', obstacle: 'Obstáculo', hazard: 'Peligro',
  checkpoint: 'Checkpoint', milk: 'Leche', fish: 'Pez', golden: 'Pez dorado',
  goal: 'Meta', platform: 'Plataforma', plate: 'Placa', bridge: 'Puente',
  bridgePart: 'Puente (decorado)', background: 'Fondo', other: 'Objeto',
};

const BACKGROUND_IMAGES = [
  { value: '../assets/sprites/escena_costas_1x.gif', label: 'Costas (GIF)' },
  { value: '../assets/sprites/maracaibo.png', label: 'Maracaibo 1' },
  { value: '../assets/sprites/maracaibo2.png', label: 'Maracaibo 2' },
  { value: '../assets/sprites/maracaibo3.png', label: 'Maracaibo 3' },
];

const ENEMY_LABEL = {
  'enemigo-camel': 'Perro',
  'enemigo-croc': 'Iguana',
  'enemigo-vulture': 'Zamuro',
};

function enemyLabel(m) {
  const use = String(m.node?.use ?? '');
  for (const [name, label] of Object.entries(ENEMY_LABEL)) {
    if (use.includes(name)) return label;
  }
  return 'Enemigo';
}

const BODY_TYPES = new Set(['mask-collision', 'pyrus-static-body', 'pyrus-character-body', 'pyrus-rigid-body']);
const TRIGGER_TYPES = new Set(['game-hazard', 'game-checkpoint', 'game-goal', 'game-pickup', 'game-reactive-plate']);

const canvas = $('#ed-canvas');
const ctx = canvas.getContext('2d');
const wrap = $('#ed-canvas-wrap');
const inspector = $('#ed-inspector');
const statusEl = $('#ed-status');
const zoomLabel = $('#ed-zoom-label');
const sceneSelect = $('#ed-scene');
const snapCheck = $('#ed-snap');
const bgFileInput = $('#ed-bg-file');

let sceneName = 'level';
let sceneURL = null;
let sceneData = null;
let worldData = null;
let models = [];
let selected = null;
let zoom = 0.6;
let dirty = false;
let drag = null;
let dpr = 1;
let raf = 0;

// ------------------------------------------------------------------ carga
const jsonCache = new Map();
async function fetchJSON(url) {
  const abs = new URL(url, document.baseURI).href;
  if (!jsonCache.has(abs)) {
    const promise = fetch(abs, { cache: 'no-store' }).then(async (res) => {
      if (!res.ok) throw new Error(`No se pudo cargar ${abs} (HTTP ${res.status})`);
      return res.json();
    });
    jsonCache.set(abs, promise);
    promise.catch(() => jsonCache.delete(abs));
  }
  return jsonCache.get(abs);
}

const imageCache = new Map();
function imageFor(url) {
  if (!url) return null;
  if (!imageCache.has(url)) {
    const img = new Image();
    img.onload = () => scheduleDraw();
    img.onerror = () => scheduleDraw();
    img.src = url;
    imageCache.set(url, img);
  }
  return imageCache.get(url);
}

function normalizeComp(raw, base) {
  const out = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    if ((key === 'use' || key === 'src') && typeof value === 'string') out[key] = new URL(value, base).href;
    else out[camel(key)] = value;
  }
  return out;
}

function normalizeComponents(comps, base) {
  const out = {};
  for (const [key, value] of Object.entries(comps ?? {})) {
    out[key] = value == null ? null : normalizeComp(value, base);
  }
  return out;
}

async function resolveComponents(node, base) {
  let comps = {};
  if (node.use) {
    const fragURL = new URL(node.use, base).href;
    const frag = await fetchJSON(fragURL);
    comps = normalizeComponents(frag.components, fragURL);
  }
  const local = normalizeComponents(node.components, base);
  for (const [key, value] of Object.entries(local)) {
    if (value === null) delete comps[key];
    else comps[key] = { ...(comps[key] ?? {}), ...value };
  }
  for (const [key, comp] of Object.entries(comps)) {
    if (!comp?.use || !String(comp.type ?? '').match(/sprite/)) continue;
    const compURL = new URL(comp.use, base).href;
    const frag = await fetchJSON(compURL);
    const merged = { ...normalizeComp(frag, compURL), ...comp };
    delete merged.use;
    comps[key] = merged;
  }
  return comps;
}

function classify(node, comps) {
  const use = String(node.use ?? '');
  if (node.name === 'cat' || /(^|\/)cat\.json$/.test(use)) return 'cat';
  if (/enemigo-(camel|croc|vulture)\.json$/.test(use)) return 'enemy';
  if (/obstaculo-(cactus|balancin)\.json$/.test(use)) return 'obstacle';
  if (/checkpoint\.json$/.test(use)) return 'checkpoint';
  if (/leche\.json$/.test(use)) return 'milk';
  if (/pez-dorado\.json$/.test(use)) return 'golden';
  if (/(^|\/)pez\.json$/.test(use)) return 'fish';
  if (/meta\.json$/.test(use)) return 'goal';
  if (comps.background?.type === 'game-background-image') return 'background';
  if (String(node.name ?? '').startsWith('puente-')) return 'bridgePart';
  if (String(node.name ?? '').startsWith('bridge-') || comps.seg) return 'bridge';
  if (comps.pressure?.type === 'game-reactive-plate') return 'plate';
  if (comps.trigger?.type === 'game-hazard') return 'hazard';
  if (comps.pickup?.kind === 'score') return 'fish';
  if (comps.pickup?.kind === 'heal') return 'milk';
  if (comps.trigger?.type === 'game-checkpoint') return 'checkpoint';
  if (comps.trigger?.type === 'game-goal') return 'goal';
  if (comps.body || comps.visual) return 'platform';
  return 'other';
}

function isLocked(node) {
  return node.name === 'wall-left' || node.name === 'wall-right' || node.name === 'bridge-ctrl';
}

async function describeNode(node) {
  const comps = await resolveComponents(node, sceneURL.href);
  const values = Object.values(comps);
  const body = values.find((c) => BODY_TYPES.has(c?.type)) ?? null;
  const trigger = values.find((c) => TRIGGER_TYPES.has(c?.type)) ?? null;
  const pressure = values.find((c) => c?.type === 'game-reactive-plate') ?? null;
  const visual = comps.visual ?? null;
  const sprite = comps.sprite ?? null;
  const background = comps.background ?? null;
  const kind = classify(node, comps);

  const spriteW = sprite ? num(sprite.cellWidth, 32) * num(sprite.scale, 1) : 0;
  const spriteH = sprite ? num(sprite.cellHeight, 32) * num(sprite.scale, 1) : 0;
  const w = num(body?.width ?? trigger?.width ?? pressure?.width ?? background?.width, 0) || spriteW || 32;
  const h = num(body?.height ?? trigger?.height ?? pressure?.height ?? background?.height, 0) || spriteH || 32;
  const backgroundSrcRel = String(node.components?.background?.src ?? '')
    || (background?.src ? sceneRelative(background.src) : '');

  const model = {
    node, name: String(node.name ?? 'objeto'), kind,
    x: num(node.x), y: num(node.y), w, h,
    origW: w, origH: h, sizeDirty: false, colorDirty: false, spriteDirty: false, backgroundDirty: false,
    backgroundSrcRel,
    body, trigger, pressure, visual, sprite, background, comps,
    visualColor: visual?.color ?? (kind === 'hazard' ? '#e63946' : '#4a4066'),
    hidden: node.hidden === true,
    locked: isLocked(node),
  };
  model.deletable = !model.locked && kind !== 'cat';
  if (kind === 'enemy') {
    const ai = comps.ai ?? {};
    model.enemy = {
      minX: num(ai.minX, model.x - 60),
      maxX: num(ai.maxX, model.x + 60),
      speed: num(ai.speed, 38),
      direction: num(ai.direction, 1) >= 0 ? 1 : -1,
    };
  }
  return model;
}

async function loadScene(name, { confirmChange = true } = {}) {
  if (confirmChange && dirty && !confirm('Hay cambios sin descargar. ¿Cambiar de nivel igual?')) {
    sceneSelect.value = sceneName;
    return;
  }
  const info = SCENES[name] ?? SCENES.level;
  sceneName = name;
  sceneURL = new URL(`./scenes/${name}.json`, location.href);
  setStatus(`Cargando ${info.label}…`);
  try {
    const json = await fetchJSON(sceneURL.href);
    sceneData = json;
    worldData = { ...json.world };
    models = [];
    for (const node of json.objects ?? []) models.push(await describeNode(node));
    selected = null;
    dirty = false;
    zoom = info.zoom;
    sceneSelect.value = name;
    const back = document.querySelector('.ed-back');
    if (back) back.href = `./?scene=${encodeURIComponent(name)}`;
    resizeCanvas();
    renderInspector();
    setStatus(`${info.label} · ${models.length} objetos · zoom ${Math.round(zoom * 100)}%`);
    history.replaceState(null, '', `${location.pathname}?scene=${encodeURIComponent(name)}`);
  } catch (err) {
    console.error(err);
    setStatus(`Error al cargar ${name}: ${err.message ?? err}`);
  }
}

// ------------------------------------------------------------------ dibujo
function modelBounds(m) {
  if (m.sprite) {
    const s = m.sprite;
    return {
      x: m.x + num(s.offsetX, 0),
      y: m.y + num(s.offsetY, 0),
      w: num(s.cellWidth, 32) * num(s.scale, 1),
      h: num(s.cellHeight, 32) * num(s.scale, 1),
    };
  }
  return { x: m.x, y: m.y, w: m.w, h: m.h };
}

function resizeCanvas() {
  const w = Math.max(1, Math.round(worldData.width * zoom));
  const h = Math.max(1, Math.round(worldData.height * zoom));
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  scheduleDraw();
}

function scheduleDraw() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    draw();
  });
}

function roundRect(x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function draw() {
  if (!worldData) return;
  const W = worldData.width;
  const H = worldData.height;
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, W, H);

  // fondo y rejilla
  ctx.fillStyle = '#100d1c';
  ctx.fillRect(0, 0, W, H);
  for (let x = 0; x <= W; x += 50) {
    const major = x % 500 === 0;
    ctx.strokeStyle = major ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.025)';
    ctx.lineWidth = (major ? 1 : 0.6) / zoom;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y <= H; y += 50) {
    const major = y % 500 === 0;
    ctx.strokeStyle = major ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.025)';
    ctx.lineWidth = (major ? 1 : 0.6) / zoom;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.24)';
  ctx.font = `${10 / zoom}px ui-monospace, monospace`;
  for (let x = 0; x <= W; x += 500) ctx.fillText(String(x), x + 3 / zoom, 13 / zoom);

  for (const m of models) drawModel(m);
  for (const m of models) if (m.kind === 'enemy') drawPatrol(m);
  if (selected) drawSelection(selected);

  ctx.strokeStyle = '#3a3350';
  ctx.lineWidth = 2 / zoom;
  ctx.strokeRect(0, 0, W, H);
}

function drawModel(m) {
  const b = modelBounds(m);
  ctx.save();
  if (m.hidden) ctx.globalAlpha = m.kind === 'bridge' ? 0.55 : 0.22;
  else if (m.locked) ctx.globalAlpha = 0.45;

  if (m.kind === 'background' && m.background) {
    drawBackground(m, b);
  } else if (m.sprite) {
    drawSprite(m, b);
  } else if (m.kind === 'platform') {
    ctx.fillStyle = m.visualColor || '#4a4066';
    roundRect(b.x, b.y, b.w, b.h, 3 / zoom);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 1 / zoom;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(b.x, b.y, b.w, Math.max(2, 3 / zoom));
  } else if (m.kind === 'hazard') {
    ctx.fillStyle = 'rgba(230,57,70,0.32)';
    ctx.strokeStyle = '#e63946';
    ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([5 / zoom, 3 / zoom]);
    roundRect(b.x, b.y, b.w, b.h, 2 / zoom);
    ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
  } else if (m.kind === 'plate') {
    ctx.fillStyle = '#e08a4a';
    roundRect(b.x, b.y, b.w, b.h, 2 / zoom);
    ctx.fill();
  } else if (m.kind === 'fish' || m.kind === 'golden') {
    ctx.fillStyle = m.kind === 'golden' ? '#ffd166' : '#7bdff2';
    roundRect(b.x, b.y, b.w, b.h, 4 / zoom);
    ctx.fill();
  } else if (m.visual) {
    ctx.fillStyle = m.visualColor || '#4a4066';
    roundRect(b.x, b.y, b.w, b.h, 3 / zoom);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1 / zoom;
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(160,150,200,0.6)';
    ctx.lineWidth = 1 / zoom;
    ctx.setLineDash([4 / zoom, 3 / zoom]);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function spriteFrame(s) {
  let row = num(s.row, 0);
  let col = num(s.column, 0);
  if (s.animations && typeof s.animations === 'object') {
    const anim = s.animations[s.animation] ?? Object.values(s.animations)[0];
    if (anim) { row = num(anim.row, 0); col = num(anim.from, 0); }
  }
  return { row, col };
}

function drawImageFit(target, img, x, y, w, h, fit) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!iw || !ih) return;
  if (fit === 'cover' || fit === 'contain') {
    const scale = fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
    const dw = iw * scale, dh = ih * scale;
    target.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    target.drawImage(img, x, y, w, h);
  }
}

function drawBackground(m, b) {
  const img = imageFor(m.background.src);
  if (!img || !img.complete || !img.naturalWidth) {
    ctx.fillStyle = 'rgba(123,223,242,0.1)';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(123,223,242,0.3)';
    ctx.lineWidth = 1 / zoom;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    return;
  }
  const cw = Math.max(1, Math.round(b.w));
  const ch = Math.max(1, Math.round(b.h));
  const off = document.createElement('canvas');
  off.width = cw; off.height = ch;
  const octx = off.getContext('2d');
  octx.imageSmoothingEnabled = !m.background.pixelated;
  drawImageFit(octx, img, 0, 0, cw, ch, m.background.fit ?? 'fill');

  const left = Math.min(Math.max(0, num(m.background.fadeLeft, 0)), cw / 2);
  const right = Math.min(Math.max(0, num(m.background.fade, 0)), cw / 2);
  if (left > 0 || right > 0) {
    octx.globalCompositeOperation = 'destination-out';
    if (left > 0) {
      const g = octx.createLinearGradient(0, 0, left, 0);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      octx.fillStyle = g;
      octx.fillRect(0, 0, left, ch);
    }
    if (right > 0) {
      const g = octx.createLinearGradient(cw - right, 0, cw, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,1)');
      octx.fillStyle = g;
      octx.fillRect(cw - right, 0, right, ch);
    }
    octx.globalCompositeOperation = 'source-over';
  }
  ctx.save();
  ctx.globalAlpha = clamp(num(m.background.opacity, 1), 0, 1);
  const previousSmoothing = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = !m.background.pixelated;
  ctx.drawImage(off, b.x, b.y, b.w, b.h);
  ctx.imageSmoothingEnabled = previousSmoothing;
  ctx.restore();
}

function drawSprite(m, b) {
  const s = m.sprite;
  const img = imageFor(s.src);
  if (!img || !img.complete || !img.naturalWidth) {
    ctx.fillStyle = 'rgba(123,223,242,0.16)';
    roundRect(b.x, b.y, b.w, b.h, 3 / zoom);
    ctx.fill();
    ctx.strokeStyle = 'rgba(123,223,242,0.55)';
    ctx.lineWidth = 1 / zoom;
    ctx.stroke();
    return;
  }
  const cw = num(s.cellWidth, img.naturalWidth || 32);
  const ch = num(s.cellHeight, img.naturalHeight || 32);
  const { row, col } = spriteFrame(s);
  ctx.drawImage(img, col * cw, row * ch, cw, ch, b.x, b.y, b.w, b.h);
}

function drawPatrol(m) {
  const y = m.y + m.h + 3 / zoom;
  const x1 = m.enemy.minX;
  const x2 = m.enemy.maxX + m.w;
  const active = selected === m;
  ctx.save();
  ctx.strokeStyle = active ? 'rgba(255,209,102,0.95)' : 'rgba(255,209,102,0.38)';
  ctx.lineWidth = (active ? 2 : 1) / zoom;
  ctx.setLineDash([6 / zoom, 5 / zoom]);
  ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(x1, y - 5 / zoom); ctx.lineTo(x1, y + 5 / zoom); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x2, y - 5 / zoom); ctx.lineTo(x2, y + 5 / zoom); ctx.stroke();
  if (active) {
    ctx.fillStyle = '#ffd166';
    for (const x of [x1, x2]) {
      ctx.beginPath(); ctx.arc(x, y, 5 / zoom, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1b1426'; ctx.lineWidth = 1.5 / zoom; ctx.stroke();
    }
  }
  ctx.restore();
}

function backgroundHandlePoints(m) {
  const b = modelBounds(m);
  return [
    ['nw', b.x, b.y], ['n', b.x + b.w / 2, b.y], ['ne', b.x + b.w, b.y],
    ['w', b.x, b.y + b.h / 2], ['e', b.x + b.w, b.y + b.h / 2],
    ['sw', b.x, b.y + b.h], ['s', b.x + b.w / 2, b.y + b.h], ['se', b.x + b.w, b.y + b.h],
  ];
}

function backgroundHandleAt(p, m) {
  if (m.kind !== 'background') return null;
  const radius = 9 / zoom;
  for (const [id, x, y] of backgroundHandlePoints(m)) {
    if (Math.hypot(p.x - x, p.y - y) <= radius) return id;
  }
  return null;
}

function resizeCursor(handle) {
  if (handle === 'n' || handle === 's') return 'ns-resize';
  if (handle === 'e' || handle === 'w') return 'ew-resize';
  if (handle === 'ne' || handle === 'sw') return 'nesw-resize';
  return 'nwse-resize';
}

function resizeBackground(model, handle, start, p) {
  const sx = snapTo(p.x, snapCheck.checked);
  const sy = snapTo(p.y, snapCheck.checked);
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  let x = start.x, y = start.y, w = start.w, h = start.h;
  if (handle.includes('e')) w = Math.max(8, sx - x);
  if (handle.includes('w')) { x = Math.min(sx, right - 8); w = right - x; }
  if (handle.includes('s')) h = Math.max(8, sy - y);
  if (handle.includes('n')) { y = Math.min(sy, bottom - 8); h = bottom - y; }

  model.x = x;
  model.y = y;
  model.w = w;
  model.h = h;
  if (model.background) {
    model.background.width = w;
    model.background.height = h;
    model.background.fit = 'fill';
  }
  model.node.components = model.node.components ?? {};
  model.node.components.background = {
    ...(model.node.components.background ?? {}),
    type: 'game-background-image',
    width: Math.round(w),
    height: Math.round(h),
    fit: 'fill',
  };
  model.sizeDirty = true;
  model.backgroundDirty = true;
  dirty = true;
  const fitSelect = inspector.querySelector('#ed-f-bg-fit');
  if (fitSelect) fitSelect.value = 'fill';
  syncInspectorValues();
  scheduleDraw();
}

function drawSelection(m) {
  const b = modelBounds(m);
  ctx.save();
  ctx.strokeStyle = '#7bdff2';
  ctx.lineWidth = 2 / zoom;
  ctx.setLineDash([7 / zoom, 4 / zoom]);
  ctx.strokeRect(b.x - 2 / zoom, b.y - 2 / zoom, b.w + 4 / zoom, b.h + 4 / zoom);
  ctx.setLineDash([]);

  if (m.kind === 'background') {
    const size = 8 / zoom;
    ctx.fillStyle = '#7bdff2';
    ctx.strokeStyle = '#071018';
    ctx.lineWidth = 1.5 / zoom;
    for (const [, x, y] of backgroundHandlePoints(m)) {
      ctx.beginPath();
      ctx.rect(x - size / 2, y - size / 2, size, size);
      ctx.fill();
      ctx.stroke();
    }
  }

  const label = `${m.name}  ·  ${rnd(m.x)}, ${rnd(m.y)}`;
  ctx.font = `600 ${11 / zoom}px ui-rounded, "Trebuchet MS", system-ui, sans-serif`;
  const tw = ctx.measureText(label).width;
  const pad = 5 / zoom;
  const lh = 18 / zoom;
  const lx = b.x;
  const ly = b.y - lh - 5 / zoom;
  ctx.fillStyle = 'rgba(10,8,20,0.9)';
  ctx.strokeStyle = 'rgba(123,223,242,0.5)';
  ctx.lineWidth = 1 / zoom;
  roundRect(lx, ly, tw + pad * 2, lh, 4 / zoom);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#dff8ff';
  ctx.fillText(label, lx + pad, ly + 13 / zoom);
  ctx.restore();
}

// ------------------------------------------------------------------ interacción
function toWorld(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom };
}

function hitTest(p) {
  // Los sprites (gato, enemigos, obstáculos, pickups) tienen prioridad sobre
  // las plataformas para que no sea difícil seleccionarlos cuando se apoyan.
  const isSprite = (m) => !!m.sprite;
  for (const pass of [true, false]) {
    for (let i = models.length - 1; i >= 0; i--) {
      const m = models[i];
      if (m.locked) continue;
      if (m.hidden && m.kind !== 'bridge') continue;
      if (isSprite(m) !== pass) continue;
      const b = modelBounds(m);
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return m;
    }
  }
  return null;
}

function patrolHandle(p, m) {
  if (m.kind !== 'enemy') return null;
  const y = m.y + m.h + 3 / zoom;
  const r = 9 / zoom;
  if (Math.hypot(p.x - m.enemy.minX, p.y - y) <= r) return 'min';
  if (Math.hypot(p.x - (m.enemy.maxX + m.w), p.y - y) <= r) return 'max';
  return null;
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const p = toWorld(e);
  if (selected?.kind === 'background') {
    const handle = backgroundHandleAt(p, selected);
    if (handle) {
      drag = {
        mode: 'resize',
        model: selected,
        handle,
        start: { x: selected.x, y: selected.y, w: selected.w, h: selected.h },
      };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
      return;
    }
  }
  if (selected?.kind === 'enemy') {
    const handle = patrolHandle(p, selected);
    if (handle) {
      drag = { mode: handle, model: selected };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
      return;
    }
  }
  const m = hitTest(p);
  if (!m) { select(null); return; }
  select(m);
  if (m.locked) return;
  drag = { mode: 'move', model: m, dx: p.x - m.x, dy: p.y - m.y };
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  e.preventDefault();
});

canvas.addEventListener('pointermove', (e) => {
  const p = toWorld(e);
  if (!drag) {
    if (selected?.kind === 'background') {
      const handle = backgroundHandleAt(p, selected);
      if (handle) { canvas.style.cursor = resizeCursor(handle); return; }
    }
    const overEnemy = selected?.kind === 'enemy' && patrolHandle(p, selected);
    canvas.style.cursor = overEnemy ? 'ew-resize' : hitTest(p) ? 'grab' : 'default';
    return;
  }
  if (drag.mode === 'resize') {
    canvas.style.cursor = resizeCursor(drag.handle);
    resizeBackground(drag.model, drag.handle, drag.start, p);
    return;
  }
  canvas.style.cursor = drag.mode === 'move' ? 'grabbing' : 'ew-resize';
  const m = drag.model;
  if (drag.mode === 'move') {
    const oldX = m.x;
    const nx = clamp(snapTo(p.x - drag.dx, snapCheck.checked), 0, Math.max(0, worldData.width - m.w));
    const minY = m.kind === 'background' ? -worldData.height : 0;
    const maxY = m.kind === 'background' ? worldData.height : Math.max(0, worldData.height - m.h);
    const ny = clamp(snapTo(p.y - drag.dy, snapCheck.checked), minY, maxY);
    m.x = nx;
    m.y = ny;
    if (m.kind === 'enemy') {
      const dx = nx - oldX;
      m.enemy.minX += dx;
      m.enemy.maxX += dx;
    }
  } else if (drag.mode === 'min') {
    m.enemy.minX = clamp(snapTo(p.x, snapCheck.checked), 0, m.enemy.maxX);
  } else if (drag.mode === 'max') {
    m.enemy.maxX = clamp(snapTo(p.x - m.w, snapCheck.checked), m.enemy.minX, worldData.width - m.w);
  }
  dirty = true;
  syncInspectorValues();
  scheduleDraw();
});

function endDrag(e) {
  if (!drag) return;
  drag = null;
  try { canvas.releasePointerCapture(e.pointerId); } catch {}
  syncInspectorValues();
  scheduleDraw();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.key === 'Escape') { select(null); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
    e.preventDefault();
    deleteSelected();
    return;
  }
  if (!selected || selected.locked) return;
  const step = e.shiftKey ? 10 : 1;
  const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
  const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
  if (!dx && !dy) return;
  e.preventDefault();
  selected.x = clamp(selected.x + dx, 0, Math.max(0, worldData.width - selected.w));
  const minY = selected.kind === 'background' ? -worldData.height : 0;
  const maxY = selected.kind === 'background' ? worldData.height : Math.max(0, worldData.height - selected.h);
  selected.y = clamp(selected.y + dy, minY, maxY);
  if (selected.kind === 'enemy') {
    selected.enemy.minX += dx;
    selected.enemy.maxX += dx;
  }
  dirty = true;
  syncInspectorValues();
  scheduleDraw();
});

// ------------------------------------------------------------------ inspector
function select(m) {
  selected = m;
  renderInspector();
  scheduleDraw();
  if (m) setStatus(`${KIND_LABEL[m.kind] ?? m.kind}: ${m.name}`);
}

function addField(labelText, input) {
  const box = document.createElement('div');
  box.className = 'ed-field';
  const label = document.createElement('label');
  label.textContent = labelText;
  box.append(label, input);
  return box;
}

function addRow(fields) {
  const row = document.createElement('div');
  row.className = 'ed-row';
  for (const [labelText, input] of fields) {
    const label = document.createElement('label');
    label.append(document.createTextNode(labelText), input);
    row.append(label);
  }
  return row;
}

function numberInput(value, onInput, { min, max, step = 1, id } = {}) {
  const input = document.createElement('input');
  input.type = 'number';
  input.step = String(step);
  if (min !== undefined) input.min = String(min);
  if (max !== undefined) input.max = String(max);
  if (id) input.id = id;
  // Los campos con paso decimal (p. ej. escala 0.75) no deben redondearse.
  input.value = String(step < 1 ? Number(Number(value).toFixed(2)) : rnd(value));
  input.addEventListener('input', () => {
    const v = Number(input.value);
    if (Number.isFinite(v)) onInput(v);
  });
  return input;
}

function renderInspector() {
  inspector.replaceChildren();
  if (!selected) { renderWorldInspector(); return; }
  const m = selected;

  const h = document.createElement('h2');
  h.textContent = 'Objeto';
  const kind = document.createElement('span');
  kind.className = 'ed-kind';
  kind.textContent = m.kind === 'enemy'
    ? `Enemigo · ${enemyLabel(m)}`
    : (KIND_LABEL[m.kind] ?? m.kind);
  const sub = document.createElement('p');
  sub.className = 'ed-sub';
  sub.textContent = m.kind === 'enemy' ? 'Arrastrá el cuerpo o las manijas de patrulla.' : 'Arrastrá el objeto en el lienzo.';
  inspector.append(h, kind, sub);

  const name = document.createElement('input');
  name.type = 'text';
  name.value = m.name;
  name.id = 'ed-f-name';
  name.readOnly = m.locked || m.kind === 'cat';
  if (name.readOnly) name.title = m.kind === 'cat' ? 'El gato es el jugador: su nombre no cambia.' : 'Objeto bloqueado.';
  name.addEventListener('change', () => {
    const next = name.value.trim();
    if (!next) { name.value = m.name; return; }
    if (models.some((o) => o !== m && o.name === next)) {
      setStatus(`Ya existe un objeto llamado "${next}"`);
      name.value = m.name;
      return;
    }
    m.name = next;
    dirty = true;
    setStatus(`Nombre: ${m.name}`);
    scheduleDraw();
  });
  inspector.append(addField('Nombre', name));

  const xInput = numberInput(m.x, (v) => {
    const oldX = m.x;
    m.x = clamp(Math.round(v), 0, Math.max(0, worldData.width - m.w));
    if (m.kind === 'enemy') {
      const dx = m.x - oldX;
      m.enemy.minX += dx;
      m.enemy.maxX += dx;
    }
    dirty = true; scheduleDraw();
  }, { min: 0, max: worldData.width, id: 'ed-f-x' });
  const yInput = numberInput(m.y, (v) => {
    const minY = m.kind === 'background' ? -worldData.height : 0;
    const maxY = m.kind === 'background' ? worldData.height : Math.max(0, worldData.height - m.h);
    m.y = clamp(Math.round(v), minY, maxY);
    dirty = true; scheduleDraw();
  }, { min: m.kind === 'background' ? -worldData.height : 0, max: worldData.height, id: 'ed-f-y' });
  inspector.append(addRow([['X', xInput], ['Y', yInput]]));

  if (m.kind === 'platform' || m.kind === 'hazard' || m.kind === 'background') {
    const wInput = numberInput(m.w, (v) => {
      m.w = Math.max(8, Math.round(v));
      if (m.kind === 'platform' && m.body) { m.body.width = m.w; }
      if (m.trigger) m.trigger.width = m.w;
      if (m.visual) m.visual.width = m.w;
      if (m.background) m.background.width = m.w;
      m.sizeDirty = true; dirty = true; scheduleDraw();
    }, { min: 8, id: 'ed-f-w' });
    const hInput = numberInput(m.h, (v) => {
      m.h = Math.max(8, Math.round(v));
      if (m.kind === 'platform' && m.body) { m.body.height = m.h; }
      if (m.trigger) m.trigger.height = m.h;
      if (m.visual) m.visual.height = m.h;
      if (m.background) m.background.height = m.h;
      m.sizeDirty = true; dirty = true; scheduleDraw();
    }, { min: 8, id: 'ed-f-h' });
    inspector.append(addRow([['Ancho', wInput], ['Alto', hInput]]));
  }

  if (m.kind === 'background') {
    const setBg = (camelPatch, kebabPatch) => {
      Object.assign(m.background, camelPatch);
      m.node.components = m.node.components ?? {};
      m.node.components.background = {
        ...(m.node.components.background ?? {}),
        type: 'game-background-image',
        ...kebabPatch,
      };
      m.backgroundDirty = true; dirty = true; scheduleDraw();
    };

    const applySrc = (rel) => {
      const value = String(rel ?? '').trim();
      if (!value) return;
      m.backgroundSrcRel = value;
      m.background.src = new URL(value, sceneURL).href;
      m.node.components = m.node.components ?? {};
      m.node.components.background = {
        ...(m.node.components.background ?? {}),
        type: 'game-background-image',
        src: value,
      };
      m.backgroundDirty = true; dirty = true;
      imageFor(m.background.src);
      scheduleDraw();
      setStatus('Imagen de fondo actualizada');
    };

    const src = document.createElement('input');
    src.type = 'text';
    src.id = 'ed-f-bg-src';
    const isImported = String(m.backgroundSrcRel).startsWith('data:');
    src.placeholder = isImported ? 'Imagen importada (archivo local)' : '../assets/sprites/...';
    src.value = isImported ? '' : m.backgroundSrcRel;
    const list = document.createElement('datalist');
    list.id = 'ed-bg-src-list';
    for (const image of BACKGROUND_IMAGES) {
      const suggestion = document.createElement('option');
      suggestion.value = image.value;
      list.append(suggestion);
    }
    src.setAttribute('list', 'ed-bg-src-list');
    src.addEventListener('change', () => {
      const rel = src.value.trim();
      if (!rel) { src.value = m.backgroundSrcRel; return; }
      applySrc(rel);
      if ([...pick.options].some((o) => o.value === rel)) pick.value = rel;
      else {
        const opt = document.createElement('option');
        opt.value = rel; opt.textContent = 'Personalizada';
        pick.append(opt);
        pick.value = rel;
      }
    });

    const pick = document.createElement('select');
    pick.id = 'ed-f-bg-pick';
    const known = BACKGROUND_IMAGES.map((image) => ({ ...image }));
    if (!known.some((image) => image.value === m.backgroundSrcRel)) {
      known.push({ value: m.backgroundSrcRel || '', label: 'Personalizada' });
    }
    for (const image of known) {
      const opt = document.createElement('option');
      opt.value = image.value; opt.textContent = image.label;
      pick.append(opt);
    }
    pick.value = m.backgroundSrcRel;
    pick.addEventListener('change', () => {
      if (!pick.value) return;
      src.value = pick.value;
      applySrc(pick.value);
    });
    inspector.append(addField('Imagen de fondo', pick));
    inspector.append(addField('Ruta personalizada (relativa a scenes/)', src), list);

    const withImage = (callback) => {
      const image = imageFor(m.background.src);
      const run = () => { if (image.complete && image.naturalWidth) callback(image); };
      if (image.complete) run();
      else image.addEventListener('load', run, { once: true });
    };
    const sizeActions = document.createElement('div');
    sizeActions.className = 'ed-buttons';
    const aspectBtn = document.createElement('button');
    aspectBtn.type = 'button';
    aspectBtn.textContent = 'Ajustar al aspecto';
    aspectBtn.addEventListener('click', () => withImage((image) => {
      const width = m.w;
      applyBackgroundSize(m, width, width * image.naturalHeight / image.naturalWidth);
    }));
    const naturalBtn = document.createElement('button');
    naturalBtn.type = 'button';
    naturalBtn.textContent = 'Tamaño natural';
    naturalBtn.addEventListener('click', () => withImage((image) => {
      applyBackgroundSize(m, image.naturalWidth, image.naturalHeight);
    }));
    const bottomBtn = document.createElement('button');
    bottomBtn.type = 'button';
    bottomBtn.textContent = 'Alinear abajo';
    bottomBtn.addEventListener('click', () => {
      m.y = worldData.height - m.h;
      dirty = true;
      syncInspectorValues();
      scheduleDraw();
    });
    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.textContent = 'Expandir al mundo';
    expandBtn.addEventListener('click', () => {
      m.x = 0;
      m.y = 0;
      m.w = worldData.width;
      m.h = worldData.height;
      if (m.background) {
        m.background.width = m.w;
        m.background.height = m.h;
        m.background.fit = 'fill';
      }
      m.node.components = m.node.components ?? {};
      m.node.components.background = {
        ...(m.node.components.background ?? {}),
        type: 'game-background-image',
        width: rnd(m.w),
        height: rnd(m.h),
        fit: 'fill',
      };
      m.sizeDirty = true;
      m.backgroundDirty = true;
      dirty = true;
      const fitSelect = inspector.querySelector('#ed-f-bg-fit');
      if (fitSelect) fitSelect.value = 'fill';
      syncInspectorValues();
      scheduleDraw();
      setStatus(`Fondo expandido a ${rnd(m.w)} × ${rnd(m.h)}`);
    });
    sizeActions.append(aspectBtn, naturalBtn, bottomBtn, expandBtn);
    inspector.append(sizeActions);

    const fit = document.createElement('select');
    fit.id = 'ed-f-bg-fit';
    for (const [value, text] of [['fill', 'Rellenar'], ['cover', 'Cubrir'], ['contain', 'Contener']]) {
      const opt = document.createElement('option');
      opt.value = value; opt.textContent = text;
      fit.append(opt);
    }
    fit.value = m.background.fit ?? 'fill';
    fit.addEventListener('change', () => setBg({ fit: fit.value }, { fit: fit.value }));
    inspector.append(addField('Ajuste de imagen', fit));

    const opacity = numberInput(num(m.background.opacity, 1), (v) => {
      const value = clamp(v, 0, 1);
      setBg({ opacity: value }, { opacity: value });
    }, { min: 0, max: 1, step: 0.05, id: 'ed-f-bg-opacity' });
    inspector.append(addField('Opacidad', opacity));

    const pixel = document.createElement('input');
    pixel.type = 'checkbox';
    pixel.id = 'ed-f-bg-pixelated';
    pixel.checked = m.background.pixelated !== false;
    pixel.addEventListener('change', () => setBg({ pixelated: pixel.checked }, { pixelated: pixel.checked }));
    const pixelLabel = document.createElement('label');
    pixelLabel.className = 'ed-check';
    pixelLabel.append(pixel, document.createTextNode(' Pixelado'));
    inspector.append(pixelLabel);

    const fadeLeft = numberInput(num(m.background.fadeLeft, 0), (v) => {
      const value = Math.max(0, Math.round(v));
      setBg({ fadeLeft: value }, { 'fade-left': value });
    }, { min: 0, step: 10, id: 'ed-f-bg-fade-left' });
    const fadeRight = numberInput(num(m.background.fade, 0), (v) => {
      const value = Math.max(0, Math.round(v));
      setBg({ fade: value }, { fade: value });
    }, { min: 0, step: 10, id: 'ed-f-bg-fade-right' });
    inspector.append(addRow([['Fundido izquierdo', fadeLeft], ['Fundido derecho', fadeRight]]));

    const transWidth = numberInput(160, () => {}, { min: 20, max: 1000, step: 10, id: 'ed-f-bg-transition' });
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.textContent = 'Importar imagen…';
    addBtn.addEventListener('click', () => bgFileInput?.click());
    const transBtn = document.createElement('button');
    transBtn.type = 'button';
    transBtn.textContent = 'Agregar transición';
    transBtn.addEventListener('click', () => {
      addBackgroundTransition(m, clamp(num(transWidth.value, 160), 20, m.w));
    });
    const transActions = document.createElement('div');
    transActions.className = 'ed-buttons';
    transActions.append(addBtn, transBtn);
    inspector.append(addField('Ancho de transición', transWidth), transActions);

    const note = document.createElement('p');
    note.className = 'ed-note';
    note.textContent = 'Para pasar de una imagen a otra, superponé dos fondos: el de arriba entra con fundido izquierdo sobre el de abajo. “Agregar transición” crea el siguiente fondo ya solapado; después cambiale la imagen. Y puede ser negativa para subir el fondo.';
    inspector.append(note);
  }

  if (m.kind === 'platform' || m.kind === 'hazard' || m.kind === 'goal' || m.kind === 'plate') {
    const color = document.createElement('input');
    color.type = 'color';
    color.value = m.visualColor || '#4a4066';
    color.id = 'ed-f-color';
    color.addEventListener('input', () => {
      m.visualColor = color.value;
      if (m.visual) m.visual.color = color.value;
      m.colorDirty = true; dirty = true; scheduleDraw();
    });
    inspector.append(addField('Color', color));
  }

  if (m.sprite) {
    const scale = numberInput(num(m.sprite.scale, 1), (v) => {
      m.sprite.scale = clamp(v, 0.1, 4);
      m.spriteDirty = true; dirty = true; scheduleDraw();
    }, { min: 0.1, max: 4, step: 0.05, id: 'ed-f-scale' });
    const ox = numberInput(num(m.sprite.offsetX, 0), (v) => {
      m.sprite.offsetX = Math.round(v);
      m.spriteDirty = true; dirty = true; scheduleDraw();
    }, { step: 1, id: 'ed-f-ox' });
    const oy = numberInput(num(m.sprite.offsetY, 0), (v) => {
      m.sprite.offsetY = Math.round(v);
      m.spriteDirty = true; dirty = true; scheduleDraw();
    }, { step: 1, id: 'ed-f-oy' });
    inspector.append(addField('Escala del sprite', scale));
    inspector.append(addRow([['Offset X', ox], ['Offset Y', oy]]));

    if (m.kind === 'bridge') {
      const match = String(m.sprite.src ?? '').match(/puente-tablero-([abc])_4x\.png/);
      const texture = document.createElement('select');
      texture.id = 'ed-f-texture';
      for (const [value, text] of [['a', 'Tablero A'], ['b', 'Tablero B'], ['c', 'Tablero C']]) {
        const opt = document.createElement('option');
        opt.value = value; opt.textContent = text;
        texture.append(opt);
      }
      texture.value = match?.[1] ?? 'a';
      texture.addEventListener('change', () => {
        const rel = `../assets/sprites/puente-tablero-${texture.value}_4x.png`;
        m.sprite.src = new URL(rel, sceneURL).href;
        if (m.node.components?.sprite) m.node.components.sprite.src = rel;
        m.spriteDirty = true;
        dirty = true;
        scheduleDraw();
      });
      inspector.append(addField('Textura del tablero', texture));
    }
  }

  if (m.kind === 'enemy') {
    const minInput = numberInput(m.enemy.minX, (v) => {
      m.enemy.minX = clamp(Math.round(v), 0, m.enemy.maxX);
      dirty = true; scheduleDraw();
    }, { min: 0, max: worldData.width, step: 10, id: 'ed-f-min' });
    const maxInput = numberInput(m.enemy.maxX, (v) => {
      m.enemy.maxX = clamp(Math.round(v), m.enemy.minX, worldData.width - m.w);
      dirty = true; scheduleDraw();
    }, { min: 0, max: worldData.width, step: 10, id: 'ed-f-max' });
    inspector.append(addRow([['Patrulla desde', minInput], ['Patrulla hasta', maxInput]]));

    const speedInput = numberInput(m.enemy.speed, (v) => {
      m.enemy.speed = clamp(Math.round(v), 0, 400);
      dirty = true;
    }, { min: 0, max: 400, id: 'ed-f-speed' });
    const dir = document.createElement('select');
    dir.id = 'ed-f-dir';
    for (const [value, text] of [['1', 'Derecha'], ['-1', 'Izquierda']]) {
      const opt = document.createElement('option');
      opt.value = value; opt.textContent = text;
      dir.append(opt);
    }
    dir.value = String(m.enemy.direction);
    dir.addEventListener('change', () => {
      m.enemy.direction = Number(dir.value) < 0 ? -1 : 1;
      dirty = true;
    });
    inspector.append(addRow([['Velocidad', speedInput], ['Dirección', dir]]));
    const note = document.createElement('p');
    note.className = 'ed-note';
    note.textContent = `Camina entre x=${rnd(m.enemy.minX)} y x=${rnd(m.enemy.maxX)} (el borde izquierdo del cuerpo).`;
    inspector.append(note);
  }

  if (m.locked) {
    const locked = document.createElement('p');
    locked.className = 'ed-locked';
    locked.textContent = 'Objeto bloqueado: no se puede mover ni borrar (paredes / puente).';
    inspector.append(locked);
  }

  const buttons = document.createElement('div');
  buttons.className = 'ed-buttons';
  if (m.kind !== 'cat') {
    const dup = document.createElement('button');
    dup.type = 'button';
    dup.textContent = 'Duplicar';
    dup.addEventListener('click', () => duplicateSelected());
    buttons.append(dup);
  }
  if (m.deletable) {
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'danger';
    del.textContent = 'Eliminar';
    del.addEventListener('click', () => deleteSelected());
    buttons.append(del);
  }
  if (buttons.children.length) inspector.append(buttons);

  const note = document.createElement('p');
  note.className = 'ed-note';
  note.textContent = 'Consejo: usá las flechas para mover 1 px (Shift = 10 px).';
  inspector.append(note);
}

function renderWorldInspector() {
  const h = document.createElement('h2');
  h.textContent = 'Mundo';
  const sub = document.createElement('p');
  sub.className = 'ed-sub';
  sub.textContent = `${SCENES[sceneName]?.label ?? sceneName} · ${models.length} objetos`;
  inspector.append(h, sub);

  const width = numberInput(worldData.width, (v) => {
    worldData.width = clamp(Math.round(v), 800, 12000);
    dirty = true; resizeCanvas();
  }, { min: 800, max: 12000, step: 100, id: 'ed-w-width' });
  const height = numberInput(worldData.height, (v) => {
    worldData.height = clamp(Math.round(v), 400, 2000);
    dirty = true; resizeCanvas();
  }, { min: 400, max: 2000, step: 50, id: 'ed-w-height' });
  inspector.append(addRow([['Ancho', width], ['Alto', height]]));

  const gravity = numberInput(worldData.gravity ?? 1500, (v) => {
    worldData.gravity = clamp(Math.round(v), 0, 5000);
    dirty = true;
  }, { min: 0, max: 5000, step: 50, id: 'ed-w-gravity' });
  inspector.append(addField('Gravedad', gravity));

  const note = document.createElement('p');
  note.className = 'ed-note';
  note.textContent = 'Seleccioná un objeto del lienzo para editar su posición, tamaño, patrulla o color. Los cambios se exportan con “Descargar JSON” o se prueban con “Probar”.';
  inspector.append(note);

  const legend = document.createElement('div');
  legend.className = 'ed-legend';
  for (const [color, text] of [
    ['#4a4066', 'Plataformas'],
    ['#ffd166', 'Enemigos y patrulla'],
    ['#e63946', 'Peligros'],
    ['#7bdff2', 'Selección'],
  ]) {
    const row = document.createElement('div');
    const swatch = document.createElement('i');
    swatch.style.background = color;
    row.append(swatch, document.createTextNode(text));
    legend.append(row);
  }
  inspector.append(legend);
}

function syncInspectorValues() {
  if (!selected) return;
  const set = (id, value) => {
    const el = inspector.querySelector(`#${id}`);
    if (el && document.activeElement !== el) el.value = String(rnd(value));
  };
  set('ed-f-x', selected.x);
  set('ed-f-y', selected.y);
  if (selected.kind === 'platform' || selected.kind === 'hazard' || selected.kind === 'background') {
    set('ed-f-w', selected.w);
    set('ed-f-h', selected.h);
  }
  if (selected.kind === 'enemy') {
    set('ed-f-min', selected.enemy.minX);
    set('ed-f-max', selected.enemy.maxX);
  }
}

// ------------------------------------------------------------------ alta / baja
function uniqueName(base) {
  const used = new Set(models.map((m) => m.name));
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

function visibleCenterX() {
  return (wrap.scrollLeft + wrap.clientWidth / 2 - 18) / zoom;
}

/** Ruta relativa desde la carpeta de escenas (donde vive el JSON). */
function sceneRelative(abs) {
  if (!abs) return '';
  try {
    const from = new URL('.', sceneURL).pathname.split('/').filter(Boolean);
    const to = new URL(abs, sceneURL).pathname.split('/').filter(Boolean);
    let i = 0;
    while (i < from.length && i < to.length && from[i] === to[i]) i++;
    return `${'../'.repeat(Math.max(0, from.length - i))}${to.slice(i).join('/')}`;
  } catch {
    return abs;
  }
}

function platformNode(name, x, y, width, height, color) {
  return {
    name, x, y,
    components: {
      body: { type: 'mask-collision', width, height, layer: 'world', mask: 'player' },
      visual: { type: 'game-platform-visual', width, height, color },
    },
  };
}

function paletteNode(type) {
  const x = clamp(snapTo(visibleCenterX(), true), 40, worldData.width - 180);
  const name = (base) => uniqueName(base);
  switch (type) {
    case 'platform-128': return platformNode(name('plataforma'), x, 360, 128, 24, '#4a4066');
    case 'platform-96': return platformNode(name('plataforma'), x, 360, 96, 24, '#6a5a86');
    case 'ground-320': return platformNode(name('suelo'), x, 500, 320, 40, '#2a2538');
    case 'ground-240': return platformNode(name('suelo'), x, 500, 240, 40, '#2a2538');
    case 'hazard': return {
      name: name('peligro'), x, y: 476,
      components: {
        trigger: { type: 'game-hazard', width: 48, height: 24, layer: 'hazard', mask: 'player' },
        visual: { type: 'game-platform-visual', width: 48, height: 24, color: '#e63946' },
      },
    };
    case 'enemy-camel': return enemyNode('enemigo-camel', 'perro', x);
    case 'enemy-croc': return enemyNode('enemigo-croc', 'iguana', x);
    case 'enemy-vulture': return enemyNode('enemigo-vulture', 'zamuro', x);
    case 'obstacle-cactus': return { name: name('cactus'), use: '../objects/obstaculo-cactus.json', x, y: 436 };
    case 'obstacle-balancin': return { name: name('balancin'), use: '../objects/obstaculo-balancin.json', x, y: 456 };
    case 'checkpoint': return { name: name('checkpoint'), use: '../objects/checkpoint.json', x, y: 440 };
    case 'milk': return { name: name('leche'), use: '../objects/leche.json', x, y: 476 };
    case 'fish': return { name: name('pez'), use: '../objects/pez.json', x, y: 460 };
    case 'golden': return { name: name('pez-dorado'), use: '../objects/pez-dorado.json', x, y: 400 };
    case 'goal': return { name: name('meta'), use: '../objects/meta.json', x, y: 120 };
    case 'background': {
      const base = selected?.kind === 'background' ? selected : models.find((m) => m.kind === 'background');
      const width = base?.w ?? 1200;
      const height = base?.h ?? 720;
      const bx = base ? base.x + base.w : visibleCenterX() - width / 2;
      return backgroundCopyNode(base, bx, base?.y ?? 0);
    }
    case 'background-costas': {
      const width = 1200, height = 720;
      const bx = clamp(snapTo(visibleCenterX() - width / 2, true), 0, Math.max(0, worldData.width - width));
      return {
        name: name('fondo'), x: bx, y: 0,
        components: {
          background: {
            type: 'game-background-image',
            src: '../assets/sprites/escena_costas_1x.gif',
            width, height,
            fit: 'fill', opacity: 1, pixelated: true,
            fade: 120, 'fade-left': 0,
          },
        },
      };
    }
    default: return null;
  }
}

function applyBackgroundSize(m, width, height) {
  m.w = Math.max(8, Math.round(width));
  m.h = Math.max(4, Math.round(height));
  if (m.background) {
    m.background.width = m.w;
    m.background.height = m.h;
  }
  m.sizeDirty = true;
  dirty = true;
  syncInspectorValues();
  scheduleDraw();
}

function backgroundCopyNode(base, x, y) {
  const width = base?.w ?? 1200;
  const height = base?.h ?? 720;
  return {
    name: uniqueName('fondo'),
    x: rnd(x),
    y: rnd(y),
    components: {
      background: {
        type: 'game-background-image',
        src: base?.backgroundSrcRel || BACKGROUND_IMAGES[0].value,
        width,
        height,
        fit: base?.background.fit ?? 'fill',
        opacity: num(base?.background.opacity, 1),
        pixelated: base?.background.pixelated !== false,
        fade: 0,
        'fade-left': 0,
      },
    },
  };
}

function enemyNode(useName, prefix, x) {
  return {
    name: uniqueName(prefix), use: `../objects/${useName}.json`, x, y: 448,
    components: { ai: { type: 'game-enemy', 'min-x': x - 70, 'max-x': x + 70 } },
  };
}

async function importBackgroundFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('El archivo no es una imagen válida'));
    img.src = dataUrl;
  });
  const label = file.name || 'Imagen importada';
  if (!BACKGROUND_IMAGES.some((entry) => entry.value === dataUrl)) {
    BACKGROUND_IMAGES.push({ value: dataUrl, label });
  }
  const base = (file.name || 'fondo')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'importado';
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const node = {
    name: uniqueName(`fondo-${base}`),
    x: 0,
    y: Math.max(0, worldData.height - height),
    components: {
      background: {
        type: 'game-background-image',
        src: dataUrl,
        width,
        height,
        fit: 'fill',
        opacity: 1,
        pixelated: true,
        fade: 0,
        'fade-left': 0,
      },
    },
  };
  await addNode(node);
  setStatus(`Imagen importada: ${label}`);
}

async function addNode(node) {
  if (!node) return;
  try {
    const m = await describeNode(node);
    if (node.components?.background) {
      const firstNonBackground = models.findIndex((item) => item.kind !== 'background');
      models.splice(firstNonBackground < 0 ? models.length : firstNonBackground, 0, m);
    } else {
      models.push(m);
    }
    dirty = true;
    select(m);
    scheduleDraw();
    setStatus(`Agregado: ${m.name} (${KIND_LABEL[m.kind] ?? m.kind})`);
  } catch (err) {
    console.error(err);
    setStatus(`No se pudo agregar: ${err.message ?? err}`);
  }
}

async function duplicateSelected() {
  if (!selected || selected.kind === 'cat') return;
  const node = nodeFor(selected);
  node.name = uniqueName(selected.name);
  node.x = rnd(selected.x) + 20;
  node.y = rnd(selected.y) + 20;
  if (node.components?.ai) {
    node.components.ai['min-x'] = rnd(selected.enemy.minX) + 20;
    node.components.ai['max-x'] = rnd(selected.enemy.maxX) + 20;
  }
  await addNode(node);
}

async function addBackgroundCopy(base) {
  if (!base || base.kind !== 'background') return;
  const node = backgroundCopyNode(base, base.x + base.w, base.y);
  try {
    const next = await describeNode(node);
    const index = models.indexOf(base);
    models.splice(index + 1, 0, next);
    dirty = true;
    select(next);
    scheduleDraw();
    setStatus('Fondo agregado al lado con las mismas opciones. Cambiale la imagen.');
  } catch (err) {
    console.error(err);
    setStatus(`No se pudo agregar el fondo: ${err.message ?? err}`);
  }
}

async function addBackgroundTransition(model, width) {
  if (!model || model.kind !== 'background') return;
  const t = Math.max(20, Math.round(width));
  // El fondo nuevo se dibuja arriba y entra con fundido desde la izquierda.
  // El anterior no necesita fundido derecho: eso evita un hueco oscuro.
  model.background.fade = 0;
  model.node.components = model.node.components ?? {};
  model.node.components.background = {
    ...(model.node.components.background ?? {}),
    type: 'game-background-image',
    fade: 0,
  };
  model.backgroundDirty = true;
  dirty = true;

  const node = {
    name: uniqueName('fondo-transicion'),
    x: rnd(model.x + model.w - t),
    y: rnd(model.y),
    components: {
      background: {
        type: 'game-background-image',
        src: model.backgroundSrcRel,
        width: rnd(model.w),
        height: rnd(model.h),
        fade: 0,
        'fade-left': t,
        fit: model.background.fit ?? 'fill',
        opacity: num(model.background.opacity, 1),
        pixelated: model.background.pixelated !== false,
      },
    },
  };

  try {
    const next = await describeNode(node);
    const index = models.indexOf(model);
    models.splice(index + 1, 0, next);
    dirty = true;
    select(next);
    scheduleDraw();
    setStatus(`Transición agregada (${t}px). Cambiale la imagen al fondo nuevo.`);
  } catch (err) {
    console.error(err);
    setStatus(`No se pudo agregar la transición: ${err.message ?? err}`);
  }
}

function deleteSelected() {
  if (!selected || !selected.deletable) return;
  const name = selected.name;
  models = models.filter((m) => m !== selected);
  selected = null;
  dirty = true;
  renderInspector();
  scheduleDraw();
  setStatus(`Eliminado: ${name}`);
}

// ------------------------------------------------------------------ exportar
function nodeFor(m) {
  const n = clone(m.node);
  n.name = m.name;
  n.x = rnd(m.x);
  n.y = rnd(m.y);
  if (m.kind === 'enemy') {
    n.components = n.components ?? {};
    n.components.ai = {
      ...(n.components.ai ?? {}),
      type: 'game-enemy',
      'min-x': rnd(m.enemy.minX),
      'max-x': rnd(m.enemy.maxX),
      speed: rnd(m.enemy.speed),
      direction: m.enemy.direction,
    };
  }
  if ((m.kind === 'platform' || m.kind === 'hazard') && (m.sizeDirty || m.colorDirty)) {
    n.components = n.components ?? {};
    if (m.kind === 'platform') {
      n.components.body = {
        ...(n.components.body ?? {}),
        type: m.body?.type ?? 'mask-collision',
        width: rnd(m.w),
        height: rnd(m.h),
      };
      n.components.visual = {
        ...(n.components.visual ?? {}),
        type: m.visual?.type ?? 'game-platform-visual',
        width: rnd(m.w),
        height: rnd(m.h),
        color: m.visualColor,
      };
    } else {
      n.components.trigger = {
        ...(n.components.trigger ?? {}),
        type: 'game-hazard',
        width: rnd(m.w),
        height: rnd(m.h),
      };
      n.components.visual = {
        ...(n.components.visual ?? {}),
        type: m.visual?.type ?? 'game-platform-visual',
        width: rnd(m.w),
        height: rnd(m.h),
        color: m.visualColor,
      };
    }
  }
  if (m.kind === 'background' && (m.sizeDirty || m.backgroundDirty)) {
    n.components = n.components ?? {};
    n.components.background = {
      ...(n.components.background ?? {}),
      type: 'game-background-image',
      width: rnd(m.w),
      height: rnd(m.h),
      fade: rnd(num(m.background.fade, 0)),
      'fade-left': rnd(num(m.background.fadeLeft, 0)),
      fit: m.background.fit ?? 'fill',
      opacity: num(m.background.opacity, 1),
      pixelated: m.background.pixelated !== false,
    };
    if (m.backgroundSrcRel) n.components.background.src = m.backgroundSrcRel;
  }
  if (m.spriteDirty && m.sprite) {
    n.components = n.components ?? {};
    n.components.sprite = {
      ...(n.components.sprite ?? {}),
      type: m.sprite.type ?? 'pyrus-static-sprite',
      scale: num(m.sprite.scale, 1),
      'offset-x': num(m.sprite.offsetX, 0),
      'offset-y': num(m.sprite.offsetY, 0),
    };
  }
  return n;
}

function serializeScene() {
  return {
    format: 'game-scene',
    version: 2,
    id: sceneData.id,
    world: { ...worldData },
    objects: models.map(nodeFor),
  };
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

function downloadScene() {
  const text = `${JSON.stringify(serializeScene(), null, 2)}\n`;
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sceneName}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  dirty = false;
  setStatus(`Descargado ${sceneName}.json · reemplazá platformer/scenes/${sceneName}.json`);
}

async function copyScene() {
  const ok = await copyText(`${JSON.stringify(serializeScene(), null, 2)}\n`);
  setStatus(ok ? 'JSON copiado al portapapeles' : 'No se pudo copiar; usá “Descargar JSON”.');
}

function playtest() {
  const json = JSON.stringify(serializeScene());
  try { localStorage.setItem(`straycat:draft:${sceneName}`, json); }
  catch (err) {
    setStatus(`No se pudo guardar el borrador: ${err.message ?? err}`);
    return;
  }
  const url = new URL('./', location.href);
  url.searchParams.set('scene', sceneName);
  url.searchParams.set('draft', '1');
  const win = window.open(url.href, '_blank');
  if (win) {
    setStatus('Borrador guardado. Abriendo prueba en una pestaña nueva…');
    return;
  }
  const link = document.createElement('a');
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'Abrir la prueba';
  statusEl.replaceChildren(document.createTextNode('Borrador guardado. '), link);
}

function setStatus(text) { statusEl.textContent = text; }

function updateZoom(next) {
  const center = (wrap.scrollLeft + wrap.clientWidth / 2 - 18) / zoom;
  zoom = clamp(next, 0.2, 1);
  resizeCanvas();
  wrap.scrollLeft = Math.max(0, center * zoom - wrap.clientWidth / 2 + 18);
}

// ------------------------------------------------------------------ eventos UI
for (const btn of document.querySelectorAll('[data-add]')) {
  btn.addEventListener('click', () => addNode(paletteNode(btn.dataset.add)));
}
for (const btn of document.querySelectorAll('[data-action="upload-background"]')) {
  btn.addEventListener('click', () => bgFileInput?.click());
}
bgFileInput?.addEventListener('change', async () => {
  const file = bgFileInput.files?.[0];
  bgFileInput.value = '';
  if (!file) return;
  setStatus(`Importando ${file.name}…`);
  try {
    await importBackgroundFile(file);
  } catch (err) {
    console.error(err);
    setStatus(`No se pudo importar la imagen: ${err.message ?? err}`);
  }
});
$('#ed-zoom-out').addEventListener('click', () => updateZoom(zoom - 0.1));
$('#ed-zoom-in').addEventListener('click', () => updateZoom(zoom + 0.1));
$('#ed-download').addEventListener('click', downloadScene);
$('#ed-copy').addEventListener('click', copyScene);
$('#ed-play').addEventListener('click', playtest);
sceneSelect.addEventListener('change', () => loadScene(sceneSelect.value));

window.addEventListener('beforeunload', (e) => {
  if (!dirty) return;
  e.preventDefault();
  e.returnValue = '';
});

// ------------------------------------------------------------------ arranque
const params = new URLSearchParams(location.search);
const initial = SCENES[params.get('scene')] ? params.get('scene') : 'level';
await loadScene(initial, { confirmChange: false });

// API mínima para depurar desde la consola (no la usa la interfaz).
window.__editor = {
  get models() { return models; },
  get selected() { return selected; },
  get world() { return worldData; },
  get scene() { return sceneData; },
  select(name) { select(models.find((m) => m.name === name) ?? null); return selected; },
  add(type) { return addNode(paletteNode(type)); },
  load: loadScene,
  serialize: serializeScene,
};
