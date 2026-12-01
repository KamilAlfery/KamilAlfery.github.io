(function () {
  'use strict';
  const L = window.Lib, B = window.Bonds, P = window.Plot;
  const $ = function (id) { return document.getElementById(id); };
  const num = function (id) { const v = parseFloat($(id).value); return isFinite(v) ? v : NaN; };
  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }

  function run() {
    const mode = $('mode').value;
    $('f-yield').hidden = mode !== 'yield'; $('f-price').hidden = mode !== 'price';
    const face = num('face'), c = num('coupon') / 100, f = parseInt($('freq').value, 10), yrs = num('years');
    if (!(face > 0) || !(c >= 0) || !(yrs >= 1 / f) || yrs > 100) { warn('Check the face value, the coupon and the maturity (at least one coupon period).'); return; }
    const cf = B.cashflows(face, c, f, yrs);
    let y, p;
    if (mode === 'yield') { y = num('yield') / 100; if (!isFinite(y) || y <= -f) { warn('Enter a yield.'); return; } p = B.price(cf, y, f); }
    else { p = num('price'); if (!(p > 0)) { warn('Enter a positive price.'); return; } y = B.ytm(cf, p, f); if (!isFinite(y)) { warn('No yield matches that price. Check that it is positive and not absurdly high.'); return; } }
    warn(''); $('out').hidden = false;
    const r = B.risk(cf, y, f);
    $('kpis').innerHTML = L.kpis([{ v: L.fmt(p, 2), l: 'Price' }, { v: L.pct(y, 3), l: 'Yield to maturity' }, { v: L.fmt(r.modified, 2), l: 'Modified duration' }, { v: L.fmt(r.dv01, 3), l: 'DV01 (price change per 1 bp)' }]);
    $('measures').innerHTML = L.table(['Measure', 'Value'], [
      ['Price as % of face value', L.fmt(p / face * 100, 2) + '%'], ['Status', p > face * 1.00005 ? 'Premium (above face value)' : p < face * 0.99995 ? 'Discount (below face value)' : 'At par'],
      ['Current yield', L.pct(face * c / p, 3)], ['Macaulay duration (years)', L.fmt(r.macaulay, 3)], ['Modified duration', L.fmt(r.modified, 3)], ['Convexity', L.fmt(r.convexity, 2)], ['Total coupons until maturity', L.fmt(face * c * yrs, 2)]]);

    const lo = Math.max(-0.02, y - 0.05), hi = y + 0.06, pts = [], tan = [];
    for (let i = 0; i <= 100; i++) { const x = lo + (hi - lo) * i / 100; pts.push([x * 100, B.price(cf, x, f)]); }
    [lo, hi].forEach(function (x) { tan.push([x * 100, r.price * (1 - r.modified * (x - y))]); });
    $('curve').innerHTML = P.chart({
      lines: [{ points: tan, cls: 'line-warm-thin' }, { points: pts, cls: 'line-a' }], dots: [{ x: y * 100, y: p, cls: 'dot-warm', r: 7, label: 'Now' }],
      yMin: Math.min(p * 0.7, B.price(cf, hi, f) * 0.95), yMax: B.price(cf, lo, f) * 1.02, xLabel: 'Yield, % per year', yLabel: 'Price', title: 'Price-yield curve',
      xFormat: function (v) { return v.toFixed(1) + '%'; }, yFormat: function (v) { return v.toFixed(0); }
    });
    $('legend').innerHTML = '<span><i class="swatch" style="background:var(--accent)"></i>Exact price</span><span><i class="swatch" style="background:var(--warm)"></i>Straight-line estimate from duration</span>';

    const rows = [-0.02, -0.01, -0.005, 0.005, 0.01, 0.02].map(function (dy) {
      const s = B.shift(cf, y, f, dy), ch = function (v) { return (v / p - 1) * 100; };
      return [(dy > 0 ? '+' : '−') + Math.abs(dy * 1e4).toFixed(0) + ' bp', L.fmt(s.exact, 2), L.fmt(ch(s.exact), 2) + '%', L.fmt(s.duration, 2), L.fmt(s.second, 2), L.fmt(s.second - s.exact, 3)];
    });
    $('shift').innerHTML = L.table(['Yield change', 'Exact price', 'Exact change', 'Duration only', 'Duration + convexity', 'Error of the last'], rows);

    const crows = cf.slice(0, 40).map(function (x, i) { const pv = x.cf / Math.pow(1 + y / f, (i + 1)); return [L.fmt(x.t, 2) + ' years', L.fmt(x.cf, 2), L.fmt(pv, 2), L.pct(pv / p, 1)]; });
    $('cf').innerHTML = L.table(['Time', 'Cash flow', 'Present value', 'Share of price'], crows) + (cf.length > 40 ? '<p class="note">Only the first 40 payments are shown.</p>' : '');
  }
  ['face', 'coupon', 'freq', 'years', 'mode', 'yield', 'price'].forEach(function (id) { $(id).addEventListener('input', run); $(id).addEventListener('change', run); });
  run();
})();
