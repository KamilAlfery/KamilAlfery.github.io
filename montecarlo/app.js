(function () {
  'use strict';
  const L = window.Lib, M = window.MonteCarlo, P = window.Plot;
  const $ = function (id) { return document.getElementById(id); };
  const num = function (id) { const v = parseFloat($(id).value); return isFinite(v) ? v : NaN; };
  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }
  const money = function (v) { return L.fmt(v, 0); };

  function run() {
    const start = num('start'), contrib = num('contrib') || 0, mu = num('mu') / 100, sigma = num('sigma') / 100, years = Math.round(num('years')), goal = num('goal'), paths = parseInt($('paths').value, 10), seed = Math.max(1, Math.round(num('seed') || 1));
    if (!(start >= 0) || !isFinite(mu) || !(sigma >= 0) || !(years >= 1)) { warn('Check the inputs: the starting amount, return, volatility and number of years need valid numbers.'); return; }
    if (start === 0 && contrib === 0) { warn('Enter a starting amount or a yearly deposit.'); return; }
    warn('');
    $('out').hidden = false;
    const r = M.simulate({ start: start, mu: mu, sigma: sigma, years: years, stepsPerYear: 12, contribution: contrib, paths: paths, seed: seed, goal: goal, keep: 25 });
    const s = r.stats;
    const k = [{ v: money(s.median), l: 'Median final value' }, { v: money(s.p5) + ' – ' + money(s.p95), l: '90% of outcomes fall between' }, { v: money(r.invested), l: 'Total paid in' }];
    if (goal > 0) k.push({ v: L.pct(s.probGoal, 1), l: 'Chance of reaching the goal' });
    k.push({ v: L.pct(s.probLoss, 1), l: 'Chance of ending below what you paid in' });
    if (s.ruin > 0) k.push({ v: L.pct(s.ruin, 1), l: 'Chance of running out of money' });
    $('kpis').innerHTML = L.kpis(k);

    const T = r.times, b = r.bands, zip = function (a) { return a.map(function (v, i) { return [T[i], v]; }); };
    const lines = r.sample.map(function (p) { return { points: zip(p), cls: 'line-faint' }; });
    lines.push({ points: zip(b.p50), cls: 'line-a' });
    const hl = goal > 0 ? [{ y: goal, label: 'Goal', cls: 'vline-ink' }] : [];
    $('fan').innerHTML = P.chart({
      bands: [{ upper: zip(b.p95), lower: zip(b.p5), cls: 'band-fan-2' }, { upper: zip(b.p75), lower: zip(b.p25), cls: 'band-fan' }],
      lines: lines, hlines: hl, xMin: 0, xMax: years, yMin: 0, xLabel: 'Years', yLabel: 'Value', title: 'Simulated wealth over time',
      yFormat: function (v) { return v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : v.toFixed(0); }
    });
    $('legend').innerHTML = '<span><i class="swatch" style="background:var(--accent)"></i>Median</span><span>Dark band: middle 50% &middot; light band: middle 90%</span><span>Thin lines: 25 sample paths</span>';

    const cap = L.quantile(r.terminal, 0.99);
    const hist = P.histogram(r.terminal.filter(function (x) { return x <= cap; }), 50, 0, cap);
    const bars = hist.bars.map(function (x) { return { x0: x.x0, x1: x.x1, y: x.y, cls: goal > 0 && x.x1 <= goal ? 'bar-tail' : 'bar-h' }; });
    $('hist').innerHTML = P.chart({
      bars: bars, vlines: [{ x: s.median, label: 'Median', cls: 'vline-ink' }], xMin: 0, xMax: cap, yMin: 0, xLabel: 'Final value (top 1% cut off)', yLabel: 'Density', title: 'Distribution of the final value',
      xFormat: function (v) { return v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : v.toFixed(0); }, yFormat: function (v) { return v.toExponential(0); }
    });
    const q = function (p) { return L.quantile(r.terminal, p); };
    $('pct').innerHTML = L.table(['Percentile', 'Final value'], [['5th (bad luck)', money(q(0.05))], ['25th', money(q(0.25))], ['50th (median)', money(q(0.5))], ['75th', money(q(0.75))], ['95th (good luck)', money(q(0.95))], ['Mean', money(s.mean)]]);
  }
  ['start', 'contrib', 'mu', 'sigma', 'years', 'goal', 'paths', 'seed'].forEach(function (id) { $(id).addEventListener('input', run); $(id).addEventListener('change', run); });
  run();
})();
