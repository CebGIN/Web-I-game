// Utilidades de vectores 2D. Sin estado: todo recibe y devuelve números u objetos simples.
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function normalize(x, y, out = { x: 0, y: 0 }) {
  const l = Math.hypot(x, y);
  if (l === 0) { out.x = 0; out.y = 0; } else { out.x = x / l; out.y = y / l; }
  return out;
}

export const DIRS = Object.freeze({
  left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 },
});
