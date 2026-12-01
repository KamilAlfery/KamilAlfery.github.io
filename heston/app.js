(function () {
  'use strict';
  const L = window.Lib, H = window.Heston, O = window.Options, P = window.Plot;
  const $ = function (id) { return document.getElementById(id); };
  const num = function (id) { const v = parseFloat($(id).value); return isFinite(v) ? v : NaN; };
  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }
  const PRESETS = {
    'Equity-like': { rho: -0.7, xi: 0.5, kappa: 2, vol0: 20, volL: 20 },
    'No correlation': { rho: 0, xi: 0.6, kappa: 2, vol0: 20, volL: 20 },
    'Positive correlation': { rho: 0.6, xi: 0.5, kappa: 2, vol0: 20, volL: 20 },
    'Black–Scholes limit': { rho: 0, xi: 0.05, kappa: 2, vol0: 20, volL: 20 },
    'Stressed market': { rho: -0.8, xi: 1.0, kappa: 1.5, vol0: 40, volL: 25 }
  };

  function read() {
    const v0 = Math.pow(num('vol0') / 100, 2), th = Math.pow(num('volL') / 100, 2);
    return { S: num('S'), K: num('K'), T: num('T'), type: $('type').value, r: num('r') / 100, q: (num('q') || 0) / 100, v0: v0, theta: th, kappa: num('kappa'), xi: num('xi'), rho: num('rho') };
  }
  let params = null;

  function run() {
    const p = read();
    if (!(p.S > 0) || !(p.K > 0) || !(p.T >= 0.05) || !isFinite(p.r) || !(p.v0 > 0) || !(p.theta > 0) || !(p.kappa > 0) || !(p.xi >= 0.05) || !(Math.abs(p.rho) < 1)) {
      warn('Check the inputs: prices, time and volatilities must be positive, the volatility of volatility at least 0.05 and the correlation strictly between −1 and 1.'); return;
    }
    warn(''); $('out').hidden = false; params = p;
    const pr = H.price(p), F = p.S * Math.exp((p.r - p.q) * p.T);
    const iv = O.impliedVol({ S: p.S, K: p.K, T: p.T, r: p.r, q: p.q, price: pr, type: p.type });
    const bs = O.bsm({ S: p.S, K: p.K, T: p.T, r: p.r, q: p.q, sigma: Math.sqrt(p.v0), type: p.type }).price;
    $('kpis').innerHTML = L.kpis([{ v: L.fmt(pr, 4), l: 'Heston price' }, { v: iv ? L.pct(iv, 2) : 'n/a', l: 'Implied volatility of that price' }, { v: L.fmt(bs, 4), l: 'Black–Scholes price at today’s volatility' }, { v: L.fmt(pr - bs, 4), l: 'Difference' }]);
    const fel = H.feller(p);
    $('feller').className = 'status-line' + (fel < 0 ? ' warn' : '');
    $('feller').textContent = fel >= 0 ? 'Feller condition holds (2κθ − ξ² = ' + L.fmt(fel, 3) + '): the variance never reaches zero.' : 'Feller condition is violated (2κθ − ξ² = ' + L.fmt(fel, 3) + '): the variance can touch zero. The price is still computed correctly.';

    const Ks = []; for (let k = 0.7; k <= 1.3001; k += 0.025) Ks.push(+(p.S * k).toFixed(6));
    const sm = H.smile(p, Ks).filter(function (x) { return x.iv; });
    const flat = H.flatEquivalent(p);
    $('smile').innerHTML = P.chart({
      lines: [{ points: sm.map(function (x) { return [x.K, x.iv * 100]; }), cls: 'line-a' }, { points: [[Ks[0], flat * 100], [Ks[Ks.length - 1], flat * 100]], cls: 'line-ink' }],
      vlines: [{ x: F, label: 'Forward', cls: 'vline-ink' }], xLabel: 'Strike', yLabel: 'Implied volatility, %', title: 'Implied volatility smile',
      xFormat: function (v) { return v.toFixed(0); }, yFormat: function (v) { return v.toFixed(0) + '%'; }
    });
    $('legend').innerHTML = '<span><i class="swatch" style="background:var(--accent)"></i>Heston implied volatility</span><span><i class="swatch ink"></i>Flat Black–Scholes volatility (' + L.pct(flat, 1) + ', the average over the life of the option)</span>';
    const pick = [0.8, 0.9, 1, 1.1, 1.2].map(function (m) { return +(p.S * m).toFixed(6); });
    const s2 = H.smile(p, pick);
    $('tbl').innerHTML = L.table(['Strike', (p.type === 'put' ? 'Put' : 'Call') + ' price', 'Implied volatility'], s2.map(function (x) { return [L.fmt(x.K, 2) + ' (' + L.fmt(x.K / p.S * 100, 0) + '%)', L.fmt(p.type === 'put' ? x.put : x.call, 4), x.iv ? L.pct(x.iv, 2) : 'n/a']; }));
    $('mc-out').innerHTML = '';
  }

  function mc() {
    if (!params) return;
    const b = $('mc'); b.disabled = true; $('mc-out').textContent = 'Simulating…';
    setTimeout(function () {
      const r = H.monteCarlo(params, { paths: 20000, steps: 100, seed: 1 }), an = H.price(params), z = (r.price - an) / r.se;
      $('mc-out').innerHTML = L.kpis([{ v: L.fmt(an, 4), l: 'Exact (integration)' }, { v: L.fmt(r.price, 4) + ' ± ' + L.fmt(r.se, 4), l: 'Monte Carlo (± 1 standard error)' }, { v: L.fmt(z, 1), l: 'Gap in standard errors' }]) +
        '<p class="note">' + (Math.abs(z) <= 3 ? 'The two agree within simulation noise. The time-step discretisation adds a small bias.' : 'The gap is larger than noise: with a large ξ and a violated Feller condition the Euler scheme is biased; more steps would reduce it.') + '</p>';
      b.disabled = false;
    }, 20);
  }

  const box = $('presets');
  box.innerHTML = Object.keys(PRESETS).map(function (k) { return '<button type="button" class="btn small" data-k="' + L.esc(k) + '">' + L.esc(k) + '</button>'; }).join(' ');
  box.addEventListener('click', function (ev) {
    const b = ev.target.closest('button[data-k]'); if (!b) return;
    const pr = PRESETS[b.dataset.k]; Object.keys(pr).forEach(function (k) { $(k).value = pr[k]; }); run();
  });
  ['S', 'K', 'T', 'type', 'r', 'q', 'vol0', 'volL', 'kappa', 'xi', 'rho'].forEach(function (id) { $(id).addEventListener('input', run); $(id).addEventListener('change', run); });
  $('mc').addEventListener('click', mc);
  run();
})();
