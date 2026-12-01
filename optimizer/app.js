(function () {
  'use strict';
  const L = window.Lib, O = window.Optimizer, P = window.Plot, esc = L.esc;
  const $ = function (id) { return document.getElementById(id); };
  let mode = 'prices';

  function setMode(m) {
    mode = m;
    $('mode-prices').hidden = m !== 'prices'; $('mode-manual').hidden = m !== 'manual';
    $('tab-prices').setAttribute('aria-selected', String(m === 'prices'));
    $('tab-manual').setAttribute('aria-selected', String(m === 'manual'));
    run();
  }

  function sampleText() {
    const s = O.sampleReturns(11, 260), prices = s.returns.map(function (r) {
      const p = [100]; r.forEach(function (x) { p.push(p[p.length - 1] * (1 + x)); }); return p;
    });
    const rows = ['Date,' + s.names.join(',')];
    const d0 = Date.UTC(2021, 0, 4);
    for (let i = 0; i < prices[0].length; i++) {
      const d = new Date(d0 + i * 7 * 86400000).toISOString().slice(0, 10);
      rows.push(d + ',' + prices.map(function (p) { return p[i].toFixed(2); }).join(','));
    }
    return rows.join('\n');
  }

  function inputsFromPrices() {
    const p = L.parsePrices($('prices').value);
    if (!p.ok) return { error: p.error };
    if (p.cols.length < 2) return { error: 'Need at least two assets (two price columns).' };
    if (p.rows < 12) return { error: 'Use at least about 12 periods; with so little data the covariance matrix is unreliable.' };
    const rets = p.cols.map(function (c) { return L.returns(c, 'simple'); });
    const e = O.estimate(rets, parseInt($('ppy').value, 10));
    return { names: p.names, mu: e.mu, S: e.S, periods: rets[0].length };
  }
  function inputsFromManual() {
    const lines = $('manual').value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    const names = [], mu = [], vol = [];
    for (let i = 0; i < lines.length; i++) {
      const f = lines[i].split(/[,;\t]/).map(function (s) { return s.trim(); });
      if (f.length < 3) return { error: 'Line ' + (i + 1) + ': expected name, return, volatility.' };
      const m = parseFloat(f[1].replace(',', '.')), v = parseFloat(f[2].replace(',', '.'));
      if (!isFinite(m) || !(v > 0)) return { error: 'Line ' + (i + 1) + ': return must be a number and volatility positive.' };
      names.push(f[0] || 'Asset ' + (i + 1)); mu.push(m / 100); vol.push(v / 100);
    }
    const n = names.length;
    if (n < 2) return { error: 'Need at least two assets.' };
    const rho = parseFloat($('rho').value);
    if (!isFinite(rho) || rho >= 1 || rho < -1 / (n - 1) + 1e-9) return { error: 'Correlation must be below 1 and at least ' + (-1 / (n - 1)).toFixed(2) + ' for ' + n + ' assets.' };
    const C = vol.map(function (_, i) { return vol.map(function (_, j) { return i === j ? 1 : rho; }); });
    return { names: names, mu: mu, S: L.covFromCorr(vol, C) };
  }

  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }

  function wtable(names, cols) {
    const rows = names.map(function (nm, i) {
      return [esc(nm)].concat(cols.map(function (c) { const v = c.w[i]; return '<span class="' + (v < -0.0005 ? 'neg' : '') + '">' + L.pct(v, 1) + '</span>'; }));
    });
    rows.push(['<strong>Expected return</strong>'].concat(cols.map(function (c) { return L.pct(c.ret, 2); })));
    rows.push(['<strong>Volatility</strong>'].concat(cols.map(function (c) { return L.pct(c.vol, 2); })));
    rows.push(['<strong>Sharpe ratio</strong>'].concat(cols.map(function (c) { return L.fmt(c.sharpe, 2); })));
    return L.table([''].concat(cols.map(function (c) { return c.label; })), rows);
  }

  function run() {
    const inp = mode === 'prices' ? inputsFromPrices() : inputsFromManual();
    if (inp.error) { warn(inp.error); return; }
    const rf = parseFloat($('rf').value) / 100;
    if (!isFinite(rf)) { warn('Enter a risk-free rate.'); return; }
    const res = O.optimize({ mu: inp.mu, S: inp.S, rf: rf, longOnly: $('lo').value === '1' });
    if (!res.ok) { warn(res.reason); return; }
    warn('');
    $('out').hidden = false;

    const mv = res.minVar, tg = res.tangency, eq = res.equal;
    const k = [
      { v: L.pct(mv.ret, 1) + ' / ' + L.pct(mv.vol, 1), l: 'Min variance: return / volatility' }
    ];
    if (tg) k.push({ v: L.fmt(tg.sharpe, 2), l: 'Max Sharpe ratio' }, { v: L.pct(tg.ret, 1) + ' / ' + L.pct(tg.vol, 1), l: 'Max Sharpe: return / volatility' });
    else k.push({ v: 'none', l: 'No portfolio beats the risk-free rate' });
    k.push({ v: L.fmt(eq.sharpe, 2), l: 'Sharpe of equal weights' });
    $('kpis').innerHTML = L.kpis(k);

    // Chart
    const lines = [{ points: res.frontier.map(function (p) { return [p.vol * 100, p.ret * 100]; }), cls: 'line-a' }];
    const dots = res.assets.map(function (a, i) { return { x: a.vol * 100, y: a.ret * 100, label: inp.names[i], cls: 'dot-small', r: 5 }; });
    dots.push({ x: mv.vol * 100, y: mv.ret * 100, cls: 'dot-ink', r: 6, label: 'Min variance' });
    dots.push({ x: eq.vol * 100, y: eq.ret * 100, cls: 'dot', r: 5, label: 'Equal weights' });
    if (tg) {
      dots.push({ x: tg.vol * 100, y: tg.ret * 100, cls: 'dot-warm', r: 7, label: 'Max Sharpe' });
      const xmax = Math.max.apply(null, res.frontier.map(function (p) { return p.vol; }).concat(res.assets.map(function (a) { return a.vol; })).concat([tg.vol])) * 1.1;
      lines.push({ points: [[0, rf * 100], [xmax * 100, (rf + (tg.ret - rf) / tg.vol * xmax) * 100]], cls: 'line-warm-thin' });
    }
    dots.push({ x: 0, y: rf * 100, cls: 'dot-good', r: 5, label: 'Risk-free' });
    $('chart').innerHTML = P.chart({
      lines: lines, dots: dots, xMin: 0, xLabel: 'Volatility, % per year', yLabel: 'Expected return, % per year', title: 'Efficient frontier',
      xFormat: function (v) { return v.toFixed(0) + '%'; }, yFormat: function (v) { return v.toFixed(0) + '%'; }
    });
    $('legend').innerHTML = '<span><i class="swatch" style="background:var(--accent)"></i>Efficient frontier</span><span><i class="swatch" style="background:var(--warm)"></i>Capital allocation line</span><span>Grey dots are the single assets</span>';

    // Weights
    const cols = [Object.assign({ label: 'Min variance' }, mv)];
    if (tg) cols.push(Object.assign({ label: 'Max Sharpe' }, tg));
    cols.push(Object.assign({ label: 'Equal weights' }, eq));
    $('weights').innerHTML = wtable(inp.names, cols);

    // Risk contributions
    if (tg) {
      const rc = O.riskContributions(tg.w, inp.S);
      $('rc').innerHTML = L.table(['Asset', 'Weight', 'Share of risk'], inp.names.map(function (nm, i) { return [esc(nm), L.pct(tg.w[i], 1), L.pct(rc[i], 1)]; }));
    } else $('rc').innerHTML = '<p class="note">No tangency portfolio exists with these inputs.</p>';

    // Capital allocation
    if (tg) {
      const tv = parseFloat($('tv').value) / 100;
      if (isFinite(tv) && tv > 0) {
        const c = O.capitalLine(tg, rf, tv);
        $('cal').innerHTML = L.kpis([
          { v: L.pct(c.riskyShare, 0), l: 'In the max-Sharpe portfolio' }, { v: L.pct(c.cash, 0), l: c.cash < 0 ? 'Borrowed at the risk-free rate' : 'In cash' },
          { v: L.pct(c.ret, 2), l: 'Expected return' }, { v: L.pct(c.vol, 1), l: 'Volatility' }]);
      } else $('cal').innerHTML = '<p class="note">Enter a target volatility.</p>';
    } else $('cal').innerHTML = '';

    // Stats
    const C = L.corrFromCov(inp.S);
    const head = ['Asset', 'Return', 'Volatility'].concat(inp.names.map(function (nm) { return 'Corr. ' + nm; }));
    $('stats').innerHTML = L.table(head, inp.names.map(function (nm, i) {
      return [esc(nm), L.pct(inp.mu[i], 2), L.pct(Math.sqrt(inp.S[i][i]), 2)].concat(C[i].map(function (c) { return L.fmt(c, 2); }));
    }));
  }

  $('prices').value = sampleText();
  $('load-sample').addEventListener('click', function () { $('prices').value = sampleText(); run(); });
  $('tab-prices').addEventListener('click', function () { setMode('prices'); });
  $('tab-manual').addEventListener('click', function () { setMode('manual'); });
  ['prices', 'manual', 'ppy', 'rho', 'rf', 'lo', 'tv'].forEach(function (id) { $(id).addEventListener('input', run); $(id).addEventListener('change', run); });
  run();
})();
