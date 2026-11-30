/* The one moving thing on the front page: Q drifts between random shapes while P stays put,
   and the KL divergence below follows. Static when the visitor prefers reduced motion. */
(function () {
  'use strict';
  const svg = document.getElementById('hero-bars');
  const out = document.getElementById('hero-kl');
  if (!svg || !out) return;

  const N = 9, W = 560, H = 200, base = H - 8, maxH = H - 24;
  const norm = function (v) { const s = v.reduce(function (a, b) { return a + b; }, 0); return v.map(function (x) { return x / s; }); };
  const P = norm([1, 2.2, 4, 6.5, 8, 6.5, 4, 2.2, 1]);
  const kl = function (p, q) { let s = 0; for (let i = 0; i < p.length; i++) s += p[i] * Math.log(p[i] / q[i]); return s; };

  const slot = W / N, bw = slot * 0.32;
  let html = '<line class="base" x1="0" x2="' + W + '" y1="' + base + '" y2="' + base + '"/>';
  for (let i = 0; i < N; i++) {
    html += '<rect class="bar-q" id="hq' + i + '" x="' + (slot * i + slot * 0.5 + 1) + '" width="' + bw + '"/>';
    html += '<rect class="bar-p" id="hp' + i + '" x="' + (slot * i + slot * 0.5 - bw - 1) + '" width="' + bw + '"/>';
  }
  svg.innerHTML = html;

  const scale = maxH / Math.max.apply(null, P) * 0.92;
  function draw(q) {
    for (let i = 0; i < N; i++) {
      const hp = P[i] * scale, hq = q[i] * scale;
      const bp = document.getElementById('hp' + i), bq = document.getElementById('hq' + i);
      bp.setAttribute('y', base - hp); bp.setAttribute('height', hp);
      bq.setAttribute('y', base - hq); bq.setAttribute('height', hq);
    }
    out.textContent = kl(P, q).toFixed(3);
  }

  // Shapes Q moves between: shifted, heavier-tailed, flatter, then close to P again.
  const targets = [
    norm([0.6, 1.1, 2.2, 3.6, 5.2, 7.2, 7, 4.2, 2]),
    norm([5, 3, 2.4, 3, 4, 3, 2.4, 3, 5]),
    norm([2.2, 4.4, 6.8, 7, 5, 3, 2, 1.1, 0.6]),
    norm([1.2, 2.3, 3.9, 6.2, 8.3, 6.4, 3.9, 2.2, 1.1])
  ];

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { draw(targets[0]); return; }

  let from = P.slice(), k = 0, to = targets[0], t0 = null;
  const dur = 2600;
  function ease(x) { return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
  function frame(ts) {
    if (t0 === null) t0 = ts;
    let x = Math.min(1, Math.max(0, (ts - t0) / dur)); // clamped: t0 is pushed ahead to pause on each shape
    const e = ease(x);
    draw(from.map(function (v, i) { return v + (to[i] - v) * e; }));
    if (x >= 1) {
      from = to; k = (k + 1) % targets.length; to = targets[k]; t0 = ts + 600; // short pause on each shape
    }
    requestAnimationFrame(frame); // browsers pause this on their own in background tabs
  }
  draw(P);
  requestAnimationFrame(frame);
})();
