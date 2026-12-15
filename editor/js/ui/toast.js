// Toasts no bloqueantes.

import { iconEl } from './icons.js';

let host = null;

function ensureHost() {
  if (host?.isConnected) return host;
  host = document.querySelector('#toast-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toast-host';
    host.className = 'toast-host';
    document.body.append(host);
  }
  return host;
}

export function showToast(message, { tone = 'info', timeout = 4200 } = {}) {
  const node = document.createElement('div');
  node.className = `toast toast-${tone}`;
  const glyph = tone === 'success' ? 'check' : tone === 'error' ? 'error' : tone === 'warn' ? 'warning' : 'info';
  node.append(iconEl(glyph));
  const text = document.createElement('span');
  text.textContent = message;
  node.append(text);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'toast-close';
  close.setAttribute('aria-label', 'Cerrar');
  close.append(iconEl('close'));
  close.addEventListener('click', () => node.remove());
  node.append(close);
  ensureHost().append(node);
  if (timeout > 0) setTimeout(() => node.remove(), timeout);
  return node;
}
