// Diálogos modales accesibles y formularios simples.

import { el, escapeHTML } from './dom.js';
import { icon } from './icons.js';

let host = null;
let active = null;

function ensureHost() {
  if (host?.isConnected) return host;
  host = document.querySelector('#dialog-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'dialog-host';
    host.className = 'dialog-host';
    document.body.append(host);
  }
  return host;
}

/** Abre un modal y resuelve con el `value` de la acción elegida (o null). */
export function openDialog({ title, content = '', actions = [{ label: 'Cerrar', value: null }], dismissible = true, width = 440 }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'dialog-backdrop';
    backdrop.innerHTML = `
      <section class="dialog" role="dialog" aria-modal="true" aria-label="${escapeHTML(title)}" style="--dialog-width:${width}px">
        <header class="dialog-header">
          <h2>${escapeHTML(title)}</h2>
          <button type="button" class="icon-button dialog-close" aria-label="Cerrar">${icon('close')}</button>
        </header>
        <div class="dialog-body"></div>
        <footer class="dialog-actions"></footer>
      </section>`;
    const body = backdrop.querySelector('.dialog-body');
    if (content instanceof Node) body.append(content);
    else body.innerHTML = content;
    const footer = backdrop.querySelector('.dialog-actions');
    let settled = false;
    const close = (value) => {
      if (settled) return;
      settled = true;
      backdrop.classList.add('closing');
      setTimeout(() => backdrop.remove(), 120);
      document.removeEventListener('keydown', onKey, true);
      active = null;
      resolve(value);
    };
    for (const action of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `button${action.primary ? ' primary' : ''}${action.danger ? ' danger' : ''}`;
      button.textContent = action.label;
      button.addEventListener('click', () => {
        if (action.onClick && action.onClick() === false) return;
        close(action.value);
      });
      footer.append(button);
    }
    const onKey = (event) => {
      if (event.key === 'Escape' && dismissible) { event.preventDefault(); close(null); }
      if (event.key !== 'Tab') return;
      const focusables = [...backdrop.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((n) => !n.disabled && n.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0], last = focusables.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    backdrop.querySelector('.dialog-close').addEventListener('click', () => dismissible && close(null));
    backdrop.addEventListener('pointerdown', (event) => { if (event.target === backdrop && dismissible) close(null); });
    document.addEventListener('keydown', onKey, true);
    ensureHost().append(backdrop);
    active = { close };
    requestAnimationFrame(() => {
      const target = body.querySelector('input, select, textarea, button') ?? footer.querySelector('button');
      target?.focus();
    });
  });
}

export function closeDialog() { active?.close(null); }

/**
 * Formulario modal.
 * fields: [{ name, label, type, value, placeholder, min, max, step, options, required, help }]
 */
export function openFormDialog({ title, fields = [], submitLabel = 'Aceptar', submitValue = 'submit', extra = '', width = 460 }) {
  const form = el(`<form class="form-dialog" novalidate>
    <div class="dialog-fields"></div>
    ${extra}
    <p class="form-error" role="alert" hidden></p>
  </form>`);
  const grid = form.querySelector('.dialog-fields');
  for (const field of fields) {
    const label = document.createElement('label');
    label.className = `field${field.type === 'checkbox' ? ' field-check' : ''}`;
    const caption = document.createElement('span');
    caption.className = 'field-label';
    caption.textContent = field.label;
    label.append(caption);
    let input;
    if (field.type === 'select') {
      input = document.createElement('select');
      for (const option of field.options ?? []) {
        const opt = document.createElement('option');
        opt.value = option.value ?? option;
        opt.textContent = option.label ?? option;
        input.append(opt);
      }
      input.value = field.value ?? '';
    } else if (field.type === 'checkbox') {
      input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !!field.value;
    } else {
      input = document.createElement('input');
      input.type = field.type ?? 'text';
      if (field.placeholder) input.placeholder = field.placeholder;
      if (field.min !== undefined) input.min = field.min;
      if (field.max !== undefined) input.max = field.max;
      if (field.step !== undefined) input.step = field.step;
      input.value = field.value ?? '';
    }
    input.name = field.name;
    input.dataset.type = field.type ?? 'text';
    label.append(input);
    if (field.help) {
      const help = document.createElement('small');
      help.textContent = field.help;
      label.append(help);
    }
    grid.append(label);
  }
  const values = {};
  return openDialog({
    title,
    content: form,
    width,
    actions: [
      { label: 'Cancelar', value: null },
      { label: submitLabel, value: submitValue, primary: true, onClick: () => validate() },
    ],
  }).then((value) => {
    if (value !== submitValue) return null;
    return values;
  });

  function validate() {
    const error = form.querySelector('.form-error');
    error.hidden = true;
    for (const field of fields) {
      const input = form.elements.namedItem(field.name);
      if (!input) continue;
      let next = field.type === 'checkbox' ? input.checked
        : field.type === 'number' ? Number(input.value)
        : input.value;
      if (field.type === 'number' && (!Number.isFinite(next) || (field.required && input.value === ''))) {
        error.hidden = false;
        error.textContent = `${field.label}: valor numérico inválido.`;
        input.focus();
        return false;
      }
      if (field.required && (next === '' || next === null || next === undefined)) {
        error.hidden = false;
        error.textContent = `${field.label} es obligatorio.`;
        input.focus();
        return false;
      }
      values[field.name] = next;
    }
    return true;
  }
}

export function confirmDialog({ title = 'Confirmar', message, confirmLabel = 'Confirmar', danger = false }) {
  return openDialog({
    title,
    content: `<p class="dialog-message">${escapeHTML(message)}</p>`,
    actions: [
      { label: 'Cancelar', value: null },
      { label: confirmLabel, value: 'ok', primary: !danger, danger },
    ],
  }).then((value) => value === 'ok');
}

export function promptDialog({ title, label, value = '', placeholder = '', submitLabel = 'Aceptar' }) {
  return openFormDialog({
    title,
    submitLabel,
    fields: [{ name: 'value', label, value, placeholder, required: true }],
  }).then((values) => values?.value ?? null);
}
