/* Monte Carlo simulation of wealth under geometric Brownian motion, with optional regular contributions
   (or withdrawals) and antithetic variates. mu is the expected simple return per year (arithmetic). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../assets/lib.js'));
  else root.MonteCarlo = factory(root.Lib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  /**
   * in: { start, mu, sigma, years, stepsPerYear, contribution (per year, paid at each step end), paths, seed, keep }
   * Returns { times, bands:{p5,p25,p50,p75,p95 per step}, terminal (sorted), sample paths, stats }.
   */
  function simulate(inp) {
    const spy = inp.stepsPerYear || 12, steps = Math.round(inp.years * spy), dt = 1 / spy;
    const paths = inp.paths - (inp.paths % 2), keep = inp.keep || 25;
    const z = L.normalSampler(L.rng(inp.seed || 1));
    const drift = (inp.mu - 0.5 * inp.sigma * inp.sigma) * dt, vol = inp.sigma * Math.sqrt(dt);
    const add = (inp.contribution || 0) * dt;
    const grid = [];                                   // wealth at every step for every path (steps+1 columns)
    for (let t = 0; t <= steps; t++) grid.push(new Float64Array(paths));
    for (let i = 0; i < paths; i += 2) {
      let a = inp.start, b = inp.start;
      grid[0][i] = a; grid[0][i + 1] = b;
      for (let t = 1; t <= steps; t++) {
        const e = z() * vol;                             // antithetic pair: +e and -e
        a = Math.max(0, a * Math.exp(drift + e) + add);
        b = Math.max(0, b * Math.exp(drift - e) + add);
        grid[t][i] = a; grid[t][i + 1] = b;
      }
    }
    const qs = { p5: 0.05, p25: 0.25, p50: 0.5, p75: 0.75, p95: 0.95 }, bands = {};
    Object.keys(qs).forEach(function (k) { bands[k] = []; });
    for (let t = 0; t <= steps; t++) {
      const col = Array.prototype.slice.call(grid[t]).sort(function (x, y) { return x - y; });
      Object.keys(qs).forEach(function (k) {
        const pos = (col.length - 1) * qs[k], lo = Math.floor(pos), hi = Math.ceil(pos);
        bands[k].push(col[lo] + (col[hi] - col[lo]) * (pos - lo));
      });
    }
    const terminal = Array.prototype.slice.call(grid[steps]).sort(function (x, y) { return x - y; });
    const sample = [];
    for (let i = 0; i < Math.min(keep, paths); i++) { const p = []; for (let t = 0; t <= steps; t++) p.push(grid[t][i * 2]); sample.push(p); }
    const invested = inp.start + (inp.contribution || 0) * inp.years;
    const goal = inp.goal;
    return {
      times: bands.p50.map(function (_, t) { return t * dt; }), bands: bands, terminal: terminal, sample: sample, invested: invested,
      stats: {
        mean: L.mean(terminal), median: L.quantile(terminal, 0.5), p5: L.quantile(terminal, 0.05), p95: L.quantile(terminal, 0.95),
        probLoss: terminal.filter(function (x) { return x < invested; }).length / terminal.length,
        probGoal: goal > 0 ? terminal.filter(function (x) { return x >= goal; }).length / terminal.length : NaN,
        ruin: terminal.filter(function (x) { return x <= 0; }).length / terminal.length
      }
    };
  }

  // Closed forms for GBM without contributions: mean S0 e^{mu T}; median S0 e^{(mu - s^2/2) T}; P(S_T >= g).
  function gbmTheory(S0, mu, sigma, T, goal) {
    const m = Math.log(S0) + (mu - 0.5 * sigma * sigma) * T, s = sigma * Math.sqrt(T);
    return { mean: S0 * Math.exp(mu * T), median: S0 * Math.exp(m - Math.log(S0)), probGoal: goal > 0 ? 1 - L.normCdf((Math.log(goal) - m) / s) : NaN };
  }

  return { simulate: simulate, gbmTheory: gbmTheory };
});
