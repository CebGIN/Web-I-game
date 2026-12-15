// Iconos SVG inline, 16px, sin dependencias externas.

const P = {
  logo: '<path d="M8 1.5 14 5v6l-6 3.5L2 11V5l6-3.5Z"/><path d="M8 5.2 11 7v3L8 11.8 5 10V7l3-1.8Z"/>',
  folder: '<path d="M2 4.5h4l1.3 1.5H14v7.5H2z"/>',
  file: '<path d="M4 1.5h5l3 3v10H4z"/><path d="M9 1.5v3h3"/>',
  scene: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M5 6.5h2M5 9.5h2M9.5 6.5h2M9.5 9.5h2"/>',
  object: '<path d="M8 1.8 13.5 4.6v6.8L8 14.2 2.5 11.4V4.6L8 1.8Z"/><path d="M2.8 4.8 8 7.4l5.2-2.6M8 7.4v6.5"/>',
  component: '<path d="M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3z"/><path d="M11 9v4M9 11h4"/>',
  image: '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><circle cx="5.5" cy="6" r="1.2"/><path d="m3 12 3.2-3.2 2.2 2.2 2-2 3.6 3.6"/>',
  chevronRight: '<path d="m6 3.5 4.5 4.5L6 12.5"/>',
  chevronDown: '<path d="m3.5 6 4.5 4.5L12.5 6"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  trash: '<path d="M3 5h10M6 5V3h4v2M4.5 5l.7 9h5.6l.7-9"/><path d="M7 8v4M9 8v4"/>',
  copy: '<rect x="5" y="5" width="8" height="9" rx="1.2"/><path d="M11 5V3H3v9h2"/>',
  save: '<path d="M3 2h8l2 2v10H3z"/><path d="M5 2v4h6V2M5 14v-4h6v4"/>',
  undo: '<path d="M6 4 3 7l3 3"/><path d="M3 7h6.5a4 4 0 0 1 0 8H7"/>',
  redo: '<path d="m10 4 3 3-3 3"/><path d="M13 7H6.5a4 4 0 0 0 0 8H9"/>',
  play: '<path d="M5 3.5v9l7-4.5-7-4.5Z"/>',
  pause: '<path d="M5.5 3.5v9M10.5 3.5v9"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>',
  settings: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  warning: '<path d="M8 2 14.5 13.5h-13L8 2Z"/><path d="M8 6v3.5M8 11.5v.5"/>',
  error: '<circle cx="8" cy="8" r="6"/><path d="m5.8 5.8 4.4 4.4M10.2 5.8l-4.4 4.4"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7v4M8 5v.5"/>',
  check: '<path d="m3 8.5 3 3 7-7"/>',
  grid: '<path d="M2 2h4v4H2zM10 2h4v4h-4zM2 10h4v4H2zM10 10h4v4h-4z"/>',
  magnet: '<path d="M4 3v5a4 4 0 0 0 8 0V3"/><path d="M4 6h3M9 6h3"/>',
  zoomIn: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3M5 7h4M7 5v4"/>',
  zoomOut: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3M5 7h4"/>',
  fit: '<path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/>',
  more: '<circle cx="3" cy="8" r=".8"/><circle cx="8" cy="8" r=".8"/><circle cx="13" cy="8" r=".8"/>',
  external: '<path d="M9 2h5v5M14 2 8 8"/><path d="M12 9v4H3V4h4"/>',
  download: '<path d="M8 2v9M4.5 7.5 8 11l3.5-3.5M3 14h10"/>',
  upload: '<path d="M8 11V2M4.5 5.5 8 2l3.5 3.5M3 14h10"/>',
  layers: '<path d="m8 2 6 3-6 3-6-3 6-3Z"/><path d="m2 8 6 3 6-3M2 11l6 3 6-3"/>',
  cursor: '<path d="M4 2v11l3-3 2.2 4 2-1.1-2.2-3.9H13L4 2Z"/>',
  move: '<path d="M8 2v12M2 8h12M6 4l2-2 2 2M6 12l2 2 2-2M4 6 2 8l2 2M12 6l2 2-2 2"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.5-3.5"/><path d="M13 2v3h-3"/>',
  home: '<path d="m2 7 6-5 6 5v7H2V7Z"/><path d="M6 14v-4h4v4"/>',
  arrowLeft: '<path d="m9 3-5 5 5 5"/><path d="M4 8h10"/>',
  dot: '<circle cx="8" cy="8" r="2.5"/>',
};

export function icon(name, { size = 16, className = '' } = {}) {
  const paths = P[name] ?? P.file;
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

export function iconEl(name, options) {
  const template = document.createElement('template');
  template.innerHTML = icon(name, options).trim();
  return template.content.firstElementChild;
}
