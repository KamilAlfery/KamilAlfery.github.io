'use strict';
const assert = require('assert');
const L = require('../assets/lib.js');
const E = require('./engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= (tol || 1e-9), (m || '') + ' expected ' + b + ' got ' + a); };

// Normal returns with known parameters.
const z = L.normalSampler(L.rng(21)), r = [];
for (let i = 0; i < 100000; i++) r.push(0.0004 + 0.01 * z());

t('parametric VaR and ES against closed forms (mean zero)', function () {
  const p = E.parametric([ -0.01, 0.01, -0.01, 0.01 ], 0.99, 1, 0), sd = L.std([-0.01, 0.01, -0.01, 0.01]);
  near(p.var, 2.3263478740408408 * sd, 1e-9);
  near(p.es, sd * L.normPdf(L.normInv(0.99)) / 0.01, 1e-9);
  assert.ok(p.es > p.var);
});
t('horizon scaling by the square root of time', function () {
  const a = E.parametric(r, 0.95, 1, 0), b = E.parametric(r, 0.95, 10, 0);
  near(b.var / a.var, Math.sqrt(10), 1e-9);
});
t('historical and Monte Carlo agree with the parametric value on normal data', function () {
  const p = E.parametric(r, 0.99, 1), h = E.historical(r, 0.99, 1), m = E.monteCarlo(r, 0.99, 1, 200000, 3);
  near(h.var, p.var, 0.0006); near(m.var, p.var, 0.0006); near(h.es, p.es, 0.0008); near(m.es, p.es, 0.0008);
});
t('historical ES is at least VaR and tail count is about (1 - conf) n', function () {
  const h = E.historical(r, 0.95, 1); assert.ok(h.es >= h.var); near(h.tailCount, 5000, 60);
});
t('Kupiec test: exact rate gives LR 0, a strong excess is rejected', function () {
  near(E.kupiec(1000, 10, 0.01).lr, 0, 1e-9); near(E.kupiec(1000, 10, 0.01).p, 1, 1e-9);
  const bad = E.kupiec(1000, 30, 0.01); assert.ok(bad.p < 0.001);
  near(E.kupiec(250, 0, 0.01).lr, -2 * 250 * Math.log(0.99), 1e-9);
});
t('rolling backtest on normal data has about the expected number of exceptions', function () {
  const b = E.backtest(r.slice(0, 20000), 0.99, 250);
  near(b.rate, 0.01, 0.002); assert.ok(b.pValue > 0.001); assert.strictEqual(b.hit.length, b.n);
});
t('component VaR sums to the portfolio VaR', function () {
  const S = [[0.04, 0.01], [0.01, 0.09]], w = [0.6, 0.4], c = E.componentVar(S, w, 0.99, 1);
  near(L.sum(c), L.normInv(0.99) * Math.sqrt(L.quad(w, S)), 1e-12);
});
t('portfolio returns', function () {
  const p = E.portfolioReturns([[0.1, 0], [0, 0.2]], [0.5, 0.5]); near(p[0], 0.05, 1e-12); near(p[1], 0.1, 1e-12);
});
console.log(n + ' tests passed');
