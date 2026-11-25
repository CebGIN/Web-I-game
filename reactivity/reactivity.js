/**
 * reactivity.js
 * Reactividad en JS vanilla enfocada a evaluación de ecuaciones.
 * Sin dependencias.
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

export const isRef = (v) => !!(v && v.__isRef);

// computed()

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

/** Compila una expresión string a una función usando las variables dadas. */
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
 * @example evaluate('x * 2 + y', { x: 1, y: 2 }) // 4
 */
export function evaluate(expression, vars = {}) {
  return compileExpression(expression, Object.keys(vars))(...Object.values(vars));
}

// Sistema de ecuaciones reactivas

/**
 * Crea un sistema de ecuaciones reactivas.
 *
 * @param {Object} initialVars - Variables iniciales, ej: { x: 1, y: 2 }
 * @returns API del sistema.
 */
export function createEquationSystem(initialVars = {}) {
  const varNames = Object.keys(initialVars);
  const vars     = reactive({ ...initialVars });
  const equations = new Map();  // name -> computed

  /**
   * Crea una ecuación reactiva.
   * @param {string|Function} expr  - Expresión string o función.
   * @param {{name?: string}} opts
   * @returns Objeto con `.value` (computed ref).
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

    // Escribe una variable (dispara recálculos).
    set: (name, value) => { vars[name] = value; },

    // Escribe varias variables sin disparar múltiples recálculos.
    setMany: (obj) => batch(() => { for (const k in obj) vars[k] = obj[k]; }),

    // Snapshot plano de las variables.
    getAll: () => Object.fromEntries(varNames.map((n) => [n, vars[n]])),

    // Suscribe a los cambios de una ecuación.
    watch: (eq, cb) => watch(eq, cb),

    // Suscribe a los cambios de una variable.
    watchVar: (name, cb) => watch(() => vars[name], cb),

    // Devuelve una ecuación registrada por nombre.
    getEquation: (name) => equations.get(name),

    // Ejecuta fn agrupando cambios (menos recálculos).
    batch,
  };
}