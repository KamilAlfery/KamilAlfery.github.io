'use strict';
const assert = require('assert');
const K = require('./engine.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('  ok  ' + name); }
const near = function (a, b, tol, m) { assert.ok(Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); };

t('classic cases: 60% even-money bet is 20%, fair bet is 0, negative edge is negative', function () {
  near(K.discrete(0.6, 1), 0.2, 1e-12); near(K.discrete(0.5, 1), 0, 1e-12); assert.ok(K.discrete(0.4, 1) < 0);
  near(K.discrete(0.55, 2), 0.55 - 0.45 / 2, 1e-12);
});
t('Kelly maximises the growth rate over a fine grid', function () {
  const p = 0.55, b = 1.5, f = K.discrete(p, b);
  for (let x = 0.01; x < 0.99; x += 0.01) assert.ok(K.growthDiscrete(p, b, x) <= K.growthDiscrete(p, b, f) + 1e-12);
  near(K.growthDiscrete(p, b, 0), 0, 1e-12);
});
t('over-betting: at twice Kelly the growth rate is about zero or less (continuous case: exactly rf)', function () {
  near(K.growthContinuous(0.08, 0.02, 0.2, 2 * K.continuous(0.08, 0.02, 0.2)), 0.02, 1e-12);
  near(K.growthContinuous(0.08, 0.02, 0.2, K.continuous(0.08, 0.02, 0.2)), 0.02 + 0.5 * Math.pow(0.06 / 0.2, 2), 1e-12);
  assert.ok(K.growthDiscrete(0.6, 1, 0.4) < 1e-12);
});
t('continuous Kelly fraction', function () { near(K.continuous(0.08, 0.02, 0.2), 1.5, 1e-12); });
t('simulation: growth at Kelly beats half-Kelly in the long run, half-Kelly has fewer deep drawdowns', function () {
  const f = K.discrete(0.55, 1), full = K.simulateBets(0.55, 1, f, 400, 4000, 3), half = K.simulateBets(0.55, 1, f / 2, 400, 4000, 3);
  assert.ok(full.median > half.median); assert.ok(half.probDrawdown50 < full.probDrawdown50);
  near(Math.log(full.median) / 400, K.growthDiscrete(0.55, 1, f), 0.003);
});
t('position size', function () {
  const r = K.positionSize(50000, 0.01, 100, 95); near(r.risk, 500, 1e-9); near(r.units, 100, 1e-9); near(r.cost, 10000, 1e-9); near(r.weight, 0.2, 1e-12);
  assert.strictEqual(K.positionSize(50000, 0.01, 100, 100).ok, false);
});
console.log(n + ' tests passed');
