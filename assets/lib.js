/* Shared numerical and UI helpers for the tools: statistics, linear algebra, seeded random numbers,
   price-file parsing and small HTML builders. No DOM access, so it also runs in Node for the tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Lib = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const L = {};
  const fin = function (x) { return typeof x === 'number' && isFinite(x); };
  L.isFinite = fin;

  /* ---------- random numbers ---------- */
  // mulberry32: small, fast, good enough for simulation; the same seed always gives the same stream.
  L.rng = function (seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  // Standard normal draws by Box-Muller from a uniform generator.
  L.normalSampler = function (rand) {
    let spare = null;
    return function () {
      if (spare !== null) { const s = spare; spare = null; return s; }
      let u = 0;
      while (u === 0) u = rand();
      const v = rand(), r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * Math.PI * v);
      return r * Math.cos(2 * Math.PI * v);
    };
  };

  /* ---------- normal distribution ---------- */
  L.normPdf = function (x) { return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); };
  // Hart / West double precision cumulative normal.
  L.normCdf = function (x) {
    const xabs = Math.abs(x);
    let c;
    if (xabs > 37) c = 0;
    else {
      const e = Math.exp(-xabs * xabs / 2);
      if (xabs < 7.07106781186547) {
        let b = 3.52624965998911e-2 * xabs + 0.700383064443688;
        b = b * xabs + 6.37396220353165; b = b * xabs + 33.912866078383;
        b = b * xabs + 112.079291497871; b = b * xabs + 221.213596169931; b = b * xabs + 220.206867912376;
        c = e * b;
        b = 8.83883476483184e-2 * xabs + 1.75566716318264;
        b = b * xabs + 16.064177579207; b = b * xabs + 86.7807322029461; b = b * xabs + 296.564248779674;
        b = b * xabs + 637.333633378831; b = b * xabs + 793.826512519948; b = b * xabs + 440.413735824752;
        c = c / b;
      } else {
        let b = xabs + 0.65;
        b = xabs + 4 / b; b = xabs + 3 / b; b = xabs + 2 / b; b = xabs + 1 / b;
        c = e / b / 2.506628274631;
      }
    }
    return x > 0 ? 1 - c : c;
  };
  // Inverse normal CDF: Acklam's rational approximation plus one Halley step.
  L.normInv = function (p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const pl = 0.02425;
    let x;
    if (p < pl) {
      const q = Math.sqrt(-2 * Math.log(p));
      x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else if (p <= 1 - pl) {
      const q = p - 0.5, r = q * q;
      x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    } else {
      const q = Math.sqrt(-2 * Math.log(1 - p));
      x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    const e = L.normCdf(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
    return x - u / (1 + x * u / 2);
  };
  // Upper tail probability of a chi-square variable with one degree of freedom.
  L.chi2sf1 = function (x) { return x <= 0 ? 1 : 2 * (1 - L.normCdf(Math.sqrt(x))); };

  /* ---------- statistics ---------- */
  L.sum = function (a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
  L.mean = function (a) { return a.length ? L.sum(a) / a.length : NaN; };
  L.variance = function (a) {
    if (a.length < 2) return NaN;
    const m = L.mean(a); let s = 0;
    for (let i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m);
    return s / (a.length - 1);
  };
  L.std = function (a) { return Math.sqrt(L.variance(a)); };
  // Linear-interpolation quantile (type 7), q in [0, 1].
  L.quantile = function (a, q) {
    if (!a.length) return NaN;
    const s = a.slice().sort(function (x, y) { return x - y; });
    const pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return s[lo] + (s[hi] - s[lo]) * (pos - lo);
  };
  L.cov = function (x, y) {
    const n = x.length;
    if (n < 2 || y.length !== n) return NaN;
    const mx = L.mean(x), my = L.mean(y); let s = 0;
    for (let i = 0; i < n; i++) s += (x[i] - mx) * (y[i] - my);
    return s / (n - 1);
  };
  // Sample covariance matrix of columns (each column an array of observations).
  L.covMatrix = function (cols) {
    return cols.map(function (a) { return cols.map(function (b) { return L.cov(a, b); }); });
  };
  L.corrFromCov = function (S) {
    return S.map(function (row, i) { return row.map(function (v, j) { return v / Math.sqrt(S[i][i] * S[j][j]); }); });
  };
  L.covFromCorr = function (vols, C) {
    return C.map(function (row, i) { return row.map(function (c, j) { return c * vols[i] * vols[j]; }); });
  };

  /* ---------- linear algebra (small dense matrices as arrays of rows) ---------- */
  L.dot = function (a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  L.matVec = function (A, v) { return A.map(function (row) { return L.dot(row, v); }); };
  L.quad = function (w, S) { return L.dot(w, L.matVec(S, w)); };
  // Solve A x = b by Gaussian elimination with partial pivoting; null if A is (numerically) singular.
  L.solve = function (A, b) {
    const n = A.length;
    const M = A.map(function (row, i) { return row.slice().concat([b[i]]); });
    let scale = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) scale = Math.max(scale, Math.abs(A[i][j]));
    if (!(scale > 0)) return null;
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (Math.abs(M[piv][c]) < 1e-13 * scale) return null;
      const t = M[c]; M[c] = M[piv]; M[piv] = t;
      for (let r = c + 1; r < n; r++) {
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let s = M[i][n];
      for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
      x[i] = s / M[i][i];
    }
    return x;
  };
  // Largest eigenvalue of a symmetric positive semi-definite matrix by power iteration.
  L.maxEig = function (S) {
    let v = S.map(function () { return 1; }), lam = 0;
    for (let it = 0; it < 200; it++) {
      const w = L.matVec(S, v), nrm = Math.sqrt(L.dot(w, w));
      if (!(nrm > 0)) return 0;
      v = w.map(function (x) { return x / nrm; });
      const next = L.dot(v, L.matVec(S, v));
      if (Math.abs(next - lam) < 1e-14 * Math.abs(next)) { lam = next; break; }
      lam = next;
    }
    return lam;
  };
  // Euclidean projection of v onto the probability simplex {w >= 0, sum w = 1}.
  L.projectSimplex = function (v) {
    const n = v.length, u = v.slice().sort(function (a, b) { return b - a; });
    let css = 0, rho = 0, theta = 0;
    for (let i = 0; i < n; i++) {
      css += u[i];
      const t = (css - 1) / (i + 1);
      if (u[i] - t > 0) { rho = i; theta = t; }
    }
    return v.map(function (x) { return Math.max(0, x - theta); });
  };

  /* ---------- price files ---------- */
  function splitLine(line, d) { return line.split(d).map(function (s) { return s.trim().replace(/^"|"$/g, ''); }); }
  function toNumber(s, decComma) {
    if (s === '' || s == null) return NaN;
    let t = s.replace(/\s/g, '');
    if (decComma) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
    return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ? parseFloat(t) : NaN;
  }
  function looksLikeDate(s, decComma) {
    if (isNaN(toNumber(s, decComma))) return true;
    return /[\/]|\d-\d|\.\s*\d+\s*\./.test(s);
  }
  /**
   * Parse a table of prices. Accepts a header row or none, an optional first date column, delimiters , ; or tab,
   * and decimal commas when the delimiter is a semicolon. Returns { ok, names, dates, cols, error }.
   */
  L.parsePrices = function (text) {
    const lines = String(text || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (lines.length < 2) return { ok: false, error: 'Need at least two rows of prices.' };
    const first = lines[0];
    const delim = first.indexOf(';') >= 0 ? ';' : first.indexOf('\t') >= 0 ? '\t' : ',';
    const decComma = delim === ';';
    let rows = lines.map(function (l) { return splitLine(l, delim); });
    const width = rows[0].length;
    const probe = rows[0].slice(1).concat(width === 1 ? [rows[0][0]] : []);
    const hasHeader = isNaN(toNumber(rows[0][width === 1 ? 0 : width - 1], decComma));
    let names = null;
    if (hasHeader) { names = rows[0]; rows = rows.slice(1); }
    if (rows.length < 3) return { ok: false, error: 'Need at least three rows of prices.' };
    // The first column is a date column if its first value is not a number and there is more than one column.
    const dateCol = width > 1 && looksLikeDate(rows[0][0], decComma);
    const start = dateCol ? 1 : 0;
    const k = width - start;
    if (k < 1) return { ok: false, error: 'No price columns found.' };
    const cols = []; for (let j = 0; j < k; j++) cols.push([]);
    const dates = [];
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].length !== width) return { ok: false, error: 'Row ' + (i + 1 + (hasHeader ? 1 : 0)) + ' has ' + rows[i].length + ' columns instead of ' + width + '.' };
      if (dateCol) dates.push(rows[i][0]);
      for (let j = 0; j < k; j++) {
        const v = toNumber(rows[i][start + j], decComma);
        if (!(v > 0)) return { ok: false, error: 'Row ' + (i + 1 + (hasHeader ? 1 : 0)) + ': "' + rows[i][start + j] + '" is not a positive price.' };
        cols[j].push(v);
      }
    }
    const nm = names ? names.slice(start) : cols.map(function (_, j) { return k === 1 ? 'Asset' : 'Asset ' + (j + 1); });
    return { ok: true, names: nm, dates: dateCol ? dates : null, cols: cols, rows: rows.length, delimiter: delim };
  };
  // Returns from a price series. kind: 'log' or 'simple'.
  L.returns = function (prices, kind) {
    const r = [];
    for (let i = 1; i < prices.length; i++) r.push(kind === 'simple' ? prices[i] / prices[i - 1] - 1 : Math.log(prices[i] / prices[i - 1]));
    return r;
  };
  // Seeded synthetic daily prices (geometric Brownian motion), used by the sample buttons.
  L.syntheticPrices = function (n, annualMu, annualSigma, seed, start) {
    const z = L.normalSampler(L.rng(seed)), dt = 1 / 252;
    const p = [start || 100];
    for (let i = 1; i < n; i++) {
      p.push(p[i - 1] * Math.exp((annualMu - 0.5 * annualSigma * annualSigma) * dt + annualSigma * Math.sqrt(dt) * z()));
    }
    return p;
  };

  /* ---------- formatting and HTML builders ---------- */
  L.esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  L.fmt = function (x, d) {
    if (!fin(x)) return 'n/a';
    return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  L.pct = function (x, d) { return fin(x) ? L.fmt(x * 100, d == null ? 2 : d) + '%' : 'n/a'; };
  L.kpis = function (items) {
    return '<div class="kpis">' + items.map(function (k) {
      return '<div class="kpi"><div class="v">' + k.v + '</div><div class="l">' + L.esc(k.l) + '</div></div>';
    }).join('') + '</div>';
  };
  // rows: array of arrays of ready HTML strings; the first column is a label, the rest are numbers.
  L.table = function (head, rows) {
    let h = '<table class="table"><thead><tr>' + head.map(function (t, i) { return '<th' + (i ? ' class="num"' : '') + '>' + L.esc(t) + '</th>'; }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr>' + r.map(function (c, i) { return i ? '<td class="num">' + c + '</td>' : '<td>' + c + '</td>'; }).join('') + '</tr>';
    });
    return h + '</tbody></table>';
  };
  L.csvDownload = function (rows) {
    return rows.map(function (r) { return r.map(function (c) { return /[",;\n]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n') + '\n';
  };

  return L;
});
