// Editor de sprites (P1): carga una imagen local, define la grilla, arma animaciones,
// previsualiza y exporta un `sprite-resource` JSON que el juego carga tal cual.
import { stringifyScene } from '../src/js/index.js';
import { buildResource } from './sprite-resource.js';
import { spriteSource } from './document-model.js';

const $ = (s) => document.querySelector(s);
const state = { img: null, fileName: 'sprite.png', cw: 32, ch: 32, anims: [], sel: null, startTs: 0 };
const sheet = $('#sheet'), sctx = sheet.getContext('2d');
const prev = $('#preview'), pctx = prev.getContext('2d');
const msg = (text, kind = '') => { const m = $('#sprite-msg'); m.textContent = text; m.className = `msg ${kind}`; };

$('#img-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  state.fileName = file.name;
  const img = new Image();
  img.onload = () => { state.img = img; $('#res-id').value = file.name.replace(/\.[^.]+$/, ''); drawSheet(); };
  img.onerror = () => msg('No se pudo leer la imagen.', 'bad');
  img.src = URL.createObjectURL(file);
});

for (const id of ['#cell-w', '#cell-h']) $(id).addEventListener('input', () => {
  state.cw = Math.max(1, +$('#cell-w').value || 1); state.ch = Math.max(1, +$('#cell-h').value || 1); drawSheet();
});

function drawSheet() {
  if (!state.img) return;
  const k = Math.max(1, Math.floor(512 / state.img.width));
  sheet.width = state.img.width * k; sheet.height = state.img.height * k;
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(state.img, 0, 0, sheet.width, sheet.height);
  sctx.strokeStyle = 'rgba(255,180,84,.55)'; sctx.lineWidth = 1;
  for (let x = 0; x <= state.img.width; x += state.cw) { sctx.beginPath(); sctx.moveTo(x * k + .5, 0); sctx.lineTo(x * k + .5, sheet.height); sctx.stroke(); }
  for (let y = 0; y <= state.img.height; y += state.ch) { sctx.beginPath(); sctx.moveTo(0, y * k + .5); sctx.lineTo(sheet.width, y * k + .5); sctx.stroke(); }
  if (state.sel) { sctx.fillStyle = 'rgba(255,180,84,.3)'; sctx.fillRect(state.sel.col * state.cw * k, state.sel.row * state.ch * k, state.cw * k, state.ch * k); }
  sheet._k = k;
}

sheet.addEventListener('click', (e) => {
  if (!state.img) return;
  const r = sheet.getBoundingClientRect(), k = sheet._k;
  const col = Math.floor(((e.clientX - r.left) * (sheet.width / r.width)) / (state.cw * k));
  const row = Math.floor(((e.clientY - r.top) * (sheet.height / r.height)) / (state.ch * k));
  state.sel = { col, row };
  drawSheet();
  msg(`Celda seleccionada: fila ${row}, columna ${col}.`);
  const last = state.anims.at(-1);
  if (last) { last.row = row; last.from = col; last.to = Math.max(col, last.to); renderAnims(); }
});

function renderAnims() {
  const tb = $('#anims tbody');
  tb.innerHTML = '';
  state.anims.forEach((a, i) => {
    const tr = document.createElement('tr');
    const field = (key, type = 'number') => {
      const td = document.createElement('td'), inp = document.createElement('input');
      inp.type = type; inp.setAttribute('aria-label', key);
      if (type === 'checkbox') inp.checked = a[key]; else inp.value = a[key];
      inp.addEventListener('input', () => { a[key] = type === 'checkbox' ? inp.checked : type === 'number' ? +inp.value : inp.value; refreshPreviewList(); });
      td.append(inp); tr.append(td);
    };
    field('name', 'text'); field('row'); field('from'); field('to'); field('fps'); field('loop', 'checkbox');
    const td = document.createElement('td'), del = document.createElement('button');
    del.type = 'button'; del.textContent = 'Quitar';
    del.addEventListener('click', () => { state.anims.splice(i, 1); renderAnims(); });
    td.append(del); tr.append(td); tb.append(tr);
  });
  refreshPreviewList();
}

function refreshPreviewList() {
  const sel = $('#preview-anim'), cur = sel.value;
  sel.innerHTML = state.anims.map((a) => `<option>${a.name}</option>`).join('');
  if (state.anims.some((a) => a.name === cur)) sel.value = cur;
}

$('#add-anim').addEventListener('click', () => {
  const n = state.anims.length + 1, s = state.sel ?? { row: 0, col: 0 };
  state.anims.push({ name: `anim-${n}`, row: s.row, from: s.col, to: s.col, fps: 8, loop: true });
  renderAnims();
});

function tick(ts) {
  const a = state.anims.find((x) => x.name === $('#preview-anim').value);
  pctx.clearRect(0, 0, prev.width, prev.height);
  if (state.img && a) {
    const frames = Math.max(1, a.to - a.from + 1);
    let i = Math.floor((ts / 1000) * a.fps);
    i = a.loop ? i % frames : Math.min(i % (frames + 6), frames - 1);
    pctx.imageSmoothingEnabled = false;
    const s = Math.min(prev.width / state.cw, prev.height / state.ch);
    pctx.drawImage(state.img, (a.from + i) * state.cw, a.row * state.ch, state.cw, state.ch, 0, 0, state.cw * s, state.ch * s);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

$('#export-res').addEventListener('click', () => {
  try {
    const res = buildResource({
      id: $('#res-id').value.trim(), src: spriteSource(state.fileName),
      cellWidth: state.cw, cellHeight: state.ch, animations: state.anims,
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([stringifyScene(res)], { type: 'application/json' }));
    a.download = `${res.id}.json`;
    a.click();
    msg(`Exportado ${res.id}.json. Guardalo en resources/sprites/ y la imagen en assets/sprites/.`, 'ok');
  } catch (err) { msg(err.message, 'bad'); }
});
