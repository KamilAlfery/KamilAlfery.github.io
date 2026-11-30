/* Tiny SVG chart helpers shared by the tools. Everything returns strings. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Charts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  // "Nice" tick positions covering [min, max] with roughly `count` ticks.
  function niceTicks(min, max, count) {
    if (!(max > min)) { max = min + 1; }
    const span = max - min;
    const rough = span / Math.max(1, count);
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const f = rough / pow;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
    const start = Math.ceil(min / step - 1e-9) * step;
    const ticks = [];
    for (let v = start; v <= max + step * 1e-9; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return { ticks: ticks, step: step };
  }

  function fmtTick(v, step) {
    const decimals = step >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(step) - 1e-9));
    return v.toFixed(decimals);
  }

  /**
   * Line chart.
   * opts: { width, height, series:[{name, cls, points:[[x,y],...]}], xLabel, yLabel,
   *         vlines:[{x,label}], dots:[{x,y}], xFormat, yFormat, title }
   */
  function lineChart(opts) {
    const W = opts.width || 720, H = opts.height || 340;
    const m = { l: 62, r: 16, t: 14, b: 46 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;

    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    opts.series.forEach(function (s) {
      s.points.forEach(function (p) {
        if (isFinite(p[0]) && isFinite(p[1])) {
          xmin = Math.min(xmin, p[0]); xmax = Math.max(xmax, p[0]);
          ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]);
        }
      });
    });
    if (!isFinite(xmin)) { xmin = 0; xmax = 1; ymin = 0; ymax = 1; }
    if (opts.yMin !== undefined) ymin = opts.yMin;
    if (opts.yMax !== undefined) ymax = opts.yMax;
    if (ymax - ymin < 1e-12) { ymax = ymin + 1; }
    const pad = (ymax - ymin) * 0.06;
    const y0 = opts.yMin !== undefined ? ymin : ymin - (ymin < 0 ? pad : 0);
    const y1 = ymax + pad;

    const xt = niceTicks(xmin, xmax, 6), yt = niceTicks(y0, y1, 5);
    const X = function (v) { return m.l + (v - xmin) / (xmax - xmin || 1) * iw; };
    const Y = function (v) { return m.t + ih - (v - y0) / (y1 - y0 || 1) * ih; };
    const xf = opts.xFormat || function (v) { return fmtTick(v, xt.step); };
    const yf = opts.yFormat || function (v) { return fmtTick(v, yt.step); };

    let g = '';
    yt.ticks.forEach(function (v) {
      g += '<line class="tick" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>';
      g += '<text x="' + (m.l - 8) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + esc(yf(v)) + '</text>';
    });
    xt.ticks.forEach(function (v) {
      g += '<text x="' + X(v) + '" y="' + (H - m.b + 18) + '" text-anchor="middle">' + esc(xf(v)) + '</text>';
    });
    if (y0 < 0 && y1 > 0) g += '<line class="axis" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
    (opts.vlines || []).forEach(function (v) {
      g += '<line class="vline" x1="' + X(v.x) + '" x2="' + X(v.x) + '" y1="' + m.t + '" y2="' + (m.t + ih) + '"/>';
      if (v.label) g += '<text x="' + (X(v.x) + 5) + '" y="' + (m.t + 12) + '">' + esc(v.label) + '</text>';
    });
    opts.series.forEach(function (s) {
      const d = s.points.filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); })
        .map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join('');
      g += '<path class="' + s.cls + '" d="' + d + '"/>';
    });
    (opts.dots || []).forEach(function (p) {
      g += '<circle class="dot" cx="' + X(p.x) + '" cy="' + Y(p.y) + '" r="5"/>';
    });
    if (opts.xLabel) g += '<text x="' + (m.l + iw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(opts.xLabel) + '</text>';
    if (opts.yLabel) g += '<text transform="translate(14 ' + (m.t + ih / 2) + ') rotate(-90)" text-anchor="middle">' + esc(opts.yLabel) + '</text>';

    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.title || 'Chart') + '">' + g + '</svg>';
  }

  return { esc: esc, niceTicks: niceTicks, lineChart: lineChart };
});
