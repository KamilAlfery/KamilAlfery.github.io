/* Equity valuation models. Pure functions, no DOM. Works in the browser (window.Valuation) and in Node.
   Money inputs are in any one currency and unit (for example millions); per-share values use the same unit
   divided by the share count. Rates are decimals (0.08 = 8 %). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Valuation = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const fin = function (x) { return typeof x === 'number' && isFinite(x); };

  // Cost of equity from CAPM.
  function capm(rf, beta, erp) { return rf + beta * erp; }

  // Weighted average cost of capital. E and D are market values; kd is the pre-tax cost of debt.
  function wacc(p) {
    const V = p.E + p.D;
    if (!(V > 0)) return NaN;
    return (p.E / V) * p.ke + (p.D / V) * p.kd * (1 - p.tax);
  }

  // Growth path over the explicit years: constant g1, or a linear fade from g1 to the terminal rate.
  function growthPath(g1, gT, years, fade) {
    const path = [];
    for (let t = 1; t <= years; t++) {
      path.push(fade && years > 1 ? g1 + (gT - g1) * (t - 1) / (years - 1) : g1);
    }
    return path;
  }

  // Two-stage discounted cash flow on free cash flow to the firm.
  // p: { fcf0, g1, gT, years, r, fade, netDebt, shares }
  function dcf(p) {
    if (!fin(p.fcf0) || !fin(p.r) || !fin(p.gT) || !fin(p.g1) || !(p.years >= 1) || !(p.shares > 0)) {
      return { ok: false, reason: 'Enter free cash flow, growth rates, discount rate and share count.' };
    }
    if (!(p.r > p.gT)) return { ok: false, reason: 'The discount rate must be higher than the terminal growth rate.' };
    if (!(p.fcf0 > 0)) return { ok: false, reason: 'A DCF needs positive free cash flow to start from.' };
    const path = growthPath(p.g1, p.gT, p.years, p.fade);
    let f = p.fcf0, pv = 0;
    const flows = [];
    for (let t = 1; t <= p.years; t++) {
      f *= 1 + path[t - 1];
      const d = f / Math.pow(1 + p.r, t);
      flows.push({ t: t, growth: path[t - 1], fcf: f, pv: d });
      pv += d;
    }
    const tv = f * (1 + p.gT) / (p.r - p.gT);
    const pvTv = tv / Math.pow(1 + p.r, p.years);
    const ev = pv + pvTv;
    const equity = ev - (p.netDebt || 0);
    return {
      ok: true, flows: flows, pvExplicit: pv, terminalValue: tv, pvTerminal: pvTv,
      ev: ev, equity: equity, perShare: equity / p.shares, terminalShare: pvTv / ev
    };
  }

  // Reverse DCF: the stage-one growth rate that makes the DCF value equal the market price.
  function impliedGrowth(p, price) {
    if (!fin(price) || !(price > 0)) return { ok: false, reason: 'Enter a price.' };
    const f = function (g) {
      const r = dcf(Object.assign({}, p, { g1: g }));
      return r.ok ? r.perShare - price : NaN;
    };
    let lo = -0.5, hi = 1.0;
    const flo = f(lo), fhi = f(hi);
    if (!fin(flo) || !fin(fhi)) return { ok: false, reason: 'The DCF inputs are incomplete.' };
    if (flo > 0) return { ok: false, reason: 'The price is below the value even with 50 % yearly shrinkage.' };
    if (fhi < 0) return { ok: false, reason: 'The price is above the value even with 100 % yearly growth.' };
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if (fm < 0) lo = mid; else hi = mid;
    }
    return { ok: true, growth: (lo + hi) / 2 };
  }

  // DCF value per share on a grid of discount rates and terminal growth rates.
  function sensitivity(p, rates, growths) {
    return rates.map(function (r) {
      return growths.map(function (g) {
        const res = dcf(Object.assign({}, p, { r: r, gT: g }));
        return res.ok ? res.perShare : NaN;
      });
    });
  }

  // Value per share from a multiple of earnings, EV/EBITDA or book value.
  function peValue(eps, pe) { return fin(eps) && fin(pe) && eps > 0 && pe > 0 ? eps * pe : NaN; }
  function evEbitdaValue(ebitda, mult, netDebt, shares) {
    if (!fin(ebitda) || !fin(mult) || !(ebitda > 0) || !(mult > 0) || !(shares > 0)) return NaN;
    return (ebitda * mult - (netDebt || 0)) / shares;
  }
  function pbValue(bvps, pb) { return fin(bvps) && fin(pb) && bvps > 0 && pb > 0 ? bvps * pb : NaN; }

  // Graham number: the highest price a defensive investor would pay, sqrt(22.5 * EPS * BVPS).
  function grahamNumber(eps, bvps) {
    return fin(eps) && fin(bvps) && eps > 0 && bvps > 0 ? Math.sqrt(22.5 * eps * bvps) : NaN;
  }

  // Graham's revised growth formula: V = EPS * (8.5 + 2g) * 4.4 / Y, g in percent, Y = AAA bond yield in percent.
  function grahamFormula(eps, gPercent, yPercent) {
    if (!fin(eps) || !fin(gPercent) || !fin(yPercent) || !(eps > 0) || !(yPercent > 0)) return NaN;
    return eps * (8.5 + 2 * gPercent) * 4.4 / yPercent;
  }

  // Gordon growth dividend discount model: D0 (1 + g) / (ke - g).
  function ddm(dps, g, ke) {
    if (!fin(dps) || !fin(g) || !fin(ke) || !(dps > 0) || !(ke > g)) return NaN;
    return dps * (1 + g) / (ke - g);
  }

  // Ratios from market price and the company's figures. Anything that cannot be computed is NaN.
  function ratios(x) {
    const d = function (a, b) { return fin(a) && fin(b) && b !== 0 ? a / b : NaN; };
    const marketCap = fin(x.price) && fin(x.shares) ? x.price * x.shares : NaN;
    const netDebt = (x.debt || 0) - (x.cash || 0);
    const ev = marketCap + netDebt;
    const eps = d(x.netIncome, x.shares), bvps = d(x.equity, x.shares);
    const pe = eps > 0 ? x.price / eps : NaN;
    const earningsGrowthPct = fin(x.g1) ? x.g1 * 100 : NaN;
    return {
      marketCap: marketCap, netDebt: netDebt, ev: ev, eps: eps, bvps: bvps,
      pe: pe,
      peg: pe > 0 && earningsGrowthPct > 0 ? pe / earningsGrowthPct : NaN,
      pb: bvps > 0 ? x.price / bvps : NaN,
      ps: d(marketCap, x.revenue),
      evEbitda: x.ebitda > 0 ? ev / x.ebitda : NaN,
      evSales: d(ev, x.revenue),
      fcfYield: d(x.fcf, marketCap),
      earningsYield: d(x.netIncome, marketCap),
      dividendYield: fin(x.dps) ? d(x.dps, x.price) : NaN,
      roe: d(x.netIncome, x.equity),
      netMargin: d(x.netIncome, x.revenue),
      ebitdaMargin: d(x.ebitda, x.revenue),
      netDebtEbitda: x.ebitda > 0 ? netDebt / x.ebitda : NaN
    };
  }

  function median(a) {
    const s = a.slice().sort(function (p, q) { return p - q; }), n = s.length;
    if (!n) return NaN;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }

  // Combine the fair values of the individual models into a verdict.
  // values: [{ id, label, value }] (invalid values are ignored). Band: within +/- band of the median counts as fair.
  function verdict(values, price, band) {
    band = band == null ? 0.15 : band;
    const ok = values.filter(function (v) { return fin(v.value) && v.value > 0; });
    if (!ok.length || !fin(price) || !(price > 0)) return { ok: false, count: ok.length };
    const nums = ok.map(function (v) { return v.value; });
    const med = median(nums), lo = Math.min.apply(null, nums), hi = Math.max.apply(null, nums);
    const upside = med / price - 1;
    let label = 'Fairly valued';
    if (price < med * (1 - band)) label = 'Undervalued';
    else if (price > med * (1 + band)) label = 'Overvalued';
    // Margin of safety: how far the price sits below the median fair value, as a share of that value.
    return {
      ok: true, count: ok.length, median: med, low: lo, high: hi, upside: upside,
      marginOfSafety: 1 - price / med, label: label,
      agree: hi / lo <= 1.6, // models are reasonably close
      belowAll: price < lo, aboveAll: price > hi
    };
  }

  return {
    capm: capm, wacc: wacc, growthPath: growthPath, dcf: dcf, impliedGrowth: impliedGrowth,
    sensitivity: sensitivity, peValue: peValue, evEbitdaValue: evEbitdaValue, pbValue: pbValue,
    grahamNumber: grahamNumber, grahamFormula: grahamFormula, ddm: ddm, ratios: ratios,
    median: median, verdict: verdict
  };
});
