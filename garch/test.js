'use strict';
const assert = require('assert');
const L = require('../assets/lib.js');
const G = require('./engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); };

t('Nelder-Mead finds the minimum of a quadratic', function () {
  const r = G.nelderMead(function (x) { return (x[0] - 1) * (x[0] - 1) + 3 * (x[1] + 2) * (x[1] + 2) + 0.5; }, [4, 4], { step: 1 });
  near(r.x[0], 1, 1e-4); near(r.x[1], -2, 1e-4); near(r.f, 0.5, 1e-8);
});
t('parameters are recovered from a long simulated sample', function () {
  const omega = 2e-6, alpha = 0.08, beta = 0.9, r = G.simulate(20000, omega, alpha, beta, 7, 0.0003), f = G.fit(r);
  near(f.alpha, alpha, 0.02, 'alpha'); near(f.beta, beta, 0.025, 'beta'); near(f.persistence, 0.98, 0.01, 'persistence');
  near(f.longRunVar / (omega / (1 - alpha - beta)), 1, 0.2, 'long-run variance'); near(f.mean, 0.0003, 0.0002);
});
t('the fitted likelihood is at least as high as at the true parameters and at nearby ones', function () {
  const r = G.simulate(5000, 2e-6, 0.08, 0.9, 3, 0), f = G.fit(r), sc = 100, e = r.map(function (x) { return (x - L.mean(r)) * sc; }), v0 = L.variance(e);
  const at = function (o, a, b) { return G.filter(e, o * sc * sc, a, b, v0).ll - e.length * Math.log(sc); };
  assert.ok(f.logLik >= at(2e-6, 0.08, 0.9) - 1e-6);
  [[0.05, 0.9], [0.1, 0.85], [0.08, 0.93]].forEach(function (p) { assert.ok(f.logLik >= at(f.omega, p[0], p[1]) - 1e-6); });
});
t('GARCH beats constant volatility on clustered data, and not by much on iid data', function () {
  const a = G.fit(G.simulate(4000, 2e-6, 0.1, 0.88, 5, 0));
  assert.ok(a.aic < a.aicConst - 50);
  const z = L.normalSampler(L.rng(9)), iid = []; for (let i = 0; i < 4000; i++) iid.push(0.01 * z());
  const b = G.fit(iid); assert.ok(b.aic > b.aicConst - 12);
});
t('standardised residuals have much lower excess kurtosis than the raw returns', function () {
  const f = G.fit(G.simulate(10000, 2e-6, 0.1, 0.88, 11, 0));
  assert.ok(f.kurtosisRaw > 0.5); assert.ok(Math.abs(f.kurtosisResid) < f.kurtosisRaw);
});
t('forecast reverts geometrically to the long-run variance', function () {
  const f = { longRunVar: 1e-4, persistence: 0.95, hNext: 4e-4 }, v = G.forecast(f, 60);
  near(v[0], 4e-4, 1e-15); near(v[1], 1e-4 + 0.95 * 3e-4, 1e-15); near(v[59], 1e-4 + Math.pow(0.95, 59) * 3e-4, 1e-15);
  assert.ok(v[59] < v[0] && v[59] > 1e-4);
});
t('half-life formula and variance filter', function () {
  const f = G.fit(G.simulate(6000, 2e-6, 0.08, 0.9, 13, 0));
  near(Math.pow(f.persistence, f.halfLife), 0.5, 1e-9);
  const r = G.filter([1, 0, 0], 0.1, 0.2, 0.5, 2); near(r.h[1], 0.1 + 0.2 + 1, 1e-12); near(r.h[2], 0.1 + 0.5 * 1.3, 1e-12);
});
console.log(n + ' tests passed');
