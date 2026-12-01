'use strict';
const assert = require('assert');
const M = require('./engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); };

const base = { start: 100, mu: 0.07, sigma: 0.2, years: 10, stepsPerYear: 12, paths: 40000, seed: 5 };
t('mean and median match the lognormal formulas (no contributions)', function () {
  const r = M.simulate(base), th = M.gbmTheory(100, 0.07, 0.2, 10, 250);
  near(r.stats.mean / th.mean, 1, 0.01); near(r.stats.median / th.median, 1, 0.015);
  near(M.simulate(Object.assign({}, base, { goal: 250 })).stats.probGoal, th.probGoal, 0.01);
});
t('zero volatility gives the deterministic path, with contributions added', function () {
  const r = M.simulate({ start: 100, mu: 0.05, sigma: 0, years: 2, stepsPerYear: 12, paths: 100, seed: 1, contribution: 12 });
  let w = 100; for (let i = 0; i < 24; i++) w = w * Math.exp(0.05 / 12) + 1;
  near(r.stats.median, w, 1e-9); near(r.stats.p5, w, 1e-9);
});
t('bands are ordered and the fan widens with time', function () {
  const r = M.simulate(base), b = r.bands, T = r.times.length - 1;
  for (let i = 0; i <= T; i++) assert.ok(b.p5[i] <= b.p25[i] && b.p25[i] <= b.p50[i] && b.p50[i] <= b.p75[i] && b.p75[i] <= b.p95[i]);
  assert.ok(b.p95[T] - b.p5[T] > b.p95[12] - b.p5[12]); near(b.p50[0], 100, 1e-12);
});
t('the same seed reproduces the run; antithetic pairs make the log-return mean exact', function () {
  const a = M.simulate(base), b = M.simulate(base); assert.strictEqual(a.stats.mean, b.stats.mean);
  const logs = a.terminal.map(Math.log), m = logs.reduce(function (s, x) { return s + x; }, 0) / logs.length;
  near(m, Math.log(100) + (0.07 - 0.02) * 10, 1e-9);
});
t('withdrawals can ruin the portfolio and wealth never goes negative', function () {
  const r = M.simulate({ start: 100, mu: 0.03, sigma: 0.2, years: 30, stepsPerYear: 12, paths: 5000, seed: 2, contribution: -8 });
  assert.ok(r.stats.ruin > 0.2); assert.ok(r.terminal[0] >= 0);
});
console.log(n + ' tests passed');
