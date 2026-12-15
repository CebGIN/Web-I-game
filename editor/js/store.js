// Store observable mínimo, sin framework.

export function createStore(initial = {}) {
  let state = initial;
  const listeners = new Set();
  return {
    get() { return state; },
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
      if (next === state) return state;
      state = next;
      for (const fn of [...listeners]) {
        try { fn(state); } catch (error) { console.error('[editor] store listener:', error); }
      }
      return state;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
