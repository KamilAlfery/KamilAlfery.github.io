(function () {
  'use strict';
  const L = window.Lib, B = window.Backtest, P = window.Plot;
  const $ = function (id) { return document.getElementById(id); };
  const num = function (id) { const v = parseFloat($(id).value); return isFinite(v) ? v : NaN; };
  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }
  let lastCols = '';

  function sampleText() {
    const p = B.samplePrices(1500, 24), rows = ['Date,Price'], d0 = Date.UTC(2018, 0, 1);
    let d = new Date(d0), i = 0;
    while (i < p.length) { if (d.getUTCDay() % 6 !== 0) { rows.push(d.toISOString().slice(0, 10) + ',' + p[i].toFixed(2)); i++; } d = new Date(d.getTime() + 86400000); }
    return rows.join('\n');
  }
  function showFields() {
    const s = $('strat').value;
    $('f-fast').hidden = $('f-slow').hidden = s !== 'sma'; $('f-look').hidden = s === 'sma'; $('f-entry').hidden = s !== 'meanrev';
  }
  function params(s) {
    if (s === 'sma') return { fast: Math.round(num('fast')), slow: Math.round(num('slow')) };
    if (s === 'momentum') return { lookback: Math.round(num('look')) };
    return { lookback: Math.round(num('look')), entry: num('entry') };
  }
  const pf = function (x) { return L.pct(x, 1); };

  function run() {
    showFields();
    const parsed = L.parsePrices($('prices').value);
    if (!parsed.ok) { warn(parsed.error); return; }
    const key = parsed.names.join('|');
    if (key !== lastCols) { lastCols = key; $('col').innerHTML = parsed.names.map(function (n, i) { return '<option value="' + i + '">' + L.esc(n) + '</option>'; }).join(''); }
    $('f-col').hidden = parsed.names.length < 2;
    const p = parsed.cols[parseInt($('col').value, 10) || 0];
    const s = $('strat').value, a = params(s), ppy = parseInt($('ppy').value, 10), cost = (num('cost') || 0) / 1e4;
    if (p.length < 60) { warn('Use at least 60 prices.'); return; }
    const win = s === 'sma' ? a.slow : a.lookback;
    if (!(win >= 2) || (s === 'sma' && !(a.fast >= 2 && a.fast < a.slow))) { warn(s === 'sma' ? 'The fast average must be at least 2 and shorter than the slow one.' : 'Enter a lookback of at least 2 periods.'); return; }
    if (win > p.length / 2) { warn('The window is longer than half the history. Use a shorter window or more data.'); return; }
    if (s === 'meanrev' && !(a.entry > 0)) { warn('Enter a positive number of standard deviations.'); return; }
    warn(''); $('out').hidden = false;
    const opts = { cost: cost, ppy: ppy }, st = B.run(p, B.signals(p, s, a), opts), bh = B.run(p, B.signals(p, 'hold'), { cost: 0, ppy: ppy });
    $('kpis').innerHTML = L.kpis([{ v: pf(st.cagr), l: 'Strategy: annual return' }, { v: pf(bh.cagr), l: 'Buy and hold: annual return' }, { v: pf(st.maxDD), l: 'Strategy: max drawdown' }, { v: pf(bh.maxDD), l: 'Buy and hold: max drawdown' }]);

    const x = st.equity.map(function (_, i) { return i / ppy; });
    const pts = function (e) { return e.map(function (v, i) { return [x[i], v]; }); };
    $('eq').innerHTML = P.chart({ lines: [{ points: pts(bh.equity), cls: 'line-ink' }, { points: pts(st.equity), cls: 'line-a' }], xMin: 0, xMax: x[x.length - 1], xLabel: 'Years', yLabel: 'Growth of 1 invested', title: 'Equity curves', yFormat: function (v) { return v.toFixed(1); } });
    $('legend').innerHTML = '<span><i class="swatch" style="background:var(--accent)"></i>Strategy (after costs)</span><span><i class="swatch ink"></i>Buy and hold</span>';
    const ds = B.drawdownSeries(st.equity), db = B.drawdownSeries(bh.equity);
    $('dd').innerHTML = P.chart({ lines: [{ points: pts(db), cls: 'line-ink' }, { points: pts(ds), cls: 'line-a' }], xMin: 0, xMax: x[x.length - 1], yMax: 0, xLabel: 'Years', yLabel: 'Drop from the peak', title: 'Drawdown', yFormat: function (v) { return (v * 100).toFixed(0) + '%'; } });

    $('cmp').innerHTML = L.table(['', 'Strategy', 'Buy and hold'], [
      ['Total return', pf(st.total), pf(bh.total)], ['Annual return (compound)', pf(st.cagr), pf(bh.cagr)], ['Annual volatility', pf(st.vol), pf(bh.vol)],
      ['Sharpe ratio (risk-free 0)', L.fmt(st.sharpe, 2), L.fmt(bh.sharpe, 2)], ['Maximum drawdown', pf(st.maxDD), pf(bh.maxDD)], ['Return / max drawdown', L.fmt(st.calmar, 2), L.fmt(bh.calmar, 2)],
      ['Time in the market', pf(st.timeInMarket), '100.0%'], ['Number of trades (entries and exits)', String(st.trades), '1']]);

    let key2, vals, label;
    if (s === 'sma') { key2 = 'slow'; label = 'Slow average'; vals = [50, 75, 100, 125, 150, 200, 250].filter(function (v) { return v > a.fast && v < p.length / 2; }); }
    else { key2 = 'lookback'; label = 'Lookback'; vals = [20, 40, 60, 90, 120, 180, 250].filter(function (v) { return v < p.length / 2; }); }
    const sw = B.sweep(p, s, a, key2, vals, opts);
    $('sw-note').textContent = 'The same rule with other values of the ' + label.toLowerCase() + ' (everything else as entered). If the numbers swing wildly from one row to the next, do not trust the headline result.';
    $('sw').innerHTML = L.table([label, 'Annual return', 'Sharpe ratio', 'Max drawdown'], sw.map(function (r) { return [String(r.value), pf(r.cagr), L.fmt(r.sharpe, 2), pf(r.maxDD)]; }));
  }
  $('prices').value = sampleText();
  $('load-sample').addEventListener('click', function () { $('prices').value = sampleText(); run(); });
  ['prices', 'col', 'ppy', 'strat', 'fast', 'slow', 'look', 'entry', 'cost'].forEach(function (id) { $(id).addEventListener('input', run); $(id).addEventListener('change', run); });
  run();
})();
