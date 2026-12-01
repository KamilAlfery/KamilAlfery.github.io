/* Bond mathematics on a coupon date: price, yield to maturity, duration, convexity, DV01. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Bonds = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Cash flows of a plain bond: n = years * freq payments, the last includes the face value.
  function cashflows(face, couponRate, freq, years) {
    const n = Math.round(years * freq), cf = [];
    for (let k = 1; k <= n; k++) cf.push({ t: k / freq, cf: face * couponRate / freq + (k === n ? face : 0) });
    return cf;
  }
  // y is the annual yield compounded freq times a year.
  function price(cf, y, freq) {
    let p = 0;
    for (let i = 0; i < cf.length; i++) p += cf[i].cf / Math.pow(1 + y / freq, cf[i].t * freq);
    return p;
  }
  function ytm(cf, target, freq) {
    let lo = -0.99 * freq, hi = 10;
    if (price(cf, lo, freq) < target || price(cf, hi, freq) > target) return NaN;
    for (let i = 0; i < 200; i++) { const m = 0.5 * (lo + hi); if (price(cf, m, freq) > target) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  }
  function risk(cf, y, freq) {
    const P = price(cf, y, freq), g = 1 + y / freq;
    let mac = 0, conv = 0;
    cf.forEach(function (c) {
      const k = c.t * freq, pv = c.cf / Math.pow(g, k);
      mac += c.t * pv; conv += c.cf * k * (k + 1) / Math.pow(g, k + 2);
    });
    mac /= P; conv /= (P * freq * freq);
    const mod = mac / g;
    return { price: P, macaulay: mac, modified: mod, convexity: conv, dv01: P * mod * 1e-4 };
  }
  // Price change for a yield shift dy (decimal): exact, duration only, duration plus convexity.
  function shift(cf, y, freq, dy) {
    const r = risk(cf, y, freq), exact = price(cf, y + dy, freq);
    return { exact: exact, duration: r.price * (1 - r.modified * dy), second: r.price * (1 - r.modified * dy + 0.5 * r.convexity * dy * dy) };
  }
  // Price of a zero-coupon bond and a par-yield helper used for comparisons.
  function zero(face, y, years, freq) { return face / Math.pow(1 + y / freq, years * freq); }

  return { cashflows: cashflows, price: price, ytm: ytm, risk: risk, shift: shift, zero: zero };
});
