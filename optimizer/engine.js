/* Mean-variance (Markowitz) portfolio optimisation: closed forms without constraints,
   accelerated projected gradient on the simplex for long-only portfolios. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../assets/lib.js'));
  else root.Optimizer = factory(root.Lib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  function perf(w, mu, S, rf) {
    const ret = L.dot(w, mu), vol = Math.sqrt(Math.max(0, L.quad(w, S)));
    return { w: w, ret: ret, vol: vol, sharpe: vol > 0 ? (ret - (rf || 0)) / vol : NaN };
  }

  // Annualised mean, covariance from columns of periodic simple returns.
  function estimate(retCols, ppy) {
    const mu = retCols.map(function (r) { return L.mean(r) * ppy; });
    const S = L.covMatrix(retCols).map(function (row) { return row.map(function (v) { return v * ppy; }); });
    return { mu: mu, S: S };
  }

  function minVarianceFree(S) {
    const n = S.length, x = L.solve(S, new Array(n).fill(1));
    if (!x) return null;
    const s = L.sum(x);
    return x.map(function (v) { return v / s; });
  }
  function tangencyFree(mu, S, rf) {
    const z = L.solve(S, mu.map(function (m) { return m - rf; }));
    if (!z) return null;
    const s = L.sum(z);
    if (!(Math.abs(s) > 1e-12)) return null;
    return z.map(function (v) { return v / s; });
  }

  // maximise mu'w - (lam/2) w'Sw over the simplex (FISTA with a fixed step 1/L).
  function utilityLongOnly(mu, S, lam, w0) {
    const n = mu.length, Lc = Math.max(1e-12, lam * L.maxEig(S));
    let w = w0 ? w0.slice() : new Array(n).fill(1 / n), y = w.slice(), t = 1;
    for (let it = 0; it < 4000; it++) {
      const g = L.matVec(S, y).map(function (v, i) { return lam * v - mu[i]; });
      const wn = L.projectSimplex(y.map(function (v, i) { return v - g[i] / Lc; }));
      const tn = (1 + Math.sqrt(1 + 4 * t * t)) / 2;
      let d = 0;
      for (let i = 0; i < n; i++) d = Math.max(d, Math.abs(wn[i] - w[i]));
      y = wn.map(function (v, i) { return v + (t - 1) / tn * (v - w[i]); });
      w = wn; t = tn;
      if (d < 1e-13) break;
    }
    return w;
  }
  function minVarianceLongOnly(S) {
    return utilityLongOnly(new Array(S.length).fill(0), S, 1, null);
  }

  /**
   * in: { mu, S, rf, longOnly, points }. Returns { minVar, tangency, frontier, assets, equal }.
   */
  function optimize(inp) {
    const mu = inp.mu, S = inp.S, rf = inp.rf || 0, n = mu.length, N = inp.points || 60;
    const assets = mu.map(function (m, i) { return { ret: m, vol: Math.sqrt(S[i][i]) }; });
    const equal = perf(new Array(n).fill(1 / n), mu, S, rf);
    let gmv, tan = null, frontier = [];

    if (!inp.longOnly) {
      const wg = minVarianceFree(S);
      if (!wg) return { ok: false, reason: 'The covariance matrix is singular (for example two assets that are identical). Remove one of them.' };
      gmv = perf(wg, mu, S, rf);
      const wt = tangencyFree(mu, S, rf);
      if (wt) { tan = perf(wt, mu, S, rf); if (!(tan.sharpe > 0)) tan = null; }
      // Frontier: affine combinations of the minimum-variance portfolio and a second efficient portfolio.
      const z = L.solve(S, mu), B = z ? L.sum(z) : 0;
      const w2 = Math.abs(B) > 1e-12 ? z.map(function (v) { return v / B; }) : (wt || null);
      if (w2) {
        const hi = Math.max.apply(null, mu), lo = gmv.ret;
        const p2 = perf(w2, mu, S, rf);
        const dr = p2.ret - gmv.ret;
        if (Math.abs(dr) > 1e-12) {
          const tMax = Math.max(1, (Math.max(hi, p2.ret) * 1.0 - gmv.ret) / dr), tMin = 0;
          const top = (Math.max(hi, tan ? tan.ret : hi) - lo) * 1.2 + lo;
          const tEnd = (top - gmv.ret) / dr;
          for (let k = 0; k <= N; k++) {
            const tt = tMin + (Math.max(tEnd, tMax * 0.0) - tMin) * k / N;
            const w = gmv.w.map(function (v, i) { return (1 - tt) * v + tt * w2[i]; });
            frontier.push(perf(w, mu, S, rf));
          }
        }
      }
    } else {
      gmv = perf(minVarianceLongOnly(S), mu, S, rf);
      const top = Math.max.apply(null, mu);
      let w = gmv.w;
      const lamMax = 1e4, lamMin = 1e-3;
      // Sweep risk aversion from very high (minimum variance) to very low (best single asset).
      let best = null;
      for (let k = 0; k <= N * 3; k++) {
        const lam = lamMax * Math.pow(lamMin / lamMax, k / (N * 3));
        w = utilityLongOnly(mu, S, lam, w);
        const p = perf(w, mu, S, rf);
        if (p.ret >= gmv.ret - 1e-12) frontier.push(p);
        if (!best || p.sharpe > best.sharpe) best = p;
      }
      // End point: the highest-return asset.
      const iTop = mu.indexOf(top), wTop = mu.map(function (_, i) { return i === iTop ? 1 : 0; });
      frontier.push(perf(wTop, mu, S, rf));
      // Refine the maximum-Sharpe portfolio between its neighbours on the frontier.
      if (best && best.sharpe > 0) {
        let a = 0, bI = frontier.length - 1;
        const idx = frontier.indexOf(best);
        const lo = frontier[Math.max(0, idx - 1)], hi = frontier[Math.min(frontier.length - 1, idx + 1)];
        let tl = 0, th = 1, cand = best;
        const mix = function (t) { return perf(lo.w.map(function (v, i) { return (1 - t) * v + t * hi.w[i]; }), mu, S, rf); };
        for (let it = 0; it < 60; it++) {
          const m1 = tl + (th - tl) / 3, m2 = th - (th - tl) / 3;
          if (mix(m1).sharpe < mix(m2).sharpe) tl = m1; else th = m2;
        }
        cand = mix((tl + th) / 2);
        tan = cand.sharpe >= best.sharpe ? cand : best;
        a = bI = 0;
      }
      // Keep the efficient part only (return non-decreasing) and drop duplicates.
      frontier.sort(function (p, q) { return p.vol - q.vol; });
      const eff = [];
      frontier.forEach(function (p) { if (!eff.length || p.ret > eff[eff.length - 1].ret + 1e-12) eff.push(p); });
      frontier = eff;
    }
    return { ok: true, minVar: gmv, tangency: tan, frontier: frontier, assets: assets, equal: equal, mu: mu, S: S };
  }

  // Share of total variance contributed by each asset.
  function riskContributions(w, S) {
    const Sw = L.matVec(S, w), v = L.dot(w, Sw);
    return w.map(function (wi, i) { return v > 0 ? wi * Sw[i] / v : NaN; });
  }

  // Portfolio on the capital allocation line for a target volatility, mixing cash at rf with the tangency portfolio.
  function capitalLine(tan, rf, targetVol) {
    const x = targetVol / tan.vol;
    return { riskyShare: x, cash: 1 - x, ret: rf + x * (tan.ret - rf), vol: targetVol };
  }

  // Seeded correlated sample returns (factor model) for the demo button.
  function sampleReturns(seed, n) {
    const z = L.normalSampler(L.rng(seed || 11));
    const spec = [
      { name: 'Equity US', mu: 0.10, vol: 0.17, beta: 0.85 },
      { name: 'Equity EU', mu: 0.08, vol: 0.19, beta: 0.8 },
      { name: 'Gov bonds', mu: 0.03, vol: 0.06, beta: -0.05 },
      { name: 'Gold', mu: 0.05, vol: 0.14, beta: 0.1 }
    ];
    const T = n || 520, dt = 1 / 52, cols = spec.map(function () { return []; });
    for (let t = 0; t < T; t++) {
      const f = z();
      spec.forEach(function (a, i) {
        const b = a.beta, idio = Math.sqrt(Math.max(0.0001, 1 - b * b));
        cols[i].push(a.mu * dt + a.vol * Math.sqrt(dt) * (b * f + idio * z()));
      });
    }
    return { names: spec.map(function (a) { return a.name; }), returns: cols, ppy: 52 };
  }

  return { estimate: estimate, optimize: optimize, riskContributions: riskContributions, capitalLine: capitalLine, sampleReturns: sampleReturns, perf: perf, utilityLongOnly: utilityLongOnly, minVarianceFree: minVarianceFree };
});
