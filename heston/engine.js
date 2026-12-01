/* Heston stochastic-volatility model: semi-analytic European prices from the characteristic function
   (the "little trap" formulation), a Monte Carlo cross-check, and the implied-volatility smile.
   dS = (r - q) S dt + sqrt(v) S dW1,  dv = kappa (theta - v) dt + xi sqrt(v) dW2,  corr(dW1, dW2) = rho. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../assets/lib.js'), require('../options/engine.js'));
  else root.Heston = factory(root.Lib, root.Options);
})(typeof self !== 'undefined' ? self : this, function (L, O) {
  'use strict';

  // Complex numbers as [re, im].
  const add = function (a, b) { return [a[0] + b[0], a[1] + b[1]]; };
  const sub = function (a, b) { return [a[0] - b[0], a[1] - b[1]]; };
  const mul = function (a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; };
  const scale = function (a, s) { return [a[0] * s, a[1] * s]; };
  const div = function (a, b) { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
  const cexp = function (a) { const e = Math.exp(a[0]); return [e * Math.cos(a[1]), e * Math.sin(a[1])]; };
  const clog = function (a) { return [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])]; };
  // Principal complex square root, computed without cancellation (the small component comes from the large one).
  const csqrt = function (a) {
    const m = Math.hypot(a[0], a[1]);
    if (m === 0) return [0, 0];
    if (a[0] >= 0) { const re = Math.sqrt((m + a[0]) / 2); return [re, a[1] / (2 * re)]; }
    const im = Math.sqrt((m - a[0]) / 2);
    return [Math.abs(a[1]) / (2 * im), a[1] < 0 ? -im : im];
  };

  // Characteristic function of ln S_T at the complex argument u.
  function cf(u, p) {
    const k = p.kappa, th = p.theta, xi = p.xi, rho = p.rho, T = p.T, v0 = p.v0;
    const iu = [-u[1], u[0]];                               // i u
    const b = sub([k, 0], scale(iu, rho * xi));             // kappa - rho xi i u
    const d = csqrt(add(mul(b, b), scale(add(iu, mul(u, u)), xi * xi)));   // sqrt(b^2 + xi^2 (i u + u^2))
    const g = div(sub(b, d), add(b, d));
    const edT = cexp(scale(d, -T));
    const one = [1, 0];
    const ratio = div(sub(one, mul(g, edT)), sub(one, g));
    const C = add(scale(sub(scale(add(b, scale(d, -1)), T), scale(clog(ratio), 2)), k * th / (xi * xi)), mul(iu, [Math.log(p.S) + (p.r - p.q) * T, 0]));
    const Dv = scale(mul(sub(b, d), div(sub(one, edT), sub(one, mul(g, edT)))), v0 / (xi * xi));
    return cexp(add(C, Dv));
  }

  // Probability integrals P1 and P2 for several strikes at once (the characteristic function does not depend on K).
  function probabilities(p, strikes) {
    const U = 150, N = 1500, h = U / N, phi_i = cf([0, -1], p);
    const f1 = [], f2 = [], w = [], us = [];
    for (let j = 0; j <= N; j++) {
      const u = Math.max(j * h, 1e-10);
      us.push(u); w.push((j === 0 || j === N) ? 1 : (j % 2 ? 4 : 2));
      f2.push(cf([u, 0], p)); f1.push(div(cf([u, -1], p), phi_i));
    }
    return strikes.map(function (K) {
      const lnK = Math.log(K);
      let s1 = 0, s2 = 0;
      for (let j = 0; j <= N; j++) {
        const u = us[j], e = [Math.cos(u * lnK), -Math.sin(u * lnK)];
        // Re[e f / (i u)] = Im[e f] / u
        const a = mul(e, f1[j]), b = mul(e, f2[j]);
        s1 += w[j] * a[1] / u; s2 += w[j] * b[1] / u;
      }
      return { P1: 0.5 + s1 * h / 3 / Math.PI, P2: 0.5 + s2 * h / 3 / Math.PI };
    });
  }

  function priceMany(p, strikes) {
    const q = p.q || 0, pr = probabilities(Object.assign({}, p, { q: q }), strikes), dq = Math.exp(-q * p.T), df = Math.exp(-p.r * p.T);
    return strikes.map(function (K, i) {
      const call = p.S * dq * pr[i].P1 - K * df * pr[i].P2;
      return p.type === 'put' ? call - p.S * dq + K * df : call;
    });
  }
  /** p: { S, K, T, r, q, v0, kappa, theta, xi, rho, type } */
  function price(p) { return priceMany(p, [p.K])[0]; }

  // Implied volatility of the Heston price at each strike (calls for K >= forward, puts below, for accuracy).
  function smile(p, strikes) {
    const q = p.q || 0, F = p.S * Math.exp((p.r - q) * p.T);
    const calls = priceMany(Object.assign({}, p, { type: 'call' }), strikes), dq = Math.exp(-q * p.T), df = Math.exp(-p.r * p.T);
    return strikes.map(function (K, i) {
      const type = K >= F ? 'call' : 'put', pr = type === 'call' ? calls[i] : calls[i] - p.S * dq + K * df;
      const iv = O.impliedVol({ S: p.S, K: K, T: p.T, r: p.r, q: q, price: pr, type: type });
      return { K: K, price: pr, call: calls[i], put: calls[i] - p.S * dq + K * df, iv: iv };
    });
  }

  // Monte Carlo, full-truncation Euler scheme. Returns the price and its standard error.
  function monteCarlo(p, opts) {
    const paths = opts.paths, steps = opts.steps, dt = p.T / steps, sq = Math.sqrt(dt), q = p.q || 0;
    const z = L.normalSampler(L.rng(opts.seed || 1)), df = Math.exp(-p.r * p.T), c2 = Math.sqrt(1 - p.rho * p.rho);
    const pay = function (S) { return p.type === 'put' ? Math.max(p.K - S, 0) : Math.max(S - p.K, 0); };
    let s = 0, s2 = 0;
    for (let i = 0; i < paths; i++) {
      let x = Math.log(p.S), v = p.v0;
      for (let t = 0; t < steps; t++) {
        const z1 = z(), z2 = p.rho * z1 + c2 * z(), vp = Math.max(v, 0);
        x += (p.r - q - 0.5 * vp) * dt + Math.sqrt(vp) * sq * z1;
        v += p.kappa * (p.theta - vp) * dt + p.xi * Math.sqrt(vp) * sq * z2;
      }
      const y = pay(Math.exp(x)) * df;
      s += y; s2 += y * y;
    }
    const m = s / paths, sd = Math.sqrt(Math.max(0, s2 / paths - m * m));
    return { price: m, se: sd / Math.sqrt(paths) };
  }

  const feller = function (p) { return 2 * p.kappa * p.theta - p.xi * p.xi; };
  // Black-Scholes equivalent volatility when volatility of volatility is zero (deterministic variance path).
  function flatEquivalent(p) {
    const k = p.kappa, T = p.T;
    return Math.sqrt(p.theta + (p.v0 - p.theta) * (1 - Math.exp(-k * T)) / (k * T));
  }

  return { price: price, smile: smile, monteCarlo: monteCarlo, feller: feller, flatEquivalent: flatEquivalent, cf: cf };
});
