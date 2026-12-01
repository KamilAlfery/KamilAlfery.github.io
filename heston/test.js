'use strict';
const assert = require('assert');
const H = require('./engine.js');
const O = require('../options/engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); };
const base = { S: 100, K: 100, T: 1, r: 0.03, q: 0.01, v0: 0.04, kappa: 2, theta: 0.04, xi: 0.5, rho: -0.7, type: 'call' };

t('characteristic function at u = -i gives the forward', function () {
  const f = H.cf([0, -1], base); near(f[0], 100 * Math.exp(0.02), 1e-7); near(f[1], 0, 1e-7);
  const f0 = H.cf([0, 0], base); near(f0[0], 1, 1e-12);
});
t('vanishing volatility of volatility reduces to Black-Scholes with the integrated variance', function () {
  const p = Object.assign({}, base, { xi: 0.01, rho: 0, v0: 0.09, theta: 0.04, kappa: 1.5 }), sig = H.flatEquivalent(p);
  [90, 100, 115].forEach(function (K) {
    const h = H.price(Object.assign({}, p, { K: K })), b = O.bsm({ S: 100, K: K, T: 1, r: 0.03, q: 0.01, sigma: sig, type: 'call' }).price;
    near(h, b, 2e-3, 'K=' + K);
  });
});
t('put-call parity holds exactly', function () {
  [80, 100, 130].forEach(function (K) {
    const c = H.price(Object.assign({}, base, { K: K })), p = H.price(Object.assign({}, base, { K: K, type: 'put' }));
    near(c - p, 100 * Math.exp(-0.01) - K * Math.exp(-0.03), 1e-9);
  });
});
t('prices respect the no-arbitrage bounds and decrease in the strike', function () {
  let prev = Infinity;
  [70, 85, 100, 115, 140].forEach(function (K) {
    const c = H.price(Object.assign({}, base, { K: K }));
    assert.ok(c >= Math.max(100 * Math.exp(-0.01) - K * Math.exp(-0.03), 0) - 1e-9 && c <= 100 * Math.exp(-0.01) + 1e-9); assert.ok(c < prev); prev = c;
  });
});
t('Monte Carlo agrees with the semi-analytic price', function () {
  const mc = H.monteCarlo(base, { paths: 40000, steps: 200, seed: 3 }), an = H.price(base);
  assert.ok(Math.abs(mc.price - an) < 4 * mc.se + 0.05, 'mc ' + mc.price + ' (se ' + mc.se + ') vs ' + an);
  const mp = H.monteCarlo(Object.assign({}, base, { K: 110, type: 'put' }), { paths: 40000, steps: 200, seed: 4 }), ap = H.price(Object.assign({}, base, { K: 110, type: 'put' }));
  assert.ok(Math.abs(mp.price - ap) < 4 * mp.se + 0.05);
});
t('correlation sets the skew: negative gives high implied volatility at low strikes, positive the reverse', function () {
  const K = [80, 120];
  const neg = H.smile(Object.assign({}, base, { rho: -0.7 }), K), pos = H.smile(Object.assign({}, base, { rho: 0.7 }), K);
  assert.ok(neg[0].iv > neg[1].iv + 0.02); assert.ok(pos[1].iv > pos[0].iv + 0.02);
});
t('zero correlation gives a symmetric smile with wings above the money', function () {
  const s = H.smile(Object.assign({}, base, { rho: 0, q: 0, r: 0 }), [75, 100, 133.3333333]);
  assert.ok(s[0].iv > s[1].iv && s[2].iv > s[1].iv); near(s[0].iv, s[2].iv, 0.01);
});
t('a larger volatility of volatility makes the smile more curved', function () {
  const a = H.smile(Object.assign({}, base, { rho: 0, xi: 0.2 }), [80, 100, 125]), b = H.smile(Object.assign({}, base, { rho: 0, xi: 0.8 }), [80, 100, 125]);
  assert.ok(b[0].iv - b[1].iv > a[0].iv - a[1].iv);
});
t('Feller condition and flat equivalent volatility', function () {
  near(H.feller({ kappa: 2, theta: 0.04, xi: 0.5 }), 0.16 - 0.25, 1e-15);
  near(H.flatEquivalent({ kappa: 2, theta: 0.04, v0: 0.04, T: 3 }), 0.2, 1e-12);
});
console.log(n + ' tests passed');
