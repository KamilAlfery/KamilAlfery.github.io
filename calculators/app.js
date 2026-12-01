(function () {
  'use strict';
  const L = window.Lib, C = window.Calc, P = window.Plot;
  const $ = function (id) { return document.getElementById(id); };
  const num = function (id) { const v = parseFloat($(id).value); return isFinite(v) ? v : NaN; };
  let mode = 'g';
  const money = function (v) { return L.fmt(v, 0); };
  function warn(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; if (t) $('out').hidden = true; }
  function setMode(m) {
    mode = m;
    ['g', 'r', 'l'].forEach(function (k) { $('mode-' + k).hidden = k !== m; $('tab-' + k).setAttribute('aria-selected', String(k === m)); });
    run();
  }
  const yfmt = function (v) { return v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : v.toFixed(0); };

  function growth() {
    const pv = num('g-pv'), pmt = num('g-pmt') || 0, rate = num('g-rate') / 100, inf = (num('g-inf') || 0) / 100, years = Math.round(num('g-years')), goal = num('g-goal');
    if (!(pv >= 0) || !isFinite(rate) || !(years >= 1)) { warn('Check the starting amount, return and number of years.'); return; }
    warn(''); $('out').hidden = false;
    const g = C.growth(pv, pmt, rate, years), real = g.final / Math.pow(1 + inf, years);
    const k = [{ v: money(g.final), l: 'Final value' }, { v: money(g.invested), l: 'Total paid in' }, { v: money(g.gain), l: 'Gain from returns' }, { v: money(real), l: 'Final value in today’s money' }];
    $('kpis').innerHTML = L.kpis(k);
    const pts = function (a) { return a.map(function (v, i) { return [i / 12, v]; }); };
    $('chart').innerHTML = P.chart({ lines: [{ points: pts(g.balance), cls: 'line-a' }, { points: pts(g.paid), cls: 'line-ink' }], xMin: 0, xMax: years, yMin: 0, xLabel: 'Years', yLabel: 'Value', title: 'Savings growth', yFormat: yfmt });
    $('legend').innerHTML = '<span><i class="swatch" style="background:var(--accent)"></i>Balance</span><span><i class="swatch ink"></i>Total paid in</span>';
    const rows = [['Return needed to double the money', L.fmt(C.yearsToDouble(rate), 1) + ' years'], ['Real return (after inflation)', L.pct(C.realReturn(rate, inf), 2)]];
    if (goal > 0) {
      const d = C.requiredDeposit(goal, pv, rate, years);
      rows.push(['Monthly deposit needed to reach the goal', d <= 0 ? 'None: the starting amount already grows past it' : money(d)]);
      rows.push(['Goal reached with the current deposit?', g.final >= goal ? 'Yes, by ' + money(g.final - goal) : 'No, short by ' + money(goal - g.final)]);
    }
    $('detail').innerHTML = L.table(['', ''], rows);
  }

  function ret() {
    const a = num('r-start'), b = num('r-end'), y = num('r-years'), inf = (num('r-inf') || 0) / 100;
    if (!(a > 0) || !(b > 0) || !(y > 0)) { warn('Start value, end value and years must be positive.'); return; }
    warn(''); $('out').hidden = false;
    const c = C.cagr(a, b, y);
    $('kpis').innerHTML = L.kpis([{ v: L.pct(c, 2), l: 'Compound annual return' }, { v: L.pct(b / a - 1, 1), l: 'Total return' }, { v: L.pct(C.realReturn(c, inf), 2), l: 'Real annual return' }, { v: L.fmt(C.yearsToDouble(c), 1), l: 'Years to double at this rate' }]);
    const pts = []; for (let i = 0; i <= 40; i++) { const t = y * i / 40; pts.push([t, a * Math.pow(1 + c, t)]); }
    $('chart').innerHTML = P.chart({ lines: [{ points: pts, cls: 'line-a' }], dots: [{ x: 0, y: a, cls: 'dot-ink', r: 5 }, { x: y, y: b, cls: 'dot-warm', r: 6 }], xMin: 0, xLabel: 'Years', yLabel: 'Value', title: 'Constant-rate path', yFormat: yfmt });
    $('legend').innerHTML = '<span>The curve is the constant yearly rate that connects the two values.</span>';
    $('detail').innerHTML = L.table(['', ''], [['Simple average per year (not the same thing)', L.pct((b / a - 1) / y, 2)], ['Effective rate if compounded monthly (nominal)', L.pct(12 * (Math.pow(1 + c, 1 / 12) - 1), 2)]]);
  }

  function loan() {
    const P0 = num('l-amt'), rate = num('l-rate') / 100, yrs = Math.round(num('l-years')), extra = num('l-extra') || 0;
    if (!(P0 > 0) || !(rate >= 0) || !(yrs >= 1)) { warn('Check the loan amount, rate and term.'); return; }
    warn(''); $('out').hidden = false;
    const n = yrs * 12, base = C.loan(P0, rate, n, 0), l = extra > 0 ? C.loan(P0, rate, n, extra) : base;
    const k = [{ v: L.fmt(base.payment, 2), l: 'Monthly payment' }, { v: money(l.totalInterest), l: 'Total interest' }, { v: money(l.totalPaid), l: 'Total paid' }, { v: L.fmt(l.months / 12, 1) + ' y', l: 'Time to pay off' }];
    if (extra > 0) k.push({ v: money(base.totalInterest - l.totalInterest), l: 'Interest saved by the extra payment' });
    $('kpis').innerHTML = L.kpis(k);
    const bal = [[0, P0]], cum = [[0, 0]]; let ci = 0;
    l.rows.forEach(function (r) { ci += r.interest; bal.push([r.k / 12, r.balance]); cum.push([r.k / 12, ci]); });
    $('chart').innerHTML = P.chart({ lines: [{ points: bal, cls: 'line-a' }, { points: cum, cls: 'line-b' }], xMin: 0, yMin: 0, xLabel: 'Years', yLabel: 'Amount', title: 'Loan balance and cumulative interest', yFormat: yfmt });
    $('legend').innerHTML = '<span><i class="swatch" style="background:var(--accent)"></i>Remaining balance</span><span><i class="swatch" style="background:var(--warm)"></i>Interest paid so far</span>';
    const yearRows = [];
    for (let y = 1; y <= Math.ceil(l.months / 12); y++) {
      const part = l.rows.filter(function (r) { return Math.ceil(r.k / 12) === y; });
      yearRows.push([String(y), money(part.reduce(function (s, r) { return s + r.principal; }, 0)), money(part.reduce(function (s, r) { return s + r.interest; }, 0)), money(part[part.length - 1].balance)]);
    }
    $('detail').innerHTML = L.table(['Year', 'Principal paid', 'Interest paid', 'Balance at year end'], yearRows);
  }

  function run() { if (mode === 'g') growth(); else if (mode === 'r') ret(); else loan(); }
  ['g', 'r', 'l'].forEach(function (k) { $('tab-' + k).addEventListener('click', function () { setMode(k); }); });
  ['g-pv', 'g-pmt', 'g-rate', 'g-inf', 'g-years', 'g-goal', 'r-start', 'r-end', 'r-years', 'r-inf', 'l-amt', 'l-rate', 'l-years', 'l-extra'].forEach(function (id) { $(id).addEventListener('input', run); });
  run();
})();
