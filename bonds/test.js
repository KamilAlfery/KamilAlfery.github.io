'use strict';
const assert = require('assert');
const B = require('./engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); };

t('par bond: price equals face when the yield equals the coupon', function () {
  near(B.price(B.cashflows(1000, 0.05, 2, 10), 0.05, 2), 1000, 1e-9);
});
t('textbook price: 10-year 6% annual bond at 8% yield', function () {
  near(B.price(B.cashflows(100, 0.06, 1, 10), 0.08, 1), 86.5799, 1e-3);
});
t('yield to maturity inverts the price', function () {
  const cf = B.cashflows(100, 0.06, 2, 7), p = B.price(cf, 0.0437, 2); near(B.ytm(cf, p, 2), 0.0437, 1e-10);
  assert.ok(isNaN(B.ytm(cf, -5, 2)));
});
t('Macaulay duration of a zero-coupon bond equals its maturity; coupon bonds are shorter', function () {
  near(B.risk(B.cashflows(100, 0, 1, 5), 0.04, 1).macaulay, 5, 1e-12);
  assert.ok(B.risk(B.cashflows(100, 0.05, 1, 5), 0.04, 1).macaulay < 5);
});
t('modified duration and convexity match numerical derivatives', function () {
  const cf = B.cashflows(100, 0.05, 2, 8), y = 0.045, h = 1e-5, f = 2, r = B.risk(cf, y, f);
  const p0 = B.price(cf, y, f), pu = B.price(cf, y + h, f), pd = B.price(cf, y - h, f);
  near(r.modified, -(pu - pd) / (2 * h) / p0, 1e-6); near(r.convexity, (pu - 2 * p0 + pd) / (h * h) / p0, 1e-3);
  near(r.dv01, p0 * r.modified * 1e-4, 1e-12);
});
t('second-order approximation is closer than the first-order one', function () {
  const cf = B.cashflows(100, 0.04, 2, 20), s = B.shift(cf, 0.04, 2, 0.02);
  assert.ok(Math.abs(s.second - s.exact) < Math.abs(s.duration - s.exact));
  assert.ok(s.exact > s.duration);                       // convexity: real price is above the linear estimate
});
t('zero coupon price', function () { near(B.zero(100, 0.05, 3, 1), 100 / Math.pow(1.05, 3), 1e-12); });
console.log(n + ' tests passed');
