'use strict';
const assert = require('assert');
const C = require('./engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); };

t('growth simulation equals the closed-form future value', function () {
  const g = C.growth(1000, 200, 0.06, 15); near(g.final, C.futureValue(1000, 200, 0.06, 15), 1e-8); near(g.invested, 1000 + 200 * 180, 1e-9);
  near(C.growth(500, 100, 0, 5).final, 500 + 6000, 1e-9);
});
t('required deposit reaches the goal', function () {
  const d = C.requiredDeposit(100000, 5000, 0.05, 20); near(C.futureValue(5000, d, 0.05, 20), 100000, 1e-6);
  near(C.requiredDeposit(1200, 0, 0, 1), 100, 1e-12);
});
t('CAGR, doubling time, real and effective rates', function () {
  near(C.cagr(100, 200, 10), Math.pow(2, 0.1) - 1, 1e-12); near(C.yearsToDouble(0.07), 10.2448, 1e-3);
  near(C.realReturn(0.07, 0.03), 1.07 / 1.03 - 1, 1e-12); near(C.effectiveRate(0.12, 12), 0.12682503, 1e-8);
});
t('loan: known mortgage payment (200,000 at 6% for 30 years is 1199.10)', function () {
  near(C.payment(200000, 0.06, 360), 1199.10, 0.01);
});
t('loan schedule pays off to zero; interest plus principal equals payments', function () {
  const L = C.loan(200000, 0.06, 360, 0), last = L.rows[L.rows.length - 1];
  assert.strictEqual(L.months, 360); near(last.balance, 0, 1e-6);
  near(L.rows.reduce(function (s, r) { return s + r.principal; }, 0), 200000, 1e-6); near(L.totalInterest, 1199.1010 * 360 - 200000, 1);
});
t('extra payments shorten the loan and cut interest', function () {
  const a = C.loan(200000, 0.06, 360, 0), b = C.loan(200000, 0.06, 360, 200);
  assert.ok(b.months < a.months - 40 && b.totalInterest < a.totalInterest * 0.7);
});
t('loan term is exact for several rates and terms', function () {
  [[200000,0.055,300],[150000,0.0399,120],[80000,0.07,84],[1e6,0.045,360]].forEach(function (a) { assert.strictEqual(C.loan(a[0], a[1], a[2], 0).months, a[2]); });
});
t('zero-interest loan', function () { near(C.payment(1200, 0, 12), 100, 1e-12); assert.strictEqual(C.loan(1200, 0, 12, 0).months, 12); });
console.log(n + ' tests passed');
