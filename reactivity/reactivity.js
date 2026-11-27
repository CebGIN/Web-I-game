/**
 * reactivity.js
 * Reactividad en JS vanilla (Proxy + effects) y una capa para ecuaciones.
 * Sin dependencias. Las expresiones string se compilan con `new Function`:
 * usalas solo con código de confianza.
 *
 * Uso rápido:
 *
 *   import { createEquationSystem } from './reactivity.js';
 *
 *   const sys = createEquationSystem({ x: 2, y: 3 });
 *   const area  = sys.equation('x * y',        { name: 'area'  });
 *   const perim = sys.equation('2 * (x + y)',  { name: 'perim' });
 *
 *   console.log(area.value, perim.value);   // 6 10
 *   sys.set('x', 5);
 *   console.log(area.value, perim.value);   // 15 16
 *
 *   sys.watch(area, (nuevo, viejo) => console.log(viejo, '->', nuevo));
 */

// Núcleo de tracking

// Efecto en ejecución: lo que lea queda registrado como dependencia.
let activeEffect = null;
const effectStack   = [];
const targetMap     = new WeakMap();   // target -> Map<key, Set<effect>>
const reactiveMap   = new WeakMap();   // target -> Proxy

let batchDepth = 0;
const pendingEffects = new Set();

function cleanup(runner) {
  for (const dep of runner.deps) dep.delete(runner);
  runner.deps.length = 0;
}

function track(target, key) {
  if (!activeEffect) return;
  let depsMap = targetMap.get(target);
  if (!depsMap) targetMap.set(target, (depsMap = new Map()));
  let dep = depsMap.get(key);
  if (!dep) depsMap.set(key, (dep = new Set()));
  if (!dep.has(activeEffect)) {
    dep.add(activeEffect);
    activeEffect.deps.push(dep);
  }
}

function queueEffect(runner) {
  if (batchDepth > 0) pendingEffects.add(runner);
  else if (runner.scheduler) runner.scheduler();
  else runner.run();
}

function trigger(target, key) {
  const depsMap = targetMap.get(target);
  if (!depsMap) return;
  const dep = depsMap.get(key);
  if (!dep) return;
  for (const runner of new Set(dep)) queueEffect(runner);
}

// reactive()

const handlers = {
  get(target, key, receiver) {
    if (key === '__isReactive') return true;
    const result = Reflect.get(target, key, receiver);
    if (typeof key === 'symbol') return result;
    track(target, key);
    return result && typeof result === 'object' ? reactive(result) : result;
  },
  set(target, key, value, receiver) {
    const hadKey = Object.prototype.hasOwnProperty.call(target, key);
    const oldValue = target[key];
    const ok = Reflect.set(target, key, value, receiver);
    if (!hadKey) trigger(target, key);
    else if (oldValue !== value) trigger(target, key);
    return ok;
  },
  deleteProperty(target, key) {
    const hadKey = Object.prototype.hasOwnProperty.call(target, key);
    const ok = Reflect.deleteProperty(target, key);
    if (hadKey && ok) trigger(target, key);
    return ok;
  },
};

/**
 * Envuelve un objeto en un Proxy reactivo.
 * Reutiliza el mismo proxy por target y envuelve objetos anidados al leerlos.
 * Solo notifica cambios de propiedades: iterar (`Object.keys`, `for…in`) no es reactivo.
 * @param {Object} target
 * @returns {Object}
 */
export function reactive(target) {
  if (!target || typeof target !== 'object') return target;
  if (target.__isReactive) return target;
  const cached = reactiveMap.get(target);
  if (cached) return cached;
  const proxy = new Proxy(target, handlers);
  reactiveMap.set(target, proxy);
  return proxy;
}

// effect()

/**
 * Ejecuta `fn` y la vuelve a ejecutar cuando cambia algo que leyó.
 * Antes de cada corrida olvida las dependencias de la anterior.
 * @param {Function} fn
 * @param {{scheduler?: () => void}} [options] - `scheduler` reemplaza la re-ejecución directa.
 * @returns {Function} runner; expone `.run()` y `.stop()`.
 */
export function effect(fn, options = {}) {
  const runner = () => {
    if (!runner.active) return;
    cleanup(runner);
    try {
      effectStack.push(runner);
      activeEffect = runner;
      return fn();
    } finally {
      effectStack.pop();
      activeEffect = effectStack[effectStack.length - 1] || null;
    }
  };
  runner.deps      = [];
  runner.active    = true;
  runner.scheduler = options.scheduler;
  runner.run       = runner;
  runner.stop      = () => { runner.active = false; cleanup(runner); };
  runner();
  return runner;
}

// ref()

/**
 * Contenedor reactivo de un valor: se lee y escribe con `.value`.
 * @param {*} initial
 * @returns {{value: *}}
 */
export function ref(initial) {
  const r = {
    __isRef: true,
    _v: initial,
    get value() { track(r, 'value'); return r._v; },
    set value(v) {
      if (v !== r._v) { r._v = v; trigger(r, 'value'); }
    },
  };
  return r;
}

/** `true` si el valor es un `ref()` o un `computed()`. */
export const isRef = (v) => !!(v && v.__isRef);

// computed()

/**
 * Ref de solo lectura que cachea el resultado de `getter`.
 * Se invalida cuando cambian sus dependencias y recalcula al leer `.value`.
 * @param {Function} getter
 * @returns {{value: *, stop: () => void}}
 */
export function computed(getter) {
  let value;
  let dirty = true;

  const obj = {
    __isRef: true,
    __isComputed: true,
    get value() {
      if (dirty) {
        dirty = false;
        value = runner();
      }
      track(obj, 'value');
      return value;
    },
  };

  const runner = effect(getter, {
    scheduler: () => {
      if (!dirty) {
        dirty = true;
        trigger(obj, 'value');
      }
    },
  });

  obj.stop = () => runner.stop();
  return obj;
}

// watch()

/**
 * Llama a `cb(nuevo, viejo)` cuando cambia el valor observado.
 * No corre en la primera evaluación. Devuelve el runner para poder pararlo.
 * Para observar un objeto reactivo, pasá un getter que lea sus propiedades.
 * `deep` solo omite la comparación de igualdad; no recorre el objeto.
 * @param {Function|{value: *}} source - Getter, ref o computed.
 * @param {(nuevo: *, viejo: *) => void} cb
 * @param {{deep?: boolean}} [options]
 * @returns {Function} runner; expone `.stop()`.
 */
export function watch(source, cb, options = {}) {
  const getter =
    typeof source === 'function'
      ? source
      : isRef(source)
        ? () => source.value
        : () => source;

  let oldValue;
  let first = true;

  return effect(() => {
    const nuevo = getter();
    if (first) { first = false; oldValue = nuevo; return; }
    if (options.deep || nuevo !== oldValue) {
      cb(nuevo, oldValue);
      oldValue = nuevo;
    }
  });
}

// batch()

/**
 * Agrupa escrituras: los efectos se ejecutan una sola vez al salir del batch.
 * @param {Function} fn
 * @returns {*} Lo que devuelva `fn`.
 */
export function batch(fn) {
  batchDepth++;
  try { return fn(); }
  finally {
    batchDepth--;
    if (batchDepth === 0) {
      const list = [...pendingEffects];
      pendingEffects.clear();
      for (const runner of list) {
        if (runner.scheduler) runner.scheduler();
        else runner.run();
      }
    }
  }
}

// Utilidades para ecuaciones

const SAFE_NAME = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/;

/**
 * Compila una expresión a una función con las variables dadas.
 * Valida los nombres; la expresión se ejecuta tal cual.
 * @param {string} expression
 * @param {string[]} varNames
 * @returns {Function}
 */
function compileExpression(expression, varNames) {
  for (const name of varNames) {
    if (!SAFE_NAME.test(name)) {
      throw new SyntaxError(`Nombre de variable inválido: "${name}"`);
    }
  }
  // eslint-disable-next-line no-new-func
  return new Function(...varNames, `"use strict"; return (${expression});`);
}

/**
 * Evalúa una expresión una sola vez (no reactivo).
 * @param {string} expression
 * @param {Object} [vars]
 * @returns {*}
 * @example evaluate('x * 2 + y', { x: 1, y: 2 }) // 4
 */
export function evaluate(expression, vars = {}) {
  return compileExpression(expression, Object.keys(vars))(...Object.values(vars));
}

// Sistema de ecuaciones reactivas

/**
 * Crea un sistema de ecuaciones reactivas.
 * Las claves de `initialVars` definen las variables disponibles para las
 * ecuaciones string. `set()` puede añadir claves, pero quedan fuera de
 * `getAll()` y de las ecuaciones ya compiladas.
 * @param {Object} [initialVars] - Variables iniciales, ej: { x: 1, y: 2 }
 * @returns {Object} API del sistema.
 */
export function createEquationSystem(initialVars = {}) {
  const varNames = Object.keys(initialVars);
  const vars     = reactive({ ...initialVars });
  const equations = new Map();  // name -> computed

  /**
   * Crea una ecuación reactiva a partir de un string o una función.
   * Si pasás `name`, queda registrada para `getEquation()` (un nombre
   * repetido sobrescribe la anterior).
   * @param {string|Function} expr
   * @param {{name?: string}} [opts]
   * @returns {Object} computed con `.value`, `.expression`, `.name` y `.stop()`.
   */
  function equation(expr, opts = {}) {
    let getter;

    if (typeof expr === 'function') {
      getter = expr;
    } else if (typeof expr === 'string') {
      const fn = compileExpression(expr, varNames);
      getter = () => fn(...varNames.map((n) => vars[n]));
    } else {
      throw new TypeError('equation() requiere una función o un string');
    }

    const comp = computed(getter);
    comp.expression = typeof expr === 'string' ? expr : null;
    comp.name       = opts.name ?? null;

    if (opts.name) equations.set(opts.name, comp);
    return comp;
  }

  return {
    // Proxy reactivo con las variables.
    vars,

    // Crea una ecuación.
    equation,

    // Lee una variable.
    get: (name) => vars[name],

    // Escribe una variable y notifica a quien dependa de ella.
    set: (name, value) => { vars[name] = value; },

    // Escribe varias variables en un batch (un solo flush).
    setMany: (obj) => batch(() => { for (const k in obj) vars[k] = obj[k]; }),

    // Snapshot plano de las variables iniciales.
    getAll: () => Object.fromEntries(varNames.map((n) => [n, vars[n]])),

    // Suscribe a los cambios de una ecuación.
    watch: (eq, cb) => watch(eq, cb),

    // Suscribe a los cambios de una variable.
    watchVar: (name, cb) => watch(() => vars[name], cb),

    // Devuelve una ecuación registrada por nombre.
    getEquation: (name) => equations.get(name),

    // Agrupa cambios (un solo flush).
    batch,
  };
}