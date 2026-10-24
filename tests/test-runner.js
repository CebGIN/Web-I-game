// Runner mínimo sin frameworks: test(name, fn) y assert(condition, message).
const tests = [];
export const test = (name, fn) => tests.push({ name, fn });
export function assert(cond, message = 'aserción falsa') { if (!cond) throw new Error(message); }
export function assertEq(actual, expected, message = '') {
  if (actual !== expected) throw new Error(`${message} esperado ${JSON.stringify(expected)}, recibido ${JSON.stringify(actual)}`.trim());
}
export async function assertRejects(promise, check, message = 'se esperaba un rechazo') {
  let err = null;
  try { await promise; } catch (e) { err = e; }
  if (!err) throw new Error(message);
  if (check) check(err);
  return err;
}

export async function run({ log = console.log } = {}) {
  let passed = 0, failed = 0;
  const results = [];
  for (const { name, fn } of tests) {
    try { await fn(); passed++; results.push({ name, ok: true }); log(`  ✓ ${name}`); }
    catch (err) { failed++; results.push({ name, ok: false, error: err }); log(`  ✗ ${name}\n      ${err.stack?.split('\n').slice(0, 3).join('\n      ') ?? err}`); }
  }
  log(`\n${passed} pasaron, ${failed} fallaron`);
  return { passed, failed, results };
}
