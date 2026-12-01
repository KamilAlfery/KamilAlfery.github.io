(function () {
  'use strict';
  const L = window.Lib, K = window.Kelly, P = window.Plot;
  const $ = function (id) { return document.getElementById(id); };
  const num = function (id) { const v = parseFloat($(id).value); return isFinite(v) ? v : NaN; };
  let mode = 'bet';
  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }
  function setMode(m) {
    mode = m; $('mode-bet').hidden = m !== 'bet'; $('mode-inv').hidden = m !== 'inv';
    $('tab-bet').setAttribute('aria-selected', String(m === 'bet')); $('tab-inv').setAttribute('aria-selected', String(m === 'inv')); run();
  }

  function run() {
    let fstar, g, gfun, xmax, label;
    if (mode === 'bet') {
      const p = num('p') / 100, b = num('b');
      if (!(p > 0 && p < 1) || !(b > 0)) { warn('Enter a win probability between 0 and 100 % and a positive win per unit.'); return; }
      fstar = K.discrete(p, b); gfun = function (f) { return K.growthDiscrete(p, b, f); }; g = fstar > 0 ? gfun(fstar) : 0;
      xmax = fstar > 0 ? Math.min(0.999, Math.max(2.2 * fstar, 0.1)) : 0.3; label = 'Fraction of wealth staked';
      if (fstar <= 0) { warn(''); $('out').hidden = false; $('kpis').innerHTML = L.kpis([{ v: L.pct(fstar, 1), l: 'Kelly fraction: no edge, so stake nothing' }, { v: L.pct(p * b - (1 - p), 1), l: 'Expected profit per unit staked' }]); $('curve').innerHTML = ''; $('legend').innerHTML = ''; $('sim-wrap').hidden = true; psRun(); return; }
    } else {
      const mu = num('mu') / 100, sg = num('sg') / 100, rf = num('rf') / 100;
      if (!isFinite(mu) || !(sg > 0) || !isFinite(rf)) { warn('Enter an expected return, a positive volatility and a risk-free rate.'); return; }
      fstar = K.continuous(mu, rf, sg); gfun = function (f) { return K.growthContinuous(mu, rf, sg, f); }; g = gfun(Math.max(0, fstar));
      xmax = fstar > 0 ? 2.2 * fstar : 1; label = 'Fraction of wealth in the risky asset';
      if (fstar <= 0) { warn(''); $('out').hidden = false; $('kpis').innerHTML = L.kpis([{ v: L.fmt(fstar, 2), l: 'Kelly fraction: expected return does not beat cash' }]); $('curve').innerHTML = ''; $('legend').innerHTML = ''; $('sim-wrap').hidden = true; psRun(); return; }
    }
    warn(''); $('out').hidden = false;
    const k = [{ v: L.pct(fstar, 1), l: 'Full Kelly fraction' }, { v: L.pct(fstar / 2, 1), l: 'Half Kelly' }, { v: L.pct(g, 2), l: (mode === 'bet' ? 'Growth per bet' : 'Growth per year') + ' at full Kelly' }, { v: L.pct(gfun(fstar / 2) / g, 0), l: 'Share of that growth kept at half Kelly' }];
    $('kpis').innerHTML = L.kpis(k);

    const pts = [];
    for (let i = 0; i <= 120; i++) { const f = xmax * i / 120, v = gfun(f); if (isFinite(v)) pts.push([f * 100, v * 100]); }
    $('curve').innerHTML = P.chart({
      lines: [{ points: pts, cls: 'line-a' }], hlines: [{ y: 0, cls: 'vline' }],
      dots: [{ x: fstar * 100, y: g * 100, cls: 'dot-warm', r: 7, label: 'Kelly' }, { x: fstar * 50, y: gfun(fstar / 2) * 100, cls: 'dot-ink', r: 5, label: 'Half Kelly' }],
      xMin: 0, xLabel: label + ', %', yLabel: 'Expected growth, % ' + (mode === 'bet' ? 'per bet' : 'per year'), title: 'Growth rate against fraction',
      xFormat: function (v) { return v.toFixed(0) + '%'; }, yFormat: function (v) { return v.toFixed(1) + '%'; }
    });
    $('legend').innerHTML = '<span>The curve is flat near its top and falls fast on the right: betting too much is worse than betting too little.</span>';

    if (mode === 'bet') {
      $('sim-wrap').hidden = false;
      const p = num('p') / 100, b = num('b'), rows = [];
      [1, 0.5, 0.25, 1.5, 2].forEach(function (m, i) {
        const f = Math.min(0.999, fstar * m), r = K.simulateBets(p, b, f, 200, 4000, 7 + i);
        rows.push([(m === 1 ? 'Full Kelly' : m < 1 ? m + ' Kelly' : m + ' × Kelly (over-betting)') + ' (' + L.pct(f, 1) + ')', L.fmt(r.median, 2), L.fmt(r.p10, 2) + ' – ' + L.fmt(r.p90, 2), L.pct(r.probDrawdown50, 0), L.pct(r.probBelowStart, 0)]);
      });
      $('sim').innerHTML = L.table(['Stake', 'Median final wealth', '80% of outcomes', 'Chance of a 50% drawdown', 'Chance of ending below the start'], rows);
    } else $('sim-wrap').hidden = true;
    psRun();
  }

  function psRun() {
    const r = K.positionSize(num('acc'), num('risk') / 100, num('entry'), num('stop'));
    if (!r.ok) { $('ps-out').innerHTML = '<p class="status-line warn">Enter a positive account, risk, entry and a stop price different from the entry.</p>'; return; }
    $('ps-out').innerHTML = L.kpis([{ v: L.fmt(r.units, 2), l: 'Units to buy' }, { v: L.fmt(r.cost, 0), l: 'Position value' }, { v: L.pct(r.weight, 1), l: 'Share of the account' }, { v: L.fmt(r.risk, 0), l: 'Loss if the stop is hit' }]) +
      (r.weight > 1 ? '<p class="status-line warn">The position is larger than the account, so it needs leverage.</p>' : '') +
      '<p class="note">The stop is ' + L.pct(r.stopPct, 1) + ' from the entry price.</p>';
  }
  $('tab-bet').addEventListener('click', function () { setMode('bet'); });
  $('tab-inv').addEventListener('click', function () { setMode('inv'); });
  ['p', 'b', 'mu', 'sg', 'rf', 'acc', 'risk', 'entry', 'stop'].forEach(function (id) { $(id).addEventListener('input', run); });
  run();
})();
