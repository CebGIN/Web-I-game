// Consola inferior: problemas del documento y salida del editor.

import { escapeHTML } from './dom.js';
import { icon } from './icons.js';
import { kindForPath } from '../project/format.js';

export function createConsolePanel(container, { actions }) {
  const root = document.createElement('div');
  root.className = 'console-panel';
  root.innerHTML = `
    <div class="console-head">
      <button type="button" class="console-tab active" data-tab="problems">Problemas <span class="badge mono" data-problem-count>0</span></button>
      <button type="button" class="console-tab" data-tab="output">Salida</button>
      <div class="spacer"></div>
      <button type="button" class="icon-button small" data-clear title="Limpiar salida">${icon('trash')}</button>
    </div>
    <div class="console-list" data-list></div>`;
  container.append(root);
  const list = root.querySelector('[data-list]');
  const tabs = [...root.querySelectorAll('[data-tab]')];
  const problemCount = root.querySelector('[data-problem-count]');
  let tab = 'problems';
  let state = null;
  let messages = [];

  tabs.forEach((button) => button.addEventListener('click', () => {
    tab = button.dataset.tab;
    tabs.forEach((b) => b.classList.toggle('active', b === button));
    render();
  }));
  root.querySelector('[data-clear]').addEventListener('click', () => {
    if (tab === 'output') actions.clearMessages();
    else actions.clearProblems?.();
  });

  function row({ tone = 'info', path = '', message = '', time = '' }) {
    const glyph = tone === 'error' ? 'error' : tone === 'warn' ? 'warning' : tone === 'success' ? 'check' : 'info';
    const el = document.createElement('div');
    el.className = `console-row ${tone}`;
    el.innerHTML = `${icon(glyph)}<span class="console-path">${escapeHTML(path || time || '')}</span><span class="console-message">${escapeHTML(message)}</span>`;
    if (path) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => actions.openFile(path, kindForPath(path)));
    }
    return el;
  }

  function render() {
    list.replaceChildren();
    if (tab === 'problems') {
      const problems = [
        ...(state?.problems ?? []).map((p) => ({ tone: 'error', path: p.path, message: p.message })),
        ...(state?.warnings ?? []).map((p) => ({ tone: 'warn', path: p.path, message: p.message })),
      ];
      problemCount.textContent = String(problems.length);
      if (!problems.length) {
        list.innerHTML = `<div class="console-row info">${icon('check')}<span class="console-message">Sin problemas en el documento activo.</span></div>`;
        return;
      }
      for (const problem of problems) list.append(row(problem));
      return;
    }
    if (!messages.length) {
      list.innerHTML = `<div class="console-row info">${icon('info')}<span class="console-message">La salida del editor aparecerá acá.</span></div>`;
      return;
    }
    for (const message of messages) list.append(row(message));
  }

  return {
    element: root,
    update({ state: nextState, messages: nextMessages }) {
      state = nextState;
      messages = nextMessages ?? [];
      render();
    },
  };
}
