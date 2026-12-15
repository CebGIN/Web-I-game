// Router por hash: funciona con cualquier servidor estático, sin rewrites.

export function parseHash(hash = location.hash) {
  const raw = String(hash || '').replace(/^#/, '') || '/';
  const parts = raw.split('/').filter(Boolean);
  if (!parts.length) return { name: 'projects' };
  if (parts[0] !== 'p' || !parts[1]) return { name: 'notfound', raw };
  const projectId = decodeURIComponent(parts[1]);
  if (parts.length === 2) return { name: 'project', projectId };
  const section = parts[2];
  if (section === 'settings') return { name: 'settings', projectId };
  if (!['scene', 'object', 'component'].includes(section) || !parts[3]) return { name: 'notfound', raw };
  return {
    name: 'doc',
    projectId,
    kind: section,
    path: decodeURIComponent(parts.slice(3).join('/')),
  };
}

export const projectHash = (id) => `#/p/${encodeURIComponent(id)}`;
export const settingsHash = (id) => `#/p/${encodeURIComponent(id)}/settings`;
export const docHash = (id, kind, path) => `#/p/${encodeURIComponent(id)}/${kind}/${encodeURIComponent(path)}`;

export function navigate(hash) {
  if (location.hash === hash) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return;
  }
  location.hash = hash;
}
