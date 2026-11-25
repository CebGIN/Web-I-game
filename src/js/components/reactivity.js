// Sistema reactivo minimalista basado en signals (estilo Solid/Preact).
//
// - signal(valor)  -> callable: s() lee (registra dependencia), s(v) escribe.
//                     Además s.peek() (leer sin suscribir) y s.subscribe(fn).
// - computed(fn)   -> callable de solo lectura, derivado y cacheado.
// - effect(fn)     -> se re-ejecuta al cambiar lo que leyó; devuelve dispose().
//                     Si fn devuelve una función, se usa como cleanup.
// - batch(fn)      -> agrupa escrituras y notifica una sola vez.
// - untrack(fn)    -> ejecuta sin registrar dependencias.
//
// Los efectos corren de forma síncrona y cooperativa: si un efecto escribe un
// signal durante un flush, el trabajo extra se encola en el mismo ciclo.

let activeEffect = null;
let batchDepth = 0;
let flushing = false;
const queue = new Set();

function createRecord(fn) {
  return { fn, deps: new Set(), children: new Set(), cleanup: null, disposed: false };
}

function disposeEffect(effect) {
  if (!effect || effect.disposed) return;
  effect.disposed = true;
  for (const child of effect.children) disposeEffect(child);
  effect.children.clear();
  if (effect.cleanup) {
    const cleanup = effect.cleanup;
    effect.cleanup = null;
    try { cleanup(); } catch (err) { console.error('[reactivity] cleanup:', err); }
  }
  for (const dep of effect.deps) dep.delete(effect);
  effect.deps.clear();
}

function runEffect(effect) {
  if (effect.disposed) return;

  // Un efecto re-ejecutado descarta los efectos hijos de su corrida anterior.
  for (const child of effect.children) disposeEffect(child);
  effect.children.clear();

  if (effect.cleanup) {
    const cleanup = effect.cleanup;
    effect.cleanup = null;
    try { cleanup(); } catch (err) { console.error('[reactivity] cleanup:', err); }
  }
  for (const dep of effect.deps) dep.delete(effect);
  effect.deps.clear();

  const prev = activeEffect;
  activeEffect = effect;
  try {
    const result = effect.fn();
    if (typeof result === 'function') effect.cleanup = result;
  } finally {
    activeEffect = prev;
  }
}

function track(deps) {
  if (!activeEffect) return;
  deps.add(activeEffect);
  activeEffect.deps.add(deps);
}

function flush() {
  if (flushing || batchDepth > 0) return;
  flushing = true;
  try {
    let guard = 0;
    while (queue.size) {
      if (++guard > 100000) { queue.clear(); throw new Error('[reactivity] posible bucle infinito'); }
      const pending = [...queue];
      queue.clear();
      for (const effect of pending) runEffect(effect);
    }
  } finally {
    flushing = false;
  }
}

function notify(deps) {
  for (const effect of deps) if (!effect.disposed) queue.add(effect);
  flush();
}

export function signal(initial) {
  let value = initial;
  const deps = new Set();

  const read = () => { track(deps); return value; };
  const peek = () => value;
  const set = (next) => {
    if (Object.is(next, value)) return;
    value = next;
    notify(deps);
  };
  const subscribe = (fn) => {
    const record = createRecord(() => { fn(read()); });
    runEffect(record);
    return () => disposeEffect(record);
  };

  const s = (...args) => {
    if (!args.length) return read();
    set(args[0]);
    return value;
  };
  s.peek = peek;
  s.get = read;
  s.set = set;
  s.subscribe = subscribe;
  return s;
}

export function computed(fn) {
  const out = signal(undefined);
  const stop = effect(() => { out.set(fn()); }, { detached: true });
  const read = () => out();
  read.peek = out.peek;
  read.get = out.get;
  read.subscribe = out.subscribe;
  read.dispose = stop;
  return read;
}

export function effect(fn, { detached = false } = {}) {
  const record = createRecord(fn);
  if (!detached && activeEffect) activeEffect.children.add(record);
  runEffect(record);
  return () => disposeEffect(record);
}

export function batch(fn) {
  batchDepth++;
  try { return fn(); }
  finally { batchDepth--; if (batchDepth === 0) flush(); }
}

export function untrack(fn) {
  const prev = activeEffect;
  activeEffect = null;
  try { return fn(); }
  finally { activeEffect = prev; }
}
