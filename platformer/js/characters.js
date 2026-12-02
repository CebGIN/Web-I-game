// Definiciones de los gatos jugables: sprite, animaciones y habilidad.
// Las filas 0–6 son comunes a los tres (idle/walk/jump/fall/land/dash/attack);
// la fila 7 es la habilidad especial del negro (humo) y del calicó (planeo).

const BASE_ANIMATIONS = {
  'idle-side': { row: 0, from: 0, to: 3, fps: 5, loop: true },
  'walk-side': { row: 1, from: 0, to: 5, fps: 10, loop: true },
  'jump-side': { row: 2, from: 0, to: 1, fps: 8, loop: false },
  'fall-side': { row: 3, from: 0, to: 1, fps: 8, loop: true },
  'land-side': { row: 4, from: 0, to: 1, fps: 10, loop: false },
  'dash-side': { row: 5, from: 0, to: 3, fps: 16, loop: true },
  'attack-side': { row: 6, from: 0, to: 4, fps: 12, loop: false },
};

export const CHARACTERS = [
  {
    id: 'orange', name: 'Naranja', src: './assets/sprites/cat.png',
    fireball: 'fire', ability: 'dash', desc: 'Dash',
    animations: { ...BASE_ANIMATIONS },
  },
  {
    id: 'black', name: 'Negro', src: './assets/sprites/blackcat_sheet_1x.png',
    fireball: 'purple', ability: 'smoke', desc: 'Humo · invencible · atraviesa sólidos',
    animations: {
      ...BASE_ANIMATIONS,
      'smoke-in': { row: 7, from: 0, to: 1, fps: 12, loop: false },
      'smoke-loop': { row: 7, from: 1, to: 4, fps: 9, loop: true },
      'smoke-out': { row: 7, from: 4, to: 5, fps: 12, loop: false },
    },
  },
  {
    id: 'calico', name: 'Calicó', src: './assets/sprites/calico_sheet_1x.png',
    fireball: 'ice', ability: 'glide', desc: 'Planeo · caída lenta',
    animations: { ...BASE_ANIMATIONS, 'glide-side': { row: 7, from: 0, to: 5, fps: 10, loop: true } },
  },
];

export const characterById = (id) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
