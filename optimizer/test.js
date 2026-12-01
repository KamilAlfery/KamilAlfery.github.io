'use strict';
const assert = require('assert');
const L = require('../assets/lib.js');
const O = require('./engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= (tol || 1e-9), (m || '') + ' expected ' + b + ' got ' + a); };

const mu = [0.08, 0.05, 0.11], vols = [0.15, 0.08, 0.25];
const C = [[1, 0.2, 0.5], [0.2, 1, 0.1], [0.5, 0.1, 1]];
const S = L.covFromCorr(vols, C);

t('two uncorrelated assets: textbook minimum-variance weight', function () {
  const S2 = [[0.04, 0], [0, 0.01]], r = O.optimize({ mu: [0.1, 0.05], S: S2, rf: 0.02 });
  near(r.minVar.w[0], 0.01 / 0.05, 1e-12); near(r.minVar.w[1], 0.04 / 0.05, 1e-12);
  near(r.minVar.vol, Math.sqrt(0.04 * 0.01 / 0.05), 1e-12);
});
t('tangency portfolio maximises Sharpe among random portfolios (unconstrained, weights sum to 1)', function () {
  const r = O.optimize({ mu: mu, S: S, rf: 0.02 });
  near(L.sum(r.tangency.w), 1, 1e-12);
  const rand = L.rng(3);
  for (let k = 0; k < 2000; k++) {
    let w = [rand() * 2 - 0.5, rand() * 2 - 0.5, 0]; w[2] = 1 - w[0] - w[1];
    assert.ok(O.perf(w, mu, S, 0.02).sharpe <= r.tangency.sharpe + 1e-9);
  }
  assert.ok(r.minVar.vol <= r.tangency.vol + 1e-12);
});
t('frontier is efficient: minimum vol at the first point, returns rise, every point sums to one', function () {
  const r = O.optimize({ mu: mu, S: S, rf: 0.02 });
  near(r.frontier[0].vol, r.minVar.vol, 1e-12);
  for (let i = 1; i < r.frontier.length; i++) assert.ok(r.frontier[i].ret >= r.frontier[i - 1].ret - 1e-12);
  r.frontier.forEach(function (p) { near(L.sum(p.w), 1, 1e-10); });
  const top = r.frontier[r.frontier.length - 1]; assert.ok(top.ret >= Math.max.apply(null, mu) - 1e-9);
});
t('long-only: weights non-negative, sum to one, constraint cannot beat the unconstrained optimum', function () {
  const rf = O.optimize({ mu: mu, S: S, rf: 0.02, longOnly: false }), lo = O.optimize({ mu: mu, S: S, rf: 0.02, longOnly: true });
  [lo.minVar, lo.tangency].forEach(function (p) { assert.ok(p.w.every(function (x) { return x >= -1e-12; })); near(L.sum(p.w), 1, 1e-10); });
  assert.ok(lo.minVar.vol >= rf.minVar.vol - 1e-9);
  assert.ok(lo.tangency.sharpe <= rf.tangency.sharpe + 1e-9);
});
t('long-only equals unconstrained when the unconstrained solution is already non-negative', function () {
  const mu3 = [0.08, 0.07, 0.09], S3 = L.covFromCorr([0.2, 0.2, 0.2], [[1, 0.3, 0.3], [0.3, 1, 0.3], [0.3, 0.3, 1]]);
  const a = O.optimize({ mu: mu3, S: S3, rf: 0.02 }), b = O.optimize({ mu: mu3, S: S3, rf: 0.02, longOnly: true });
  if (a.tangency.w.every(function (x) { return x >= 0; })) a.tangency.w.forEach(function (x, i) { near(b.tangency.w[i], x, 1e-4); });
  a.minVar.w.forEach(function (x, i) { near(b.minVar.w[i], x, 1e-6); });
});
t('long-only minimum variance with a dominated asset puts zero weight on it', function () {
  const S2 = [[0.01, 0.0], [0.0, 0.09]], b = O.optimize({ mu: [0.05, 0.05], S: [[0.01, 0.0285], [0.0285, 0.09]], longOnly: true });
  near(b.minVar.w[1], 0, 1e-9); near(b.minVar.w[0], 1, 1e-9);
});
t('risk contributions sum to one; equal weights on identical assets contribute equally', function () {
  const rc = O.riskContributions([0.5, 0.3, 0.2], S); near(L.sum(rc), 1, 1e-12);
  const I = [[0.04, 0.01], [0.01, 0.04]], c = O.riskContributions([0.5, 0.5], I); near(c[0], 0.5, 1e-12);
});
t('capital allocation line', function () {
  const r = O.optimize({ mu: mu, S: S, rf: 0.02 }), c = O.capitalLine(r.tangency, 0.02, r.tangency.vol / 2);
  near(c.riskyShare, 0.5, 1e-12); near(c.ret, 0.02 + 0.5 * (r.tangency.ret - 0.02), 1e-12);
});
t('estimation from returns and singular covariance message', function () {
  const s = O.sampleReturns(5, 600), e = O.estimate(s.returns, s.ppy);
  assert.strictEqual(e.mu.length, 4); assert.ok(e.S[0][0] > 0);
  const bad = O.optimize({ mu: [0.1, 0.1], S: [[0.04, 0.04], [0.04, 0.04]], rf: 0 });
  assert.strictEqual(bad.ok, false);
});
console.log(n + ' tests passed');
