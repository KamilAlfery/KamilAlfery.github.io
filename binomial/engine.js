/* Cox-Ross-Rubinstein binomial tree for European and American options with a continuous dividend yield. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Binomial = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * o: { S, K, T, r, q, sigma, type: 'call'|'put', style: 'european'|'american', N }
   * Returns price, delta, gamma, the exercise boundary per step and, for N <= 8, all nodes.
   */
  function price(o) {
    const N = o.N, dt = o.T / N, q = o.q || 0, call = o.type === 'call', am = o.style === 'american';
    const u = Math.exp(o.sigma * Math.sqrt(dt)), d = 1 / u, disc = Math.exp(-o.r * dt);
    const p = (Math.exp((o.r - q) * dt) - d) / (u - d);
    if (!(p >= 0 && p <= 1)) return { ok: false, reason: 'The risk-neutral probability is outside [0, 1]: use more steps or a smaller gap between the interest rate and the volatility.', p: p };
    const pay = function (S) { return call ? Math.max(S - o.K, 0) : Math.max(o.K - S, 0); };
    const stock = function (i, j) { return o.S * Math.pow(u, j) * Math.pow(d, i - j); };   // i steps, j up moves
    let V = new Array(N + 1);
    for (let j = 0; j <= N; j++) V[j] = pay(stock(N, j));
    const boundary = new Array(N + 1).fill(NaN), keep = {};
    boundary[N] = o.K;
    if (N === 1) keep.v1 = V.slice();
    if (N === 2) keep.v2 = V.slice();
    const save = N <= 8;
    const nodes = [];
    if (save) { const last = []; for (let j = 0; j <= N; j++) last.push({ S: stock(N, j), V: V[j], ex: pay(stock(N, j)) > 0 }); nodes[N] = last; }
    for (let i = N - 1; i >= 0; i--) {
      const W = new Array(i + 1), row = [];
      let crit = NaN;
      for (let j = 0; j <= i; j++) {
        const cont = disc * (p * V[j + 1] + (1 - p) * V[j]), S = stock(i, j), ex = pay(S);
        const early = am && ex > cont + 1e-12;
        W[j] = early ? ex : cont;
        if (early) crit = call ? (isNaN(crit) ? S : Math.min(crit, S)) : (isNaN(crit) ? S : Math.max(crit, S));
        if (save) row.push({ S: S, V: W[j], ex: early });
      }
      boundary[i] = crit;
      if (save) nodes[i] = row;
      if (i === 2) keep.v2 = W.slice();
      if (i === 1) keep.v1 = W.slice();
      V = W;
    }
    let delta = NaN, gamma = NaN;
    if (N >= 1) { const Su = stock(1, 1), Sd = stock(1, 0); delta = (keep.v1[1] - keep.v1[0]) / (Su - Sd); }
    if (N >= 2) {
      const Suu = stock(2, 2), Sud = stock(2, 1), Sdd = stock(2, 0);
      const d1 = (keep.v2[2] - keep.v2[1]) / (Suu - Sud), d2 = (keep.v2[1] - keep.v2[0]) / (Sud - Sdd);
      gamma = (d1 - d2) / (0.5 * (Suu - Sdd));
    }
    return { ok: true, price: V[0], delta: delta, gamma: gamma, u: u, d: d, p: p, boundary: boundary, nodes: save ? nodes : null, dt: dt };
  }

  // Prices for increasing numbers of steps, used to show convergence to the Black-Scholes value.
  function convergence(o, list) {
    return list.map(function (n) { const r = price(Object.assign({}, o, { N: n })); return { N: n, price: r.ok ? r.price : NaN }; });
  }

  return { price: price, convergence: convergence };
});
