(function () {
  'use strict';
  const L = window.Lib, G = window.Garch, P = window.Plot;
  const $ = function (id) { return document.getElementById(id); };
  const num = function (id) { const v = parseFloat($(id).value); return isFinite(v) ? v : NaN; };
  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }
  let lastCols = '';

  function sampleText() {
    const r = G.simulate(1250, 3.6e-6, 0.1, 0.87, 17, 0.0003), rows = ['Date,Index'], d0 = Date.UTC(2020, 0, 1);
    let p = 100, d = new Date(d0), i = 0;
    rows.push('2019-12-31,100.00');
    while (i < r.length) { if (d.getUTCDay() % 6 !== 0) { p *= Math.exp(r[i]); rows.push(d.toISOString().slice(0, 10) + ',' + p.toFixed(2)); i++; } d = new Date(d.getTime() + 86400000); }
    return rows.join('\n');
  }
  const vol = function (v, ppy) { return Math.sqrt(v * ppy); };

  function run() {
    const parsed = L.parsePrices($('prices').value);
    if (!parsed.ok) { warn(parsed.error); return; }
    const key = parsed.names.join('|');
    if (key !== lastCols) { lastCols = key; $('col').innerHTML = parsed.names.map(function (n, i) { return '<option value="' + i + '">' + L.esc(n) + '</option>'; }).join(''); }
    $('f-col').hidden = parsed.names.length < 2;
    const p = parsed.cols[parseInt($('col').value, 10) || 0], ppy = parseInt($('ppy').value, 10), H = Math.round(num('H'));
    if (p.length < 120) { warn('Use at least 120 prices; GARCH needs a long history.'); return; }
    if (!(H >= 1 && H <= 500)) { warn('Enter a forecast horizon between 1 and 500.'); return; }
    const r = L.returns(p, 'log'), f = G.fit(r);
    if (!isFinite(f.logLik)) { warn('The model could not be fitted to these data.'); return; }
    warn(''); $('out').hidden = false;
    const cur = vol(f.hNext, ppy), lr = vol(f.longRunVar, ppy);
    $('kpis').innerHTML = L.kpis([{ v: L.pct(cur, 1), l: 'Expected volatility next period (annualised)' }, { v: isFinite(lr) ? L.pct(lr, 1) : 'n/a', l: 'Long-run volatility (annualised)' }, { v: L.fmt(f.persistence, 3), l: 'Persistence α + β' }, { v: isFinite(f.halfLife) && f.halfLife < 1e5 ? L.fmt(f.halfLife, 0) + ' periods' : 'very long', l: 'Half-life of a shock' }]);
    $('params').innerHTML = L.table(['Parameter', 'Estimate'], [['ω (constant)', f.omega.toExponential(3)], ['α (reaction to yesterday’s shock)', L.fmt(f.alpha, 4)], ['β (memory of past variance)', L.fmt(f.beta, 4)], ['Sample volatility (annualised)', L.pct(L.std(r) * Math.sqrt(ppy), 1)], ['Observations', String(f.n)]]);

    const n = f.condVar.length, x = f.condVar.map(function (_, i) { return i / ppy; });
    const cvPts = f.condVar.map(function (v, i) { return [x[i], vol(v, ppy) * 100]; });
    const lines = [{ points: cvPts, cls: 'line-a' }];
    const hl = isFinite(lr) ? [{ y: lr * 100, label: 'Long-run', cls: 'vline-ink' }] : [];
    $('cv').innerHTML = P.chart({ lines: lines, hlines: hl, xMin: 0, xMax: x[n - 1], yMin: 0, xLabel: 'Years', yLabel: 'Annualised volatility, %', title: 'Conditional volatility', yFormat: function (v) { return v.toFixed(0) + '%'; } });
    $('legend').innerHTML = '<span><i class="swatch" style="background:var(--accent)"></i>GARCH conditional volatility</span><span>The dashed line is the long-run level the model reverts to.</span>';

    const fv = G.forecast(f, H), pts = fv.map(function (v, k) { return [k + 1, vol(v, ppy) * 100]; });
    let cum = 0; fv.forEach(function (v) { cum += v; });
    const hz = Math.sqrt(cum);
    $('fc-note').textContent = 'Expected volatility over the next ' + H + ' periods in total: ' + L.pct(hz, 2) + ' (' + L.pct(Math.sqrt(cum / H * ppy), 1) + ' annualised on average). The curve shows the one-period volatility expected k periods ahead.';
    $('fc').innerHTML = P.chart({ lines: [{ points: pts, cls: 'line-warm-thin' }], yMin: 0, hlines: isFinite(lr) ? [{ y: lr * 100, label: 'Long-run', cls: 'vline-ink' }] : [], xMin: 1, xMax: H, xLabel: 'Periods ahead', yLabel: 'Annualised volatility, %', title: 'Volatility forecast', yFormat: function (v) { return v.toFixed(1) + '%'; } });

    $('cmp').innerHTML = L.table(['', 'GARCH(1,1)', 'Constant volatility'], [['Log-likelihood', L.fmt(f.logLik, 1), L.fmt(f.logLikConst, 1)], ['AIC (lower is better)', L.fmt(f.aic, 1), L.fmt(f.aicConst, 1)], ['BIC (lower is better)', L.fmt(f.bic, 1), L.fmt(f.bicConst, 1)], ['Excess kurtosis of returns / standardised residuals', L.fmt(f.kurtosisRaw, 2), L.fmt(f.kurtosisResid, 2)]]);
    const d = f.aicConst - f.aic;
    $('cmp-note').textContent = d > 10 ? 'GARCH fits clearly better (AIC lower by ' + L.fmt(d, 0) + '): volatility really does cluster in these data.' : d > 0 ? 'GARCH fits only slightly better; there is little evidence of volatility clustering in these data.' : 'Constant volatility fits as well or better: there is no sign of volatility clustering here.';
  }
  $('prices').value = sampleText();
  $('load-sample').addEventListener('click', function () { $('prices').value = sampleText(); run(); });
  ['prices', 'col', 'ppy', 'H'].forEach(function (id) { $(id).addEventListener('input', run); $(id).addEventListener('change', run); });
  run();
})();
