/* A general SVG chart: lines, bands, bars, labelled dots, reference lines. Returns a string.
   Needs the CSS classes from style.css and pages.css. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./charts.js'));
  else root.Plot = factory(root.Charts);
})(typeof self !== 'undefined' ? self : this, function (Charts) {
  'use strict';

  const esc = Charts.esc, fin = function (x) { return typeof x === 'number' && isFinite(x); };

  function tickText(v, step) {
    const d = step >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(step) - 1e-9));
    return v.toFixed(d);
  }

  /**
   * opts: { width, height, title, xLabel, yLabel, xMin, xMax, yMin, yMax, xFormat, yFormat,
   *   lines:[{points:[[x,y]], cls}], bands:[{upper:[[x,y]], lower:[[x,y]], cls}],
   *   bars:[{x0, x1, y, cls}], dots:[{x, y, label, cls, r}],
   *   vlines:[{x, label, cls}], hlines:[{y, label, cls}] }
   */
  function chart(o) {
    const W = o.width || 720, H = o.height || 340, m = { l: 62, r: 18, t: 14, b: 46 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const see = function (x, y) {
      if (fin(x)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
      if (fin(y)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    };
    (o.lines || []).forEach(function (l) { l.points.forEach(function (p) { see(p[0], p[1]); }); });
    (o.bands || []).forEach(function (b) { b.upper.concat(b.lower).forEach(function (p) { see(p[0], p[1]); }); });
    (o.bars || []).forEach(function (b) { see(b.x0, 0); see(b.x1, b.y); });
    (o.dots || []).forEach(function (d) { see(d.x, d.y); });
    (o.vlines || []).forEach(function (v) { see(v.x, NaN); });
    (o.hlines || []).forEach(function (h) { see(NaN, h.y); });
    if (!fin(x0)) { x0 = 0; x1 = 1; }
    if (!fin(y0)) { y0 = 0; y1 = 1; }
    if (fin(o.xMin)) x0 = o.xMin; if (fin(o.xMax)) x1 = o.xMax;
    if (fin(o.yMin)) y0 = o.yMin; if (fin(o.yMax)) y1 = o.yMax;
    if (x1 - x0 < 1e-12) { x0 -= 0.5; x1 += 0.5; }
    if (y1 - y0 < 1e-12) { y0 -= 0.5; y1 += 0.5; }
    const padY = (y1 - y0) * 0.06;
    if (!fin(o.yMin)) y0 -= padY; if (!fin(o.yMax)) y1 += padY;
    const padX = (x1 - x0) * ((o.dots && o.dots.length && !(o.lines || []).length && !(o.bars || []).length) ? 0.08 : 0);
    if (!fin(o.xMin)) x0 -= padX; if (!fin(o.xMax)) x1 += padX;

    const xt = Charts.niceTicks(x0, x1, 6), yt = Charts.niceTicks(y0, y1, 5);
    const X = function (v) { return m.l + (v - x0) / (x1 - x0) * iw; };
    const Y = function (v) { return m.t + ih - (v - y0) / (y1 - y0) * ih; };
    const xf = o.xFormat || function (v) { return tickText(v, xt.step); };
    const yf = o.yFormat || function (v) { return tickText(v, yt.step); };
    const num = function (v) { return v.toFixed(1); };

    let g = '';
    yt.ticks.forEach(function (v) {
      g += '<line class="tick" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + num(Y(v)) + '" y2="' + num(Y(v)) + '"/>';
      g += '<text x="' + (m.l - 8) + '" y="' + num(Y(v) + 4) + '" text-anchor="end">' + esc(yf(v)) + '</text>';
    });
    xt.ticks.forEach(function (v) {
      g += '<text x="' + num(X(v)) + '" y="' + (H - m.b + 18) + '" text-anchor="middle">' + esc(xf(v)) + '</text>';
    });
    if (y0 < 0 && y1 > 0) g += '<line class="axis" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + num(Y(0)) + '" y2="' + num(Y(0)) + '"/>';
    (o.bands || []).forEach(function (b) {
      const up = b.upper.filter(function (p) { return fin(p[0]) && fin(p[1]); }), lo = b.lower.filter(function (p) { return fin(p[0]) && fin(p[1]); }).reverse();
      const pts = up.concat(lo).map(function (p) { return num(X(p[0])) + ',' + num(Y(p[1])); }).join(' ');
      g += '<polygon class="' + (b.cls || 'band-fan') + '" points="' + pts + '"/>';
    });
    (o.bars || []).forEach(function (b) {
      const w = Math.max(1, X(b.x1) - X(b.x0) - 1);
      g += '<rect class="' + (b.cls || 'bar-h') + '" x="' + num(X(b.x0)) + '" y="' + num(Y(b.y)) + '" width="' + num(w) + '" height="' + num(Math.max(0, Y(0 > y0 ? 0 : y0) - Y(b.y))) + '"/>';
    });
    (o.vlines || []).forEach(function (v) {
      g += '<line class="' + (v.cls || 'vline') + '" x1="' + num(X(v.x)) + '" x2="' + num(X(v.x)) + '" y1="' + m.t + '" y2="' + (m.t + ih) + '"/>';
      if (v.label) g += '<text x="' + num(X(v.x) + 5) + '" y="' + (m.t + 12) + '">' + esc(v.label) + '</text>';
    });
    (o.hlines || []).forEach(function (h) {
      g += '<line class="' + (h.cls || 'vline') + '" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + num(Y(h.y)) + '" y2="' + num(Y(h.y)) + '"/>';
      if (h.label) g += '<text x="' + (W - m.r - 4) + '" y="' + num(Y(h.y) - 5) + '" text-anchor="end">' + esc(h.label) + '</text>';
    });
    (o.lines || []).forEach(function (l) {
      const d = l.points.filter(function (p) { return fin(p[0]) && fin(p[1]); })
        .map(function (p, i) { return (i ? 'L' : 'M') + num(X(p[0])) + ' ' + num(Y(p[1])); }).join('');
      g += '<path class="' + (l.cls || 'line-a') + '" d="' + d + '"/>';
    });
    (o.dots || []).forEach(function (d) {
      g += '<circle class="' + (d.cls || 'dot') + '" cx="' + num(X(d.x)) + '" cy="' + num(Y(d.y)) + '" r="' + (d.r || 5) + '"/>';
      if (d.label) g += '<text class="label-ink" x="' + num(X(d.x) + 8) + '" y="' + num(Y(d.y) + 4) + '">' + esc(d.label) + '</text>';
    });
    if (o.xLabel) g += '<text x="' + (m.l + iw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(o.xLabel) + '</text>';
    if (o.yLabel) g += '<text transform="translate(14 ' + (m.t + ih / 2) + ') rotate(-90)" text-anchor="middle">' + esc(o.yLabel) + '</text>';
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.title || 'Chart') + '">' + g + '</svg>';
  }

  // Histogram bars from a sample: returns { bars, edges } for use in chart().
  function histogram(data, bins, lo, hi) {
    const a = data.filter(fin);
    if (!a.length) return { bars: [], width: 0 };
    lo = fin(lo) ? lo : Math.min.apply(null, a); hi = fin(hi) ? hi : Math.max.apply(null, a);
    if (hi - lo < 1e-12) { lo -= 0.5; hi += 0.5; }
    const w = (hi - lo) / bins, counts = new Array(bins).fill(0);
    a.forEach(function (v) {
      let k = Math.floor((v - lo) / w);
      if (k >= bins) k = bins - 1; if (k < 0) k = 0;
      counts[k]++;
    });
    return { bars: counts.map(function (c, i) { return { x0: lo + i * w, x1: lo + (i + 1) * w, y: c / a.length / w, count: c }; }), width: w };
  }

  return { chart: chart, histogram: histogram };
});
