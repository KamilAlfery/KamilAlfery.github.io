(function () {
  'use strict';

  const O = window.Options, C = window.Charts;
  const $ = function (id) { return document.getElementById(id); };
  const esc = C.esc;

  function read() {
    const num = function (id) { const v = parseFloat($(id).value); return isFinite(v) ? v : NaN; };
    return {
      type: $('type').value, mode: $('mode').value,
      S: num('S'), K: num('K'), T: num('days') / 365,
      r: num('r') / 100, q: (num('q') || 0) / 100,
      sigma: num('sigma') / 100, mkt: num('mkt')
    };
  }

  function fmt(x, d) {
    if (!isFinite(x)) return 'n/a';
    return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function row(label, value, hint) {
    return '<tr><th scope="row" style="font-weight:500;color:var(--ink);font-size:0.97rem">' + esc(label) +
      (hint ? '<div class="hint" style="font-weight:400;color:var(--muted);font-size:0.82rem">' + esc(hint) + '</div>' : '') +
      '</th><td class="num">' + value + '</td></tr>';
  }

  function render() {
    const v = read();
    $('vol-field').hidden = v.mode === 'iv';
    $('price-field').hidden = v.mode !== 'iv';

    const out = $('result');
    if (!(v.S > 0) || !(v.K > 0) || !(v.T >= 0) || !isFinite(v.r)) {
      out.innerHTML = '<p class="note">Enter a positive spot price and strike, and a non-negative number of days.</p>';
      $('chart').innerHTML = ''; $('legend').innerHTML = ''; $('chart-note').textContent = '';
      return;
    }

    let sigma = v.sigma;
    let headline = '', sub = '', warn = '';
    if (v.mode === 'iv') {
      const b = O.priceBounds({ S: v.S, K: v.K, T: v.T, r: v.r, q: v.q, type: v.type });
      const iv = O.impliedVol({ price: v.mkt, S: v.S, K: v.K, T: v.T, r: v.r, q: v.q, type: v.type });
      if (iv === null) {
        out.innerHTML = '<p class="result-big" aria-hidden="true">n/a</p>' +
          '<p class="note">No volatility reproduces this price. Without arbitrage a ' + v.type + ' with these inputs is worth between ' +
          fmt(b.lower, 4) + ' and ' + fmt(b.upper, 4) + (v.T > 0 ? '.' : ', and with no time left it is worth exactly its payoff.') + '</p>';
        drawChart(v, NaN);
        return;
      }
      sigma = iv;
      headline = fmt(iv * 100, 2) + '%';
      sub = 'Implied volatility for a market price of ' + fmt(v.mkt, 4) + '.';
    } else {
      if (!(sigma >= 0)) { out.innerHTML = '<p class="note">Enter a volatility of zero or more.</p>'; return; }
    }

    const g = O.bsm({ S: v.S, K: v.K, T: v.T, r: v.r, q: v.q, sigma: sigma, type: v.type });
    const d = O.toDisplay(g);
    const intrinsic = O.payoff(v.type, v.K, v.S);
    const call = v.type === 'call', put = call ? null : true;
    const other = O.bsm({ S: v.S, K: v.K, T: v.T, r: v.r, q: v.q, sigma: sigma, type: call ? 'put' : 'call' });
    const cPrice = call ? g.price : other.price, pPrice = call ? other.price : g.price;
    const parityLeft = cPrice - pPrice;
    const parityRight = v.S * Math.exp(-v.q * v.T) - v.K * Math.exp(-v.r * v.T);

    if (v.mode === 'price') {
      headline = fmt(g.price, 4);
      sub = 'Model price of the ' + v.type + ' at a volatility of ' + fmt(sigma * 100, 2) + '%.';
    }
    const breakeven = call ? v.K + g.price : v.K - g.price;

    out.innerHTML =
      '<p class="result-big">' + esc(headline) + '</p><p class="note">' + esc(sub) + '</p>' +
      '<div class="table-wrap"><table class="table"><tbody>' +
      row('Price', fmt(g.price, 4)) +
      row('Intrinsic value', fmt(intrinsic, 4), 'What exercising right now would pay') +
      row('Time value', fmt(g.price - intrinsic, 4)) +
      row('Delta', fmt(d.delta, 4), 'Change in value per 1 unit of spot') +
      row('Gamma', fmt(d.gamma, 5), 'Change in delta per 1 unit of spot') +
      row('Vega', fmt(d.vega, 4), 'Change per volatility point') +
      row('Theta', fmt(d.theta, 4), 'Change per calendar day') +
      row('Rho', fmt(d.rho, 4), 'Change per percentage point of the rate') +
      row('Chance of finishing in the money', fmt(d.probITM * 100, 1) + '%', 'Under the risk-neutral measure') +
      row('Breakeven at expiry', fmt(breakeven, 2), 'Spot price at which the buyer breaks even') +
      row('Put–call parity', parityLeft.toFixed(6) + ' = ' + parityRight.toFixed(6), 'Call minus put equals S e^(−qT) − K e^(−rT)') +
      '</tbody></table></div>';

    drawChart(v, sigma);
  }

  function drawChart(v, sigma) {
    const metric = $('metric').value;
    if (!isFinite(sigma)) { $('chart').innerHTML = ''; $('legend').innerHTML = ''; $('chart-note').textContent = ''; return; }
    const lo = Math.min(v.S, v.K) * 0.6, hi = Math.max(v.S, v.K) * 1.4;
    const N = 160;
    const xs = Array.from({ length: N + 1 }, function (_, i) { return lo + (hi - lo) * i / N; });
    const at = function (S, T) { return O.bsm({ S: S, K: v.K, T: T, r: v.r, q: v.q, sigma: sigma, type: v.type }); };
    const series = [];
    let ylabel = '', title = '', legend = '', note = '';

    if (metric === 'value') {
      series.push({ name: 'Today', cls: 'line-a', points: xs.map(function (s) { return [s, at(s, v.T).price]; }) });
      series.push({ name: 'At expiry', cls: 'line-c', points: xs.map(function (s) { return [s, O.payoff(v.type, v.K, s)]; }) });
      ylabel = 'Option value'; title = 'Option value against the spot price';
      legend = '<span><i class="swatch a"></i>value today</span><span><i class="swatch" style="border:1.5px dashed var(--ink);background:none"></i>value at expiry</span>';
      note = 'The gap between the two lines is the time value. It is widest at the strike.';
    } else {
      const pick = { delta: 'delta', gamma: 'gamma', vega: 'vega', theta: 'theta' }[metric];
      series.push({ name: metric, cls: 'line-a', points: xs.map(function (s) { return [s, O.toDisplay(at(s, v.T))[pick]]; }) });
      ylabel = { delta: 'Delta', gamma: 'Gamma', vega: 'Vega (per volatility point)', theta: 'Theta (per day)' }[metric];
      title = ylabel + ' against the spot price';
      legend = '<span><i class="swatch a"></i>' + esc(ylabel.toLowerCase()) + '</span>';
      note = {
        delta: 'Delta moves from near zero far out of the money to near one (call) or minus one (put) deep in the money.',
        gamma: 'Gamma peaks close to the strike and grows as expiry nears. That is where delta changes fastest.',
        vega: 'Sensitivity to volatility is largest for options at the money and falls away on both sides.',
        theta: 'Time decay is steepest at the money. A negative number is value lost per day for the holder.'
      }[metric];
    }
    $('legend').innerHTML = legend;
    $('chart').innerHTML = C.lineChart({
      series: series, xLabel: 'Spot price', yLabel: ylabel, title: title,
      vlines: [{ x: v.K, label: 'strike' }],
      dots: [{ x: v.S, y: series[0].points.reduce(function (best, p) { return Math.abs(p[0] - v.S) < Math.abs(best[0] - v.S) ? p : best; })[1] }]
    });
    $('chart-note').textContent = note + ' The dot marks the current spot price.';
  }

  ['type', 'mode', 'S', 'K', 'days', 'r', 'q', 'sigma', 'mkt', 'metric'].forEach(function (id) {
    $(id).addEventListener('input', render);
    $(id).addEventListener('change', render);
  });
  render();
})();
