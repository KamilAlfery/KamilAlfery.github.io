/* Kelly criterion and position sizing. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../assets/lib.js'));
  else root.Kelly = factory(root.Lib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  // Bet that wins b per unit staked with probability p and loses the stake otherwise.
  function discrete(p, b) { return p - (1 - p) / b; }
  function growthDiscrete(p, b, f) {
    if (f >= 1 || f <= -1 / b) return -Infinity;
    return p * Math.log(1 + b * f) + (1 - p) * Math.log(1 - f);
  }
  // Risky asset with expected simple return mu, volatility sigma, cash at rf (continuous-time approximation).
  function continuous(mu, rf, sigma) { return (mu - rf) / (sigma * sigma); }
  function growthContinuous(mu, rf, sigma, f) { return rf + f * (mu - rf) - 0.5 * f * f * sigma * sigma; }

  /**
   * Repeat the discrete bet n times staking fraction f of current wealth; returns summary of the simulated paths.
   */
  function simulateBets(p, b, f, n, paths, seed) {
    const u = L.rng(seed || 1), finals = [];
    let dd50 = 0, below = 0;
    for (let i = 0; i < paths; i++) {
      let w = 1, peak = 1, hit = false;
      for (let t = 0; t < n; t++) {
        w *= u() < p ? 1 + b * f : 1 - f;
        if (w > peak) peak = w;
        if (w <= 0.5 * peak) hit = true;
      }
      finals.push(w); if (hit) dd50++; if (w < 1) below++;
    }
    return { median: L.quantile(finals, 0.5), mean: L.mean(finals), p10: L.quantile(finals, 0.1), p90: L.quantile(finals, 0.9), probDrawdown50: dd50 / paths, probBelowStart: below / paths };
  }

  // Fixed-fractional position size: risk a fraction of the account between entry and stop.
  function positionSize(account, riskPct, entry, stop) {
    const perUnit = Math.abs(entry - stop);
    if (!(account > 0) || !(riskPct > 0) || !(perUnit > 0) || !(entry > 0)) return { ok: false };
    const risk = account * riskPct, units = risk / perUnit, cost = units * entry;
    return { ok: true, risk: risk, units: units, cost: cost, weight: cost / account, stopPct: perUnit / entry };
  }

  return { discrete: discrete, growthDiscrete: growthDiscrete, continuous: continuous, growthContinuous: growthContinuous, simulateBets: simulateBets, positionSize: positionSize };
});
