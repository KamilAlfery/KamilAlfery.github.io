/* A small, honest backtester for one asset: long-or-cash rules with signals lagged by one period and transaction costs. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../assets/lib.js'));
  else root.Backtest = factory(root.Lib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  function sma(p, n) {
    const out = new Array(p.length).fill(NaN); let s = 0;
    for (let i = 0; i < p.length; i++) { s += p[i]; if (i >= n) s -= p[i - n]; if (i >= n - 1) out[i] = s / n; }
    return out;
  }
  function rollStd(p, n) {
    const out = new Array(p.length).fill(NaN);
    for (let i = n - 1; i < p.length; i++) out[i] = L.std(p.slice(i - n + 1, i + 1));
    return out;
  }

  /**
   * Position (0 or 1) decided at the close of each period, using prices up to and including it.
   * strategy: 'hold' | 'sma' {fast, slow} | 'momentum' {lookback} | 'meanrev' {lookback, entry}
   */
  function signals(p, strategy, a) {
    const n = p.length, s = new Array(n).fill(0);
    if (strategy === 'hold') return s.fill(1);
    if (strategy === 'sma') {
      const f = sma(p, a.fast), sl = sma(p, a.slow);
      for (let i = 0; i < n; i++) s[i] = (isFinite(f[i]) && isFinite(sl[i]) && f[i] > sl[i]) ? 1 : 0;
    } else if (strategy === 'momentum') {
      for (let i = a.lookback; i < n; i++) s[i] = p[i] / p[i - a.lookback] > 1 ? 1 : 0;
    } else if (strategy === 'meanrev') {
      const m = sma(p, a.lookback), sd = rollStd(p, a.lookback);
      let pos = 0;
      for (let i = 0; i < n; i++) {
        if (isFinite(m[i]) && sd[i] > 0) {
          const z = (p[i] - m[i]) / sd[i];
          if (pos === 0 && z < -a.entry) pos = 1; else if (pos === 1 && z >= 0) pos = 0;
        }
        s[i] = pos;
      }
    }
    return s;
  }

  function maxDrawdown(eq) {
    let peak = eq[0], mdd = 0;
    for (let i = 0; i < eq.length; i++) { if (eq[i] > peak) peak = eq[i]; mdd = Math.min(mdd, eq[i] / peak - 1); }
    return mdd;
  }
  function drawdownSeries(eq) { let peak = eq[0]; return eq.map(function (v) { if (v > peak) peak = v; return v / peak - 1; }); }

  /**
   * Apply signals to prices. The position decided at close t earns the return from t to t+1.
   * cost: proportional cost per unit of turnover (0.001 = 10 bp). Returns equity (start 1), period returns, metrics.
   */
  function run(p, sig, opts) {
    const cost = opts.cost || 0, ppy = opts.ppy || 252, n = p.length;
    const eq = [1], rets = [], pos = [];
    let prev = 0, trades = 0, inMkt = 0;
    for (let t = 1; t < n; t++) {
      const w = sig[t - 1], r = p[t] / p[t - 1] - 1, turn = Math.abs(w - prev);
      const sr = w * r - cost * turn;
      if (turn > 0) trades++;
      if (w > 0) inMkt++;
      rets.push(sr); eq.push(eq[eq.length - 1] * (1 + sr)); pos.push(w); prev = w;
    }
    const years = rets.length / ppy, final = eq[eq.length - 1];
    const sd = L.std(rets) * Math.sqrt(ppy), cg = years > 0 ? Math.pow(final, 1 / years) - 1 : NaN;
    return {
      equity: eq, returns: rets, positions: pos,
      cagr: cg, vol: sd, sharpe: sd > 0 ? L.mean(rets) * ppy / sd : NaN, maxDD: maxDrawdown(eq), total: final - 1,
      trades: trades, timeInMarket: inMkt / rets.length, calmar: maxDrawdown(eq) < 0 ? cg / -maxDrawdown(eq) : NaN
    };
  }

  // A test strategy gets a "result" at each of a list of parameter values (to expose how sensitive it is).
  function sweep(p, strategy, base, key, values, opts) {
    return values.map(function (v) {
      const a = Object.assign({}, base); a[key] = v;
      if (strategy === 'sma' && a.fast >= a.slow) return { value: v, sharpe: NaN, cagr: NaN, maxDD: NaN };
      const r = run(p, signals(p, strategy, a), opts);
      return { value: v, sharpe: r.sharpe, cagr: r.cagr, maxDD: r.maxDD };
    });
  }

  // Seeded demo prices with trending and range-bound regimes.
  function samplePrices(n, seed) {
    const z = L.normalSampler(L.rng(seed || 4)), u = L.rng((seed || 4) + 100), p = [100];
    let drift = 0.0006, vol = 0.011;
    for (let i = 1; i < n; i++) {
      if (u() < 0.004) { drift = [0.0008, -0.0007, 0.0001][Math.floor(u() * 3)]; vol = [0.009, 0.016, 0.011][Math.floor(u() * 3)]; }
      p.push(p[i - 1] * Math.exp(drift - 0.5 * vol * vol + vol * z()));
    }
    return p;
  }

  return { sma: sma, signals: signals, run: run, maxDrawdown: maxDrawdown, drawdownSeries: drawdownSeries, sweep: sweep, samplePrices: samplePrices };
});
