(function () {
  'use strict';

  const D = window.Divergences, C = window.Charts;
  const esc = C.esc;
  const $ = function (id) { return document.getElementById(id); };
  const N = 5;

  const PRESETS = {
    'Same shape': { p: [10, 20, 40, 20, 10], q: [10, 20, 40, 20, 10] },
    'Shifted': { p: [10, 20, 40, 20, 10], q: [4, 10, 26, 36, 24] },
    'Heavier tail': { p: [5, 20, 50, 20, 5], q: [22, 14, 28, 14, 22] },
    'Q misses an outcome': { p: [10, 20, 40, 20, 10], q: [0, 25, 45, 25, 5] },
    'Almost disjoint': { p: [40, 40, 10, 5, 5], q: [3, 4, 10, 40, 43] }
  };

  const state = { p: PRESETS['Shifted'].p.slice(), q: PRESETS['Shifted'].q.slice(), alpha: 0.5, gen: 'kl' };

  // ---------- two distributions ----------

  function buildGrid() {
    let h = '<div class="head"></div><div class="head">P weight</div><div class="head">Q weight</div>';
    for (let i = 0; i < N; i++) {
      h += '<div class="idx">' + (i + 1) + '</div>' +
        '<input type="range" min="0" max="100" step="1" data-d="p" data-i="' + i + '" aria-label="P weight of outcome ' + (i + 1) + '">' +
        '<input type="range" min="0" max="100" step="1" data-d="q" data-i="' + i + '" aria-label="Q weight of outcome ' + (i + 1) + '">';
    }
    $('dist-grid').innerHTML = h;
    $('dist-grid').addEventListener('input', function (ev) {
      const t = ev.target;
      if (!t.dataset || !t.dataset.d) return;
      state[t.dataset.d][+t.dataset.i] = +t.value;
      renderDist();
    });
    $('presets').innerHTML = Object.keys(PRESETS).map(function (k) {
      return '<button type="button" class="btn small" data-preset="' + esc(k) + '" aria-pressed="false">' + esc(k) + '</button>';
    }).join('');
    $('presets').addEventListener('click', function (ev) {
      const b = ev.target.closest('button[data-preset]');
      if (!b) return;
      const pr = PRESETS[b.dataset.preset];
      state.p = pr.p.slice(); state.q = pr.q.slice();
      syncSliders(); renderDist();
      Array.prototype.forEach.call($('presets').children, function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    });
    $('presets').children[1].setAttribute('aria-pressed', 'true');
    syncSliders();
  }

  function syncSliders() {
    document.querySelectorAll('#dist-grid input').forEach(function (el) { el.value = state[el.dataset.d][+el.dataset.i]; });
  }

  function barsChart(p, q) {
    const W = 560, H = 300, m = { l: 44, r: 10, t: 12, b: 34 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const ymax = Math.max(0.1, Math.ceil(Math.max.apply(null, p.concat(q)) * 20) / 20);
    const Y = function (v) { return m.t + ih - v / ymax * ih; };
    const slot = iw / N, bw = slot * 0.34;
    let g = '';
    const ticks = C.niceTicks(0, ymax, 4);
    ticks.ticks.forEach(function (t) {
      g += '<line class="tick" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(t) + '" y2="' + Y(t) + '"/>';
      g += '<text x="' + (m.l - 6) + '" y="' + (Y(t) + 4) + '" text-anchor="end">' + Math.round(t * 100) + '%</text>';
    });
    for (let i = 0; i < N; i++) {
      const cx = m.l + slot * (i + 0.5);
      g += '<rect class="bar-p" x="' + (cx - bw - 2) + '" y="' + Y(p[i]) + '" width="' + bw + '" height="' + (m.t + ih - Y(p[i])) + '"/>';
      g += '<rect class="bar-q" x="' + (cx + 2) + '" y="' + Y(q[i]) + '" width="' + bw + '" height="' + (m.t + ih - Y(q[i])) + '"/>';
      g += '<text x="' + cx + '" y="' + (H - 12) + '" text-anchor="middle">' + (i + 1) + '</text>';
    }
    g += '<line class="axis" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (m.t + ih) + '" y2="' + (m.t + ih) + '"/>';
    const desc = 'P: ' + p.map(function (x) { return (x * 100).toFixed(0) + '%'; }).join(', ') + '. Q: ' + q.map(function (x) { return (x * 100).toFixed(0) + '%'; }).join(', ');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Bars of the two distributions. ' + esc(desc) + '">' + g + '</svg>';
  }

  function num(x) {
    if (x === Infinity) return '<span class="inf">infinite</span>';
    if (!isFinite(x)) return 'n/a';
    return x.toFixed(4);
  }

  function renderDist() {
    const p = D.normalize(state.p), q = D.normalize(state.q);
    $('bars').innerHTML = barsChart(p, q);
    const rows = Object.keys(D.GENERATORS).map(function (key) {
      const g = D.GENERATORS[key];
      const sym = key === 'tv' || key === 'js' || key === 'hell';
      if (key === 'rkl') return '';  // reverse KL is KL with the arguments swapped, shown through the two columns
      return '<tr><th scope="row" style="font-weight:500;color:var(--ink);font-size:0.97rem">' + esc(g.name) + '</th><td>' + esc(g.formula) + '</td>' +
        '<td class="num">' + num(D.divergence(key, p, q)) + '</td><td class="num">' + num(D.divergence(key, q, p)) + '</td></tr>';
    }).join('');
    document.querySelector('#div-table tbody').innerHTML = rows;
    const a = state.alpha;
    $('alpha-out').textContent = a.toFixed(1);
    $('alpha-val').innerHTML = 'D<sub>α</sub>(P‖Q) = ' + num(D.alphaDiv(p, q, a)) + ', D<sub>α</sub>(Q‖P) = ' + num(D.alphaDiv(q, p, a));
    renderGenerator(p, q);
  }

  function renderGenerator(p, q) {
    const key = state.gen;
    const g = D.GENERATORS[key];
    const xs = Array.from({ length: 241 }, function (_, i) { return 0.02 + i * 0.0125; });
    const pts = xs.map(function (t) { return [t, g.f(t)]; }).filter(function (pt) { return isFinite(pt[1]); });
    const ratios = [];
    let off = 0;
    for (let i = 0; i < N; i++) {
      if (q[i] > 0 && p[i] > 0) {
        const t = p[i] / q[i];
        if (t <= 3.02 && t >= 0.02) ratios.push({ x: t, y: g.f(t) }); else off++;
      }
    }
    $('gen-chart').innerHTML = C.lineChart({
      series: [{ name: 'f', cls: 'line-a', points: pts }], xLabel: 'Likelihood ratio t = p / q', yLabel: 'f(t)',
      vlines: [{ x: 1, label: 't = 1' }], dots: ratios,
      yMin: Math.min(0, Math.min.apply(null, pts.map(function (x) { return x[1]; }))), yMax: Math.min(3, Math.max(1, Math.max.apply(null, pts.map(function (x) { return x[1]; })))),
      title: 'Generator ' + g.name
    });
    $('gen-note').textContent = g.formula + '. It is convex and equals zero at t = 1, which is why the divergence is zero only when P and Q agree.' +
      (off ? ' ' + off + ' ratio' + (off > 1 ? 's lie' : ' lies') + ' outside the chart range or involve a zero probability.' : '');
  }

  // ---------- the market ----------

  const market = { r: 2, ret: [-30, 10, 50], p: [15, 30, 55], strike: 120 };

  function buildMarket() {
    let h = '<div class="field"><label for="m-r">Risk-free return (%)</label><input type="number" id="m-r" step="0.1" value="' + market.r + '"></div>' +
      '<div class="field"><label for="m-k">Call strike (% of today’s price)</label><input type="number" id="m-k" step="1" min="0" value="' + market.strike + '"></div>';
    for (let i = 0; i < 3; i++) {
      h += '<div class="field"><label for="m-ret' + i + '">State ' + (i + 1) + ', stock return (%)</label><input type="number" id="m-ret' + i + '" step="1" value="' + market.ret[i] + '"></div>';
    }
    for (let i = 0; i < 3; i++) {
      h += '<div class="field"><label for="m-p' + i + '">State ' + (i + 1) + ', probability P (%)</label><input type="number" id="m-p' + i + '" step="1" min="0" value="' + market.p[i] + '"></div>';
    }
    $('market-inputs').innerHTML = h;
    $('market-inputs').addEventListener('input', function () {
      const v = function (id) { return parseFloat($(id).value); };
      market.r = v('m-r'); market.strike = v('m-k');
      for (let i = 0; i < 3; i++) { market.ret[i] = v('m-ret' + i); market.p[i] = v('m-p' + i); }
      renderMarket();
    });
  }

  function renderMarket() {
    const msg = $('market-msg'), body = document.querySelector('#market-table tbody');
    const ok = isFinite(market.r) && isFinite(market.strike) && market.ret.every(isFinite) && market.p.every(function (x) { return isFinite(x) && x >= 0; });
    if (!ok || market.p.reduce(function (a, b) { return a + b; }, 0) <= 0) {
      msg.textContent = 'Enter a number for every field. Probabilities cannot be negative and must not all be zero.';
      body.innerHTML = ''; return;
    }
    const p = D.normalize(market.p);
    const R = market.ret.map(function (x) { return 1 + x / 100; });
    const r = market.r / 100, K = market.strike / 100;
    if (R.some(function (x) { return x <= 0; })) { msg.textContent = 'A stock return cannot be below −100%.'; body.innerHTML = ''; return; }
    for (let i = 0; i < 3; i++) $('q' + (i + 1) + 'h').textContent = 'State ' + (i + 1) + ' (' + (market.ret[i] >= 0 ? '+' : '') + market.ret[i] + '%)';
    $('price-h').textContent = 'Call price, strike ' + market.strike + '%';
    const call = function (x) { return Math.max(x - K, 0); };

    const rows = [];
    const pPrice = D.priceUnder(p, R, r, call);
    rows.push('<tr><th scope="row" style="font-weight:500;color:var(--ink);font-size:0.97rem">Real-world P</th>' + p.map(function (x) { return '<td class="num">' + (x * 100).toFixed(2) + '%</td>'; }).join('') +
      '<td class="num"></td><td class="num">' + pPrice.toFixed(4) + '</td></tr>');

    const prices = [];
    const names = { kl: 'Minimal KL(Q‖P), the Esscher measure', rkl: 'Minimal KL(P‖Q)', hell: 'Minimal squared Hellinger', chi2: 'Minimal χ²' };
    let firstError = '';
    ['kl', 'rkl', 'hell', 'chi2'].forEach(function (key) {
      const res = D.minimalMeasure({ p: p, R: R, r: r }, key);
      if (!res.ok) {
        if (!firstError && res.reason === 'arbitrage') firstError = res.message;
        rows.push('<tr><th scope="row" style="font-weight:500;color:var(--ink);font-size:0.97rem">' + esc(names[key]) + '</th><td colspan="5" class="note">' + esc(res.message || 'No solution.') + '</td></tr>');
        return;
      }
      const price = D.priceUnder(res.q, R, r, call);
      prices.push(price);
      rows.push('<tr><th scope="row" style="font-weight:500;color:var(--ink);font-size:0.97rem">' + esc(names[key]) + '</th>' + res.q.map(function (x) { return '<td class="num">' + (x * 100).toFixed(2) + '%</td>'; }).join('') +
        '<td class="num">' + res.divergence.toFixed(5) + '</td><td class="num">' + price.toFixed(4) + '</td></tr>');
    });
    body.innerHTML = rows.join('');
    msg.textContent = firstError;
    $('market-note').textContent = prices.length > 1
      ? 'Prices of the call under these measures range from ' + Math.min.apply(null, prices).toFixed(4) + ' to ' + Math.max.apply(null, prices).toFixed(4) +
        '. The real-world price in the first row is not an arbitrage-free price. It ignores risk and is shown only for comparison.'
      : '';
  }

  // ---------- start ----------

  function init() {
    buildGrid();
    $('gen').innerHTML = Object.keys(D.GENERATORS).map(function (k) { return '<option value="' + k + '">' + esc(D.GENERATORS[k].name) + '</option>'; }).join('');
    $('gen').addEventListener('change', function (ev) { state.gen = ev.target.value; renderDist(); });
    $('alpha').addEventListener('input', function (ev) { state.alpha = parseFloat(ev.target.value); renderDist(); });
    buildMarket();
    renderDist();
    renderMarket();
  }
  init();
})();
