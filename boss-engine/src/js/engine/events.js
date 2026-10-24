/** Bus interno síncrono: comunicación entre sistemas. No usar para eventos de UI. */
export class EventBus {
  #handlers = new Map();
  on(name, fn) {
    let set = this.#handlers.get(name);
    if (!set) this.#handlers.set(name, (set = new Set()));
    set.add(fn);
    return () => this.off(name, fn);
  }
  off(name, fn) { this.#handlers.get(name)?.delete(fn); }
  emit(name, payload) {
    const set = this.#handlers.get(name);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch (err) { console.error(`[events] error en "${name}":`, err); }
    }
  }
  clear() { this.#handlers.clear(); }
}

/** Evento DOM estándar del motor: burbujea y cruza Shadow DOM. */
export function emit(target, name, detail = {}, { bubbles = true } = {}) {
  return target.dispatchEvent(new CustomEvent(name, { detail, bubbles, composed: bubbles }));
}
