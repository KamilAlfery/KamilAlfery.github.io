// Run with: node rebalancing/test.js
const assert = require('node:assert/strict');
const E = require('./engine.js');
const IO = require('./io.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; }
}
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' expected ' + b + ' got ' + a);

const P = { valuationDate: '2026-11-30' };
function client(over) {
  return Object.assign({
    name: 'T', type: 'individual', note: '',
    targets: [
      { ticker: 'AAA', weight: 0.6, price: 100 },
      { ticker: 'BBB', weight: 0.35, price: 50 },
      { ticker: 'CASH', weight: 0.05, price: 1 }
    ],
    lots: [
      { ticker: 'AAA', date: '2020-01-10', units: 6000, cost: 60 },
      { ticker: 'BBB', date: '2020-01-10', units: 7000, cost: 45 }
    ],
    cash: 50000, flows: []
  }, over);
}

console.log('bands');
test('5/25 band: tighter of 5pp and 25% of target, floor 2pp', () => {
  const p = Object.assign({}, E.DEFAULTS);
  near(E.bandFor(0.60, p), 0.05, 1e-12);
  near(E.bandFor(0.10, p), 0.025, 1e-12);
  near(E.bandFor(0.05, p), 0.02, 1e-12);
  near(E.bandFor(0.0, p), 0.02, 1e-12);
});

console.log('dates and exemption');
test('29 Feb anniversary falls back to 28 Feb, exemption starts the day after', () => {
  assert.equal(E.addYears('2020-02-29', 3), '2023-02-28');
  assert.equal(E.exemptFrom('2020-02-29', 3), '2023-03-01');
  assert.equal(E.exemptFrom('2023-11-30', 3), '2026-12-01');
});
test('a lot is exempt only after the third anniversary', () => {
  const p = Object.assign({}, E.DEFAULTS);
  assert.equal(E.isExempt('2023-11-30', '2026-11-30', 'individual', p), false);
  assert.equal(E.isExempt('2023-11-30', '2026-12-01', 'individual', p), true);
  assert.equal(E.isExempt('2000-01-01', '2026-12-01', 'company', p), false);
});

console.log('decisions');
test('everything inside its band and cash covers withdrawals: fine, no trades', () => {
  const c = client({ lots: [
    { ticker: 'AAA', date: '2020-01-10', units: 6100, cost: 60 },
    { ticker: 'BBB', date: '2020-01-10', units: 6800, cost: 45 }
  ], cash: 50000 });
  const r = E.analyze(c, P);
  assert.equal(r.status, 'fine');
  assert.equal(r.plan, null);
});

test('drift triggers a rebalance back to target, not just to the edge of the band', () => {
  const c = client({ lots: [
    { ticker: 'AAA', date: '2020-01-10', units: 7600, cost: 60 },
    { ticker: 'BBB', date: '2020-01-10', units: 5000, cost: 45 }
  ], cash: 40000 });
  const r = E.analyze(c, P);
  assert.equal(r.status, 'act');
  r.lines.forEach(l => near(l.after, l.target, 0.01, l.ticker));
  assert.ok(r.plan.trades.some(t => t.side === 'sell' && t.ticker === 'AAA'));
  assert.ok(r.plan.trades.some(t => t.side === 'buy' && t.ticker === 'BBB'));
});

test('cash that does not cover next-90-day withdrawals forces action even without drift', () => {
  const c = client({
    lots: [
      { ticker: 'AAA', date: '2020-01-10', units: 5900, cost: 60 },
      { ticker: 'BBB', date: '2020-01-10', units: 7000, cost: 45 }
    ],
    cash: 100000,
    flows: [{ date: '2026-12-20', amount: -600000, note: 'withdrawal' }]
  });
  const r = E.analyze(c, P);
  assert.equal(r.status, 'act');
  assert.ok(r.shortfall > 0);
  assert.ok(r.plan.trades.some(t => t.side === 'sell'));
  assert.ok(r.plan.cashAfter >= r.reserve - 1e-6, 'reserve is covered after trades');
});

test('withdrawals beyond the 90-day horizon are not reserved', () => {
  const c = client({ flows: [{ date: '2027-06-01', amount: -9e6, note: 'far away' }] });
  const base = E._prepare(c, Object.assign({}, E.DEFAULTS, P));
  assert.equal(base.reserve, 0);
});

test('FIFO sells the oldest lots first and flags exemption per lot', () => {
  const c = client({ lots: [
    { ticker: 'AAA', date: '2019-05-01', units: 2000, cost: 50 },
    { ticker: 'AAA', date: '2022-05-01', units: 6000, cost: 70 },
    { ticker: 'BBB', date: '2020-01-10', units: 5000, cost: 45 }
  ], cash: 40000 });
  const r = E.analyze(c, P);
  const sell = r.plan.trades.find(t => t.side === 'sell' && t.ticker === 'AAA');
  assert.ok(sell);
  assert.equal(sell.slices[0].date, '2019-05-01');
  assert.equal(sell.slices[0].exempt, true);
});

test('tax: only non-exempt gains are taxed, losses on taxable lots offset gains', () => {
  // Company: no exemption, 21% on net gain. Sells AAA lot with a gain of about (100-60)*units.
  const c = client({ type: 'company', lots: [
    { ticker: 'AAA', date: '2020-01-10', units: 9500, cost: 60 },
    { ticker: 'BBB', date: '2020-01-10', units: 2000, cost: 45 }
  ], cash: 20000 });
  const p = Object.assign({}, E.DEFAULTS, P, { taxableOverweightMult: 0.1 });
  const base = E._prepare(c, p);
  const plan = E._buildPlan(base, p, '2026-11-30');
  const sell = plan.trades.find(t => t.side === 'sell');
  assert.ok(sell);
  const gain = sell.units * (100 - 60) - sell.fee;
  near(plan.taxableGain, gain, 1e-6);
  near(plan.tax, gain * 0.21, 1e-6);
});

test('taxable lots with a gain are held when the overweight is within twice the band', () => {
  // AAA is 10pp over target (band 5pp), all lots bought recently, so taxable.
  const c = client({ lots: [
    { ticker: 'AAA', date: '2025-06-01', units: 7000, cost: 60 },
    { ticker: 'BBB', date: '2025-06-01', units: 5900, cost: 45 }
  ], cash: 60000 });
  const r = E.analyze(c, P);
  assert.notEqual(r.status, 'act');
  assert.ok(r.reasons.some(x => x.kind === 'held-tax'), 'explains why it holds');
});

test('waits for a deposit when buying alone brings everyone inside the band', () => {
  const c = client({
    lots: [
      { ticker: 'AAA', date: '2020-01-10', units: 6500, cost: 60 },
      { ticker: 'BBB', date: '2020-01-10', units: 5000, cost: 45 }
    ], cash: 50000,
    flows: [{ date: '2026-12-15', amount: 1500000, note: 'deposit' }]
  });
  const r = E.analyze(c, P);
  assert.equal(r.status, 'wait');
  assert.equal(r.waitUntil, '2026-12-15');
  assert.ok(r.plan.trades.every(t => t.side === 'buy'));
});

test('waits for a tax exemption when it saves enough, and then plans the sale on that date', () => {
  const c = client({ lots: [
    { ticker: 'AAA', date: '2023-12-10', units: 14000, cost: 50 },   // exempt from 2026-12-11
    { ticker: 'BBB', date: '2020-01-10', units: 3000, cost: 45 }
  ], cash: 100000 });
  const r = E.analyze(c, P);
  assert.equal(r.status, 'wait');
  assert.equal(r.waitUntil, '2026-12-11');
  assert.ok(r.saved >= E.DEFAULTS.waitMinSaving);
  assert.equal(r.plan.tax, 0);
});

test('does not wait when the saving is below the threshold', () => {
  const c = client({ lots: [
    { ticker: 'AAA', date: '2023-12-10', units: 14000, cost: 50 },
    { ticker: 'BBB', date: '2020-01-10', units: 3000, cost: 45 }
  ], cash: 100000 });
  const r = E.analyze(c, Object.assign({}, P, { waitMinSaving: 1e9 }));
  assert.equal(r.status, 'act');
});

console.log('csv');
test('sample data parses without warnings and yields all five outcomes', () => {
  const d = IO.parseData(IO.sampleCsv());
  assert.deepEqual(d.warnings, []);
  assert.equal(d.valuationDate, '2026-11-30');
  const res = E.analyzeAll(d.clients, { valuationDate: d.valuationDate });
  const by = {};
  res.forEach(r => { by[r.name] = r.status; });
  assert.deepEqual(by, { 'Client A': 'act', 'Client B': 'act', 'Client C': 'wait', 'Client D': 'wait', 'Client E': 'fine' });
});

test('semicolon CSV with decimal commas and Czech dates is understood', () => {
  const text = [
    'record;client;type;ticker;date;units;price;weight_pct;amount;note',
    'meta;;;;30. 11. 2026;;;;;',
    'target;X;;AAA;;;100,5;100;;',
    'lot;X;;AAA;1. 2. 2021;10;80,25;;;',
    'cash;X;;;;;;;1 500,50;'
  ].join('\n');
  const d = IO.parseData(text);
  assert.equal(d.valuationDate, '2026-11-30');
  assert.equal(d.clients[0].targets[0].price, 100.5);
  assert.equal(d.clients[0].lots[0].date, '2021-02-01');
  assert.equal(d.clients[0].lots[0].cost, 80.25);
  assert.equal(d.clients[0].cash, 1500.5);
});

test('quoted fields with commas and doubled quotes round-trip', () => {
  const csv = IO.toCsv([['a', 'b, c', 'say "hi"']]);
  assert.deepEqual(IO.parseCsv(csv).rows[0], ['a', 'b, c', 'say "hi"']);
});

test('suspicious input is flagged: duplicated lot, future purchase, weights not 100%', () => {
  const text = [
    'record,client,type,ticker,date,units,price,weight_pct,amount,note',
    'meta,,,,2026-11-30,,,,,',
    'target,X,,AAA,,,100,90,,',
    'lot,X,,AAA,2021-01-01,10,80,,,',
    'lot,X,,AAA,2021-01-01,10,80,,,',
    'lot,X,,AAA,2027-01-01,10,80,,,'
  ].join('\n');
  const w = IO.parseData(text).warnings.join('\n');
  assert.match(w, /add up to 90/);
  assert.match(w, /appears twice/);
  assert.match(w, /after the valuation date/);
});

test('orders CSV lists only clients that act now', () => {
  const d = IO.parseData(IO.sampleCsv());
  const res = E.analyzeAll(d.clients, { valuationDate: d.valuationDate });
  const rows = IO.parseCsv(IO.ordersCsv(res)).rows;
  const clients = new Set(rows.slice(1).map(r => r[0]));
  assert.deepEqual([...clients].sort(), ['Client A', 'Client B']);
});

console.log('invariants on random clients');
test('200 random clients: whole units, nothing oversold, cash conserved, costs consistent', () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let k = 0; k < 200; k++) {
    const n = 2 + Math.floor(rnd() * 3);
    const raw = Array.from({ length: n }, () => 0.1 + rnd());
    const sum = raw.reduce((a, b) => a + b, 0);
    const cashW = 0.02 + rnd() * 0.1;
    const targets = raw.map((w, i) => ({ ticker: 'S' + i, weight: w / sum * (1 - cashW), price: 20 + Math.floor(rnd() * 3000) }));
    targets.push({ ticker: 'CASH', weight: cashW, price: 1 });
    const lots = [];
    targets.slice(0, n).forEach(t => {
      const m = 1 + Math.floor(rnd() * 3);
      for (let j = 0; j < m; j++) {
        const y = 2018 + Math.floor(rnd() * 8), mo = 1 + Math.floor(rnd() * 12);
        lots.push({ ticker: t.ticker, date: y + '-' + ('0' + mo).slice(-2) + '-15', units: 1 + Math.floor(rnd() * 4000), cost: t.price * (0.5 + rnd()) });
      }
    });
    const flows = rnd() < 0.5 ? [{ date: '2026-12-' + ('0' + (1 + Math.floor(rnd() * 27))).slice(-2), amount: (rnd() < 0.5 ? -1 : 1) * Math.floor(rnd() * 3e6), note: '' }] : [];
    const c = { name: 'R' + k, type: rnd() < 0.2 ? 'company' : 'individual', note: '', targets, lots, cash: Math.floor(rnd() * 2e6), flows };
    const r = E.analyze(c, P);
    assert.ok(['act', 'wait', 'fine'].includes(r.status));
    if (!r.plan) continue;
    const held = {};
    c.lots.forEach(l => { held[l.ticker] = (held[l.ticker] || 0) + l.units; });
    let cash = c.cash, fees = 0;
    if (r.plan.viaDeposit) {
      // a plan that waits for a deposit starts from the cash after that deposit arrives
      const end = E.addDays(P.valuationDate, E.DEFAULTS.depositWaitDays);
      c.flows.forEach(f => { if (f.amount > 0 && f.date > P.valuationDate && f.date <= end) cash += f.amount; });
    }
    r.plan.trades.forEach(t => {
      assert.ok(Number.isInteger(t.units) && t.units > 0, 'whole units');
      assert.ok(t.fee >= 0);
      if (t.side === 'sell') { assert.ok(t.units <= held[t.ticker], 'not oversold'); cash += t.amount - t.fee; }
      else cash -= t.amount + t.fee;
      fees += t.fee;
      if (t.side === 'sell') assert.equal(t.slices.reduce((a, s) => a + s.units, 0), t.units, 'slices add up');
    });
    near(cash, r.plan.cashAfter, 1e-6, 'cash conserved');
    near(fees, r.plan.fees, 1e-6, 'fees add up');
    near(r.plan.cost, r.plan.fees + r.plan.tax, 1e-6, 'cost = fees + tax');
    assert.ok(r.plan.cashAfter >= -1e-6, 'never spends cash it does not have');
    r.lines.forEach(l => assert.ok(isFinite(l.after)));
  }
});

console.log('\n' + passed + ' tests passed' + (process.exitCode ? ', some FAILED' : ''));
