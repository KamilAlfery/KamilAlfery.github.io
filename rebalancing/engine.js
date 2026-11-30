/*
 * Portfolio rebalancing engine: pure functions, no DOM.
 * Works in the browser (window.Rebalance) and in Node (require).
 *
 * One currency, prices are the closing prices on the valuation date and are
 * assumed to hold on the trade date. See the rules section on the page.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rebalance = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULTS = {
    valuationDate: null,        // ISO date, required
    absBandPp: 5,               // absolute band, percentage points
    relBandPct: 25,             // relative band, % of the target weight
    minBandPp: 2,               // never tighter than this
    reserveDays: 90,            // withdrawals inside this window are held back as cash
    depositWaitDays: 30,        // a deposit inside this window may be worth waiting for
    minTradeAmount: 20000,      // skip trades smaller than this ...
    minTradePct: 0.5,           // ... or smaller than this % of assets (the larger limit wins)
    feePct: 0.1,                // broker fee, % of the trade amount
    feeMin: 50,                 // minimum fee per trade
    taxRatePct: 15,             // tax on gains, individuals
    corpTaxRatePct: 21,         // tax on gains, companies (no exemption)
    exemptYears: 3,             // lots held for more than this many years are tax exempt
    taxableOverweightMult: 2,   // taxable lots are sold only beyond this multiple of the band
    waitHorizonDays: 60,        // waiting for an exemption is considered up to this far ahead
    waitMinSaving: 10000        // ... and only if it saves at least this much
  };

  // ---------- dates (ISO strings, UTC, no time zones) ----------

  const DAY = 86400000;

  function parseISO(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
    if (!m) throw new Error('Bad date: ' + s);
    return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  }
  function toISO(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function addDays(iso, n) { return toISO(parseISO(iso) + n * DAY); }
  function addYears(iso, n) {
    const d = new Date(parseISO(iso));
    const y = d.getUTCFullYear() + n, mo = d.getUTCMonth(), day = d.getUTCDate();
    let t = Date.UTC(y, mo, day);
    if (new Date(t).getUTCMonth() !== mo) t = Date.UTC(y, mo, 28); // 29 Feb falls back to 28 Feb
    return toISO(t);
  }
  // First day on which a lot bought on `buyISO` is exempt: the day after the anniversary.
  function exemptFrom(buyISO, years) { return addDays(addYears(buyISO, years), 1); }

  function taxRateFor(type, p) { return (type === 'company' ? p.corpTaxRatePct : p.taxRatePct) / 100; }

  function isExempt(buyISO, tradeISO, type, p) {
    if (taxRateFor(type, p) <= 0) return true;      // no tax at all, nothing to protect
    if (type === 'company') return false;           // companies get no exemption
    return tradeISO >= exemptFrom(buyISO, p.exemptYears);
  }

  // The 5/25 band: the tighter of an absolute and a relative width, but never below the minimum.
  function bandFor(target, p) {
    return Math.max(p.minBandPp / 100, Math.min(p.absBandPp / 100, p.relBandPct / 100 * target));
  }

  function feeOf(amount, p) {
    return amount > 0 ? Math.max(p.feeMin, p.feePct / 100 * amount) : 0;
  }

  // ---------- preparing a client ----------

  function prepare(client, p) {
    const val = p.valuationDate;
    const type = client.type === 'company' ? 'company' : 'individual';
    const secs = client.targets.filter(function (t) { return t.ticker !== 'CASH'; });
    const cashT = client.targets.find(function (t) { return t.ticker === 'CASH'; });
    const wSec = secs.reduce(function (s, t) { return s + t.weight; }, 0);
    const cashW = cashT ? cashT.weight : Math.max(0, 1 - wSec);

    const lotsBy = {};
    client.lots.forEach(function (l) { (lotsBy[l.ticker] = lotsBy[l.ticker] || []).push(l); });
    Object.keys(lotsBy).forEach(function (k) {
      lotsBy[k].sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    });

    const holdings = secs.map(function (t) {
      const lots = lotsBy[t.ticker] || [];
      const units = lots.reduce(function (s, l) { return s + l.units; }, 0);
      return { ticker: t.ticker, target: t.weight, price: t.price, units: units, value: units * t.price, lots: lots };
    });

    const reserveEnd = addDays(val, p.reserveDays);
    const depositEnd = addDays(val, p.depositWaitDays);
    let reserve = 0;
    client.flows.forEach(function (f) {
      if (f.date > val && f.date <= reserveEnd && f.amount < 0) reserve += -f.amount;
    });
    const deposits = client.flows
      .filter(function (f) { return f.amount > 0 && f.date > val && f.date <= depositEnd; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });

    const secValue = holdings.reduce(function (s, h) { return s + h.value; }, 0);
    const total = secValue + client.cash;
    // Weights are measured on the investable base: total assets minus the reserve held for withdrawals.
    const net = Math.max(total - reserve, 1);

    return {
      name: client.name, type: type, note: client.note || '',
      holdings: holdings, cash: client.cash, cashW: cashW,
      reserve: reserve, deposits: deposits, total: total, net: net,
      flows: client.flows.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; })
    };
  }

  // ---------- one set of trades for a given trade date ----------

  // Scale desired purchases down so that amounts plus fees fit in the budget.
  function scaleBuys(desired, budget, p) {
    let scale = 1;
    for (let k = 0; k < 8; k++) {
      let spend = 0;
      desired.forEach(function (d) { const a = d.amount * scale; spend += a + feeOf(a, p); });
      if (spend <= budget + 1e-9) break;
      scale *= Math.max(0, budget / spend) * 0.999;
    }
    return desired.map(function (d) { return { h: d.h, amount: d.amount * scale }; });
  }

  function fifoSell(h, units, price, tradeDate, fee, base, p) {
    let remaining = units;
    const slices = [];
    const totalProceeds = units * price;
    for (let i = 0; i < h.lots.length && remaining > 0; i++) {
      const lot = h.lots[i];
      const take = Math.min(lot.units, remaining);
      remaining -= take;
      const proceeds = take * price;
      const feeShare = totalProceeds > 0 ? fee * proceeds / totalProceeds : 0;
      slices.push({
        date: lot.date, units: take, cost: take * lot.cost, proceeds: proceeds,
        gain: proceeds - take * lot.cost - feeShare,
        exempt: isExempt(lot.date, tradeDate, base.type, p)
      });
    }
    return slices;
  }

  function buildPlan(base, p, tradeDate) {
    const net = base.net;
    const minAmt = Math.max(p.minTradeAmount, p.minTradePct / 100 * base.total);
    const taxRate = taxRateFor(base.type, p);

    const rows = base.holdings.map(function (h) {
      const tv = h.target * net;
      const band = bandFor(h.target, p);
      let exemptUnits = 0;
      h.lots.forEach(function (l) { if (isExempt(l.date, tradeDate, base.type, p)) exemptUnits += l.units; });
      return {
        h: h, tv: tv, d: tv - h.value, band: band,
        exemptCap: exemptUnits * h.price,
        excessOverDouble: h.value - (tv + p.taxableOverweightMult * band * net)
      };
    });

    // 1. Sales to bring overweights back to target; taxable lots are mostly held.
    const sells = [];
    const heldForTax = [];
    const skipped = [];
    rows.forEach(function (r) {
      if (r.d >= 0) return;
      const desired = -r.d;
      const allowed = Math.max(r.exemptCap, r.excessOverDouble > 0 ? r.excessOverDouble : 0);
      const amt = Math.min(desired, allowed, r.h.value);
      if (desired - amt > minAmt * 0.25) heldForTax.push({ ticker: r.h.ticker, amount: desired - amt });
      const units = Math.floor(amt / r.h.price + 1e-9);
      if (units <= 0) return;
      if (units * r.h.price < minAmt) { skipped.push({ ticker: r.h.ticker, side: 'sell', amount: units * r.h.price }); return; }
      sells.push({ row: r, units: units, forced: false });
    });

    function sellProceeds() {
      let proceeds = 0, fees = 0;
      sells.forEach(function (s) { const a = s.units * s.row.h.price; proceeds += a; fees += feeOf(a, p); });
      return { proceeds: proceeds, fees: fees };
    }

    // 2. If the cash reserve is still short, sell more, largest overweight first (taxable lots included).
    let free = base.cash - base.reserve;
    let sp = sellProceeds();
    if (free + sp.proceeds - sp.fees < 0) {
      const order = rows.slice().sort(function (a, b) { return (b.h.value - b.tv) - (a.h.value - a.tv); });
      for (let i = 0; i < order.length; i++) {
        const need = -(free + sp.proceeds - sp.fees);
        if (need <= 1e-9) break;
        const r = order[i];
        let s = sells.find(function (x) { return x.row === r; });
        const already = s ? s.units : 0;
        const avail = r.h.units - already;
        if (avail <= 0) continue;
        const extra = Math.min(avail, Math.ceil((need + p.feeMin) / (r.h.price * (1 - p.feePct / 100))));
        if (s) { s.units += extra; s.forced = true; }
        else { sells.push({ row: r, units: extra, forced: true }); }
        sp = sellProceeds();
      }
    }

    // 3. Purchases funded by cash above what we want to keep, plus sale proceeds.
    const cashKeep = base.cashW * net;
    const budget = Math.max(0, free + sp.proceeds - sp.fees - cashKeep);
    const soldTickers = sells.map(function (s) { return s.row.h.ticker; });
    const desiredBuys = rows
      .filter(function (r) { return r.d > 0 && soldTickers.indexOf(r.h.ticker) < 0; })
      .map(function (r) { return { h: r.h, amount: r.d }; });
    const scaled = scaleBuys(desiredBuys, budget, p);
    const buys = [];
    scaled.forEach(function (b) {
      const units = Math.floor(b.amount / b.h.price + 1e-9);
      const amount = units * b.h.price;
      if (units <= 0) return;
      if (amount < minAmt) { skipped.push({ ticker: b.h.ticker, side: 'buy', amount: amount }); return; }
      buys.push({ h: b.h, units: units, amount: amount, fee: feeOf(amount, p) });
    });

    // 4. Assemble trades, FIFO lots and tax.
    const trades = [];
    let taxableGain = 0, fees = 0;
    sells.forEach(function (s) {
      const price = s.row.h.price, amount = s.units * price, fee = feeOf(amount, p);
      const slices = fifoSell(s.row.h, s.units, price, tradeDate, fee, base, p);
      const gain = slices.reduce(function (a, x) { return a + x.gain; }, 0);
      slices.forEach(function (x) { if (!x.exempt) taxableGain += x.gain; });
      fees += fee;
      trades.push({ side: 'sell', ticker: s.row.h.ticker, units: s.units, price: price, amount: amount, fee: fee, gain: gain, slices: slices, forced: s.forced });
    });
    buys.forEach(function (b) {
      fees += b.fee;
      trades.push({ side: 'buy', ticker: b.h.ticker, units: b.units, price: b.h.price, amount: b.amount, fee: b.fee, gain: 0, slices: [], forced: false });
    });
    const tax = Math.max(0, taxableGain) * taxRate;

    // 5. Where everything ends up.
    let cashAfter = base.cash;
    trades.forEach(function (t) { cashAfter += (t.side === 'sell' ? t.amount : -t.amount) - t.fee; });
    const after = {};
    base.holdings.forEach(function (h) {
      let u = h.units;
      trades.forEach(function (t) { if (t.ticker === h.ticker) u += t.side === 'buy' ? t.units : -t.units; });
      after[h.ticker] = { units: u, value: u * h.price };
    });

    return {
      tradeDate: tradeDate, trades: trades, fees: fees, tax: tax, taxableGain: taxableGain,
      cost: fees + tax, heldForTax: heldForTax, skipped: skipped,
      cashAfter: cashAfter, after: after,
      unfunded: Math.max(0, base.reserve - cashAfter)
    };
  }

  // ---------- waiting for a deposit: what would we buy on the deposit date? ----------

  function depositPlan(base, p, dep) {
    const netNew = base.net + dep.total;
    const free = base.cash - base.reserve;
    const cashKeep = base.cashW * netNew;
    const budget = Math.max(0, free + dep.total - cashKeep);
    const minAmt = Math.max(p.minTradeAmount, p.minTradePct / 100 * (base.total + dep.total));
    const desired = base.holdings
      .map(function (h) { return { h: h, amount: Math.max(0, h.target * netNew - h.value) }; })
      .filter(function (d) { return d.amount > 0; });
    const scaled = scaleBuys(desired, budget, p);
    const trades = [];
    let fees = 0, spent = 0;
    scaled.forEach(function (b) {
      const units = Math.floor(b.amount / b.h.price + 1e-9);
      const amount = units * b.h.price;
      if (units <= 0 || amount < minAmt) return;
      const fee = feeOf(amount, p);
      fees += fee; spent += amount + fee;
      trades.push({ side: 'buy', ticker: b.h.ticker, units: units, price: b.h.price, amount: amount, fee: fee, gain: 0, slices: [], forced: false });
    });
    const after = {};
    base.holdings.forEach(function (h) {
      let u = h.units;
      trades.forEach(function (t) { if (t.ticker === h.ticker) u += t.units; });
      after[h.ticker] = { units: u, value: u * h.price };
    });
    const cashAfter = base.cash + dep.total - spent;
    let inBand = true;
    base.holdings.forEach(function (h) {
      if (Math.abs(after[h.ticker].value / netNew - h.target) > bandFor(h.target, p) + 1e-12) inBand = false;
    });
    const cw = (cashAfter - base.reserve) / netNew;
    if (Math.abs(cw - base.cashW) > bandFor(base.cashW, p) + 1e-12) inBand = false;
    return { trades: trades, fees: fees, tax: 0, cost: fees, after: after, cashAfter: cashAfter, netNew: netNew, inBand: inBand };
  }

  // ---------- the decision for one client ----------

  function analyze(client, userParams) {
    const p = Object.assign({}, DEFAULTS, userParams || {});
    if (!p.valuationDate) throw new Error('valuationDate is required');
    const base = prepare(client, p);
    const val = p.valuationDate;

    const lines = base.holdings.map(function (h) {
      const band = bandFor(h.target, p);
      const now = h.value / base.net;
      return { ticker: h.ticker, target: h.target, band: band, now: now, after: now, breach: Math.abs(now - h.target) > band + 1e-12 };
    });
    const cashLine = {
      ticker: 'CASH', target: base.cashW, band: bandFor(base.cashW, p),
      now: (base.cash - base.reserve) / base.net, after: (base.cash - base.reserve) / base.net, breach: false
    };
    cashLine.breach = Math.abs(cashLine.now - cashLine.target) > cashLine.band + 1e-12;
    lines.push(cashLine);

    const shortfall = Math.max(0, base.reserve - base.cash);
    const breaches = lines.filter(function (l) { return l.breach; });
    const maxDrift = lines.reduce(function (m, l) { return Math.max(m, Math.abs(l.now - l.target)); }, 0);

    const result = {
      name: base.name, type: base.type, note: base.note, valuationDate: val,
      total: base.total, net: base.net, cash: base.cash, reserve: base.reserve, shortfall: shortfall,
      lines: lines, maxDrift: maxDrift, status: 'fine', waitUntil: null, saved: 0,
      reasons: [], plan: null, holdings: base.holdings, flows: base.flows, tradeDate: val,
      costNow: 0
    };

    function applyAfter(plan, netBase) {
      lines.forEach(function (l) {
        if (l.ticker === 'CASH') l.after = (plan.cashAfter - base.reserve) / netBase;
        else l.after = plan.after[l.ticker].value / netBase;
      });
    }

    if (!breaches.length && shortfall <= 0) {
      result.reasons.push({ kind: 'ok' });
      return result;
    }

    if (shortfall > 0) result.reasons.push({ kind: 'shortfall', cash: base.cash, needed: base.reserve, days: p.reserveDays });
    breaches.forEach(function (l) {
      if (l.ticker !== 'CASH' || shortfall <= 0) result.reasons.push({ kind: 'drift', ticker: l.ticker, now: l.now, target: l.target, band: l.band });
    });

    const planNow = buildPlan(base, p, val);
    result.costNow = planNow.cost;

    // Waiting for a deposit: only if it alone brings every holding back inside its band.
    if (shortfall <= 0 && base.deposits.length) {
      const dep = { date: base.deposits[0].date, total: base.deposits.reduce(function (s, d) { return s + d.amount; }, 0) };
      const dp = depositPlan(base, p, dep);
      if (dp.inBand) {
        result.status = 'wait'; result.waitUntil = dep.date; result.tradeDate = dep.date;
        result.plan = { tradeDate: dep.date, trades: dp.trades, fees: dp.fees, tax: 0, taxableGain: 0, cost: dp.cost, heldForTax: [], skipped: [], cashAfter: dp.cashAfter, after: dp.after, unfunded: 0, viaDeposit: true };
        result.saved = Math.max(0, planNow.cost - dp.cost);
        result.reasons.push({ kind: 'deposit-wait', date: dep.date, amount: dep.total, saved: result.saved, cost: dp.cost });
        applyAfter(result.plan, dp.netNew);
        return result;
      }
    }

    // Waiting for a tax exemption: taxable lots in the plan become exempt soon and waiting saves enough.
    if (shortfall <= 0 && planNow.tax > 0) {
      const horizon = addDays(val, p.waitHorizonDays);
      let latest = null, allSoon = true;
      planNow.trades.forEach(function (t) {
        t.slices.forEach(function (s) {
          if (s.exempt) return;
          const from = exemptFrom(s.date, p.exemptYears);
          if (base.type === 'company' || from > horizon) allSoon = false;
          else if (!latest || from > latest) latest = from;
        });
      });
      if (allSoon && latest) {
        const later = buildPlan(base, p, latest);
        const saving = planNow.tax - later.tax;
        if (saving >= p.waitMinSaving) {
          result.status = 'wait'; result.waitUntil = latest; result.tradeDate = latest; result.plan = later;
          result.saved = saving;
          result.reasons.push({ kind: 'tax-wait', date: latest, saved: saving, taxNow: planNow.tax, taxLater: later.tax });
          applyAfter(later, base.net);
          return result;
        }
      }
    }

    // Nothing to do: drift is only in holdings we deliberately hold, or trades are noise.
    if (!planNow.trades.length) {
      if (planNow.heldForTax.length) {
        result.status = 'wait';
        planNow.heldForTax.forEach(function (h) {
          result.reasons.push({ kind: 'held-tax', ticker: h.ticker, amount: h.amount });
        });
        result.reasons.push({ kind: 'fix-with-flows' });
      } else {
        result.status = 'fine';
        result.reasons.push({ kind: 'small', skipped: planNow.skipped });
      }
      result.plan = planNow;
      return result;
    }

    // Act now.
    result.status = 'act';
    result.plan = planNow;
    applyAfter(planNow, base.net);
    const forced = planNow.trades.filter(function (t) { return t.forced; });
    forced.forEach(function (t) { result.reasons.push({ kind: 'forced-sale', ticker: t.ticker }); });
    result.reasons.push({ kind: 'trades', trades: planNow.trades.map(function (t) { return { side: t.side, ticker: t.ticker, units: t.units }; }), cost: planNow.cost });
    if (planNow.cashAfter - base.reserve < 0) {
      result.reasons.push({ kind: 'unfunded', amount: base.reserve - planNow.cashAfter });
    }
    planNow.heldForTax.forEach(function (h) {
      result.reasons.push({ kind: 'held-tax', ticker: h.ticker, amount: h.amount });
    });
    return result;
  }

  function analyzeAll(clients, params) {
    return clients.map(function (c) { return analyze(c, params); });
  }

  return {
    DEFAULTS: DEFAULTS, analyze: analyze, analyzeAll: analyzeAll,
    bandFor: bandFor, isExempt: isExempt, exemptFrom: exemptFrom, feeOf: feeOf,
    addDays: addDays, addYears: addYears, parseISO: parseISO, toISO: toISO,
    _prepare: prepare, _buildPlan: buildPlan
  };
});
