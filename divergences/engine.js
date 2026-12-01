/*
 * f-divergences between discrete distributions, and the minimal-divergence
 * martingale measure in a one-period market. Pure functions, no DOM.
 * Browser: window.Divergences. Node: require.
 *
 * Convention: D_f(P||Q) = sum_i q_i f(p_i / q_i), with f convex and f(1) = 0.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Divergences = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function normalize(v) {
    const s = v.reduce(function (a, b) { return a + b; }, 0);
    return s > 0 ? v.map(function (x) { return x / s; }) : v.map(function () { return 1 / v.length; });
  }

  // ---------- generators f, with f(1) = 0 and the slope at infinity (for q_i = 0) ----------

  const GENERATORS = {
    kl:   { name: 'Kullback–Leibler', short: 'KL', f: function (t) { return t > 0 ? t * Math.log(t) : 0; }, inf: Infinity,
            formula: 'f(t) = t ln t' },
    rkl:  { name: 'Reverse KL', short: 'reverse KL', f: function (t) { return t > 0 ? -Math.log(t) : Infinity; }, inf: 0,
            formula: 'f(t) = −ln t' },
    tv:   { name: 'Total variation', short: 'TV', f: function (t) { return 0.5 * Math.abs(t - 1); }, inf: 0.5,
            formula: 'f(t) = ½ |t − 1|' },
    hell: { name: 'Squared Hellinger', short: 'Hellinger²', f: function (t) { return 0.5 * Math.pow(Math.sqrt(t) - 1, 2); }, inf: 0.5,
            formula: 'f(t) = ½ (√t − 1)²' },
    chi2: { name: 'Pearson χ²', short: 'χ²', f: function (t) { return (t - 1) * (t - 1); }, inf: Infinity,
            formula: 'f(t) = (t − 1)²' },
    js:   { name: 'Jensen–Shannon', short: 'JS', f: function (t) {
              const a = t > 0 ? t * Math.log(2 * t / (t + 1)) : 0;
              return 0.5 * (a + Math.log(2 / (t + 1)));
            }, inf: 0.5 * Math.LN2, formula: 'f(t) = ½ [t ln(2t/(t+1)) + ln(2/(t+1))]' }
  };

  // Generic definition, used as a cross-check for the closed forms below.
  function fDivergence(p, q, gen) {
    let s = 0;
    for (let i = 0; i < p.length; i++) {
      if (q[i] > 0) s += q[i] * gen.f(p[i] / q[i]);
      else if (p[i] > 0) {
        if (gen.inf === Infinity) return Infinity;
        s += p[i] * gen.inf;
      }
    }
    return s;
  }

  // ---------- closed forms (robust where some probabilities are zero) ----------

  function kl(p, q) {
    let s = 0;
    for (let i = 0; i < p.length; i++) {
      if (p[i] > 0) { if (!(q[i] > 0)) return Infinity; s += p[i] * Math.log(p[i] / q[i]); }
    }
    return s;
  }
  function tv(p, q) { let s = 0; for (let i = 0; i < p.length; i++) s += Math.abs(p[i] - q[i]); return s / 2; }
  function hellinger2(p, q) { let s = 0; for (let i = 0; i < p.length; i++) s += Math.pow(Math.sqrt(p[i]) - Math.sqrt(q[i]), 2); return s / 2; }
  function chi2(p, q) {
    let s = 0;
    for (let i = 0; i < p.length; i++) {
      if (q[i] > 0) s += (p[i] - q[i]) * (p[i] - q[i]) / q[i];
      else if (p[i] > 0) return Infinity;
    }
    return s;
  }
  function js(p, q) {
    const m = p.map(function (x, i) { return (x + q[i]) / 2; });
    return 0.5 * kl(p, m) + 0.5 * kl(q, m);
  }
  // Cressie-Read / Amari alpha-divergence: (sum p^a q^(1-a) - 1) / (a (a - 1)).
  function alphaDiv(p, q, a) {
    if (a === 0) return kl(q, p);
    if (a === 1) return kl(p, q);
    let s = 0;
    for (let i = 0; i < p.length; i++) {
      const pi = p[i], qi = q[i];
      if (pi === 0 && qi === 0) continue;
      if (pi === 0) { if (a < 0) return Infinity; continue; }
      if (qi === 0) { if (a > 1) return Infinity; continue; }
      s += Math.pow(pi, a) * Math.pow(qi, 1 - a);
    }
    return (s - 1) / (a * (a - 1));
  }

  const CLOSED = { kl: kl, rkl: function (p, q) { return kl(q, p); }, tv: tv, hell: hellinger2, chi2: chi2, js: js };
  function divergence(key, p, q) { return CLOSED[key](p, q); }

  // ---------- minimal-divergence martingale measure, one period ----------
  //
  // States i with real-world probability p_i and gross stock return R_i = S1/S0.
  // We look for q ~ p with  sum q_i = 1  and  sum q_i R_i = 1 + r  (discounted stock is a martingale)
  // minimising D_f(q || p) = sum p_i f(q_i / p_i). The Lagrange conditions say f'(t_i) = a + b R_i
  // where t_i = q_i / p_i, so t_i = (f')^{-1}(a + b R_i). We solve for (a, b) with a damped Newton method.

  const INVERSE = {
    kl:   { y0: 1,  t: function (y) { return Math.exp(y - 1); }, dt: function (y, t) { return t; },             ok: function () { return true; } },
    rkl:  { y0: -1, t: function (y) { return -1 / y; },          dt: function (y, t) { return t * t; },         ok: function (y) { return y < 0; } },
    hell: { y0: 0,  t: function (y) { return 1 / ((1 - y) * (1 - y)); }, dt: function (y, t) { return 2 * Math.pow(t, 1.5); }, ok: function (y) { return y < 1; } },
    chi2: { y0: 0,  t: function (y) { return 1 + y / 2; },       dt: function () { return 0.5; },               ok: function (y) { return 1 + y / 2 > 0; } }
  };

  function minimalMeasure(model, genKey) {
    const g = INVERSE[genKey];
    if (!g) return { ok: false, reason: 'unknown divergence' };
    const idx = [];
    model.p.forEach(function (x, i) { if (x > 0) idx.push(i); });
    if (idx.length < 2) return { ok: false, reason: 'Need at least two states with positive probability.' };
    const p = idx.map(function (i) { return model.p[i]; });
    const R = idx.map(function (i) { return model.R[i]; });
    const rf = 1 + model.r;
    const lo = Math.min.apply(null, R), hi = Math.max.apply(null, R);
    if (!(rf > lo + 1e-12 && rf < hi - 1e-12)) {
      return { ok: false, reason: 'arbitrage', message: 'The risk-free return must lie strictly between the lowest and highest stock return. Otherwise one asset beats the other in every state and no martingale measure exists.' };
    }

    function evalAt(a, b) {
      const y = R.map(function (Ri) { return a + b * Ri; });
      for (let i = 0; i < y.length; i++) if (!g.ok(y[i])) return null;
      const t = y.map(g.t);
      for (let i = 0; i < t.length; i++) if (!(t[i] > 0) || !isFinite(t[i])) return null;
      let G1 = -1, G2 = -rf;
      for (let i = 0; i < p.length; i++) { G1 += p[i] * t[i]; G2 += p[i] * t[i] * R[i]; }
      return { y: y, t: t, G1: G1, G2: G2, norm: Math.hypot(G1, G2) };
    }

    let a = g.y0, b = 0;
    let cur = evalAt(a, b);
    for (let iter = 0; iter < 300 && cur && cur.norm > 1e-13; iter++) {
      let J11 = 0, J12 = 0, J22 = 0;
      for (let i = 0; i < p.length; i++) {
        const d = g.dt(cur.y[i], cur.t[i]) * p[i];
        J11 += d; J12 += d * R[i]; J22 += d * R[i] * R[i];
      }
      const det = J11 * J22 - J12 * J12;
      if (!(Math.abs(det) > 1e-300)) break;
      const da = -(J22 * cur.G1 - J12 * cur.G2) / det;
      const db = -(-J12 * cur.G1 + J11 * cur.G2) / det;
      let step = 1, moved = false;
      while (step > 1e-14) {
        const ev = evalAt(a + step * da, b + step * db);
        if (ev && ev.norm < cur.norm * (1 - 1e-4 * step)) { a += step * da; b += step * db; cur = ev; moved = true; break; }
        step /= 2;
      }
      if (!moved) break;
    }
    if (!cur || cur.norm > 1e-9) {
      return { ok: false, reason: 'no-positive-solution',
        message: genKey === 'chi2'
          ? 'The χ² minimiser would need a negative probability in some state, so there is no strictly positive minimal measure for these inputs.'
          : 'The solver did not converge for these inputs.' };
    }
    const q = new Array(model.p.length).fill(0);
    idx.forEach(function (i, k) { q[i] = p[k] * cur.t[k]; });
    // Divergence D_f(q||p) in the standard scaling of the generator.
    const gen = GENERATORS[genKey];
    let D = 0;
    idx.forEach(function (i, k) { D += p[k] * gen.f(cur.t[k]); });
    return { ok: true, q: q, a: a, b: b, divergence: D, residual: cur.norm };
  }

  // Solve A x = b by Gaussian elimination with partial pivoting; null when singular.
  function gauss(A, b) {
    const n = A.length, M = A.map(function (row, i) { return row.concat([b[i]]); });
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (!(Math.abs(M[piv][c]) > 1e-300)) return null;
      const t = M[c]; M[c] = M[piv]; M[piv] = t;
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) { let v = M[i][n]; for (let j = i + 1; j < n; j++) v -= M[i][j] * x[j]; x[i] = v / M[i][i]; }
    return x;
  }

  /**
   * Minimal f-divergence martingale measure with several risky assets and any number of states.
   * model: { p: [n], R: [k][n] gross returns of each risky asset in each state, r }.
   * Unknowns (a, b_1..b_k): t_i = (f')^{-1}(a + sum_j b_j R_ji), with sum p t = 1 and sum p t R_j = 1 + r.
   */
  function minimalMeasureMulti(model, genKey) {
    const g = INVERSE[genKey];
    if (!g) return { ok: false, reason: 'unknown divergence' };
    const idx = [];
    model.p.forEach(function (x, i) { if (x > 0) idx.push(i); });
    const k = model.R.length;
    if (idx.length < k + 1) return { ok: false, reason: 'too-few-states', message: 'With ' + k + ' risky asset' + (k > 1 ? 's' : '') + ' you need at least ' + (k + 1) + ' states with positive probability.' };
    const p = idx.map(function (i) { return model.p[i]; });
    const R = model.R.map(function (row) { return idx.map(function (i) { return row[i]; }); });
    const rf = 1 + model.r, n = p.length;

    function evalAt(x) {
      const y = new Array(n), t = new Array(n);
      for (let i = 0; i < n; i++) {
        let v = x[0]; for (let j = 0; j < k; j++) v += x[j + 1] * R[j][i];
        if (!g.ok(v)) return null;
        const ti = g.t(v); if (!(ti > 0) || !isFinite(ti)) return null;
        y[i] = v; t[i] = ti;
      }
      const G = new Array(k + 1).fill(0); G[0] = -1;
      for (let j = 0; j < k; j++) G[j + 1] = -rf;
      for (let i = 0; i < n; i++) { G[0] += p[i] * t[i]; for (let j = 0; j < k; j++) G[j + 1] += p[i] * t[i] * R[j][i]; }
      return { y: y, t: t, G: G, norm: Math.sqrt(G.reduce(function (s, v) { return s + v * v; }, 0)) };
    }

    let x = [g.y0].concat(new Array(k).fill(0)), cur = evalAt(x);
    for (let iter = 0; iter < 400 && cur && cur.norm > 1e-13; iter++) {
      const J = []; for (let a = 0; a <= k; a++) J.push(new Array(k + 1).fill(0));
      for (let i = 0; i < n; i++) {
        const d = g.dt(cur.y[i], cur.t[i]) * p[i], row = [1]; for (let j = 0; j < k; j++) row.push(R[j][i]);
        for (let a = 0; a <= k; a++) for (let b = 0; b <= k; b++) J[a][b] += d * row[a] * row[b];
      }
      const dx = gauss(J, cur.G.map(function (v) { return -v; }));
      if (!dx) break;
      let step = 1, moved = false;
      while (step > 1e-14) {
        const xn = x.map(function (v, a) { return v + step * dx[a]; }), ev = evalAt(xn);
        if (ev && ev.norm < cur.norm * (1 - 1e-4 * step)) { x = xn; cur = ev; moved = true; break; }
        step /= 2;
      }
      if (!moved) break;
    }
    if (!cur || cur.norm > 1e-9) {
      return { ok: false, reason: 'no-positive-solution',
        message: 'No strictly positive martingale measure was found. Either the market admits arbitrage (an asset beats the risk-free rate, or another asset, in every state)' + (genKey === 'chi2' ? ', or the χ² minimiser needs a negative probability.' : '.') };
    }
    const q = new Array(model.p.length).fill(0);
    idx.forEach(function (i, m) { q[i] = p[m] * cur.t[m]; });
    let Dv = 0; const gen = GENERATORS[genKey];
    idx.forEach(function (i, m) { Dv += p[m] * gen.f(cur.t[m]); });
    return { ok: true, q: q, coef: x, divergence: Dv, residual: cur.norm };
  }

  // Price of a European claim with payoff h(R) under a measure q: discounted expectation.
  function priceUnder(q, R, r, payoff) {
    let s = 0;
    for (let i = 0; i < q.length; i++) s += q[i] * payoff(R[i]);
    return s / (1 + r);
  }

  return {
    normalize: normalize, GENERATORS: GENERATORS, fDivergence: fDivergence,
    kl: kl, tv: tv, hellinger2: hellinger2, chi2: chi2, js: js, alphaDiv: alphaDiv, divergence: divergence,
    minimalMeasure: minimalMeasure, minimalMeasureMulti: minimalMeasureMulti, priceUnder: priceUnder
  };
});
