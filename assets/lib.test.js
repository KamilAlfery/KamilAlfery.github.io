'use strict';
const assert = require('assert');
const L = require('./lib.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= (tol || 1e-9), (m || '') + ' expected ' + b + ' got ' + a); };

t('normal CDF known values and inverse round trip', function () {
  near(L.normCdf(0), 0.5, 1e-12); near(L.normCdf(1.96), 0.9750021048517795, 1e-9);
  [0.001, 0.025, 0.1, 0.5, 0.9, 0.975, 0.9999].forEach(function (p) { near(L.normCdf(L.normInv(p)), p, 1e-9); });
  near(L.normInv(0.975), 1.959963984540054, 1e-8);
  assert.strictEqual(L.normInv(0), -Infinity); assert.ok(isNaN(L.normInv(2)));
});
t('chi-square tail with one degree of freedom', function () {
  near(L.chi2sf1(3.841458820694124), 0.05, 1e-6); near(L.chi2sf1(0), 1, 0);
});
t('seeded random numbers are reproducible and standard normal', function () {
  const a = L.rng(42), b = L.rng(42);
  for (let i = 0; i < 5; i++) assert.strictEqual(a(), b());
  const z = L.normalSampler(L.rng(7)), xs = [];
  for (let i = 0; i < 200000; i++) xs.push(z());
  near(L.mean(xs), 0, 0.01); near(L.std(xs), 1, 0.01);
  near(L.quantile(xs, 0.975), 1.96, 0.03);
});
t('statistics', function () {
  near(L.variance([1, 2, 3, 4]), 5 / 3, 1e-12);
  near(L.quantile([1, 2, 3, 4, 5], 0.5), 3, 1e-12); near(L.quantile([1, 2, 3, 4], 0.25), 1.75, 1e-12);
  near(L.cov([1, 2, 3], [2, 4, 6]), 2, 1e-12);
  const C = L.corrFromCov(L.covMatrix([[1, 2, 3, 4], [2, 4, 6, 8.5]]));
  near(C[0][0], 1, 1e-12); assert.ok(C[0][1] > 0.99);
});
t('linear solve, singular detection, quadratic form', function () {
  const x = L.solve([[2, 1], [1, 3]], [3, 5]); near(x[0], 0.8, 1e-12); near(x[1], 1.4, 1e-12);
  assert.strictEqual(L.solve([[1, 2], [2, 4]], [1, 2]), null);
  near(L.quad([1, 2], [[2, 0], [0, 3]]), 14, 1e-12);
  near(L.maxEig([[2, 0], [0, 3]]), 3, 1e-9);
});
t('simplex projection', function () {
  const p = L.projectSimplex([0.5, 0.9, -1]);
  near(L.sum(p), 1, 1e-12); assert.ok(p.every(function (x) { return x >= 0; }));
  const q = L.projectSimplex([0.2, 0.3, 0.5]); near(q[0], 0.2, 1e-12);
});
t('price parsing: comma, semicolon with decimal commas, headers, dates, errors', function () {
  const a = L.parsePrices('date,A,B\n2024-01-01,10,20\n2024-01-02,11,21\n2024-01-03,12,19');
  assert.ok(a.ok); assert.deepStrictEqual(a.names, ['A', 'B']); assert.strictEqual(a.cols[1][2], 19); assert.strictEqual(a.dates[0], '2024-01-01');
  const b = L.parsePrices('Datum;Cena\n1. 1. 2024;10,5\n2. 1. 2024;11,25\n3. 1. 2024;12');
  assert.ok(b.ok); near(b.cols[0][1], 11.25, 1e-12);
  const c = L.parsePrices('100\n101\n102\n103');
  assert.ok(c.ok); assert.strictEqual(c.cols[0].length, 4); assert.strictEqual(c.dates, null);
  assert.strictEqual(L.parsePrices('date,A\n2024-01-01,10\n2024-01-02,abc\n2024-01-03,12').ok, false);
  assert.strictEqual(L.parsePrices('date,A\n2024-01-01,10\n2024-01-02,-3\n2024-01-03,12').ok, false);
  assert.strictEqual(L.parsePrices('1\n2').ok, false);
});
t('returns and synthetic prices', function () {
  near(L.returns([100, 110], 'simple')[0], 0.1, 1e-12); near(L.returns([100, 110], 'log')[0], Math.log(1.1), 1e-12);
  const p = L.syntheticPrices(300, 0.08, 0.2, 5, 100), q = L.syntheticPrices(300, 0.08, 0.2, 5, 100);
  assert.deepStrictEqual(p, q); assert.ok(p.every(function (x) { return x > 0; }));
});
console.log(n + ' tests passed');
