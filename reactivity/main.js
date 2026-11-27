/**
 * main.js
 * Demo de reactivity.js con tres escenarios sobre el mismo núcleo:
 * rectángulo (ecuaciones string), círculo (ecuaciones con función) y
 * estado reactivo puro. El log muestra el orden de las notificaciones.
 */
import { createEquationSystem, reactive, computed, effect, watch } from './reactivity.js';

const logPanel = document.querySelector('#event-log');
const logEntries = [];
const equationCards = new Map();
let batchInProgress = false;

// Valores iniciales sincronizados con los inputs de index.html.
const rectangle = createEquationSystem({ x: 2, y: 3 });
const area = rectangle.equation('x * y', { name: 'area' });
const perimeter = rectangle.equation('2 * (x + y)', { name: 'perim' });

// Mismo núcleo, ecuaciones definidas como funciones.
const circle = createEquationSystem({ r: 1 });
const circleArea = circle.equation(() => Math.PI * circle.vars.r ** 2, { name: 'circleArea' });
const circumference = circle.equation(() => 2 * Math.PI * circle.vars.r, { name: 'circumference' });

// reactive + computed + effect, sin capa de ecuaciones.
const state = reactive({ a: 1, b: 2 });
const result = computed(() => ({
  suma: state.a + state.b,
  prod: state.a * state.b,
}));

function formatCompact(value) {
  if (!Number.isFinite(value)) return '—';
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function formatFixed(value) {
  return Number.isFinite(value) ? value.toFixed(2) : '—';
}

// Agrega una línea al log y recorta el historial.
function addLog(message, type) {
  const now = new Date();
  const twoDigits = (value) => String(value).padStart(2, '0');
  const timestamp = `${twoDigits(now.getHours())}:${twoDigits(now.getMinutes())}:${twoDigits(now.getSeconds())}.${String(now.getMilliseconds()).padStart(3, '0')}`;
  const line = document.createElement('p');
  line.className = `log-line log-line--${type}`;
  line.textContent = `${timestamp} ${message}`;
  logEntries.push(line);
  logPanel.append(line);

  // Conserva solo las 200 entradas más recientes.
  if (logEntries.length > 200) {
    logEntries.shift().remove();
  }
  logPanel.scrollTop = logPanel.scrollHeight;
}

// Crea la tarjeta de una ecuación y guarda su <output> para renderEquation.
function createEquationCard(container, title, expression, format) {
  const card = document.createElement('article');
  card.className = 'equation-card';

  const heading = document.createElement('h3');
  heading.textContent = title;

  const formula = document.createElement('code');
  formula.textContent = expression;

  const value = document.createElement('output');
  value.className = 'equation-value';
  value.setAttribute('aria-live', 'polite');
  value.textContent = '—';

  card.append(heading, formula, value);
  container.append(card);
  equationCards.set(title, { value, format });
}

function renderEquation(name, equation) {
  const card = equationCards.get(name);
  if (card) card.value.textContent = card.format(equation.value);
}

// Solo para el sistema rectángulo: usa su watch y sus tarjetas.
function watchEquation(cardName, equation, logName) {
  rectangle.watch(equation, (next, previous) => {
    renderEquation(cardName, equation);
    const type = batchInProgress ? 'batch' : 'watch';
    const suffix = batchInProgress ? ' [batch]' : '';
    addLog(`${logName}: ${formatCompact(previous)} → ${formatCompact(next)}${suffix}`, type);
  });
}

// Conecta input numérico y slider a una variable; mantiene ambos sincronizados.
function connectVariableControls(config) {
  const numberInput = document.querySelector(`#${config.id}-number`);
  const rangeInput = document.querySelector(`#${config.id}-range`);
  const updateSystem = (value) => config.system.set(config.name, value);

  const syncInputs = (value) => {
    if (Number.isFinite(value)) {
      numberInput.value = String(value);
      if (value >= Number(rangeInput.min) && value <= Number(rangeInput.max)) {
        rangeInput.value = String(value);
      }
    } else {
      numberInput.value = '';
    }
  };

  numberInput.addEventListener('input', () => {
    let value = numberInput.value.trim() === '' ? Number.NaN : numberInput.valueAsNumber;
    if (Number.isFinite(value)) {
      value = Math.min(Number(rangeInput.max), Math.max(Number(rangeInput.min), value));
      rangeInput.value = String(value);
    }
    updateSystem(value);
  });

  rangeInput.addEventListener('input', () => {
    updateSystem(rangeInput.valueAsNumber);
  });

  config.system.watchVar(config.name, (next, previous) => {
    syncInputs(next);
    addLog(`[watchVar] ${config.name}: ${formatCompact(previous)} → ${formatCompact(next)}`, 'set');
  });
  syncInputs(config.system.get(config.name));
}

// Conecta un input al estado reactivo y registra sus cambios.
function connectStateInput(name) {
  const input = document.querySelector(`#state-${name}`);
  input.addEventListener('input', () => {
    state[name] = input.value.trim() === '' ? Number.NaN : input.valueAsNumber;
  });
  watch(
    () => state[name],
    (next, previous) => addLog(`[watch] ${name}: ${formatCompact(previous)} → ${formatCompact(next)}`, 'set'),
  );
}

// Pinta todas las tarjetas con los valores actuales.
function renderResults() {
  renderEquation('Área', area);
  renderEquation('Perímetro', perimeter);
  renderEquation('Área del círculo', circleArea);
  renderEquation('Circunferencia', circumference);
}

const rectangleCards = document.querySelector('#rectangle-equations');
createEquationCard(rectangleCards, 'Área', 'x × y', formatCompact);
createEquationCard(rectangleCards, 'Perímetro', '2 × (x + y)', formatCompact);

const circleCards = document.querySelector('#circle-equations');
createEquationCard(circleCards, 'Área del círculo', 'π × r²', formatFixed);
createEquationCard(circleCards, 'Circunferencia', '2 × π × r', formatFixed);

renderResults();

watchEquation('Área', area, 'area');
watchEquation('Perímetro', perimeter, 'perim');
circle.watch(circleArea, (next, previous) => {
  renderEquation('Área del círculo', circleArea);
  addLog(`Área del círculo: ${formatFixed(previous)} → ${formatFixed(next)}`, 'watch');
});
circle.watch(circumference, (next, previous) => {
  renderEquation('Circunferencia', circumference);
  addLog(`Circunferencia: ${formatFixed(previous)} → ${formatFixed(next)}`, 'watch');
});

[
  { system: rectangle, name: 'x', id: 'rect-x' },
  { system: rectangle, name: 'y', id: 'rect-y' },
  { system: circle, name: 'r', id: 'circle-r' },
].forEach(connectVariableControls);

connectStateInput('a');
connectStateInput('b');

// Pinta suma y producto desde el computed.
effect(() => {
  const current = result.value;
  document.querySelector('#state-sum').textContent = formatCompact(current.suma);
  document.querySelector('#state-product').textContent = formatCompact(current.prod);
});

document.querySelector('#batch-button').addEventListener('click', () => {
  addLog('setMany({ x: 10, y: 10 }) [batch]', 'batch');
  // setMany agrupa x e y; los watchers corren al hacer flush, dentro de la llamada.
  batchInProgress = true;
  try {
    rectangle.setMany({ x: 10, y: 10 });
  } finally {
    batchInProgress = false;
  }
});

function clearLog() {
  logEntries.length = 0;
  logPanel.replaceChildren();
}

document.querySelector('#clear-log-button').addEventListener('click', clearLog);

// Restablece sistemas y estado; los inputs no reactivos se sincronizan a mano.
document.querySelector('#reset-button').addEventListener('click', () => {
  rectangle.setMany({ x: 2, y: 3 });
  circle.set('r', 1);
  state.a = 1;
  state.b = 2;
  document.querySelector('#state-a').value = '1';
  document.querySelector('#state-b').value = '2';
  clearLog();
});
