/*
 * CSV reading and writing for the rebalancing tool. No DOM.
 *
 * One long-format CSV holds everything. Columns:
 *   record, client, type, ticker, date, units, price, weight_pct, amount, note
 *
 *   meta    date                              valuation date
 *   client  client, type, note                type is "individual" or "company"
 *   target  client, ticker, price, weight_pct target weight and current price (ticker CASH: weight only)
 *   lot     client, ticker, date, units, price  a purchase: date, units, price paid per unit
 *   cash    client, amount                    cash held
 *   flow    client, date, amount, note        planned deposit (+) or withdrawal (-)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RebalanceIO = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COLUMNS = ['record', 'client', 'type', 'ticker', 'date', 'units', 'price', 'weight_pct', 'amount', 'note'];

  function parseCsv(text) {
    text = String(text).replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
    const rows = [];
    let row = [], field = '', inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
        } else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
        row = [];
      } else field += c;
    }
    row.push(field);
    if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
    return { rows: rows, delim: delim };
  }

  function num(s, delim) {
    if (s === undefined || s === null) return NaN;
    s = String(s).replace(/[\s ]/g, '');
    if (s === '') return NaN;
    if (delim === ';') s = s.replace(',', '.');
    return Number(s);
  }

  function isoDate(s) {
    s = String(s || '').trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (!m) m = null;
    if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    const cz = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/.exec(s); // 15. 1. 2027
    if (cz) return cz[3] + '-' + ('0' + cz[2]).slice(-2) + '-' + ('0' + cz[1]).slice(-2);
    return null;
  }

  function parseData(text) {
    const parsed = parseCsv(text);
    const warnings = [];
    if (parsed.rows.length < 2) return { clients: [], valuationDate: null, warnings: ['The file has no data rows.'] };
    const header = parsed.rows[0].map(function (h) { return h.trim().toLowerCase(); });
    const idx = {};
    COLUMNS.forEach(function (c) { idx[c] = header.indexOf(c); });
    ['record', 'client'].forEach(function (c) {
      if (idx[c] < 0) warnings.push('Missing column "' + c + '".');
    });
    if (idx.record < 0 || idx.client < 0) return { clients: [], valuationDate: null, warnings: warnings };

    const get = function (r, c) { return idx[c] >= 0 ? (r[idx[c]] || '').trim() : ''; };
    const clients = {};
    const order = [];
    let valuationDate = null;
    const ensure = function (name) {
      if (!clients[name]) { clients[name] = { name: name, type: 'individual', note: '', targets: [], lots: [], cash: 0, flows: [] }; order.push(name); }
      return clients[name];
    };

    parsed.rows.slice(1).forEach(function (r, i) {
      const line = i + 2;
      const rec = get(r, 'record').toLowerCase();
      const name = get(r, 'client');
      if (rec === 'meta') {
        const d = isoDate(get(r, 'date'));
        if (d) valuationDate = d; else warnings.push('Line ' + line + ': the meta row needs a valid date.');
        return;
      }
      if (!rec) return;
      if (!name) { warnings.push('Line ' + line + ': missing client name.'); return; }
      const c = ensure(name);
      const ticker = get(r, 'ticker').toUpperCase();
      if (rec === 'client') {
        const t = get(r, 'type').toLowerCase();
        c.type = t === 'company' ? 'company' : 'individual';
        c.note = get(r, 'note');
      } else if (rec === 'target') {
        const w = num(get(r, 'weight_pct'), parsed.delim), pr = num(get(r, 'price'), parsed.delim);
        if (!ticker || !isFinite(w) || w < 0) { warnings.push('Line ' + line + ': target needs a ticker and a weight.'); return; }
        if (ticker !== 'CASH' && !(pr > 0)) { warnings.push('Line ' + line + ': target ' + ticker + ' needs a positive price.'); return; }
        c.targets.push({ ticker: ticker, weight: w / 100, price: ticker === 'CASH' ? 1 : pr });
      } else if (rec === 'lot') {
        const d = isoDate(get(r, 'date')), u = num(get(r, 'units'), parsed.delim), pr = num(get(r, 'price'), parsed.delim);
        if (!ticker || !d || !(u > 0) || !(pr >= 0)) { warnings.push('Line ' + line + ': lot needs ticker, date, units and price.'); return; }
        c.lots.push({ ticker: ticker, date: d, units: u, cost: pr });
      } else if (rec === 'cash') {
        const a = num(get(r, 'amount'), parsed.delim);
        if (!isFinite(a)) { warnings.push('Line ' + line + ': cash needs an amount.'); return; }
        c.cash += a;
      } else if (rec === 'flow') {
        const d = isoDate(get(r, 'date')), a = num(get(r, 'amount'), parsed.delim);
        if (!d || !isFinite(a)) { warnings.push('Line ' + line + ': flow needs a date and an amount.'); return; }
        c.flows.push({ date: d, amount: a, note: get(r, 'note') });
      } else {
        warnings.push('Line ' + line + ': unknown record type "' + rec + '".');
      }
    });

    const list = order.map(function (n) { return clients[n]; });
    list.forEach(function (c) { validateClient(c, valuationDate, warnings); });
    return { clients: list, valuationDate: valuationDate, warnings: warnings };
  }

  function validateClient(c, val, warnings) {
    const tickers = c.targets.map(function (t) { return t.ticker; });
    const sum = c.targets.reduce(function (s, t) { return s + t.weight; }, 0);
    if (!c.targets.length) warnings.push(c.name + ': no target weights.');
    else if (Math.abs(sum - 1) > 0.0005) warnings.push(c.name + ': target weights add up to ' + (sum * 100).toFixed(2) + '%, not 100%.');
    if (!c.lots.length && c.cash <= 0) warnings.push(c.name + ': no positions and no cash.');
    if (c.cash < 0) warnings.push(c.name + ': negative cash.');
    const seen = {};
    c.lots.forEach(function (l) {
      if (tickers.indexOf(l.ticker) < 0) warnings.push(c.name + ': lot in ' + l.ticker + ' has no target row, so it is ignored.');
      if (val && l.date > val) warnings.push(c.name + ': ' + l.ticker + ' lot dated ' + l.date + ' is after the valuation date.');
      const key = [l.ticker, l.date, l.units, l.cost].join('|');
      if (seen[key]) warnings.push(c.name + ': ' + l.ticker + ' lot of ' + l.date + ' appears twice. Check for a duplicated row.');
      seen[key] = true;
    });
  }

  // ---------- writing ----------

  function csvField(v) {
    v = v === undefined || v === null ? '' : String(v);
    return /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function toCsv(rows) { return rows.map(function (r) { return r.map(csvField).join(','); }).join('\r\n') + '\r\n'; }

  function ordersCsv(results) {
    const rows = [['client', 'trade_date', 'side', 'ticker', 'units', 'price', 'amount', 'fee', 'estimated_gain', 'lots_sold']];
    results.forEach(function (r) {
      if (r.status !== 'act' || !r.plan) return;
      r.plan.trades.forEach(function (t) {
        rows.push([
          r.name, r.plan.tradeDate, t.side, t.ticker, t.units, t.price.toFixed(4),
          t.amount.toFixed(2), t.fee.toFixed(2), t.side === 'sell' ? t.gain.toFixed(2) : '',
          t.slices.map(function (s) { return s.date + 'x' + s.units + (s.exempt ? ' (exempt)' : ''); }).join('; ')
        ]);
      });
    });
    return toCsv(rows);
  }

  // ---------- fictional sample data ----------
  // Five invented clients, chosen so each outcome appears once. Valuation date 2026-11-30.

  const SAMPLE = [
    COLUMNS,
    ['meta', '', '', '', '2026-11-30', '', '', '', '', 'Valuation date'],

    // Client A: balanced, overweight world equities with old lots, so act now (mostly tax free).
    ['client', 'Client A', 'individual', '', '', '', '', '', '', 'Balanced growth, long horizon'],
    ['target', 'Client A', '', 'WORLD', '', '', 3480, 50, '', ''],
    ['target', 'Client A', '', 'EMERG', '', '', 1210, 10, '', ''],
    ['target', 'Client A', '', 'BOND', '', '', 960, 30, '', ''],
    ['target', 'Client A', '', 'GOLD', '', '', 2150, 5, '', ''],
    ['target', 'Client A', '', 'CASH', '', '', '', 5, '', ''],
    ['lot', 'Client A', '', 'WORLD', '2020-03-18', 1100, 2260, '', '', ''],
    ['lot', 'Client A', '', 'WORLD', '2024-08-05', 700, 3100, '', '', ''],
    ['lot', 'Client A', '', 'EMERG', '2021-02-08', 1400, 1330, '', '', ''],
    ['lot', 'Client A', '', 'BOND', '2022-01-14', 2700, 1010, '', '', ''],
    ['lot', 'Client A', '', 'GOLD', '2023-09-04', 250, 1720, '', '', ''],
    ['cash', 'Client A', '', '', '', '', '', '', 560000, ''],

    // Client B: retired, withdrawals ahead, cash does not cover them, so act now.
    ['client', 'Client B', 'individual', '', '', '', '', '', '', 'Retired, lives off the portfolio'],
    ['target', 'Client B', '', 'WORLD', '', '', 3480, 35, '', ''],
    ['target', 'Client B', '', 'EMERG', '', '', 1210, 10, '', ''],
    ['target', 'Client B', '', 'BOND', '', '', 960, 45, '', ''],
    ['target', 'Client B', '', 'CASH', '', '', '', 10, '', ''],
    ['lot', 'Client B', '', 'WORLD', '2019-09-02', 1500, 1980, '', '', ''],
    ['lot', 'Client B', '', 'WORLD', '2022-11-07', 800, 2760, '', '', ''],
    ['lot', 'Client B', '', 'EMERG', '2020-08-17', 1900, 1190, '', '', ''],
    ['lot', 'Client B', '', 'BOND', '2021-05-03', 5400, 1040, '', '', ''],
    ['cash', 'Client B', '', '', '', '', '', '', 650000, ''],
    ['flow', 'Client B', '', '', '2026-12-15', '', '', '', -300000, 'Planned one-off withdrawal'],
    ['flow', 'Client B', '', '', '2027-01-15', '', '', '', -400000, 'Planned one-off withdrawal'],

    // Client C: underweight bonds, a deposit arrives in 20 days and fixes it, so wait.
    ['client', 'Client C', 'individual', '', '', '', '', '', '', 'Regular saver'],
    ['target', 'Client C', '', 'WORLD', '', '', 3480, 60, '', ''],
    ['target', 'Client C', '', 'BOND', '', '', 960, 35, '', ''],
    ['target', 'Client C', '', 'CASH', '', '', '', 5, '', ''],
    ['lot', 'Client C', '', 'WORLD', '2023-02-13', 1450, 2620, '', '', ''],
    ['lot', 'Client C', '', 'BOND', '2024-04-22', 1900, 985, '', '', ''],
    ['cash', 'Client C', '', '', '', '', '', '', 260000, ''],
    ['flow', 'Client C', '', '', '2026-12-20', '', '', '', 700000, 'Planned deposit'],

    // Client D: far above target in a lot that becomes tax exempt in about 3 weeks, so wait.
    ['client', 'Client D', 'individual', '', '', '', '', '', '', 'Concentrated in one fund'],
    ['target', 'Client D', '', 'WORLD', '', '', 3480, 40, '', ''],
    ['target', 'Client D', '', 'BOND', '', '', 960, 50, '', ''],
    ['target', 'Client D', '', 'CASH', '', '', '', 10, '', ''],
    ['lot', 'Client D', '', 'WORLD', '2023-12-20', 5200, 1950, '', '', ''],
    ['lot', 'Client D', '', 'BOND', '2022-03-09', 6200, 1030, '', '', ''],
    ['cash', 'Client D', '', '', '', '', '', '', 1250000, ''],

    // Client E: everything inside its band, so fine.
    ['client', 'Client E', 'individual', '', '', '', '', '', '', 'Balanced, recently rebalanced'],
    ['target', 'Client E', '', 'WORLD', '', '', 3480, 50, '', ''],
    ['target', 'Client E', '', 'EMERG', '', '', 1210, 10, '', ''],
    ['target', 'Client E', '', 'BOND', '', '', 960, 35, '', ''],
    ['target', 'Client E', '', 'CASH', '', '', '', 5, '', ''],
    ['lot', 'Client E', '', 'WORLD', '2021-10-11', 1650, 2410, '', '', ''],
    ['lot', 'Client E', '', 'EMERG', '2022-09-12', 1000, 1260, '', '', ''],
    ['lot', 'Client E', '', 'BOND', '2023-03-06', 4400, 990, '', '', ''],
    ['cash', 'Client E', '', '', '', '', '', '', 500000, '']
  ];

  function sampleCsv() { return toCsv(SAMPLE); }

  return { COLUMNS: COLUMNS, parseCsv: parseCsv, parseData: parseData, toCsv: toCsv, ordersCsv: ordersCsv, sampleCsv: sampleCsv };
});
