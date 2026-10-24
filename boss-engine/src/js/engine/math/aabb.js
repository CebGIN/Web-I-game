// AABB: { x, y, w, h } en coordenadas de mundo, sin rotación.
export const overlapX = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
export const overlapY = (a, b) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
export const intersects = (a, b) => overlapX(a, b) > 0 && overlapY(a, b) > 0;
/** Toca o se solapa (con tolerancia): útil para contactos después de resolver. */
export const touches = (a, b, eps = 0.01) => overlapX(a, b) > -eps && overlapY(a, b) > -eps;
export const centerX = (a) => a.x + a.w / 2;
export const centerY = (a) => a.y + a.h / 2;
