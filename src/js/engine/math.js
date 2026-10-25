// Utilidades de vectores y AABB 2D. Sin estado: todo recibe y devuelve números u objetos simples.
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

// AABB: { x, y, w, h } en coordenadas de mundo, sin rotación.
export const overlapX = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
export const overlapY = (a, b) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
export const intersects = (a, b) => overlapX(a, b) > 0 && overlapY(a, b) > 0;
/** Toca o se solapa (con tolerancia): útil para contactos después de resolver. */
export const touches = (a, b, eps = 0.01) => overlapX(a, b) > -eps && overlapY(a, b) > -eps;
export const centerX = (a) => a.x + a.w / 2;
export const centerY = (a) => a.y + a.h / 2;
