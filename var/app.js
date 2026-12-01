(function () {
  'use strict';
  const L = window.Lib, E = window.VarEngine, P = window.Plot, esc = L.esc;
  const $ = function (id) { return document.getElementById(id); };

  // Calm and turbulent regimes give fat tails, so the methods visibly disagree.
  function sampleText() {
    const z = L.normalSampler(L.rng(8)), u = L.rng(9), n = 756;
    const a = [100], b = [100];
    let turb = false;
    for (let i = 1; i < n; i++) {
      if (u() < (turb ? 0.06 : 0.01)) turb = !turb;
      const k = turb ? 2.6 : 0.8, f = z(), e1 = z(), e2 = z();
      a.push(a[i - 1] * (1 + 0.0004 + 0.011 * k * (0.8 * f + 0.6 * e1)));
      b.push(b[i - 1] * (1 + 0.0002 + 0.006 * k * (0.2 * f + 0.98 * e2)));
    }
    const rows = ['Date,Equities,Credit'], d0 = Date.UTC(2022, 0, 3);
    for (let i = 0; i < n; i++) rows.push(new Date(d0 + i * 86400000).toISOString().slice(0, 10) + ',' + a[i].toFixed(2) + ',' + b[i].toFixed(2));
    return rows.join('\n');
  }
  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }

  function run() {
    const p = L.parsePrices($('prices').value);
    if (!p.ok) { warn(p.error); return; }
    if (p.rows < 60) { warn('Use at least 60 rows; Value at Risk needs a decent history.'); return; }
    const k = p.cols.length;
    let w = $('weights').value.split(/[,;\s]+/).filter(Boolean).map(function (s) { return parseFloat(s.replace(',', '.')) / 100; });
    if (w.length !== k || w.some(function (x) { return !isFinite(x); })) { warn('Give ' + k + ' weights, one per price column.'); return; }
    const sw = L.sum(w);
    if (Math.abs(sw - 1) > 0.005) { warn('The weights add up to ' + (sw * 100).toFixed(1) + '%. They should add up to 100%.'); return; }
    const V = parseFloat($('value').value), conf = parseFloat($('conf').value), h = Math.round(parseFloat($('h').value));
    if (!(V > 0) || !(h >= 1)) { warn('Enter a positive portfolio value and horizon.'); return; }
    warn('');
    $('out').hidden = false;

    const rets = p.cols.map(function (c) { return L.returns(c, 'simple'); });
    const pr = E.portfolioReturns(rets, w);
    const par = E.parametric(pr, conf, h), his = E.historical(pr, conf, h), mc = E.monteCarlo(pr, conf, h, 100000, 1);
    const cl = Math.round(conf * 1000) / 10;
    $('kpis').innerHTML = L.kpis([
      { v: L.fmt(his.var * V, 0), l: 'Historical VaR ' + cl + '%' }, { v: L.fmt(his.es * V, 0), l: 'Historical Expected Shortfall' },
      { v: L.fmt(par.var * V, 0), l: 'Parametric VaR' }, { v: L.fmt(par.es * V, 0), l: 'Parametric Expected Shortfall' }]);
    $('methods').innerHTML = L.table(['Method', 'VaR (amount)', 'VaR (% of value)', 'ES (amount)', 'ES (% of value)'], [
      ['Parametric (normal)', L.fmt(par.var * V, 0), L.pct(par.var, 2), L.fmt(par.es * V, 0), L.pct(par.es, 2)],
      ['Historical', L.fmt(his.var * V, 0), L.pct(his.var, 2), L.fmt(his.es * V, 0), L.pct(his.es, 2)],
      ['Monte Carlo (normal)', L.fmt(mc.var * V, 0), L.pct(mc.var, 2), L.fmt(mc.es * V, 0), L.pct(mc.es, 2)]]);

    // Histogram of one-period portfolio returns with the one-period VaR lines.
    const hi1 = E.historical(pr, conf, 1), pa1 = E.parametric(pr, conf, 1);
    const lim = Math.max(Math.abs(L.quantile(pr, 0.002)), Math.abs(L.quantile(pr, 0.998))) * 1.05;
    const hist = P.histogram(pr.filter(function (x) { return Math.abs(x) <= lim; }), 50, -lim, lim);
    const q = L.quantile(pr, 1 - conf);
    const bars = hist.bars.map(function (b) { return { x0: b.x0 * 100, x1: b.x1 * 100, y: b.y / 100, cls: b.x1 <= q ? 'bar-tail' : 'bar-h' }; });
    const mu = L.mean(pr), sd = L.std(pr), curve = [];
    for (let i = 0; i <= 100; i++) { const x = -lim + 2 * lim * i / 100; curve.push([x * 100, L.normPdf((x - mu) / sd) / sd / 100]); }
    $('chart').innerHTML = P.chart({
      bars: bars, lines: [{ points: curve, cls: 'line-ink' }], xMin: -lim * 100, xMax: lim * 100, yMin: 0,
      vlines: [{ x: -hi1.var * 100, cls: 'vline-warm', label: 'Historical VaR' }, { x: -pa1.var * 100, cls: 'vline-ink', label: '' }],
      xLabel: 'One-period portfolio return, %', yLabel: 'Density', title: 'Distribution of returns', yFormat: function (v) { return v.toFixed(2); }, xFormat: function (v) { return v.toFixed(1) + '%'; }
    });
    $('legend').innerHTML = '<span><i class="swatch"></i>Observed returns</span><span><i class="swatch" style="background:var(--warm)"></i>Worst ' + (100 - cl).toFixed(1).replace(/\.0$/, '') + '% (historical tail)</span><span><i class="swatch ink"></i>Normal curve and parametric VaR (dashed)</span>';

    // Backtest
    const w250 = Math.min(250, Math.floor(pr.length / 2));
    const bt = E.backtest(pr, conf, w250);
    const ok = bt.pValue >= 0.05;
    $('bt').innerHTML = L.kpis([
      { v: String(bt.exceptions), l: 'Exceptions in ' + bt.n + ' days' }, { v: L.fmt(bt.expected, 1), l: 'Expected' }, { v: L.fmt(bt.pValue, 3), l: 'Kupiec p-value' }]) +
      '<p class="status-line' + (ok ? '' : ' warn') + '">' + (ok
        ? 'The number of exceptions is consistent with the ' + cl + '% level.'
        : (bt.exceptions > bt.expected ? 'Too many exceptions: the normal model understated the risk of this portfolio.' : 'Too few exceptions: the model was more cautious than needed.')) +
      ' Rolling one-day parametric VaR, window ' + w250 + ' days.</p>';

    // Component VaR
    const S = L.covMatrix(rets);
    $('cv-wrap').hidden = k < 2;
    if (k >= 2) {
      const c = E.componentVar(S, w, conf, h), tot = L.sum(c);
      $('cv').innerHTML = L.table(['Asset', 'Weight', 'Component VaR', 'Share of total'], p.names.map(function (nm, i) {
        return [esc(nm), L.pct(w[i], 1), L.fmt(c[i] * V, 0), L.pct(c[i] / tot, 1)];
      }).concat([['<strong>Total (zero-mean normal)</strong>', '100%', L.fmt(tot * V, 0), '100%']]));
    }
  }
  $('prices').value = sampleText();
  $('load-sample').addEventListener('click', function () { $('prices').value = sampleText(); $('weights').value = '60, 40'; run(); });
  ['prices', 'weights', 'value', 'conf', 'h'].forEach(function (id) { $(id).addEventListener('input', run); $(id).addEventListener('change', run); });
  run();
})();
