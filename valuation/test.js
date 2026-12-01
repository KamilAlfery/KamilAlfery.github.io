'use strict';
const assert = require('assert');
const V = require('./engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= (tol || 1e-9), (m || '') + ' expected ' + b + ' got ' + a); };

t('CAPM and WACC', function () {
  near(V.capm(0.04, 1.1, 0.05), 0.095, 1e-12);
  // E = 800, D = 200, ke 10 %, kd 5 %, tax 20 % -> 0.8 * 0.10 + 0.2 * 0.05 * 0.8 = 0.088
  near(V.wacc({ E: 800, D: 200, ke: 0.10, kd: 0.05, tax: 0.20 }), 0.088, 1e-12);
});

t('growth path: constant and linear fade', function () {
  assert.deepStrictEqual(V.growthPath(0.1, 0.02, 3, false), [0.1, 0.1, 0.1]);
  const f = V.growthPath(0.10, 0.02, 5, true);
  near(f[0], 0.10, 1e-12); near(f[4], 0.02, 1e-12); near(f[2], 0.06, 1e-12);
});

t('DCF matches a hand calculation', function () {
  // FCF0 100, g1 = 0 for 2 years, terminal 0, r = 10 %: PV = 100/1.1 + 100/1.21, TV = 100/0.1 = 1000, PV(TV) = 1000/1.21
  const r = V.dcf({ fcf0: 100, g1: 0, gT: 0, years: 2, r: 0.10, netDebt: 0, shares: 1 });
  const ev = 100 / 1.1 + 100 / 1.21 + 1000 / 1.21;
  near(r.ev, ev, 1e-9); near(r.perShare, ev, 1e-9);
  near(r.pvTerminal / r.ev, r.terminalShare, 1e-12);
});

t('DCF: perpetuity limit and net debt', function () {
  // With years = 1 and g = 0, EV = FCF/r exactly.
  const r = V.dcf({ fcf0: 50, g1: 0, gT: 0, years: 1, r: 0.05, netDebt: 200, shares: 10 });
  near(r.ev, 1000, 1e-9); near(r.perShare, 80, 1e-9);
});

t('DCF rejects invalid inputs instead of returning nonsense', function () {
  assert.strictEqual(V.dcf({ fcf0: 100, g1: 0.05, gT: 0.05, years: 5, r: 0.05, shares: 1 }).ok, false);
  assert.strictEqual(V.dcf({ fcf0: -5, g1: 0.05, gT: 0.02, years: 5, r: 0.09, shares: 1 }).ok, false);
  assert.strictEqual(V.dcf({ fcf0: 100, g1: 0.05, gT: 0.02, years: 5, r: 0.09, shares: 0 }).ok, false);
  assert.strictEqual(V.dcf({ fcf0: NaN, g1: 0.05, gT: 0.02, years: 5, r: 0.09, shares: 1 }).ok, false);
});

t('DCF value rises with growth and falls with the discount rate', function () {
  const b = { fcf0: 100, g1: 0.05, gT: 0.02, years: 5, r: 0.09, netDebt: 0, shares: 1 };
  const v0 = V.dcf(b).perShare;
  assert.ok(V.dcf(Object.assign({}, b, { g1: 0.08 })).perShare > v0);
  assert.ok(V.dcf(Object.assign({}, b, { r: 0.11 })).perShare < v0);
  assert.ok(V.dcf(Object.assign({}, b, { gT: 0.03 })).perShare > v0);
});

t('reverse DCF recovers the growth rate used to make the price', function () {
  const b = { fcf0: 100, g1: 0.07, gT: 0.025, years: 7, r: 0.09, netDebt: 300, shares: 20, fade: true };
  const price = V.dcf(b).perShare;
  const g = V.impliedGrowth(b, price);
  assert.ok(g.ok); near(g.growth, 0.07, 1e-6);
});

t('reverse DCF reports impossible prices', function () {
  const b = { fcf0: 100, g1: 0.05, gT: 0.02, years: 5, r: 0.09, netDebt: 0, shares: 1 };
  assert.strictEqual(V.impliedGrowth(b, 1e9).ok, false);
  assert.strictEqual(V.impliedGrowth(b, 1e-9).ok, false);
});

t('sensitivity grid agrees with direct DCF and orders correctly', function () {
  const b = { fcf0: 100, g1: 0.05, gT: 0.02, years: 5, r: 0.09, netDebt: 0, shares: 1 };
  const rs = [0.08, 0.09, 0.10], gs = [0.01, 0.02, 0.03];
  const m = V.sensitivity(b, rs, gs);
  near(m[1][1], V.dcf(b).perShare, 1e-9);
  assert.ok(m[0][1] > m[1][1] && m[1][1] > m[2][1]);
  assert.ok(m[1][0] < m[1][1] && m[1][1] < m[1][2]);
  // r <= g cells are NaN, not Infinity
  assert.ok(isNaN(V.sensitivity(b, [0.02], [0.02])[0][0]));
});

t('multiples', function () {
  near(V.peValue(5, 15), 75, 1e-12);
  assert.ok(isNaN(V.peValue(-1, 15)));
  near(V.evEbitdaValue(100, 9, 300, 20), 30, 1e-12);
  near(V.pbValue(40, 2), 80, 1e-12);
  assert.ok(isNaN(V.evEbitdaValue(-5, 9, 0, 1)));
});

t('Graham number and formula', function () {
  near(V.grahamNumber(4, 25), Math.sqrt(22.5 * 100), 1e-12);
  assert.ok(isNaN(V.grahamNumber(-1, 25)));
  // EPS 5, g 6 %, Y 4.4 % -> 5 * (8.5 + 12) * 4.4 / 4.4 = 102.5
  near(V.grahamFormula(5, 6, 4.4), 102.5, 1e-9);
});

t('Gordon DDM', function () {
  near(V.ddm(2, 0.03, 0.08), 2 * 1.03 / 0.05, 1e-12);
  assert.ok(isNaN(V.ddm(2, 0.08, 0.08)));
  assert.ok(isNaN(V.ddm(0, 0.02, 0.08)));
});

t('ratios', function () {
  const r = V.ratios({ price: 50, shares: 10, revenue: 400, ebitda: 100, netIncome: 40, fcf: 30, equity: 200, debt: 120, cash: 20, dps: 1, g1: 0.08 });
  near(r.marketCap, 500, 1e-9); near(r.netDebt, 100, 1e-9); near(r.ev, 600, 1e-9);
  near(r.eps, 4, 1e-9); near(r.bvps, 20, 1e-9); near(r.pe, 12.5, 1e-9);
  near(r.peg, 12.5 / 8, 1e-9); near(r.pb, 2.5, 1e-9); near(r.evEbitda, 6, 1e-9);
  near(r.fcfYield, 0.06, 1e-9); near(r.earningsYield, 0.08, 1e-9); near(r.dividendYield, 0.02, 1e-9);
  near(r.roe, 0.2, 1e-9); near(r.netDebtEbitda, 1, 1e-9);
});

t('ratios give NaN, not Infinity, for losses and zero denominators', function () {
  const r = V.ratios({ price: 50, shares: 10, revenue: 0, ebitda: -5, netIncome: -10, fcf: 0, equity: -20, debt: 0, cash: 0 });
  assert.ok(isNaN(r.pe) && isNaN(r.pb) && isNaN(r.evEbitda) && isNaN(r.ps));
  assert.ok(!isFinite(r.peg));
});

t('verdict: labels, median and spread', function () {
  const vals = [{ value: 100 }, { value: 110 }, { value: 120 }, { value: NaN }];
  const a = V.verdict(vals, 70);
  assert.strictEqual(a.count, 3); near(a.median, 110, 1e-12);
  assert.strictEqual(a.label, 'Undervalued'); assert.ok(a.belowAll);
  assert.strictEqual(V.verdict(vals, 110).label, 'Fairly valued');
  assert.strictEqual(V.verdict(vals, 160).label, 'Overvalued');
  near(V.verdict(vals, 88).marginOfSafety, 0.2, 1e-12);
  assert.strictEqual(V.verdict([{ value: 50 }, { value: 200 }], 100).agree, false);
  assert.strictEqual(V.verdict([{ value: NaN }], 100).ok, false);
  assert.strictEqual(V.verdict(vals, NaN).ok, false);
});

console.log(n + ' tests passed');
