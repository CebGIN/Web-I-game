// Abre el proyecto activo indicado por el servidor local.

import { HttpProjectSource } from './http.js';
import { Project } from './project.js';
import { normalizeManifest } from './format.js';
import { basename } from '../model/paths.js';

export async function openActiveProject() {
  let response;
  try {
    response = await fetch(new URL('/api/session', location.origin).href, { cache: 'no-store' });
  } catch {
    throw new Error('No se pudo conectar con el servidor del editor. Ejecutá npm run dev dentro del proyecto.');
  }
  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json();
      detail = body?.detail || body?.error || '';
    } catch { /* respuesta no JSON */ }
    throw new Error(detail || `El servidor del editor respondió HTTP ${response.status}.`);
  }
  const data = await response.json();
  if (!data?.project?.id) throw new Error('El servidor no devolvió un proyecto activo.');
  const manifest = normalizeManifest(data.project.manifest, basename(data.project.path) || 'Proyecto');
  return new Project({
    id: data.project.id,
    manifest,
    root: data.project.path,
    source: new HttpProjectSource(),
  });
}
