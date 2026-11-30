/*
 * Black-Scholes-Merton for European options with a continuous dividend yield.
 * Pure functions, no DOM. Browser: window.Options. Node: require.
 *
 * Units returned by bsm(): everything per year and per 1.00 of the input,
 * exactly as in the textbook formulas. toDisplay() converts to the usual
 * trading units (vega per volatility point, theta per day, rho per rate point).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Options = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function normPdf(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }

  // Standard normal CDF, double precision (Hart 1968, as set out in West 2005).
  function normCdf(x) {
    const xabs = Math.abs(x);
    let c;
    if (xabs > 37) c = 0;
    else {
      const e = Math.exp(-xabs * xabs / 2);
      if (xabs < 7.07106781186547) {
        let b = 3.52624965998911e-2 * xabs + 0.700383064443688;
        b = b * xabs + 6.37396220353165;
        b = b * xabs + 33.912866078383;
        b = b * xabs + 112.079291497871;
        b = b * xabs + 221.213596169931;
        b = b * xabs + 220.206867912376;
        c = e * b;
        b = 8.83883476483184e-2 * xabs + 1.75566716318264;
        b = b * xabs + 16.064177579207;
        b = b * xabs + 86.7807322029461;
        b = b * xabs + 296.564248779674;
        b = b * xabs + 637.333633378831;
        b = b * xabs + 793.826512519948;
        b = b * xabs + 440.413735824752;
        c = c / b;
      } else {
        let b = xabs + 0.65;
        b = xabs + 4 / b; b = xabs + 3 / b; b = xabs + 2 / b; b = xabs + 1 / b;
        c = e / b / 2.506628274631;
      }
    }
    return x > 0 ? 1 - c : c;
  }

  /**
   * o: { S, K, T (years), r, q (dividend yield, default 0), sigma, type: 'call' | 'put' }
   */
  function bsm(o) {
    const S = o.S, K = o.K, T = o.T, r = o.r, q = o.q || 0, sigma = o.sigma;
    const call = o.type === 'call';

    if (!(T > 0)) {
      const price = call ? Math.max(S - K, 0) : Math.max(K - S, 0);
      const delta = call ? (S > K ? 1 : 0) : (S < K ? -1 : 0);
      return { price: price, delta: delta, gamma: 0, vega: 0, theta: 0, rho: 0, d1: NaN, d2: NaN, probITM: price > 0 ? 1 : 0 };
    }
    const df = Math.exp(-r * T), dq = Math.exp(-q * T);
    if (!(sigma > 0)) {
      // Zero volatility: the stock grows at r - q for sure.
      const callV = Math.max(S * dq - K * df, 0), putV = Math.max(K * df - S * dq, 0);
      const itm = call ? S * dq > K * df : S * dq < K * df;
      return {
        price: call ? callV : putV,
        delta: itm ? (call ? dq : -dq) : 0, gamma: 0, vega: 0,
        theta: itm ? (call ? q * S * dq - r * K * df : r * K * df - q * S * dq) : 0,
        rho: itm ? (call ? K * T * df : -K * T * df) : 0,
        d1: itm ? Infinity : -Infinity, d2: itm ? Infinity : -Infinity, probITM: itm ? 1 : 0
      };
    }
    const sq = Math.sqrt(T);
    const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / (sigma * sq);
    const d2 = d1 - sigma * sq;
    const Nd1 = normCdf(d1), Nd2 = normCdf(d2), Nmd1 = normCdf(-d1), Nmd2 = normCdf(-d2), pd1 = normPdf(d1);

    const price = call ? S * dq * Nd1 - K * df * Nd2 : K * df * Nmd2 - S * dq * Nmd1;
    const delta = call ? dq * Nd1 : -dq * Nmd1;
    const gamma = dq * pd1 / (S * sigma * sq);
    const vega = S * dq * pd1 * sq;
    const decay = -S * dq * pd1 * sigma / (2 * sq);
    const theta = call
      ? decay - r * K * df * Nd2 + q * S * dq * Nd1
      : decay + r * K * df * Nmd2 - q * S * dq * Nmd1;
    const rho = call ? K * T * df * Nd2 : -K * T * df * Nmd2;
    return { price: price, delta: delta, gamma: gamma, vega: vega, theta: theta, rho: rho, d1: d1, d2: d2, probITM: call ? Nd2 : Nmd2 };
  }

  function toDisplay(g) {
    return {
      price: g.price, delta: g.delta, gamma: g.gamma,
      vega: g.vega / 100,      // per 1 volatility point
      theta: g.theta / 365,    // per calendar day
      rho: g.rho / 100,        // per 1 percentage point of rate
      probITM: g.probITM
    };
  }

  // Cheapest and dearest price an option can have without arbitrage.
  function priceBounds(o) {
    const T = o.T, q = o.q || 0, df = Math.exp(-o.r * T), dq = Math.exp(-q * T);
    return o.type === 'call'
      ? { lower: Math.max(0, o.S * dq - o.K * df), upper: o.S * dq }
      : { lower: Math.max(0, o.K * df - o.S * dq), upper: o.K * df };
  }

  /**
   * Implied volatility from a market price. Newton's method inside a bisection bracket,
   * so it cannot run away. Returns null when the price is outside the no-arbitrage range.
   */
  function impliedVol(o) {
    if (!(o.T > 0) || !(o.S > 0) || !(o.K > 0)) return null;
    const b = priceBounds(o);
    if (!(o.price > b.lower + 1e-12) || !(o.price < b.upper - 1e-12)) return null;
    const at = function (s) { return bsm({ S: o.S, K: o.K, T: o.T, r: o.r, q: o.q, sigma: s, type: o.type }); };
    let lo = 1e-8, hi = 10, x = 0.3;
    if (at(hi).price < o.price) return null;
    for (let i = 0; i < 200; i++) {
      const m = at(x);
      const diff = m.price - o.price;
      if (Math.abs(diff) < 1e-13 * Math.max(1, o.price)) return x;
      if (diff > 0) hi = x; else lo = x;
      let next = x - diff / m.vega;
      if (!(m.vega > 1e-14) || !(next > lo && next < hi)) next = 0.5 * (lo + hi);
      if (Math.abs(next - x) < 1e-15) return next;
      x = next;
    }
    return x;
  }

  function payoff(type, K, S) { return type === 'call' ? Math.max(S - K, 0) : Math.max(K - S, 0); }

  return { normPdf: normPdf, normCdf: normCdf, bsm: bsm, toDisplay: toDisplay, priceBounds: priceBounds, impliedVol: impliedVol, payoff: payoff };
});
