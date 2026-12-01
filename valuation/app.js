(function () {
  'use strict';

  const V = window.Valuation, esc = window.Charts.esc;
  const $ = function (id) { return document.getElementById(id); };
  const BAND = 0.15;

  function num(id) { const s = $(id).value.trim(); if (s === '') return NaN; const v = parseFloat(s); return isFinite(v) ? v : NaN; }
  function pct(id) { const v = num(id); return isFinite(v) ? v / 100 : NaN; }

  function fmt(x, d) {
    if (!isFinite(x)) return 'n/a';
    return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  const fmtPct = function (x, d) { return isFinite(x) ? fmt(x * 100, d == null ? 1 : d) + '%' : 'n/a'; };
  const fmtX = function (x) { return isFinite(x) ? fmt(x, 2) + '×' : 'n/a'; };

  function read() {
    return {
      price: num('price'), shares: num('shares'), revenue: num('revenue'), ebitda: num('ebitda'),
      netIncome: num('ni'), fcf: num('fcf'), debt: num('debt') || 0, cash: num('cash') || 0,
      equity: num('equity'), dps: num('dps'),
      rf: pct('rf'), beta: num('beta'), erp: pct('erp'), kd: pct('kd'), tax: pct('tax'), waccOver: pct('wacc-over'),
      g1: pct('g1'), years: Math.round(num('years')), gT: pct('gT'), fade: $('fade').value === '1',
      gd: pct('gd'), gg: num('gg'), peerPe: num('peer-pe'), peerEv: num('peer-ev'), peerPb: num('peer-pb'), aaa: num('aaa')
    };
  }

  function compute(x) {
    const r = V.ratios(x);
    const netDebt = x.debt - x.cash;
    const ke = V.capm(x.rf, x.beta, x.erp);
    const taxRate = isFinite(x.tax) ? x.tax : 0;
    const waccCalc = V.wacc({ E: r.marketCap, D: x.debt, ke: ke, kd: isFinite(x.kd) ? x.kd : ke, tax: taxRate });
    const wacc = isFinite(x.waccOver) ? x.waccOver : waccCalc;
    const dcfIn = { fcf0: x.fcf, g1: x.g1, gT: x.gT, years: x.years, r: wacc, fade: x.fade, netDebt: netDebt, shares: x.shares };
    const dcf = V.dcf(dcfIn);

    const models = [
      { id: 'dcf', label: 'DCF', value: dcf.ok ? dcf.perShare : NaN, why: dcf.ok ? '' : dcf.reason },
      { id: 'pe', label: 'Peer P/E', value: V.peValue(r.eps, x.peerPe), why: 'Needs positive earnings and a peer P/E.' },
      { id: 'ev', label: 'Peer EV/EBITDA', value: V.evEbitdaValue(x.ebitda, x.peerEv, netDebt, x.shares), why: 'Needs positive EBITDA and a peer multiple.' },
      { id: 'pb', label: 'Peer P/B', value: V.pbValue(r.bvps, x.peerPb), why: 'Needs positive book equity and a peer P/B.' },
      { id: 'gn', label: 'Graham number', value: V.grahamNumber(r.eps, r.bvps), why: 'Needs positive earnings and book value.' },
      { id: 'gf', label: 'Graham formula', value: V.grahamFormula(r.eps, x.gg, x.aaa), why: 'Needs positive earnings, growth and the AAA yield.' },
      { id: 'ddm', label: 'Dividend model', value: V.ddm(x.dps, x.gd, ke), why: 'Needs a dividend and a dividend growth below the cost of equity.' }
    ];
    const verdict = V.verdict(models, x.price, BAND);

    let sens = null, implied = null;
    if (dcf.ok) {
      const rs = [-0.01, -0.005, 0, 0.005, 0.01].map(function (d) { return wacc + d; });
      const gs = [-0.005, -0.0025, 0, 0.0025, 0.005].map(function (d) { return x.gT + d; });
      sens = { rs: rs, gs: gs, m: V.sensitivity(dcfIn, rs, gs) };
      implied = V.impliedGrowth(dcfIn, x.price);
    }
    return { x: x, r: r, ke: ke, wacc: wacc, waccCalc: waccCalc, netDebt: netDebt, dcf: dcf, models: models, verdict: verdict, sens: sens, implied: implied };
  }

  function row(label, value, hint) {
    return '<tr><th scope="row" style="font-weight:500;color:var(--ink);font-size:0.97rem">' + esc(label) +
      (hint ? '<div style="font-weight:400;color:var(--muted);font-size:0.82rem">' + esc(hint) + '</div>' : '') +
      '</th><td class="num">' + value + '</td></tr>';
  }

  function renderVerdict(c) {
    const v = c.verdict, x = c.x;
    if (!v.ok) {
      return '<p class="note">Enter a share price and enough company data for at least one model to run.</p>';
    }
    const cls = v.label === 'Undervalued' ? 'act' : v.label === 'Overvalued' ? 'wait' : 'fine';
    let extra = '';
    if (!v.agree) extra += '<p class="status-line warn">The models disagree by more than 60 % (from ' + fmt(v.low, 2) + ' to ' + fmt(v.high, 2) + '), so treat this label with caution.</p>';
    if (v.count < 3) extra += '<p class="status-line warn">Only ' + v.count + (v.count === 1 ? ' model' : ' models') + ' could be computed. Fill in more fields for a broader view.</p>';
    if (v.belowAll) extra += '<p class="status-line">The price is below every model&rsquo;s value.</p>';
    if (v.aboveAll) extra += '<p class="status-line">The price is above every model&rsquo;s value.</p>';
    return '<p><span class="badge ' + cls + '">' + esc(v.label) + '</span></p>' +
      '<p class="result-big">' + fmt(v.median, 2) + '</p>' +
      '<p class="note">Median fair value per share across ' + v.count + ' models, against a price of ' + fmt(x.price, 2) + '.</p>' +
      '<div class="kpis">' +
      '<div class="kpi"><div class="v">' + (v.upside >= 0 ? '+' : '') + fmt(v.upside * 100, 1) + '%</div><div class="l">Upside to the median</div></div>' +
      '<div class="kpi"><div class="v">' + fmt(v.marginOfSafety * 100, 1) + '%</div><div class="l">Margin of safety</div></div>' +
      '<div class="kpi"><div class="v">' + fmt(v.low, 0) + '&ndash;' + fmt(v.high, 0) + '</div><div class="l">Range of the models</div></div>' +
      '</div>' + extra +
      '<p class="note">Rates used: cost of equity ' + fmtPct(c.ke, 2) + ', WACC ' + fmtPct(c.wacc, 2) + (isFinite(c.x.waccOver) ? ' (override)' : '') + '.</p>';
  }

  function renderChart(c) {
    const ok = c.models.filter(function (m) { return isFinite(m.value) && m.value > 0; });
    if (!ok.length || !isFinite(c.x.price)) return '';
    const range = {};
    if (c.sens) {
      const flat = [].concat.apply([], c.sens.m).filter(isFinite);
      if (flat.length) range.dcf = [Math.min.apply(null, flat), Math.max.apply(null, flat)];
    }
    const all = ok.map(function (m) { return m.value; }).concat([c.x.price]);
    if (range.dcf) all.push(range.dcf[0], range.dcf[1]);
    let lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    const padd = (hi - lo) * 0.08 || hi * 0.1;
    lo = Math.max(0, lo - padd); hi += padd;
    const W = 720, left = 128, right = 16, top = 14, rowH = 32, H = top + ok.length * rowH + 34;
    const X = function (v) { return left + (v - lo) / (hi - lo) * (W - left - right); };
    let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Fair value per share by method against the market price">';
    // grid and axis ticks
    const step = niceStep((hi - lo) / 5);
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) {
      s += '<line class="tick" x1="' + X(t) + '" x2="' + X(t) + '" y1="' + top + '" y2="' + (H - 28) + '"/>';
      s += '<text x="' + X(t) + '" y="' + (H - 12) + '" text-anchor="middle">' + fmt(t, step < 1 ? 1 : 0) + '</text>';
    }
    // fair band around the median
    if (c.verdict.ok) {
      const bl = c.verdict.median * (1 - BAND), bh = c.verdict.median * (1 + BAND);
      s += '<rect class="band" x="' + X(bl) + '" y="' + top + '" width="' + Math.max(1, X(bh) - X(bl)) + '" height="' + (ok.length * rowH) + '"/>';
    }
    ok.forEach(function (m, i) {
      const y = top + i * rowH + rowH / 2;
      s += '<text x="' + (left - 10) + '" y="' + (y + 4) + '" text-anchor="end" class="label-ink">' + esc(m.label) + '</text>';
      if (range[m.id]) {
        s += '<line class="line-a" x1="' + X(range[m.id][0]) + '" x2="' + X(range[m.id][1]) + '" y1="' + y + '" y2="' + y + '" stroke-linecap="round"/>';
      }
      s += '<circle class="dot" cx="' + X(m.value) + '" cy="' + y + '" r="6"/>';
      s += '<text x="' + X(m.value) + '" y="' + (y - 10) + '" text-anchor="middle">' + fmt(m.value, 1) + '</text>';
    });
    s += '<line class="target" x1="' + X(c.x.price) + '" x2="' + X(c.x.price) + '" y1="' + top + '" y2="' + (top + ok.length * rowH) + '"/>';
    s += '<line class="axis" x1="' + left + '" x2="' + (W - right) + '" y1="' + (H - 28) + '" y2="' + (H - 28) + '"/>';
    s += '</svg>';
    return s;
  }

  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  }

  function renderMethods(c) {
    const p = c.x.price;
    let h = '<table class="table"><thead><tr><th>Method</th><th class="num">Value per share</th><th class="num">Upside vs price</th><th>Status</th></tr></thead><tbody>';
    c.models.forEach(function (m) {
      if (isFinite(m.value) && m.value > 0) {
        const up = isFinite(p) && p > 0 ? m.value / p - 1 : NaN;
        h += '<tr><td>' + esc(m.label) + '</td><td class="num">' + fmt(m.value, 2) + '</td><td class="num">' +
          (isFinite(up) ? (up >= 0 ? '+' : '') + fmt(up * 100, 1) + '%' : 'n/a') + '</td><td></td></tr>';
      } else {
        h += '<tr><td>' + esc(m.label) + '</td><td class="num">n/a</td><td class="num">n/a</td><td style="color:var(--muted);font-size:0.88rem">' + esc(m.why || '') + '</td></tr>';
      }
    });
    return h + '</tbody></table>';
  }

  function renderDcf(c) {
    const d = c.dcf;
    if (!d.ok) return '<p class="note">' + esc(d.reason) + '</p>';
    let h = '<div class="table-wrap"><table class="table"><thead><tr><th>Year</th><th class="num">Growth</th><th class="num">Free cash flow</th><th class="num">Present value</th></tr></thead><tbody>';
    d.flows.forEach(function (f) {
      h += '<tr><td>' + f.t + '</td><td class="num">' + fmtPct(f.growth, 2) + '</td><td class="num">' + fmt(f.fcf, 1) + '</td><td class="num">' + fmt(f.pv, 1) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="table-wrap"><table class="table"><tbody>' +
      row('PV of explicit cash flows', fmt(d.pvExplicit, 1)) +
      row('PV of terminal value', fmt(d.pvTerminal, 1), fmt(d.terminalShare * 100, 0) + '% of enterprise value') +
      row('Enterprise value', fmt(d.ev, 1)) +
      row('Less net debt', fmt(c.netDebt, 1), 'Debt minus cash') +
      row('Equity value', fmt(d.equity, 1)) +
      row('Per share', fmt(d.perShare, 2)) +
      '</tbody></table></div>';
    return h;
  }

  function renderSens(c) {
    if (!c.sens) return '<p class="note">Enter valid DCF inputs to see the table.</p>';
    const s = c.sens, p = c.x.price;
    let h = '<table class="table"><thead><tr><th>WACC \\ terminal growth</th>';
    s.gs.forEach(function (g) { h += '<th class="num">' + fmtPct(g, 2) + '</th>'; });
    h += '</tr></thead><tbody>';
    s.rs.forEach(function (r, i) {
      h += '<tr><th scope="row" style="color:var(--ink)">' + fmtPct(r, 2) + '</th>';
      s.gs.forEach(function (g, j) {
        const v = s.m[i][j], base = i === 2 && j === 2;
        let st = base ? 'font-weight:600;background:var(--sunken);' : '';
        if (isFinite(v) && isFinite(p)) {
          if (v > p * (1 + BAND)) st += 'color:var(--good);';
          else if (v < p * (1 - BAND)) st += 'color:var(--warm);';
        }
        h += '<td class="num" style="' + st + '">' + fmt(v, 1) + '</td>';
      });
      h += '</tr>';
    });
    return h + '</tbody></table>';
  }

  function renderReverse(c) {
    const i = c.implied;
    if (!i) return '';
    if (!i.ok) return 'Reverse DCF: ' + i.reason;
    return 'Reverse DCF: at the current price the market expects free cash flow to grow about ' + fmtPct(i.growth, 1) +
      (c.x.fade ? ' a year at first, fading to ' : ' a year for ' + c.x.years + ' years, then ') + fmtPct(c.x.gT, 1) +
      (c.x.fade ? '' : '') + ' in the long run. Your assumption is ' + fmtPct(c.x.g1, 1) + '.';
  }

  function renderRatios(c) {
    const r = c.r, x = c.x;
    const rows = [
      ['Market capitalisation', fmt(r.marketCap, 1)], ['Enterprise value', fmt(r.ev, 1)], ['Net debt', fmt(r.netDebt, 1)],
      ['EPS', fmt(r.eps, 2)], ['Book value per share', fmt(r.bvps, 2)],
      ['P/E', fmtX(r.pe)], ['PEG', fmtX(r.peg)], ['P/B', fmtX(r.pb)], ['P/S', fmtX(r.ps)],
      ['EV/EBITDA', fmtX(r.evEbitda)], ['EV/Sales', fmtX(r.evSales)],
      ['Earnings yield', fmtPct(r.earningsYield, 2)], ['Free cash flow yield', fmtPct(r.fcfYield, 2)], ['Dividend yield', fmtPct(r.dividendYield, 2)],
      ['Return on equity', fmtPct(r.roe, 1)], ['Net margin', fmtPct(r.netMargin, 1)], ['EBITDA margin', fmtPct(r.ebitdaMargin, 1)],
      ['Net debt / EBITDA', fmtX(r.netDebtEbitda)]
    ];
    let h = '<table class="table"><tbody>';
    rows.forEach(function (q) { h += '<tr><th scope="row" style="font-weight:500;color:var(--ink);font-size:0.97rem">' + esc(q[0]) + '</th><td class="num">' + q[1] + '</td></tr>'; });
    return h + '</tbody></table><p class="note">PEG uses the first-years growth assumption in percent. Ratios that need a positive denominator show n/a otherwise.</p>';
  }

  function render() {
    const x = read();
    const c = compute(x);
    $('result').innerHTML = renderVerdict(c);
    $('legend').innerHTML = '<span><i class="swatch a"></i> Value by method (the line is the DCF range from the table below)</span><span><i class="swatch p"></i> Market price</span>';
    $('field-chart').innerHTML = renderChart(c);
    $('methods').innerHTML = renderMethods(c);
    $('dcf-detail').innerHTML = renderDcf(c);
    $('sens').innerHTML = renderSens(c);
    $('reverse').textContent = renderReverse(c);
    $('ratios').innerHTML = renderRatios(c);
  }

  $('form').addEventListener('input', render);
  $('form').addEventListener('change', render);
  render();
})();
