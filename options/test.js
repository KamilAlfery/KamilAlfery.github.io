// Run with: node options/test.js
const assert = require('node:assert/strict');
const O = require('./engine.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; }
}
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' expected ' + b + ' got ' + a);

console.log('normal distribution');
test('normCdf matches reference values to 1e-12', () => {
  near(O.normCdf(0), 0.5, 1e-15);
  near(O.normCdf(1), 0.8413447460685429, 1e-12);
  near(O.normCdf(1.96), 0.9750021048517795, 1e-12);
  near(O.normCdf(-2.5), 0.006209665325776132, 1e-13);
  near(O.normCdf(-8), 6.220960574271785e-16, 1e-17);
  near(O.normCdf(3) + O.normCdf(-3), 1, 1e-15);
});
test('normPdf integrates to the cdf (central differences)', () => {
  for (const x of [-2, -0.3, 0.8, 2.2]) {
    const h = 1e-5;
    near((O.normCdf(x + h) - O.normCdf(x - h)) / (2 * h), O.normPdf(x), 1e-9);
  }
});

console.log('prices');
test('Hull example: S=42 K=40 r=10% sigma=20% T=0.5 gives call 4.7594 and put 0.8086', () => {
  const base = { S: 42, K: 40, T: 0.5, r: 0.1, sigma: 0.2 };
  near(O.bsm({ ...base, type: 'call' }).price, 4.7594, 5e-5);
  near(O.bsm({ ...base, type: 'put' }).price, 0.8086, 5e-5);
});
test('at the money, one year, 5% rate, 20% vol: call 10.4506, put 5.5735, delta 0.6368', () => {
  const base = { S: 100, K: 100, T: 1, r: 0.05, sigma: 0.2 };
  const c = O.bsm({ ...base, type: 'call' }), p = O.bsm({ ...base, type: 'put' });
  near(c.price, 10.4506, 5e-5);
  near(p.price, 5.5735, 5e-5);
  near(c.delta, 0.6368, 5e-5);
  near(p.delta, -0.3632, 5e-5);
  near(c.gamma, 0.018762, 5e-6);
  near(c.vega, 37.524, 5e-3);
  near(c.theta, -6.414, 5e-3);
  near(c.rho, 53.232, 5e-3);
});
test('put-call parity with a dividend yield', () => {
  const o = { S: 87, K: 95, T: 0.8, r: 0.03, q: 0.025, sigma: 0.31 };
  const c = O.bsm({ ...o, type: 'call' }).price, p = O.bsm({ ...o, type: 'put' }).price;
  near(c - p, o.S * Math.exp(-o.q * o.T) - o.K * Math.exp(-o.r * o.T), 1e-12);
});

console.log('Greeks against finite differences');
test('delta, gamma, vega, theta, rho agree with bumped prices', () => {
  const cases = [
    { S: 100, K: 105, T: 0.75, r: 0.04, q: 0.01, sigma: 0.27 },
    { S: 50, K: 45, T: 0.2, r: 0.0, q: 0.0, sigma: 0.5 },
    { S: 3500, K: 3600, T: 2, r: 0.02, q: 0.03, sigma: 0.18 }
  ];
  for (const base of cases) for (const type of ['call', 'put']) {
    const o = { ...base, type };
    const g = O.bsm(o);
    const f = (patch) => O.bsm({ ...o, ...patch }).price;
    const hS = o.S * 1e-4, hv = 1e-5, hT = 1e-5, hr = 1e-6;
    near(g.delta, (f({ S: o.S + hS }) - f({ S: o.S - hS })) / (2 * hS), 1e-6, 'delta');
    near(g.gamma, (f({ S: o.S + hS }) - 2 * g.price + f({ S: o.S - hS })) / (hS * hS), 1e-6, 'gamma');
    near(g.vega, (f({ sigma: o.sigma + hv }) - f({ sigma: o.sigma - hv })) / (2 * hv), 1e-5 * o.S, 'vega');
    near(g.theta, -(f({ T: o.T + hT }) - f({ T: o.T - hT })) / (2 * hT), 1e-5 * o.S, 'theta');
    near(g.rho, (f({ r: o.r + hr }) - f({ r: o.r - hr })) / (2 * hr), 1e-5 * o.S, 'rho');
  }
});

console.log('edges');
test('at expiry the price is the payoff', () => {
  near(O.bsm({ S: 110, K: 100, T: 0, r: 0.05, sigma: 0.2, type: 'call' }).price, 10, 1e-12);
  near(O.bsm({ S: 110, K: 100, T: 0, r: 0.05, sigma: 0.2, type: 'put' }).price, 0, 1e-12);
});
test('very low volatility converges to the discounted forward intrinsic value', () => {
  const o = { S: 100, K: 90, T: 1, r: 0.05, q: 0, type: 'call' };
  near(O.bsm({ ...o, sigma: 1e-6 }).price, O.bsm({ ...o, sigma: 0 }).price, 1e-6);
  near(O.bsm({ ...o, sigma: 0 }).price, 100 - 90 * Math.exp(-0.05), 1e-12);
});
test('price rises with volatility and stays between the arbitrage bounds', () => {
  const o = { S: 100, K: 110, T: 1, r: 0.03, q: 0.01, type: 'call' };
  const b = O.priceBounds(o);
  let prev = -1;
  for (let s = 0.02; s <= 3; s += 0.07) {
    const p = O.bsm({ ...o, sigma: s }).price;
    assert.ok(p > prev && p >= b.lower && p <= b.upper);
    prev = p;
  }
});

console.log('implied volatility');
test('round trip over a grid of strikes, maturities, vols, types', () => {
  let n = 0;
  for (const type of ['call', 'put'])
    for (const K of [60, 90, 100, 115, 160])
      for (const T of [0.05, 0.5, 2])
        for (const sigma of [0.08, 0.2, 0.6, 1.4]) {
          const o = { S: 100, K, T, r: 0.03, q: 0.01, type };
          const price = O.bsm({ ...o, sigma }).price;
          const b = O.priceBounds(o);
          if (price <= b.lower + 1e-9) continue; // price carries no information about vol
          const iv = O.impliedVol({ ...o, price });
          assert.ok(iv !== null, 'solves ' + JSON.stringify(o) + ' ' + sigma);
          near(O.bsm({ ...o, sigma: iv }).price, price, 1e-9, 'reprices');
          n++;
        }
  assert.ok(n > 100, 'enough cases were checked: ' + n);
});
test('prices outside the no-arbitrage range have no implied volatility', () => {
  const o = { S: 100, K: 100, T: 1, r: 0.05, q: 0, type: 'call' };
  assert.equal(O.impliedVol({ ...o, price: 0.0 }), null);
  assert.equal(O.impliedVol({ ...o, price: 100 }), null);   // not below the spot
  assert.equal(O.impliedVol({ ...o, price: 2 }), null);     // below S - K e^{-rT} = 4.88
  assert.ok(O.impliedVol({ ...o, price: 10.4506 }) > 0.1999 && O.impliedVol({ ...o, price: 10.4506 }) < 0.2001);
});

console.log('\n' + passed + ' tests passed' + (process.exitCode ? ', some FAILED' : ''));
