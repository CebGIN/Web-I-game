// Menú contextual accesible.

import { escapeHTML, clamp } from './dom.js';
import { icon } from './icons.js';

let active = null;

function closeMenu() {
  if (!active) return;
  active.remove();
  active = null;
  document.removeEventListener('pointerdown', onOutside, true);
  document.removeEventListener('keydown', onKey, true);
  window.removeEventListener('resize', closeMenu);
  window.removeEventListener('scroll', closeMenu, true);
}

function onOutside(event) {
  if (active && !active.contains(event.target)) closeMenu();
}

function onKey(event) {
  if (!active) return;
  if (event.key === 'Escape') { event.preventDefault(); closeMenu(); return; }
  const items = [...active.querySelectorAll('.context-item:not([disabled])')];
  if (!items.length) return;
  const index = items.indexOf(document.activeElement);
  if (event.key === 'ArrowDown') { event.preventDefault(); items[(index + 1) % items.length].focus(); }
  if (event.key === 'ArrowUp') { event.preventDefault(); items[(index - 1 + items.length) % items.length].focus(); }
}

/**
 * items: [{ label, icon, shortcut, danger, disabled, action }] o { separator: true }
 */
export function showContextMenu({ x, y, items = [] }) {
  closeMenu();
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.setAttribute('role', 'menu');
  for (const item of items) {
    if (item.separator) {
      const line = document.createElement('div');
      line.className = 'context-separator';
      menu.append(line);
      continue;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `context-item${item.danger ? ' danger' : ''}`;
    button.setAttribute('role', 'menuitem');
    button.disabled = !!item.disabled;
    button.innerHTML = `${item.icon ? icon(item.icon) : '<span class="context-icon"></span>'}<span>${escapeHTML(item.label)}</span>${item.shortcut ? `<kbd>${escapeHTML(item.shortcut)}</kbd>` : ''}`;
    button.addEventListener('click', () => {
      closeMenu();
      item.action?.();
    });
    menu.append(button);
  }
  document.body.append(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${clamp(x, 8, window.innerWidth - rect.width - 8)}px`;
  menu.style.top = `${clamp(y, 8, window.innerHeight - rect.height - 8)}px`;
  active = menu;
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', closeMenu);
  window.addEventListener('scroll', closeMenu, true);
  menu.querySelector('.context-item:not([disabled])')?.focus();
  return closeMenu;
}
