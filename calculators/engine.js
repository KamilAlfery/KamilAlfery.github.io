/* Compounding, growth and loan arithmetic. Monthly periods; nominal annual rates. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Balance by month with deposits at the end of each month. rate: nominal annual, compounded monthly.
  function growth(pv, monthly, rate, years) {
    const n = Math.round(years * 12), i = rate / 12, bal = [pv], paid = [pv];
    for (let k = 1; k <= n; k++) { bal.push(bal[k - 1] * (1 + i) + monthly); paid.push(paid[k - 1] + monthly); }
    return { balance: bal, paid: paid, final: bal[n], invested: paid[n], gain: bal[n] - paid[n] };
  }
  // Closed form for the same thing, used as a cross-check.
  function futureValue(pv, monthly, rate, years) {
    const n = Math.round(years * 12), i = rate / 12;
    return Math.abs(i) < 1e-14 ? pv + monthly * n : pv * Math.pow(1 + i, n) + monthly * (Math.pow(1 + i, n) - 1) / i;
  }
  // Monthly deposit needed to reach a goal.
  function requiredDeposit(goal, pv, rate, years) {
    const n = Math.round(years * 12), i = rate / 12, g = Math.abs(i) < 1e-14 ? n : (Math.pow(1 + i, n) - 1) / i;
    return (goal - pv * (Math.pow(1 + i, n))) / g;
  }
  function cagr(start, end, years) { return Math.pow(end / start, 1 / years) - 1; }
  function yearsToDouble(rate) { return rate > 0 ? Math.log(2) / Math.log(1 + rate) : Infinity; }
  function realReturn(nominal, inflation) { return (1 + nominal) / (1 + inflation) - 1; }
  function effectiveRate(nominal, m) { return Math.pow(1 + nominal / m, m) - 1; }

  function payment(P, rate, n) {
    const i = rate / 12;
    return Math.abs(i) < 1e-14 ? P / n : P * i / (1 - Math.pow(1 + i, -n));
  }
  /** Amortisation with an optional extra monthly payment. */
  function loan(P, rate, n, extra) {
    const i = rate / 12, pay = payment(P, rate, n), rows = [];
    let bal = P, totalInt = 0, k = 0;
    while (bal > 0.005 && k < n + 1000) {
      k++;
      const int = bal * i;
      let pr = Math.min(bal, pay - int + (extra || 0));
      if (pr < 0) pr = 0;
      bal -= pr; totalInt += int;
      rows.push({ k: k, payment: pr + int, interest: int, principal: pr, balance: Math.max(0, bal) });
    }
    return { payment: pay, months: k, totalInterest: totalInt, totalPaid: P + totalInt, rows: rows };
  }

  return { growth: growth, futureValue: futureValue, requiredDeposit: requiredDeposit, cagr: cagr, yearsToDouble: yearsToDouble, realReturn: realReturn, effectiveRate: effectiveRate, payment: payment, loan: loan };
});
