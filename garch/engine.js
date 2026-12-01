/* GARCH(1,1) by maximum likelihood: h_t = omega + alpha e_{t-1}^2 + beta h_{t-1}, e_t = r_t - mean, normal errors. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../assets/lib.js'));
  else root.Garch = factory(root.Lib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  // Nelder-Mead simplex minimiser.
  function nelderMead(f, x0, opts) {
    const n = x0.length, step = (opts && opts.step) || 0.3, maxIter = (opts && opts.maxIter) || 1500, tol = (opts && opts.tol) || 1e-12;
    let S = [x0.slice()];
    for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += step; S.push(x); }
    let F = S.map(f);
    for (let it = 0; it < maxIter; it++) {
      const idx = F.map(function (_, i) { return i; }).sort(function (a, b) { return F[a] - F[b]; });
      S = idx.map(function (i) { return S[i]; }); F = idx.map(function (i) { return F[i]; });
      if (Math.abs(F[n] - F[0]) < tol * (1 + Math.abs(F[0]))) break;
      const c = new Array(n).fill(0);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i][j] / n;
      const pt = function (t) { return c.map(function (v, j) { return v + t * (S[n][j] - v); }); };
      const xr = pt(-1), fr = f(xr);
      if (fr < F[0]) {
        const xe = pt(-2), fe = f(xe);
        if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; }
      } else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
      else {
        const xc = pt(fr < F[n] ? -0.5 : 0.5), fc = f(xc);
        if (fc < Math.min(fr, F[n])) { S[n] = xc; F[n] = fc; }
        else for (let i = 1; i <= n; i++) { S[i] = S[0].map(function (v, j) { return v + 0.5 * (S[i][j] - v); }); F[i] = f(S[i]); }
      }
    }
    let b = 0; for (let i = 1; i <= n; i++) if (F[i] < F[b]) b = i;
    return { x: S[b], f: F[b] };
  }

  // Conditional variances and the log-likelihood for given parameters (e in whatever units omega is in).
  function filter(e, omega, alpha, beta, h0) {
    const n = e.length, h = new Array(n);
    h[0] = h0;
    let ll = 0;
    for (let t = 0; t < n; t++) {
      if (t > 0) h[t] = omega + alpha * e[t - 1] * e[t - 1] + beta * h[t - 1];
      ll += -0.5 * (Math.log(2 * Math.PI) + Math.log(h[t]) + e[t] * e[t] / h[t]);
    }
    return { h: h, ll: ll };
  }
  const sig = function (x) { return 1 / (1 + Math.exp(-x)); };

  /** r: periodic simple or log returns (decimals). Returns parameters in decimal units. */
  function fit(r) {
    const n = r.length, m = L.mean(r), sc = 100;
    const e = r.map(function (x) { return (x - m) * sc; }), v0 = L.variance(e);
    const unpack = function (x) { const p = 0.9999 * sig(x[1]), u = sig(x[2]); return { omega: Math.exp(x[0]), alpha: p * u, beta: p * (1 - u) }; };
    const nll = function (x) {
      const q = unpack(x);
      if (!isFinite(q.omega) || q.omega <= 0) return 1e12;
      const v = filter(e, q.omega, q.alpha, q.beta, v0).ll;
      return isFinite(v) ? -v : 1e12;
    };
    let best = null;
    [[0.9, 0.08], [0.97, 0.05], [0.7, 0.3], [0.85, 0.15]].forEach(function (s) {
      const p = s[0], u = s[1];
      const x0 = [Math.log(v0 * (1 - p)), Math.log(p / 0.9999 / (1 - p / 0.9999)), Math.log(u / (1 - u))];
      let res = nelderMead(nll, x0, { step: 0.4 });
      res = nelderMead(nll, res.x, { step: 0.05 });
      if (!best || res.f < best.f) best = res;
    });
    const q = unpack(best.x), fl = filter(e, q.omega, q.alpha, q.beta, v0);
    const ll = fl.ll - n * Math.log(sc);                       // likelihood of the unscaled returns
    const ll0 = -0.5 * n * (Math.log(2 * Math.PI) + Math.log(L.variance(e) * (n - 1) / n) + 1) - n * Math.log(sc);
    const pers = q.alpha + q.beta, h = fl.h.map(function (x) { return x / (sc * sc); });
    const z = e.map(function (x, i) { return x / Math.sqrt(fl.h[i]); });
    const hNext = (q.omega + q.alpha * e[n - 1] * e[n - 1] + q.beta * fl.h[n - 1]) / (sc * sc);
    const kurt = function (a) { const mu = L.mean(a), s2 = L.variance(a) * (n - 1) / n; return a.reduce(function (s, x) { return s + Math.pow(x - mu, 4); }, 0) / n / (s2 * s2) - 3; };
    return {
      omega: q.omega / (sc * sc), alpha: q.alpha, beta: q.beta, persistence: pers,
      longRunVar: pers < 1 ? q.omega / (1 - pers) / (sc * sc) : NaN, halfLife: pers < 1 ? Math.log(0.5) / Math.log(pers) : Infinity,
      logLik: ll, logLikConst: ll0, aic: 6 - 2 * ll, aicConst: 2 - 2 * ll0, bic: 3 * Math.log(n) - 2 * ll, bicConst: Math.log(n) - 2 * ll0,
      condVar: h, hNext: hNext, mean: m, n: n, stdResid: z, kurtosisRaw: kurt(e), kurtosisResid: kurt(z)
    };
  }

  // Forecast of the variance k = 1..H periods ahead: V + (alpha+beta)^(k-1) (h_next - V).
  function forecast(f, H) {
    const out = [], V = f.longRunVar;
    for (let k = 1; k <= H; k++) out.push(isFinite(V) ? V + Math.pow(f.persistence, k - 1) * (f.hNext - V) : f.hNext);
    return out;
  }

  // Simulation with known parameters (used by the demo data and the tests).
  function simulate(n, omega, alpha, beta, seed, mean) {
    const z = L.normalSampler(L.rng(seed || 1)), r = [], V = omega / (1 - alpha - beta);
    let h = V, e = 0;
    for (let t = 0; t < n; t++) {
      if (t > 0) h = omega + alpha * e * e + beta * h;
      e = Math.sqrt(h) * z(); r.push((mean || 0) + e);
    }
    return r;
  }

  return { fit: fit, forecast: forecast, simulate: simulate, filter: filter, nelderMead: nelderMead };
});
