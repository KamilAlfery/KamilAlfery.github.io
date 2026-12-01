// Run with: node divergences/test.js
const assert = require('node:assert/strict');
const D = require('./engine.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; }
}
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' expected ' + b + ' got ' + a);

let seed = 987654321;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const randomDist = (n, zeros) => D.normalize(Array.from({ length: n }, () => (zeros && rnd() < 0.2 ? 0 : 0.05 + rnd())));

console.log('divergences between distributions');
test('hand-computed values', () => {
  const p = [0.5, 0.5], q = [0.25, 0.75];
  near(D.kl(p, q), 0.5 * Math.log(2) + 0.5 * Math.log(2 / 3), 1e-15);
  near(D.tv(p, q), 0.25, 1e-15);
  near(D.chi2(p, q), 0.0625 / 0.25 + 0.0625 / 0.75, 1e-15);
  near(D.hellinger2(p, q), 0.5 * (Math.pow(Math.sqrt(0.5) - 0.5, 2) + Math.pow(Math.sqrt(0.5) - Math.sqrt(0.75), 2)), 1e-15);
});

test('closed forms agree with the generic sum q f(p/q)', () => {
  for (let k = 0; k < 100; k++) {
    const n = 2 + Math.floor(rnd() * 5);
    const p = randomDist(n), q = randomDist(n);
    for (const key of Object.keys(D.GENERATORS)) {
      near(D.divergence(key, p, q), D.fDivergence(p, q, D.GENERATORS[key]), 1e-12, key);
    }
  }
});

test('zero exactly when the distributions are equal, and never negative', () => {
  for (let k = 0; k < 100; k++) {
    const p = randomDist(4), q = randomDist(4);
    for (const key of Object.keys(D.GENERATORS)) {
      assert.ok(D.divergence(key, p, q) >= -1e-14, key + ' non-negative');
      near(D.divergence(key, p, p), 0, 1e-14, key + ' of p with itself');
    }
  }
});

test('zero probabilities: KL is infinite where q misses mass of p, total variation stays finite', () => {
  assert.equal(D.kl([0.5, 0.5], [1, 0]), Infinity);
  near(D.kl([1, 0], [0.5, 0.5]), Math.log(2), 1e-15);
  assert.equal(D.chi2([0.5, 0.5], [1, 0]), Infinity);
  near(D.tv([0.5, 0.5], [1, 0]), 0.5, 1e-15);
  near(D.hellinger2([0.5, 0.5], [1, 0]), 0.5 * (Math.pow(1 - Math.sqrt(0.5), 2) + 0.5), 1e-15);
  assert.equal(D.fDivergence([0.5, 0.5], [1, 0], D.GENERATORS.kl), Infinity);
  near(D.fDivergence([0.5, 0.5], [1, 0], D.GENERATORS.tv), 0.5, 1e-15);
});

test('known inequalities: Pinsker, H^2 <= TV, JS <= ln 2, TV <= 1', () => {
  for (let k = 0; k < 200; k++) {
    const p = randomDist(5, true), q = randomDist(5, true);
    const t = D.tv(p, q), h = D.hellinger2(p, q), j = D.js(p, q), kk = D.kl(p, q);
    assert.ok(t <= Math.sqrt(kk / 2) + 1e-12, 'Pinsker');
    assert.ok(h <= t + 1e-12, 'H2 <= TV');
    assert.ok(j <= Math.LN2 + 1e-12, 'JS <= ln 2');
    assert.ok(t <= 1 + 1e-12);
    near(D.js(p, q), D.js(q, p), 1e-14, 'JS symmetric');
    near(D.tv(p, q), D.tv(q, p), 1e-14, 'TV symmetric');
  }
});

test('data processing: merging outcomes never increases a divergence', () => {
  for (let k = 0; k < 100; k++) {
    const p = randomDist(5), q = randomDist(5);
    const mp = [p[0] + p[1], p[2], p[3], p[4]], mq = [q[0] + q[1], q[2], q[3], q[4]];
    for (const key of Object.keys(D.GENERATORS)) {
      assert.ok(D.divergence(key, mp, mq) <= D.divergence(key, p, q) + 1e-12, key);
    }
  }
});

test('alpha-divergence reduces to KL at alpha = 1 and 0, and to 4 H^2 at alpha = 1/2', () => {
  const p = randomDist(4), q = randomDist(4);
  near(D.alphaDiv(p, q, 1), D.kl(p, q), 1e-12);
  near(D.alphaDiv(p, q, 0), D.kl(q, p), 1e-12);
  near(D.alphaDiv(p, q, 0.5), 4 * D.hellinger2(p, q), 1e-12);
  near(D.alphaDiv(p, q, 1 + 1e-7), D.kl(p, q), 1e-5, 'continuous at 1');
  near(D.alphaDiv(p, q, 2), 0.5 * D.chi2(p, q), 1e-12, 'alpha 2 is half chi-square');
});

console.log('minimal-divergence martingale measure');
const MODELS = [
  { p: [0.3, 0.4, 0.3], R: [0.85, 1.03, 1.2], r: 0.02 },
  { p: [0.2, 0.5, 0.3], R: [0.7, 1.0, 1.5], r: 0.04 },
  { p: [0.1, 0.2, 0.4, 0.3], R: [0.6, 0.9, 1.1, 1.4], r: 0.01 }
];
const KEYS = ['kl', 'rkl', 'hell', 'chi2'];

test('the measure is a probability vector and makes the discounted stock a martingale', () => {
  for (const m of MODELS) for (const key of KEYS) {
    const res = D.minimalMeasure(m, key);
    assert.ok(res.ok, key + ' ' + (res.message || ''));
    near(res.q.reduce((a, b) => a + b, 0), 1, 1e-10, 'sums to one');
    near(res.q.reduce((a, b, i) => a + b * m.R[i], 0), 1 + m.r, 1e-10, 'martingale');
    res.q.forEach(x => assert.ok(x > 0, 'strictly positive'));
  }
});

test('two states: the measure is unique and equals the textbook risk-neutral probability', () => {
  const m = { p: [0.37, 0.63], R: [0.9, 1.25], r: 0.03 };
  const expected = (1.03 - 0.9) / (1.25 - 0.9);
  for (const key of KEYS) {
    const res = D.minimalMeasure(m, key);
    near(res.q[1], expected, 1e-10, key);
  }
});

test('first-order condition: f\'(q/p) is affine in the stock return', () => {
  const fprime = {
    kl: t => Math.log(t) + 1, rkl: t => -1 / t,
    hell: t => 1 - 1 / Math.sqrt(t), chi2: t => 2 * (t - 1)
  };
  for (const m of MODELS) for (const key of KEYS) {
    const res = D.minimalMeasure(m, key);
    const y = res.q.map((q, i) => fprime[key](q / m.p[i]));
    // all points (R_i, y_i) must lie on one line y = a + b R
    for (let i = 0; i < y.length; i++) near(y[i], res.a + res.b * m.R[i], 1e-8, key + ' state ' + i);
  }
});

test('optimality: no other martingale measure has a smaller divergence', () => {
  // Perturb along the direction that keeps both constraints (null space of the 2 x n constraint matrix).
  const m = MODELS[2];
  const n = m.p.length;
  const dirs = [];
  for (let k = 0; k < 400; k++) {
    const v = Array.from({ length: n }, () => rnd() - 0.5);
    // remove components along the constant vector and along R (Gram-Schmidt)
    const ones = new Array(n).fill(1);
    const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
    const proj = (v, u) => { const c = dot(v, u) / dot(u, u); return v.map((x, i) => x - c * u[i]); };
    let w = proj(v, ones);
    const R1 = proj(m.R, ones);
    w = proj(w, R1);
    dirs.push(w);
  }
  for (const key of KEYS) {
    const res = D.minimalMeasure(m, key);
    const f = D.GENERATORS[key].f;
    const value = q => q.reduce((s, qi, i) => s + m.p[i] * f(qi / m.p[i]), 0);
    const best = value(res.q);
    near(best, res.divergence, 1e-12, 'reported divergence');
    for (const w of dirs) for (const eps of [-0.05, -0.01, 0.01, 0.05]) {
      const q2 = res.q.map((qi, i) => qi + eps * w[i]);
      if (q2.some(x => x <= 0)) continue;
      assert.ok(value(q2) >= best - 1e-12, key + ' is a minimum');
    }
  }
});

test('arbitrage is detected: risk-free return outside the range of stock returns', () => {
  const res = D.minimalMeasure({ p: [0.5, 0.5], R: [1.05, 1.3], r: 0.03 }, 'kl');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'arbitrage');
});

test('chi-square reports when the minimiser would need a negative probability', () => {
  // The chi-square solution is linear: t_i = 1 + lambda (R_i - mu). With mean mu = 1.06, variance 0.2284 and
  // a risk-free return of 1.5, lambda = 1.926 and the low state gets t = 1 + 1.926 (0.2 - 1.06) < 0.
  const m = { p: [0.05, 0.9, 0.05], R: [0.2, 1.0, 3.0], r: 0.5 };
  const res = D.minimalMeasure(m, 'chi2');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'no-positive-solution');
  assert.ok(D.minimalMeasure(m, 'kl').ok, 'KL still has a strictly positive solution');
});

test('pricing a claim under the measure: the stock itself is priced at S0, a bond at 1', () => {
  const m = MODELS[0];
  const res = D.minimalMeasure(m, 'kl');
  near(D.priceUnder(res.q, m.R, m.r, R => R), 1, 1e-10);
  near(D.priceUnder(res.q, m.R, m.r, () => 1 + m.r), 1, 1e-10);
});


console.log('several assets and states');
test('multi-asset solver reproduces the single-asset solver', () => {
  const model = { p: [0.15, 0.3, 0.55], R: [0.7, 1.1, 1.5], r: 0.02 };
  for (const key of ['kl', 'rkl', 'hell', 'chi2']) {
    const a = D.minimalMeasure(model, key), b = D.minimalMeasureMulti({ p: model.p, R: [model.R], r: model.r }, key);
    assert.ok(a.ok && b.ok, key);
    a.q.forEach((x, i) => near(b.q[i], x, 1e-10, key));
    near(b.divergence, a.divergence, 1e-10, key);
  }
});
test('more states and two assets: constraints hold and the measure is positive', () => {
  const model = { p: D.normalize([10, 15, 25, 20, 20, 10]), R: [[0.7, 0.9, 1.05, 1.1, 1.3, 1.6], [0.8, 1.2, 0.95, 1.1, 1.0, 1.4]], r: 0.01 };
  for (const key of ['kl', 'rkl', 'hell']) {
    const res = D.minimalMeasureMulti(model, key);
    assert.ok(res.ok, key);
    near(res.q.reduce((s, x) => s + x, 0), 1, 1e-10); assert.ok(res.q.every((x) => x > 0));
    model.R.forEach((row) => near(res.q.reduce((s, x, i) => s + x * row[i], 0), 1.01, 1e-9, key));
  }
});
test('the minimiser beats random feasible measures (two assets, five states)', () => {
  const model = { p: D.normalize([20, 20, 20, 20, 20]), R: [[0.6, 0.9, 1.0, 1.2, 1.5], [1.3, 0.8, 1.1, 0.9, 1.2]], r: 0.0 };
  const res = D.minimalMeasureMulti(model, 'kl'); assert.ok(res.ok);
  // Null space directions of the 3 constraints (sum, asset 1, asset 2) in R^5, found by exhaustive random combination.
  const rows = [[1, 1, 1, 1, 1], model.R[0], model.R[1]];
  let better = 0;
  for (let n = 0; n < 4000; n++) {
    const d = Array.from({ length: 5 }, () => rnd() - 0.5);
    // project out the row space by Gram-Schmidt
    const basis = [];
    rows.forEach((r) => { let v = r.slice(); basis.forEach((b) => { const c = v.reduce((s, x, i) => s + x * b[i], 0); v = v.map((x, i) => x - c * b[i]); }); const nr = Math.hypot.apply(null, v); basis.push(v.map((x) => x / nr)); });
    let v = d.slice(); basis.forEach((b) => { const c = v.reduce((s, x, i) => s + x * b[i], 0); v = v.map((x, i) => x - c * b[i]); });
    const q2 = res.q.map((x, i) => x + 0.02 * v[i]);
    if (q2.every((x) => x > 0) && D.divergence('kl', q2, model.p) < res.divergence - 1e-12) better++;
  }
  assert.equal(better, 0);
});
test('complete market: as many states as assets plus one gives the same measure for every divergence', () => {
  const model = { p: D.normalize([30, 30, 40]), R: [[0.7, 1.0, 1.5], [1.4, 0.9, 1.1]], r: 0.01 };
  const qs = ['kl', 'rkl', 'hell', 'chi2'].map((k) => D.minimalMeasureMulti(model, k));
  qs.forEach((r) => assert.ok(r.ok));
  qs.forEach((r) => r.q.forEach((x, i) => near(x, qs[0].q[i], 1e-8)));
});
test('arbitrage and too few states are reported', () => {
  assert.equal(D.minimalMeasureMulti({ p: [0.5, 0.5], R: [[1.1, 1.3]], r: 0.0 }, 'kl').ok, false);
  assert.equal(D.minimalMeasureMulti({ p: [0.5, 0.5], R: [[0.8, 1.3], [0.9, 1.2]], r: 0.0 }, 'kl').reason, 'too-few-states');
});

console.log('\n' + passed + ' tests passed' + (process.exitCode ? ', some FAILED' : ''));
