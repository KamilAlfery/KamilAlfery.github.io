(function () {
  'use strict';
  const L = window.Lib, B = window.Binomial, O = window.Options, P = window.Plot;
  const $ = function (id) { return document.getElementById(id); };
  const num = function (id) { const v = parseFloat($(id).value); return isFinite(v) ? v : NaN; };
  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }

  function treeSvg(nodes) {
    const W = 720, H = 360, n = nodes.length - 1, mx = 56, dy = H / (n + 1.4), bw = 78, bh = 38;
    const X = function (i) { return mx + i * (W - 2 * mx - bw) / n; }, Y = function (i, j) { return H / 2 + (i - 2 * j) * dy / 2; };
    let g = '';
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      [j + 1, j].forEach(function (jj) { g += '<line class="tick" x1="' + (X(i) + bw) + '" y1="' + Y(i, j) + '" x2="' + X(i + 1) + '" y2="' + Y(i + 1, jj) + '"/>'; });
    }
    for (let i = 0; i <= n; i++) for (let j = 0; j <= i; j++) {
      const nd = nodes[i][j], x = X(i), y = Y(i, j);
      g += '<rect class="node' + (nd.ex ? ' ex' : '') + '" x="' + x + '" y="' + (y - bh / 2) + '" width="' + bw + '" height="' + bh + '" rx="6"/>';
      g += '<text class="label-ink" x="' + (x + bw / 2) + '" y="' + (y - 3) + '" text-anchor="middle">' + nd.S.toFixed(2) + '</text>';
      g += '<text x="' + (x + bw / 2) + '" y="' + (y + 13) + '" text-anchor="middle">' + nd.V.toFixed(2) + '</text>';
    }
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Binomial tree with four steps">' + g + '</svg>';
  }

  function run() {
    const o = { S: num('S'), K: num('K'), T: num('T'), r: num('r') / 100, q: (num('q') || 0) / 100, sigma: num('sigma') / 100, type: $('type').value, style: $('style').value, N: Math.round(num('N')) };
    if (!(o.S > 0) || !(o.K > 0) || !(o.T > 0) || !(o.sigma > 0) || !isFinite(o.r) || !(o.N >= 1 && o.N <= 2000)) { warn('Check the inputs: price, strike, time and volatility must be positive and the number of steps between 1 and 2000.'); return; }
    const res = B.price(o);
    if (!res.ok) { warn(res.reason); return; }
    const ref = O.bsm(o), eu = B.price(Object.assign({}, o, { style: 'european' })), am = B.price(Object.assign({}, o, { style: 'american' }));
    warn(''); $('out').hidden = false;
    const intr = o.type === 'call' ? Math.max(o.S - o.K, 0) : Math.max(o.K - o.S, 0);
    $('kpis').innerHTML = L.kpis([{ v: L.fmt(res.price, 4), l: 'Tree price (' + o.style + ')' }, { v: L.fmt(res.delta, 3), l: 'Delta' }, { v: L.fmt(res.gamma, 4), l: 'Gamma' }, { v: L.fmt(intr, 2), l: 'Intrinsic value now' }]);
    $('cmp').innerHTML = L.table(['', 'Price'], [
      ['Black–Scholes (European, exact)', L.fmt(ref.price, 4)], ['Binomial, European', L.fmt(eu.price, 4)], ['Binomial, American', L.fmt(am.price, 4)],
      ['Early exercise premium (American − European)', L.fmt(am.price - eu.price, 4)],
      ['Up factor u / down factor d / probability p', L.fmt(res.u, 4) + ' / ' + L.fmt(res.d, 4) + ' / ' + L.fmt(res.p, 4)]]);

    const small = B.price(Object.assign({}, o, { N: 4 }));
    $('tree').innerHTML = small.ok ? treeSvg(small.nodes) : '<p class="note">The four-step tree is not valid for these inputs (risk-neutral probability outside [0, 1]).</p>';

    const list = [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 400, 500].filter(function (x) { return true; });
    const c = B.convergence(Object.assign({}, o, { style: 'european' }), list).filter(function (x) { return isFinite(x.price); });
    $('conv').innerHTML = P.chart({
      lines: [{ points: c.map(function (x) { return [x.N, x.price]; }), cls: 'line-a' }, { points: [[5, ref.price], [500, ref.price]], cls: 'line-ink' }],
      dots: c.map(function (x) { return { x: x.N, y: x.price, cls: 'dot', r: 3 }; }), xMin: 0, xMax: 500, xLabel: 'Number of steps', yLabel: 'European option price', title: 'Convergence',
      yFormat: function (v) { return v.toFixed(2); }
    });
    $('conv-note').innerHTML = 'Dark line: Black&ndash;Scholes. With ' + c[c.length - 1].N + ' steps the tree is ' + L.fmt(Math.abs(c[c.length - 1].price - ref.price), 4) + ' away.';

    const showB = o.style === 'american';
    $('bd-wrap').hidden = !showB;
    if (showB) {
      const a = B.price(Object.assign({}, o, { N: Math.min(o.N, 400) })), pts = [];
      a.boundary.forEach(function (v, i) { if (!isNaN(v)) pts.push([i * a.dt, v]); });
      if (pts.length > 1) {
        $('bd-note').textContent = o.type === 'put' ? 'If the stock is below the line on a given date, exercising the put at once beats waiting. The line looks jagged because the stock can only take the discrete values of the tree; the true boundary is smooth.' : 'If the stock is above the line on a given date, exercising the call at once beats waiting.';
        $('bd').innerHTML = P.chart({ lines: [{ points: pts, cls: 'line-b' }], hlines: [{ y: o.K, label: 'Strike', cls: 'vline' }], xMin: 0, xMax: o.T, xLabel: 'Time (years)', yLabel: 'Critical stock price', title: 'Early exercise boundary', yFormat: function (v) { return v.toFixed(0); } });
      } else { $('bd-note').textContent = 'With these inputs it is never optimal to exercise early, so there is no boundary: the American option costs the same as the European one.'; $('bd').innerHTML = ''; }
    }
  }
  ['type', 'style', 'S', 'K', 'T', 'r', 'q', 'sigma', 'N'].forEach(function (id) { $(id).addEventListener('input', run); $(id).addEventListener('change', run); });
  run();
})();
