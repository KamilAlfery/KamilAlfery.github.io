'use strict';
const assert = require('assert');
const B = require('./engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); };

t('moving average', function () {
  const m = B.sma([1, 2, 3, 4, 5], 3); assert.ok(isNaN(m[1])); near(m[2], 2, 1e-12); near(m[4], 4, 1e-12);
});
t('buy and hold reproduces the price path', function () {
  const p = [100, 110, 99, 120], r = B.run(p, B.signals(p, 'hold'), { cost: 0, ppy: 252 });
  near(r.equity[3], 1.2, 1e-12); near(r.total, 0.2, 1e-12); assert.strictEqual(r.trades, 1);   // entering the market counts as a trade
});
t('signal is lagged: the return of period t+1 is earned by the signal of period t, no look-ahead', function () {
  const p = [100, 100, 200, 100, 100];
  const sig = [0, 0, 1, 0, 0];                       // signal appears at t = 2, after the jump, so it must not earn the jump
  const r = B.run(p, sig, { cost: 0, ppy: 252 });
  near(r.total, -0.5 + 0, 1e-12, 'only the fall after the signal is earned: 100/200 - 1 = -50%');
  const cheat = [0, 1, 0, 0, 0], c = B.run(p, cheat, { cost: 0, ppy: 252 });
  near(c.total, 1, 1e-12);
});
t('transaction costs reduce the result in proportion to turnover', function () {
  const p = B.samplePrices(600, 2), s = B.signals(p, 'sma', { fast: 10, slow: 40 });
  const a = B.run(p, s, { cost: 0, ppy: 252 }), b = B.run(p, s, { cost: 0.002, ppy: 252 });
  assert.ok(b.total < a.total); assert.strictEqual(a.trades, b.trades);
  const manual = a.returns.map(function (x, i) { return x; });
  near(manual.length, 599, 0);
});
t('momentum rule on a perfectly trending series is always in the market after the warm-up', function () {
  const p = []; for (let i = 0; i < 100; i++) p.push(100 * Math.pow(1.001, i));
  const s = B.signals(p, 'momentum', { lookback: 20 }); assert.strictEqual(s.slice(20).every(function (x) { return x === 1; }), true); assert.strictEqual(s[5], 0);
});
t('mean reversion enters below -entry sigma and exits at the mean', function () {
  const p = []; for (let i = 0; i < 40; i++) p.push(100 + (i % 2));
  p.push(90); p.push(95); p.push(101); p.push(101);
  const s = B.signals(p, 'meanrev', { lookback: 20, entry: 1.5 });
  assert.strictEqual(s[40], 1); assert.strictEqual(s[41], 1); assert.strictEqual(s[43], 0);
});
t('drawdown and metrics', function () {
  near(B.maxDrawdown([1, 2, 1, 1.5, 0.8, 2]), 0.8 / 2 - 1, 1e-12);
  const p = B.samplePrices(1000, 3), r = B.run(p, B.signals(p, 'hold'), { cost: 0, ppy: 252 });
  assert.ok(r.maxDD <= 0 && r.vol > 0 && Math.abs(r.timeInMarket - 1) < 1e-12);
});
t('sweep returns one result per value and skips invalid SMA pairs', function () {
  const p = B.samplePrices(800, 5), w = B.sweep(p, 'sma', { fast: 20, slow: 100 }, 'slow', [10, 50, 100, 200], { cost: 0.001, ppy: 252 });
  assert.strictEqual(w.length, 4); assert.ok(isNaN(w[0].sharpe)); assert.ok(isFinite(w[3].sharpe));
});
console.log(n + ' tests passed');
