// 画面上部に常に出す 3D のネック。canvas 2D に自前で透視投影する（ライブラリなし）
// x: ナット 0 → サドル 1 / y: 1弦（奥）→ 低音弦（手前） / z: 上。棒の高さと色の意味は、いまの手順が決める
(function (root) {
  'use strict';
  const MM = 0.014;   // サドル 1mm の見た目の移動量（実寸の約10倍に誇張）
  const HOME = { yaw: -0.07, pitch: 0.75 };
  const DOTS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
  const NAMES = ['flat', 'mid', 'sharp', 'ink', 'ink2', 'accent', 'good', 'warn', 'bad', 'sus', 'on-accent'];
  const fretX = n => 1 - 2 ** (-n / 12);
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const css = (c, a = 1) => `rgb(${c.map(Math.round).join(' ')} / ${a})`;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  root.createNeck = function (canvas, onMove) {
    const g = canvas.getContext('2d'), cam = { ...HOME }, shown = {};
    let col;
    canvas.addEventListener('pointerdown', e => canvas.setPointerCapture(e.pointerId));
    canvas.addEventListener('pointermove', e => {
      if (!e.buttons) return;
      cam.yaw = clamp(cam.yaw - e.movementX * 0.005, -0.7, 0.7);
      cam.pitch = clamp(cam.pitch + e.movementY * 0.005, 0.3, 1.45);
      onMove();
    });
    canvas.addEventListener('dblclick', () => { Object.assign(cam, HOME); onMove(); });

    // テーマの色を読み直す
    function theme() {
      col = {};
      for (const k of NAMES) { canvas.style.color = `var(--${k})`; col[k] = getComputedStyle(canvas).color.match(/[\d.]+/g).slice(0, 3).map(Number); }
    }

    // m = { names, frets, max, rows[s][n], tint(v,s,n) = [色名, 濃さ], known(s,n), sel(s,n), saddles[s] = {now, goal, ok}, act }
    // live = { s, n, v, level, color（色名）, text } | null。棒がまだ動いている途中なら true を返す
    function frame(m, live, time) {
      const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      if (!w || !h) return false;
      const lit = live && col[live.color];

      const N = m.names.length, H = clamp(0.95 * h / w, 0.16, 0.5), TALL = H * 0.5, gap = H / N, // TALL = max の値の棒の高さ
        edge = H / 2 + gap * 0.1;
      const yOf = s => (s - (N - 1) / 2) * gap;
      const [cy, sy, cp, sp] = [Math.cos(cam.yaw), Math.sin(cam.yaw), Math.cos(cam.pitch), Math.sin(cam.pitch)];
      const view = (x, y, z) => {
        const a = (x - 0.5) * cy - y * sy, b = (x - 0.5) * sy + y * cy, k = 2.4 / (2.4 - b * cp - z * sp);
        return [a * k, (b * sp - z * cp) * k];
      };
      // どの角度でも全体が収まるように拡大率を決める
      const box8 = [-0.1, 1.12].flatMap(x => [-edge, edge + gap * 0.6].flatMap(y => [0, TALL * 0.8].map(z => view(x, y, z))));
      const [xs, ys] = [0, 1].map(i => box8.map(p => p[i])), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const k = Math.min((w - 12) / (x1 - x0), (h - 14) / (y1 - y0));
      const P = (x, y, z = 0) => { const [a, b] = view(x, y, z); return [w / 2 + (a - (x0 + x1) / 2) * k, h / 2 + 2 + (b - (y0 + y1) / 2) * k]; };

      const path = (pts, close = true) => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); if (close) g.closePath(); };
      const face = (pts, fill) => { path(pts); g.fillStyle = fill; g.fill(); };
      const line = (pts, stroke, width) => { path(pts, false); g.strokeStyle = stroke; g.lineWidth = width; g.lineJoin = g.lineCap = 'round'; g.stroke(); };
      const flat = (a, b, c, d, z, fill) => face([P(a, c, z), P(b, c, z), P(b, d, z), P(a, d, z)], fill);
      // 直方体。画面で裏を向く面は描かない
      const block = (a, b, c, d, lo, hi, color, alpha = 1) => {
        const v = [[a, c, lo], [b, c, lo], [b, d, lo], [a, d, lo], [a, c, hi], [b, c, hi], [b, d, hi], [a, d, hi]].map(p => P(...p));
        for (const [ids, shade] of [[[0, 4, 7, 3], 0.55], [[1, 2, 6, 5], 0.55], [[3, 7, 6, 2], 0.72], [[4, 5, 6, 7], 1]]) {
          const q = ids.map(i => v[i]), area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]);
          if (area > 0) face(q, css(mix([0, 0, 0], color, shade), alpha));
        }
      };
      const label = (text, x, y, color, size, weight = 500) => { g.font = `${weight} ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = css(color); g.fillText(text, x, y); };
      const cell = n => n ? [fretX(n - 1) + 0.003, fretX(n) - 0.003] : [-0.045, -0.012];

      // 本体と指板
      const end = fretX(m.frets) + 0.012;
      block(end - 0.05, 1.12, -edge, edge, -0.05, -0.022, [150, 92, 52]);
      block(-0.05, end, -edge, edge, -0.03, 0, [66, 48, 38]);
      for (const n of DOTS) if (n <= m.frets) for (const y of n % 12 ? [0] : [-gap, gap]) {
        const x = (fretX(n - 1) + fretX(n)) / 2, r = 0.006;
        face(Array.from({ length: 14 }, (_, i) => P(x + r * Math.cos(i / 7 * Math.PI), y + r * 1.3 * Math.sin(i / 7 * Math.PI))), 'rgb(222 214 196 / .75)');
      }
      for (let s = 0; s < N; s++) for (let n = 0; n <= m.frets; n++) if (m.sel(s, n)) flat(...cell(n), yOf(s) - gap / 2, yOf(s) + gap / 2, 0, css([255, 255, 255], 0.16));
      for (let n = 1; n <= m.frets; n++) line([P(fretX(n), -edge, 0.004), P(fretX(n), edge, 0.004)], 'rgb(196 196 200 / .8)', 1.2);
      block(-0.008, 0, -edge, edge, 0, 0.014, [236, 230, 214]);

      // 奥の弦から順に、弦 → 棒 → サドル
      let moving = false;
      const sadX = s => 1 + m.saddles[s].now * MM, order = Array.from({ length: m.frets + 1 }, (_, n) => n);
      if (sy < 0) order.reverse(); // 奥にある列から描く
      for (let s = 0; s < N; s++) {
        const y = yOf(s), here = live?.s === s, thick = 1 + s * 0.4;
        line([P(-0.05, y, 0.016), P(sadX(s), y, 0.03)], css(here ? lit : [190, 184, 172], here ? 1 : 0.85), thick + (here ? 0.8 : 0));
        for (const n of order) {
          const key = s * 100 + n, on = here && live.n === n && live.v != null, goal = on ? live.v : m.rows[s]?.[n];
          if (goal == null) { delete shown[key]; continue; }
          const d = goal - (shown[key] ??= 0), v = shown[key] = Math.abs(d) < 0.04 ? goal : shown[key] + d * 0.22; // なめらかに伸び縮みさせる
          moving ||= v !== goal;
          const [name, q] = m.tint(v, s, n), c = mix(col.mid, col[name], q);
          block(...cell(n), y - gap * 0.3, y + gap * 0.3, 0, 0.004 + Math.min(1.4, Math.abs(v) / m.max) * TALL, c, on || m.known(s, n) ? 1 : 0.3);
        }
        const { goal, ok } = m.saddles[s], x = sadX(s);
        if (goal != null && !ok) { const X = 1 + goal * MM, q = [[X - 0.012, -1], [X + 0.012, -1], [X + 0.012, 1], [X - 0.012, 1]].map(([a, i]) => P(a, y + i * gap * 0.38, 0.032)); path(q); g.setLineDash([4, 3]); g.strokeStyle = css(col.good); g.lineWidth = 2; g.stroke(); g.setLineDash([]); }
        block(x - 0.012, x + 0.012, y - gap * 0.34, y + gap * 0.34, -0.022, 0.03, ok ? col.good : m.act === s ? col.accent : [176, 178, 184]);
      }

      // 押さえる場所と、鳴っている弦の振動
      if (live) {
        const y = yOf(live.s), [a, b] = cell(live.n), from = live.n ? fretX(live.n) : 0, to = sadX(live.s), amp = live.level * gap * 0.55;
        if (live.v != null) {
          const wave = q => Array.from({ length: 33 }, (_, i) => P(from + (to - from) * i / 32, y + q * amp * Math.sin(i / 32 * Math.PI), 0.022));
          face([...wave(1), ...wave(-1).reverse()], css(lit, 0.35));
          line(wave(Math.sin(time / 18)), css(lit), 2.2);
        }
        const beat = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.sin(time / 260) * 0.12, cx = (a + b) / 2;
        const ring = r => Array.from({ length: 28 }, (_, i) => P(cx + r * 0.032 * Math.cos(i / 14 * Math.PI), y + r * Math.max(0.032, gap * 0.55) * Math.sin(i / 14 * Math.PI), 0.02));
        path(ring(1 + beat)); g.strokeStyle = css(lit); g.lineWidth = 3; g.stroke();
        const tall = Math.min(1.4, Math.abs(live.v ?? 0) / m.max) * TALL, [px, py] = P(cx, y, tall + 0.03);
        g.font = '700 14px system-ui, sans-serif';
        const tw = g.measureText(live.text).width + 16, bx = clamp(px - tw / 2, 2, w - tw - 2), by = clamp(py - 24, 2, h - 26);
        g.beginPath(); g.roundRect(bx, by, tw, 22, 11); g.fillStyle = css(lit); g.fill();
        label(live.text, bx + tw / 2, by + 11.5, col['on-accent'], 14, 700);
      }

      let last = -99;
      for (const n of DOTS) if (n <= m.frets) {
        const [x, y] = P((fretX(n - 1) + fretX(n)) / 2, edge + gap * 0.42);
        if (x - last > 17) { label(n, x, y, live?.n === n ? col.ink : col.ink2, 11, live?.n === n ? 700 : 500); last = x; }
      }
      for (let s = 0; s < N; s++) label(m.names[s], ...P(-0.075, yOf(s)), live?.s === s || m.act === s ? col.ink : col.ink2, 11, live?.s === s || m.act === s ? 700 : 500);
      return moving;
    }
    return { theme, frame };
  };
})(this);
