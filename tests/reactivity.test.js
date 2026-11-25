import { test, assertEq } from './test-runner.js';
import { signal, computed, effect, batch, untrack } from '../src/js/components/reactivity.js';

test('signal: lee y escribe', () => {
  const s = signal(1);
  assertEq(s(), 1);
  s(2);
  assertEq(s(), 2);
  assertEq(s.peek(), 2);
});

test('signal: no notifica si el valor no cambia', () => {
  const s = signal(1);
  let runs = 0;
  const stop = effect(() => { s(); runs++; });
  assertEq(runs, 1);
  s(1);
  assertEq(runs, 1);
  s(2);
  assertEq(runs, 2);
  stop();
});

test('effect: reacciona y se dispone', () => {
  const s = signal(0);
  const seen = [];
  const stop = effect(() => seen.push(s()));
  s(1); s(2);
  assertEq(seen.join(','), '0,1,2');
  stop();
  s(3);
  assertEq(seen.join(','), '0,1,2');
});

test('effect: corre cleanup antes de re-ejecutar y al disponer', () => {
  const s = signal(0);
  const log = [];
  const stop = effect(() => {
    const v = s();
    log.push(`run${v}`);
    return () => log.push(`cleanup${v}`);
  });
  s(1);
  stop();
  assertEq(log.join(','), 'run0,cleanup0,run1,cleanup1');
});

test('computed: deriva y se actualiza', () => {
  const n = signal(2);
  const double = computed(() => n() * 2);
  assertEq(double(), 4);
  n(5);
  assertEq(double(), 10);
});

test('computed: propaga por cadena', () => {
  const n = signal(1);
  const a = computed(() => n() + 1);
  const b = computed(() => a() * 10);
  assertEq(b(), 20);
  n(2);
  assertEq(b(), 30);
});

test('batch: agrupa varias escrituras en una notificación', () => {
  const a = signal(0), b = signal(0);
  let runs = 0;
  const stop = effect(() => { a(); b(); runs++; });
  runs = 0;
  batch(() => { a(1); b(2); });
  assertEq(runs, 1);
  assertEq(a(), 1);
  assertEq(b(), 2);
  stop();
});

test('untrack: no registra dependencia', () => {
  const a = signal(0), b = signal(0);
  let runs = 0;
  const stop = effect(() => { a(); untrack(() => b()); runs++; });
  runs = 0;
  b(1);
  assertEq(runs, 0);
  a(1);
  assertEq(runs, 1);
  stop();
});

test('effect anidado: el hijo se recrea con el padre', () => {
  const a = signal(0), b = signal(0);
  const log = [];
  const stop = effect(() => {
    log.push(`outer${a()}`);
    effect(() => log.push(`inner${b()}`));
  });
  assertEq(log.join(','), 'outer0,inner0');
  a(1);
  assertEq(log.join(','), 'outer0,inner0,outer1,inner0');
  b(1);
  assertEq(log.slice(-1)[0], 'inner1');
  stop();
});

test('subscribe: observador manual con disposición', () => {
  const s = signal('a');
  const seen = [];
  const unsubscribe = s.subscribe((v) => seen.push(v));
  s('b');
  unsubscribe();
  s('c');
  assertEq(seen.join(','), 'a,b');
});
