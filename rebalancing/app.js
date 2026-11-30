(function () {
  'use strict';

  const E = window.Rebalance, IO = window.RebalanceIO, C = window.Charts;
  const esc = C.esc;

  const FIELDS = [
    { key: 'currency', label: 'Currency label', type: 'text' },
    { key: 'valuationDate', label: 'Valuation date', type: 'date' },
    { key: 'absBandPp', label: 'Absolute band (points)', step: 0.5 },
    { key: 'relBandPct', label: 'Relative band (% of target)', step: 1 },
    { key: 'minBandPp', label: 'Smallest band (points)', step: 0.5 },
    { key: 'reserveDays', label: 'Cash reserve horizon (days)', step: 1 },
    { key: 'depositWaitDays', label: 'Wait for a deposit up to (days)', step: 1 },
    { key: 'minTradeAmount', label: 'Smallest trade (amount)', step: 1000 },
    { key: 'minTradePct', label: 'Smallest trade (% of assets)', step: 0.1 },
    { key: 'feePct', label: 'Broker fee (%)', step: 0.01 },
    { key: 'feeMin', label: 'Minimum fee per trade', step: 10 },
    { key: 'taxRatePct', label: 'Tax on gains, individuals (%)', step: 1 },
    { key: 'corpTaxRatePct', label: 'Tax on gains, companies (%)', step: 1 },
    { key: 'exemptYears', label: 'Exempt after (years)', step: 1 },
    { key: 'taxableOverweightMult', label: 'Sell taxable lots beyond (x band)', step: 0.5 },
    { key: 'waitHorizonDays', label: 'Wait for an exemption up to (days)', step: 1 },
    { key: 'waitMinSaving', label: 'Only if it saves at least', step: 1000 }
  ];

  const state = {
    clients: [], params: null, currency: 'CZK', results: [], selected: null, usingSample: true
  };

  const $ = function (id) { return document.getElementById(id); };
  const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const money = function (n) { return state.currency + ' ' + nf.format(Math.round(n)); };
  const big = function (n) { return Math.abs(n) >= 1e6 ? state.currency + ' ' + (n / 1e6).toFixed(2) + 'm' : money(n); };
  const pct = function (x, d) { return (x * 100).toFixed(d === undefined ? 1 : d) + '%'; };
  const pp = function (x) { return (x * 100).toFixed(1).replace(/\.0$/, '') + ' points'; };

  function defaults() {
    const p = Object.assign({}, E.DEFAULTS);
    return p;
  }

  // ---------- loading data ----------

  function load(text, label) {
    const data = IO.parseData(text);
    if (!data.clients.length) {
      setStatus('Nothing could be read from ' + label + '. ' + (data.warnings[0] || ''), true);
      return false;
    }
    state.clients = data.clients;
    state.params.valuationDate = data.valuationDate || new Date().toISOString().slice(0, 10);
    state.selected = null;
    syncSettings();
    const warn = data.warnings;
    setStatus(label + ': ' + data.clients.length + ' clients read.' + (warn.length ? ' ' + warn.length + ' to check: ' + warn.slice(0, 3).join(' ') + (warn.length > 3 ? ' (and ' + (warn.length - 3) + ' more)' : '') : ''), warn.length > 0);
    recompute();
    return true;
  }

  function setStatus(msg, warn) {
    const el = $('status');
    el.textContent = msg;
    el.className = 'status-line' + (warn ? ' warn' : '');
  }

  // ---------- settings ----------

  function buildSettings() {
    $('settings').innerHTML = FIELDS.map(function (f) {
      const id = 'f-' + f.key;
      const input = f.type === 'text'
        ? '<input type="text" id="' + id + '" maxlength="6" autocomplete="off">'
        : f.type === 'date'
          ? '<input type="date" id="' + id + '">'
          : '<input type="number" id="' + id + '" step="' + f.step + '" min="0">';
      return '<div class="field"><label for="' + id + '">' + esc(f.label) + '</label>' + input + '</div>';
    }).join('');
    FIELDS.forEach(function (f) {
      $('f-' + f.key).addEventListener('input', function (ev) {
        const v = ev.target.value;
        if (f.key === 'currency') state.currency = v.trim() || 'CZK';
        else if (f.type === 'date') { if (v) state.params.valuationDate = v; }
        else if (v !== '' && isFinite(Number(v))) state.params[f.key] = Number(v);
        recompute();
      });
    });
  }

  function syncSettings() {
    FIELDS.forEach(function (f) {
      const el = $('f-' + f.key);
      if (!el) return;
      el.value = f.key === 'currency' ? state.currency : state.params[f.key] === null ? '' : state.params[f.key];
    });
  }

  // ---------- computing ----------

  function recompute() {
    try {
      state.results = E.analyzeAll(state.clients, state.params);
    } catch (e) {
      setStatus('Could not calculate: ' + e.message, true);
      state.results = [];
    }
    if (state.results.length && !state.results.some(function (r) { return r.name === state.selected; })) {
      const first = state.results.find(function (r) { return r.status === 'act'; }) || state.results[0];
      state.selected = first.name;
    }
    renderKpis();
    renderTable();
    renderDetail();
  }

  // ---------- rendering ----------

  function renderKpis() {
    const rs = state.results;
    const aum = rs.reduce(function (s, r) { return s + r.total; }, 0);
    const act = rs.filter(function (r) { return r.status === 'act'; });
    const wait = rs.filter(function (r) { return r.status === 'wait'; });
    const cost = act.reduce(function (s, r) { return s + r.plan.cost; }, 0);
    const saved = wait.reduce(function (s, r) { return s + r.saved; }, 0);
    const items = [
      [big(aum), 'assets under management'],
      [String(act.length), 'act now'],
      [String(wait.length), 'wait'],
      [money(cost), 'cost of trades to place now'],
      [money(saved), 'saved by waiting']
    ];
    $('kpis').innerHTML = items.map(function (i) {
      return '<div class="kpi"><div class="v">' + esc(i[0]) + '</div><div class="l">' + esc(i[1]) + '</div></div>';
    }).join('');
  }

  const STATUS_LABEL = { act: 'Act now', wait: 'Wait', fine: 'Fine' };

  function badge(status) { return '<span class="badge ' + status + '">' + STATUS_LABEL[status] + '</span>'; }

  function renderTable() {
    const body = document.querySelector('#clients-table tbody');
    body.innerHTML = state.results.map(function (r) {
      const when = r.status === 'act' ? 'Now' : r.status === 'wait' && r.waitUntil ? r.waitUntil : r.status === 'wait' ? 'On exemption or new money' : '';
      const n = r.plan ? r.plan.trades.length : 0;
      const cost = r.plan && r.status !== 'fine' ? r.plan.cost : 0;
      return '<tr class="clickable" data-name="' + esc(r.name) + '" aria-selected="' + (r.name === state.selected) + '">' +
        '<td><button type="button" class="row-btn" data-name="' + esc(r.name) + '">' + esc(r.name) + '</button></td>' +
        '<td>' + badge(r.status) + '</td><td>' + esc(when) + '</td>' +
        '<td class="num">' + esc(big(r.total)) + '</td>' +
        '<td class="num">' + (r.maxDrift * 100).toFixed(1) + ' pts</td>' +
        '<td class="num">' + (n || '') + '</td>' +
        '<td class="num">' + (cost ? esc(money(cost)) : '') + '</td></tr>';
    }).join('');
  }

  function reasonText(x) {
    switch (x.kind) {
      case 'ok': return 'Every holding is inside its band and cash covers the withdrawals planned in the next ' + state.params.reserveDays + ' days.';
      case 'shortfall': return 'Cash of ' + money(x.cash) + ' does not cover the withdrawals planned in the next ' + x.days + ' days (' + money(x.needed) + ').';
      case 'drift': return (x.ticker === 'CASH' ? 'Cash' : x.ticker) + ' is at ' + pct(x.now) + ' against a target of ' + pct(x.target, 0) + ' (band plus or minus ' + pp(x.band) + ').';
      case 'trades': {
        const sells = x.trades.filter(function (t) { return t.side === 'sell'; }).map(function (t) { return nf.format(t.units) + ' ' + t.ticker; });
        const buys = x.trades.filter(function (t) { return t.side === 'buy'; }).map(function (t) { return nf.format(t.units) + ' ' + t.ticker; });
        const parts = [];
        if (sells.length) parts.push('sell ' + sells.join(', '));
        if (buys.length) parts.push('buy ' + buys.join(', '));
        return 'Right away: ' + parts.join('; ') + '. Total cost ' + money(x.cost) + ' in fees and tax.';
      }
      case 'forced-sale': return x.ticker + ' is also sold to keep the cash reserve for withdrawals, even where that means selling taxable lots.';
      case 'unfunded': return 'Even after selling, ' + money(x.amount) + ' is still missing for the planned withdrawals.';
      case 'held-tax': return x.ticker + ' stays about ' + money(x.amount) + ' above target on purpose: the lots to sell carry a taxable gain. Correct it with new money, or when those lots become exempt.';
      case 'deposit-wait': return 'Wait until ' + x.date + ': the deposit of ' + money(x.amount) + ' brings every holding back inside its band by buying only. Trading now would cost ' + money(x.cost + x.saved) + ', so waiting saves about ' + money(x.saved) + '.';
      case 'tax-wait': return 'Wait until ' + x.date + ': the lots to sell become tax exempt by then. Selling now would cost ' + money(x.taxNow) + ' in tax, selling then ' + money(x.taxLater) + '. Waiting saves ' + money(x.saved) + '.';
      case 'small': return 'Some holdings are outside their band, but the trades needed are below the minimum size, so nothing is proposed.';
      default: return '';
    }
  }

  function weightsChart(r) {
    const W = 760, labelW = 64, rowH = 42, top = 8, bottom = 30;
    const H = top + r.lines.length * rowH + bottom;
    let xmax = 0;
    r.lines.forEach(function (l) { xmax = Math.max(xmax, l.target + l.band, l.now, l.after); });
    xmax = Math.min(1, Math.ceil(xmax * 10 + 0.0001) / 10);
    const X = function (v) { return labelW + Math.max(0, Math.min(v, xmax)) / xmax * (W - labelW - 12); };
    let g = '';
    const step = xmax > 0.5 ? 0.1 : 0.05;
    for (let t = 0; t <= xmax + 1e-9; t += step) {
      g += '<line class="tick" x1="' + X(t) + '" x2="' + X(t) + '" y1="' + top + '" y2="' + (H - bottom) + '"/>';
      g += '<text x="' + X(t) + '" y="' + (H - 10) + '" text-anchor="middle">' + Math.round(t * 100) + '%</text>';
    }
    r.lines.forEach(function (l, i) {
      const cy = top + i * rowH + rowH / 2;
      g += '<text x="' + (labelW - 10) + '" y="' + (cy + 4) + '" text-anchor="end" class="label-ink">' + esc(l.ticker) + '</text>';
      const x0 = X(Math.max(0, l.target - l.band)), x1 = X(l.target + l.band);
      g += '<rect class="band" x="' + x0 + '" y="' + (cy - 9) + '" width="' + (x1 - x0) + '" height="18" rx="3"/>';
      g += '<line class="target" x1="' + X(l.target) + '" x2="' + X(l.target) + '" y1="' + (cy - 14) + '" y2="' + (cy + 14) + '"/>';
      g += '<circle class="now" cx="' + X(l.now) + '" cy="' + cy + '" r="6"/>';
      if (Math.abs(l.after - l.now) > 1e-6) g += '<circle class="after" cx="' + X(l.after) + '" cy="' + cy + '" r="8"/>';
    });
    const desc = r.lines.map(function (l) { return l.ticker + ' now ' + pct(l.now) + ', target ' + pct(l.target, 0); }).join('; ');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Weights against targets. ' + esc(desc) + '">' + g + '</svg>';
  }

  function tradesTable(r) {
    if (!r.plan || !r.plan.trades.length) return '<p class="note">No trades proposed.</p>';
    const rows = r.plan.trades.map(function (t) {
      const lots = t.slices.map(function (s) {
        return esc(s.date) + ' × ' + nf.format(s.units) + ' <span class="tag' + (s.exempt ? ' exempt' : '') + '">' + (s.exempt ? 'exempt' : 'taxable') + '</span>';
      }).join('<br>');
      return '<tr><td>' + (t.side === 'sell' ? 'Sell' : 'Buy') + (t.forced ? ' <span class="tag">for cash reserve</span>' : '') + '</td><td>' + esc(t.ticker) + '</td>' +
        '<td class="num">' + nf.format(t.units) + '</td><td class="num">' + esc(nf.format(t.price)) + '</td>' +
        '<td class="num">' + esc(money(t.amount)) + '</td><td class="num">' + esc(money(t.fee)) + '</td>' +
        '<td class="num">' + (t.side === 'sell' ? esc(money(t.gain)) : '') + '</td><td>' + lots + '</td></tr>';
    }).join('');
    const p = r.plan;
    return '<div class="table-wrap"><table class="table"><caption>Trades for ' + esc(p.tradeDate) + (p.tradeDate !== r.valuationDate ? ' (the recommended date)' : '') + '</caption>' +
      '<thead><tr><th>Side</th><th>Ticker</th><th class="num">Units</th><th class="num">Price</th><th class="num">Amount</th><th class="num">Fee</th><th class="num">Gain</th><th>Lots sold, oldest first</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
      '<p class="note">Fees ' + esc(money(p.fees)) + ', tax ' + esc(money(p.tax)) + ', total ' + esc(money(p.cost)) + '.</p>';
  }

  function allocationTable(r) {
    const after = r.plan ? r.plan.after : null;
    const rows = r.holdings.map(function (h, i) {
      const l = r.lines[i];
      return '<tr><td>' + esc(h.ticker) + '</td><td class="num">' + pct(l.now) + '</td><td class="num">' + pct(l.target, 0) + '</td><td class="num">' + pct(l.after) + '</td><td class="num">' + esc(money(h.value)) + '</td></tr>';
    });
    const cl = r.lines[r.lines.length - 1];
    rows.push('<tr><td>Cash</td><td class="num">' + pct(cl.now) + '</td><td class="num">' + pct(cl.target, 0) + '</td><td class="num">' + pct(cl.after) + '</td><td class="num">' + esc(money(r.cash)) + '</td></tr>');
    return '<div class="table-wrap"><table class="table"><caption>Asset allocation, as a share of assets without the cash reserve' + (r.reserve ? ' (' + esc(money(r.reserve)) + ' held back)' : '') + '</caption>' +
      '<thead><tr><th>Holding</th><th class="num">Now</th><th class="num">Target</th><th class="num">After trades</th><th class="num">Value now</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  }

  function lotsTable(r) {
    const p = state.params;
    const rows = [];
    r.holdings.forEach(function (h) {
      h.lots.forEach(function (l) {
        const value = l.units * h.price, gain = value - l.units * l.cost;
        let tax;
        if (E.isExempt(l.date, r.valuationDate, r.type, p)) tax = '<span class="tag exempt">exempt</span>';
        else if (r.type === 'company') tax = '<span class="tag">taxable</span>';
        else tax = '<span class="tag">exempt from ' + esc(E.exemptFrom(l.date, p.exemptYears)) + '</span>';
        rows.push('<tr><td>' + esc(h.ticker) + '</td><td style="white-space:nowrap">' + esc(l.date) + '</td><td class="num">' + nf.format(l.units) + '</td><td class="num">' + esc(nf.format(l.cost)) + '</td><td class="num">' + esc(money(value)) + '</td><td class="num">' + esc(money(gain)) + '</td><td>' + tax + '</td></tr>');
      });
    });
    return '<div class="table-wrap"><table class="table"><caption>Tax lots, valued on ' + esc(r.valuationDate) + '</caption><thead><tr><th>Ticker</th><th>Bought</th><th class="num">Units</th><th class="num">Cost per unit</th><th class="num">Value</th><th class="num">Gain</th><th>Tax</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  }

  function flowsTable(r) {
    if (!r.flows.length) return '';
    const rows = r.flows.map(function (f) {
      return '<tr><td>' + esc(f.date) + '</td><td class="num">' + esc(money(f.amount)) + '</td><td>' + esc(f.note) + '</td></tr>';
    }).join('');
    return '<div class="table-wrap"><table class="table"><caption>Planned deposits and withdrawals</caption><thead><tr><th>Date</th><th class="num">Amount</th><th>Note</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function renderDetail() {
    const el = $('detail');
    const r = state.results.find(function (x) { return x.name === state.selected; });
    if (!r) { el.innerHTML = ''; return; }
    const when = r.status === 'wait' && r.waitUntil ? ' until ' + r.waitUntil : '';
    const desc = [r.type === 'company' ? 'company' : 'individual', r.note, money(r.total)].filter(Boolean).join(', ');
    el.innerHTML =
      '<h2>' + esc(r.name) + ' ' + badge(r.status) + '<span style="font-family:var(--font-text);font-size:1rem;color:var(--muted)">' + esc(when) + '</span></h2>' +
      '<p class="note">' + esc(desc) + '</p>' +
      '<ul class="messages">' + r.reasons.map(function (x) {
        const warn = x.kind === 'shortfall' || x.kind === 'unfunded';
        return '<li class="' + (warn ? 'warn' : '') + '">' + esc(reasonText(x)) + '</li>';
      }).join('') + '</ul>' +
      '<h3>Weights</h3>' +
      '<div class="legend"><span><i class="swatch now"></i>now</span><span><i class="swatch target"></i>target</span><span><i class="swatch band"></i>band</span><span><i class="swatch after"></i>after trades</span></div>' +
      weightsChart(r) +
      '<div class="two-col" style="margin-top:2rem"><div><h3>Allocation</h3></div><div>' + allocationTable(r) + '</div></div>' +
      '<div class="two-col" style="margin-top:2rem"><div><h3>' + (r.status === 'fine' ? 'Trades' : r.status === 'wait' ? 'Plan for the wait' : 'Trades to place') + '</h3></div><div>' + tradesTable(r) + '</div></div>' +
      '<div class="two-col" style="margin-top:2rem"><div><h3>Tax lots</h3></div><div>' + lotsTable(r) + '</div></div>' +
      (r.flows.length ? '<div class="two-col" style="margin-top:2rem"><div><h3>Cash flows</h3></div><div>' + flowsTable(r) + '</div></div>' : '');
  }

  // ---------- events ----------

  function download(name, text, type) {
    const blob = new Blob([text], { type: type || 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function init() {
    state.params = defaults();
    buildSettings();

    document.querySelector('#clients-table tbody').addEventListener('click', function (ev) {
      const tr = ev.target.closest('tr[data-name]');
      if (!tr) return;
      state.selected = tr.getAttribute('data-name');
      renderTable();
      renderDetail();
      if (ev.target.closest('button')) {
        const b = document.querySelector('.row-btn[data-name="' + CSS.escape(state.selected) + '"]');
        if (b) b.focus();
      }
    });

    $('file-input').addEventListener('change', function (ev) {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = function () { if (load(String(reader.result), f.name)) state.usingSample = false; };
      reader.onerror = function () { setStatus('Could not read ' + f.name + '.', true); };
      reader.readAsText(f);
      ev.target.value = '';
    });
    $('btn-template').addEventListener('click', function () { download('rebalancing-sample.csv', IO.sampleCsv()); });
    $('btn-orders').addEventListener('click', function () {
      const acting = state.results.filter(function (r) { return r.status === 'act'; });
      if (!acting.length) { setStatus('No client needs to act now, so there are no orders to download.', true); return; }
      download('orders-' + state.params.valuationDate + '.csv', IO.ordersCsv(state.results));
    });
    $('btn-reset-sample').addEventListener('click', function () {
      state.params = defaults();
      load(IO.sampleCsv(), 'Sample data');
    });
    $('btn-defaults').addEventListener('click', function () {
      const date = state.params.valuationDate;
      state.params = defaults();
      state.params.valuationDate = date;
      syncSettings();
      recompute();
    });

    load(IO.sampleCsv(), 'Sample data (fictional)');
  }

  init();
})();
