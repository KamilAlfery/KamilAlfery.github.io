'use strict';
const assert = require('assert');
const B = require('./engine.js');
const O = require('../options/engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); };
const base = { S: 100, K: 100, T: 1, r: 0.05, q: 0.0, sigma: 0.2, type: 'call', style: 'european' };

t('European option converges to Black-Scholes as the steps grow', function () {
  ['call', 'put'].forEach(function (ty) {
    const o = Object.assign({}, base, { type: ty }), ref = O.bsm(o).price;
    near(B.price(Object.assign({}, o, { N: 1000 })).price, ref, 0.01, ty);
    const e1 = Math.abs(B.price(Object.assign({}, o, { N: 50 })).price - ref), e2 = Math.abs(B.price(Object.assign({}, o, { N: 800 })).price - ref);
    assert.ok(e2 < e1 + 1e-9);
  });
});
t('delta and gamma from the tree are close to Black-Scholes', function () {
  const r = B.price(Object.assign({}, base, { N: 600 })), g = O.bsm(base);
  near(r.delta, g.delta, 0.005); near(r.gamma, g.gamma, 0.002);
});
t('one-step tree equals the hand computation', function () {
  const o = { S: 100, K: 100, T: 1, r: 0.05, q: 0, sigma: 0.2, type: 'call', style: 'european', N: 1 }, r = B.price(o);
  const u = Math.exp(0.2), d = 1 / u, p = (Math.exp(0.05) - d) / (u - d);
  near(r.price, Math.exp(-0.05) * p * (100 * u - 100), 1e-12); near(r.p, p, 1e-12);
});
t('put-call parity holds in the tree (European, with dividend yield)', function () {
  const o = Object.assign({}, base, { q: 0.03, N: 300 }), c = B.price(Object.assign({}, o, { type: 'call' })).price, p = B.price(Object.assign({}, o, { type: 'put' })).price;
  near(c - p, o.S * Math.exp(-o.q * o.T) - o.K * Math.exp(-o.r * o.T), 1e-9);
});
t('American put is worth at least the European put and at least intrinsic value', function () {
  const o = Object.assign({}, base, { type: 'put', K: 110, N: 400 });
  const e = B.price(Object.assign({}, o, { style: 'european' })).price, a = B.price(Object.assign({}, o, { style: 'american' })).price;
  assert.ok(a >= e - 1e-12 && a > e + 0.05); assert.ok(a >= 10 - 1e-12);
});
t('American call without dividends equals the European call; with a high yield it is worth more', function () {
  const e = B.price(Object.assign({}, base, { N: 300 })).price, a = B.price(Object.assign({}, base, { N: 300, style: 'american' })).price;
  near(a, e, 1e-9);
  const dq = Object.assign({}, base, { q: 0.08, N: 300 });
  assert.ok(B.price(Object.assign({}, dq, { style: 'american' })).price > B.price(dq).price + 0.01);
});
t('known value: American put 100/100, 5%, 20%, 1 year is about 6.09', function () {
  near(B.price(Object.assign({}, base, { type: 'put', style: 'american', N: 2000 })).price, 6.09, 0.02);
});
t('exercise boundary of the American put lies below the strike and rises towards it at expiry', function () {
  const r = B.price(Object.assign({}, base, { type: 'put', style: 'american', N: 200 })), b = r.boundary;
  const valid = b.filter(function (x) { return !isNaN(x); }); assert.ok(valid.length > 20);
  assert.ok(valid.every(function (x) { return x <= 100 + 1e-9; })); near(b[200], 100, 1e-12);
});
t('invalid probability is reported and small trees expose nodes', function () {
  assert.strictEqual(B.price(Object.assign({}, base, { N: 1, sigma: 0.01, r: 0.3 })).ok, false);
  const r = B.price(Object.assign({}, base, { N: 4 })); assert.strictEqual(r.nodes.length, 5); assert.strictEqual(r.nodes[3].length, 4);
});
console.log(n + ' tests passed');
