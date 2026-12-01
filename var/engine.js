/* Value at Risk and Expected Shortfall: parametric normal, historical, Monte Carlo (normal),
   plus a rolling backtest with the Kupiec proportion-of-failures test. Losses are positive numbers. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../assets/lib.js'));
  else root.VarEngine = factory(root.Lib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  // r: periodic simple returns, conf e.g. 0.99, h: horizon in periods. Returns losses as a fraction of value.
  function parametric(r, conf, h, mu0) {
    const mu = mu0 == null ? L.mean(r) : mu0, sd = L.std(r), z = L.normInv(conf);
    const m = mu * h, s = sd * Math.sqrt(h);
    return { var: -(m - z * s), es: -m + s * L.normPdf(z) / (1 - conf), mu: m, sigma: s };
  }
  // Historical simulation on one-period returns; the horizon is reached by the square-root-of-time rule.
  function historical(r, conf, h) {
    const q = L.quantile(r, 1 - conf), tail = r.filter(function (x) { return x <= q; });
    const es1 = -L.mean(tail), var1 = -q, k = Math.sqrt(h);
    return { var: var1 * k, es: es1 * k, tailCount: tail.length };
  }
  // Monte Carlo from a normal model with the sample mean and volatility, h periods compounded in one step.
  function monteCarlo(r, conf, h, paths, seed) {
    const mu = L.mean(r), sd = L.std(r), z = L.normalSampler(L.rng(seed || 1)), out = new Array(paths);
    for (let i = 0; i < paths; i++) out[i] = Math.exp((mu - 0.5 * sd * sd) * h + sd * Math.sqrt(h) * z()) - 1;
    const q = L.quantile(out, 1 - conf), tail = out.filter(function (x) { return x <= q; });
    return { var: -q, es: -L.mean(tail), sample: out };
  }
  // Kupiec test of the exceedance rate: LR ~ chi-square(1) under the hypothesis that the true rate is p.
  function kupiec(n, x, p) {
    if (n <= 0) return { lr: NaN, p: NaN };
    const q = x / n, ll = function (pr) { return (n - x) * Math.log(1 - pr) + (x > 0 ? x * Math.log(pr) : 0); };
    const lr = x === 0 ? -2 * ((n - x) * Math.log(1 - p) - 0) : -2 * (ll(p) - ll(q));
    return { lr: Math.max(0, lr), p: L.chi2sf1(Math.max(0, lr)), rate: q };
  }
  // Rolling one-period parametric VaR from the previous `window` returns, compared with the realised return.
  function backtest(r, conf, window) {
    const dates = [], v = [], hit = [];
    let x = 0, n = 0;
    for (let t = window; t < r.length; t++) {
      const w = r.slice(t - window, t), p = parametric(w, conf, 1, 0);
      v.push(p.var); const h = -r[t] > p.var ? 1 : 0; hit.push(h); x += h; n++;
    }
    const k = kupiec(n, x, 1 - conf);
    return { n: n, exceptions: x, expected: n * (1 - conf), rate: x / n, lr: k.lr, pValue: k.p, varSeries: v, hit: hit, start: window };
  }
  // Multi-asset portfolio: returns series of the weighted portfolio.
  function portfolioReturns(cols, w) {
    const n = cols[0].length, out = new Array(n);
    for (let t = 0; t < n; t++) { let s = 0; for (let i = 0; i < cols.length; i++) s += w[i] * cols[i][t]; out[t] = s; }
    return out;
  }
  // Component VaR of each asset under the normal model (Euler allocation of the volatility).
  function componentVar(S, w, conf, h) {
    const z = L.normInv(conf), Sw = L.matVec(S, w), sig = Math.sqrt(L.dot(w, Sw));
    return w.map(function (wi, i) { return sig > 0 ? z * Math.sqrt(h) * wi * Sw[i] / sig : NaN; });
  }

  return { parametric: parametric, historical: historical, monteCarlo: monteCarlo, kupiec: kupiec, backtest: backtest, portfolioReturns: portfolioReturns, componentVar: componentVar };
});
