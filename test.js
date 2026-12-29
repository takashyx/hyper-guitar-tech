// node test.js
const assert = require('assert');
const C = require('./core.js');
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b} (±${tol})`);

// 撥弦っぽい音: 減衰する倍音 + 雑音
let seed = 1;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
function pluck(f, sr, len, { amps = [1, .6, .4, .25, .15], noise = 0.01 } = {}) {
  return Float32Array.from({ length: len }, (_, i) => {
    const t = i / sr;
    return Math.exp(-t * 1.5) * amps.reduce((s, a, k) => s + a * Math.sin(2 * Math.PI * f * (k + 1) * t + k), 0) * 0.1 + rnd() * noise;
  });
}

// ピッチ検出: 全楽器・全弦・全フレットで ±0.5 セント以内（基音が弱い小型マイクも想定）
let worst = 0;
for (const sr of [44100, 48000]) for (const [id, I] of Object.entries(C.INSTRUMENTS)) for (const m of I.midi)
  for (let n = 0; n <= I.frets; n++) for (const amps of [undefined, [.1, 1, .6, .3]]) {
    const f = C.midiFreq(m + n, 440), off = 7.3;
    const r = C.detect(pluck(f * 2 ** (off / 1200), sr, 16384, { amps }), sr, f);
    assert(r.cents != null, `${id} ${C.noteName(m + n)} sr${sr} 検出できず`);
    worst = Math.max(worst, Math.abs(r.cents - off));
    near(r.cents, off, 0.5, `${id} ${C.noteName(m + n)} sr${sr}`);
  }
// 1オクターブ上・1オクターブ+5度上を、想定音と取り違えない
for (const k of [2, 3]) for (const f of [31, 41, 82, 110, 330])
  assert((C.detect(pluck(f * k, 48000, 16384), 48000, f).clarity ?? 0) < 0.9, `${k}倍音を誤検出 ${f}`);

// 物理: サドル移動の効きを、弦長の厳密計算と比べる
for (const L of [648, 864]) for (const n of [5, 12, 22]) {
  const x = 1, frettedLen = L * 2 ** (-n / 12);
  const exact = 1200 * Math.log2((L + x) / L * frettedLen / (frettedLen + x));
  near(-C.centsPerMm(n, L) * x, exact, 0.05, `centsPerMm ${L} ${n}F`);
}

// 目標カーブは開放と基準フレットで規定値を通る
for (const id of Object.keys(C.INSTRUMENTS)) {
  const t = C.buzzFeiten(id);
  assert.equal(t.length, C.INSTRUMENTS[id].midi.length);
  for (const o of t) { near(C.target(o, 0), o[0], 1e-9, 'open'); near(C.target(o, o[2]), o[1], 1e-9, 'ref'); }
}

// Buzz Feiten のベース: 開放はオフセットなし、確認する音は G3 −1 / D3 −1 / A2 +1 / B1 +1 / F♯1 +1、6弦の C は G と同じ
assert.deepEqual(C.buzzFeiten('bass5').map(([o, v, ref], s) => [o, C.noteName(C.INSTRUMENTS.bass5.midi[s] + ref), v]),
  [[0, 'G3', -1], [0, 'D3', -1], [0, 'A2', 1], [0, 'B1', 1], [0, 'F♯1', 1]]);
assert.deepEqual(C.buzzFeiten('bass6')[0], C.buzzFeiten('bass6')[1]);

// 最適化: サドルだけがずれた楽器は、ぴったり元に戻せる
const L = 648, frets = 23, all = Array(frets).fill(1);
const off = Array.from({ length: frets }, (_, n) => 1.7 * C.centsPerMm(n, L));
let p = C.fit(off, all, L, 2);
near(p.x, 1.7, 1e-6, 'x'); near(p.t, 0, 1e-6, 't');
assert(C.predict(off, p, L).every(v => Math.abs(v) < 1e-6));

// 重視エリアの誤差は、均等配分より小さくなる。t は上限を超えない。総当たりより悪くない
const bent = off.map((v, n) => v + (n ? 4 * Math.exp(-n / 2) : 0) - (n > 14 ? 3 : 0));
const cost = (w, q) => C.predict(bent, q, L).reduce((s, v, n) => s + w[n] * v * v, 0);
const high = all.map((_, n) => n >= 12 ? 10 : 1), only = all.map((_, n) => +(n >= 12));
assert(cost(only, C.fit(bent, high, L, 2)) < cost(only, C.fit(bent, all, L, 2)));
for (const w of [all, high]) for (const cap of [0, 0.5, 2]) {
  const q = C.fit(bent, w, L, cap);
  assert(Math.abs(q.t) <= cap);
  for (let x = -1; x < 4; x += 0.05) for (let t = -cap; t <= cap; t += 0.1) assert(cost(w, q) <= cost(w, { x, t }) + 1e-9);
}
assert.equal(C.fit([0, null, null], [1, 1, 1], L, 2), null); // 開放だけでは解けない

assert.deepEqual(C.fill([0, , 4, null], 5), [0, 2, 4, null, null]);

// キャプチャ: ハムだけでは確定しない / 弾けば確定 / リセット後の鳴り残りは拾わない / 弾き直せば拾う
const cap = C.createCapture();
let t = 0;
const feed = (rms, cents, ms) => { let r; for (const end = t + ms; t < end; t += 80) { r = cap.push(t, { rms, cents, clarity: 0.99 }); if (r.status === 'done') break; } return r; };
assert.equal(feed(0.01, 5, 3000).status, 'wait');
let r = feed(0.1, 5, 3000); assert.equal(r.status, 'done'); assert.equal(r.cents, 5);
cap.reset();
assert.equal(feed(0.08, 1, 3000).status, 'wait');
assert.equal(feed(0.3, 1, 3000).status, 'done');
// 余韻が残ったまま次々に弾いても、毎回 1 回で拾う
for (let i = 0; i < 5; i++) {
  cap.reset();
  const t0 = t, got = [];
  feed(0.045, 100, 160); // 前の音の余韻
  for (let k = 0; k < 20 && !got.length; k++, t += 80) {
    const q = cap.push(t, { rms: 0.1 * Math.exp(-(t - t0 - 160) / 1200), cents: 2, clarity: 0.99 });
    if (q.status === 'done') got.push(q);
  }
  assert.equal(got.length, 1);
}
// 早く消える音でも、音程が安定していれば拾う。一瞬だけの音は拾わない
for (const [t30, want] of [[1.7, 'done'], [0.9, 'done'], [0.3, 'wait']]) {
  cap.reset(); feed(0.002, 0, 200);
  const t0 = t; let q, seen = 'wait'; for (let k = 0; k < 30; k++, t += 80) { q = cap.push(t, { rms: 0.1 * 10 ** (-1.5 * (t - t0) / 1000 / t30), cents: 4, clarity: 0.99 }); if (q.status === 'done') { seen = 'done'; assert.equal(q.cents, 4); break; } }
  assert.equal(seen, want, `サステイン ${t30} 秒`);
}
cap.reset(); feed(0.01, 0, 200);
assert.equal(feed(0.1, 100, 2000).status, 'off'); // 半音違い

// 保存データ: 書き出して読み戻すと同じ。壊れた項目は初期値、楽器でないものは捨てる
for (const id of Object.keys(C.INSTRUMENTS)) {
  const a = C.instrument(id);
  Object.assign(a, { name: 'メイン', a4: 442, temper: 'bf', cap: 0, area: [0, 2, 12, 21] });
  a.open[1] = -3.2; a.rel[1][12] = 4.5; a.pos[1] = 1.4; a.over[1] = 2; a.tuned[1] = true; a.sus[1][3] = [[4.2, -31, 0.05], [4, -20, 0.1, 5.1, null, 0.9]];
  a.buzz[1][3] = [[-41.5, -20], [null, -22]]; a.buzz[0][0] = []; a.ear[1][3] = true; a.recheck[1] = true; a.relief = 0.31; a.height[1] = 1.8; a.nut[1] = 0.22; a.nutGoal = 0.12; a.prev = [3.2, 2, 5];
  const json = JSON.stringify({ i: 0, list: [a] });
  const [b] = C.restoreAll(JSON.parse(json));
  assert.equal(JSON.stringify({ i: 0, list: [b] }), json);
}
const bad = C.restore({ inst: 'bass4', name: 5, a4: '"><img>', frets: 1e9, area: [0, 'x'], bf: [['<b>']], rel: 'x', open: [NaN, '1'], pos: null, sus: [[['x']], [[[1e9, 0, 0], [1, 'a', 0], [1, 0, 0, 'x', 1, 1], [1, 0, 0, 1]]]] });
bad.sus = bad.sus.map(r => r.filter(c => c?.length));
assert.deepEqual(bad, C.instrument('bass4'));
for (const d of [null, 3, {}, { list: 'x' }, { list: [null, {}, { inst: 'constructor' }] }]) assert.deepEqual(C.restoreAll(d), []);
// 種類ごとに1本だけだった頃の保存データも読める
const old = C.restoreAll({ inst: 'bass5', a4: 443, temper: 'bf', cap: 0, I: { guitar: { scale: 628, open: [1.5] }, bass5: { frets: 20 } } });
assert.deepEqual(old.map(r => [r.inst, r.a4, r.temper, r.scale, r.frets, r.open[0]]), [['guitar', 443, 'bf', 628, 22, 1.5], ['bass5', 443, 'bf', 864, 20, null]]);

// ---- サステイン ----
// 減衰する音を 80ms ごとに読ませる。倍音ほど速く減る。mute は手で止める時刻
function ring({ f, sr = 48000, t30, amp = 0.1, noise = 0.0003, mute = Infinity, secs = 5 }) {
  const at = 0.4, x = Float32Array.from({ length: secs * sr }, (_, i) => {
    const t = i / sr - at, k = 30 / t30 * Math.LN10 / 20;
    const y = t < 0 ? 0 : [1, .5, .25].reduce((s, a, h) => s + a * Math.exp(-k * t * (1 + h * 0.15)) * Math.sin(2 * Math.PI * f * (h + 1) * t), 0);
    return y * amp * Math.exp(-Math.max(0, t - mute) * 60) + rnd() * noise;
  });
  const d = C.createDecay();
  for (let e = 16384; e <= x.length; e += 0.08 * sr) {
    const buf = x.slice(e - 16384, e), r = C.detect(buf, sr, f), q = d.push(e / sr * 1000, r, C.level(buf, sr, f));
    if (!['wait', 'listen'].includes(q.status)) return q;
  }
  return { status: 'none' };
}
for (const f of [31, 41, 98, 147, 330, 660]) for (const t30 of [0.8, 2, 5, 12]) {
  const soft = ring({ f, t30, amp: 0.02 }), hard = ring({ f, t30, amp: 0.3 });
  for (const q of [soft, hard]) { assert.equal(q.status, 'done', `${f}Hz ${t30}s ${q.status}`); assert(q.est.t / t30 > 0.8 && q.est.t / t30 < 1.08, `${f}Hz ${t30}s → ${q.est.t}`); }
  assert(Math.abs(Math.log2(soft.est.t / hard.est.t)) < 0.1, '傾きから出すので、弾く強さで変わらない');
  near(hard.est.l - soft.est.l, 20 * Math.log10(15), 1, '弾いた強さ');
  hard.est.h.forEach((t, h) => near(t * (1 + h * 0.15) / t30, 1, 0.08, `${f}Hz ${t30}s ${h + 1}倍音のサステイン`));
}
assert.equal(ring({ f: 98, t30: 5, mute: 0.8 }).status, 'cut'); // 途中で手で止めた
assert.equal(ring({ f: 41, t30: 5, mute: 1 }).status, 'cut');
assert.equal(ring({ f: 200, t30: 5 }).status, 'done');

// モデル: 強く弾くほど短く出る楽器で、強さがばらばらでも、仕込んだデッドポイントだけを見つける
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 0.5 + 1e-9)) * Math.cos(2 * Math.PI * rnd());
let miss = 0, ghost = 0, rawGhost = 0, worstSec = 0;
for (let trial = 0; trial < 40; trial++) {
  const dead = { '0,5': 0.45, '0,6': 0.35, '0,7': 0.5, '1,9': 0.4, '3,3': 0.45 }, truth = [], sus = [0, 1, 2, 3].map(() => []);
  for (let s = 0; s < 4; s++) for (let n = 1; n <= 12; n++) {
    const sec = 2 ** (2.6 + s * 0.2 - n / 12 * 0.9) * (dead[[s, n]] ?? 1), one = () => { const d = gauss() * 6; return [sec * 2 ** (-0.05 * d + gauss() * 0.1), -30 + s * 3 + d, 0.08]; };
    (truth[s] ??= [])[n] = sec; sus[s][n] = [one()];
    if (sus[s][n][0][0] / 2 ** (2.6 + s * 0.2 - n / 12 * 0.9) <= 0.75) { if (!dead[[s, n]]) rawGhost++; sus[s][n].push(one()); }
  }
  const { cells, gain } = C.sustainModel(sus);
  near(gain, -0.5, 0.2, '強さの効き');
  cells.forEach((r, s) => r.forEach((c, n) => {
    if (c.ratio <= 0.6 && !dead[[s, n]]) ghost++;
    if (c.ratio > 0.65 && dead[[s, n]]) miss++;
    worstSec = Math.max(worstSec, Math.abs(Math.log2(c.sec / truth[s][n])));
  }));
}
assert.equal(miss + ghost, 0, `見逃し ${miss} 誤検出 ${ghost}`);
assert(worstSec < 0.6, `秒数のずれ ${worstSec}`);
assert(rawGhost > 10, '補正なしなら誤検出が出る条件で試している');
assert.equal(C.sustainModel([[], []]).gain, 0);
assert.equal(C.sustainModel([[null, [[3, -20, 0.1]]], []]).cells[0][1].ratio, null); // 少なすぎるときは判定しない

// ---- ビビリ ----
// 弦とフレットの衝突を差分法で計算した音で試す（硬さと、高い音ほど速い減衰あり）。長さは mm、反り relief は 8F、弦高 action は 12F
function buzzing({ f0, n, relief, action, high = {}, amp, sr = 48000, L = 0.864, sec = 0.15 }) {
  const k = 1 / sr, fr = m => L * (1 - 2 ** (-m / 12)), x0 = fr(n), Lv = L - x0, c = 2 * Lv * f0 * 2 ** (n / 12), kap = 0.01 * c * Lv / Math.PI, s0 = Math.log(1000) / 8;
  const xi = (-c * c + Math.sqrt(c ** 4 + 4 * (kap * 2 * Math.PI * 3000) ** 2)) / (2 * kap * kap), s1 = (Math.log(1000) / 0.5 - s0) / xi, q = c * c * k * k + 4 * s1 * k;
  const N = Math.min(400, Math.floor(Lv / Math.sqrt((q + Math.sqrt(q * q + 16 * kap * kap * k * k)) / 2))), h = Lv / N, l2 = (c * k / h) ** 2, mu2 = (kap * k / h / h) ** 2, cs = 2 * s1 * k / h / h;
  const dip = x => -4 * relief * (x / fr(20)) * (1 - x / fr(20)) * (x < fr(20)), top = m => m ? dip(fr(m)) + (high[m] ?? 0) : 0.5, sad = 0.5 + (top(12) + action - 0.5) * 2;
  const bars = []; for (let m = n + 1; m <= 21; m++) { const p = (fr(m) - x0) / h, i = Math.floor(p); if (i < N - 1) bars.push([i, p - i, top(m) - top(n) - (sad - top(n)) * (fr(m) - x0) / Lv]); }
  const at = 0.85 * N; let u = Float64Array.from({ length: N + 1 }, (_, i) => amp * (i < at ? i / at : (N - i) / (N - at))), w = new Float64Array(N + 1);
  for (let r = 0; r < 6; r++) u = u.map((v, i) => i % N ? (u[i - 1] + 2 * v + u[i + 1]) / 4 : 0);
  let v = u.slice(), hits = 0; const out = new Float32Array(sec * sr), j = Math.floor(0.88 * N);
  for (let t = 0; t < out.length; t++) {
    for (let i = 1; i < N; i++) {
      const a = u[i - 1], b = u[i + 1], lap = a - 2 * u[i] + b, d4 = (i > 1 ? u[i - 2] : -u[1]) - 4 * a + 6 * u[i] - 4 * b + (i < N - 1 ? u[i + 2] : -u[N - 1]);
      w[i] = (2 * u[i] - (1 - s0 * k) * v[i] + l2 * lap - mu2 * d4 + cs * (lap - v[i - 1] + 2 * v[i] - v[i + 1])) / (1 + s0 * k);
    }
    for (const [i, a, g] of bars) { const y = w[i] * (1 - a) + w[i + 1] * a; if (y < g) { hits++; const p = (g - y) / ((1 - a) ** 2 + a * a); w[i] += p * (1 - a); w[i + 1] += p * a; } } // めり込んだら押し戻す
    out[t] = w[j] - u[j]; [v, u, w] = [u, w, v];
  }
  return { out, hits };
}
for (const [name, o, want] of [
  ['きれい', { relief: 0.22, action: 3 }, { shape: 'none', high: [] }],
  ['反り不足', { relief: -0.2, action: 2.3 }, { shape: 'flat', high: [] }],
  ['8F が高い', { relief: 0.22, action: 3, high: { 8: 0.4 } }, { shape: 'none', high: [8] }],
]) {
  const midi = C.INSTRUMENTS.bass4.midi, frets = [...Array(13).keys(), 15, 17, 19], hits = midi.map(() => []);
  const M = C.buzzModel(midi.map((m, s) => { const r = []; for (const n of frets) {
    const f0 = C.midiFreq(m, 440), { out: y, hits: h } = buzzing({ ...o, f0, n, action: o.action * (1 + 0.05 * s), amp: 0.5 * 10 ** (rnd() / 2) }), x = Float32Array.from({ length: 32768 }, (_, i) => rnd() * 1e-5 + (y[i - 12000] ?? 0) * 3);
    const t = C.strikeTone(x, 48000, f0 * 2 ** (n / 12)); r[n] = [[t.r, t.l]]; hits[s][n] = h;
  } return r; }), null, midi), d = C.diagnose(M.cells);
  assert.deepEqual({ shape: d.shape, high: d.high }, want, `${name}: ビビリ ${d.total} か所 ${d.shape} ${d.high}`);
  M.cells.forEach((r, s) => r.forEach((c, n) => assert(c.v < C.BUZZ || hits[s][n], `${name}: ${s},${n} は当たっていないのにビビリ`)));
}
assert.equal(C.strikeTone(new Float32Array(32768).fill(1e-4), 48000, 100), null); // 弾いた瞬間がない
{ // 耳で付けた印が優先
  const tone = [50, 45, 40], b = [0, 1, 2].map(() => Array.from({ length: 6 }, () => [[-40, -20]])), ear = [[], [], []]; b[1][2] = [[-20, -20]]; ear[0][1] = true; ear[1][3] = false;
  assert(C.buzzModel(b, null, tone).cells[1][2].v > C.BUZZ_HARD); assert(C.buzzModel(b, ear, tone).cells[0][1].v >= C.BUZZ); ear[1][2] = false; assert.equal(C.buzzModel(b, ear, tone).cells[1][2].v, 0);
  assert(C.buzzModel(b.map(r => r.map(() => [[null, -20]])), null, tone).dark);
}

// ---- 共振の逆算 ---- 弾く強さも時間もばらつく測定から、仕込んだ共振の高さを言い当てる
let far = 0, inside = 0; const TRY = 40;
for (let k = 0; k < TRY; k++) {
  const midi = C.INSTRUMENTS[['guitar', 'bass4', 'bass5'][k % 3]].midi, at = midi[0] + 7 + rnd() * 6, w = 0.8 + rnd() * 0.8, force = midi.map((_, s) => s ? 0.6 + rnd() : 2);
  const sus = midi.map((m, s) => Array.from({ length: 13 }, (_, n) => n ? [0, 1].map(() => { const d = gauss() * 4; return [2 ** (2.5 + s * 0.15 - n / 15) / (1 + force[s] / (1 + ((m + n - at) / w) ** 2)) * 2 ** (-0.03 * d + gauss() * 0.1), -30 + d, 0.08]; }) : null));
  const q = C.resonances(C.sustainModel(sus), midi, 440), e = Math.abs(q[0]?.m - at) * 100;
  assert.equal(q.length, 1, `共振が ${q.length} 個`); far = Math.max(far, e); inside += e <= q[0].err;
}
assert(far < 50 && inside >= 0.8 * TRY, `共振のずれ 最大 ${far} セント、範囲内 ${inside}/${TRY}`);
assert.deepEqual(C.resonances({ cells: [[], []] }, [40, 45], 440), []);

// 倍音ごとの記録があれば、何倍音が当たったかまで言い当てる。基音では届かない高さの共振も見つけ、共振が無ければ何も出さない
{
  const midi = C.INSTRUMENTS.guitar.midi, find = at => {
    const sus = midi.map(m => Array.from({ length: 13 }, (_, n) => {
      if (!n) return null;
      const h = [1, 2, 3].map(h => 2 ** (2.5 - n / 15 - h * 0.2 + gauss() * 0.2) / (1 + (at ? 2 / (1 + ((m + n + 12 * Math.log2(h) - at) / 0.5) ** 2) : 0)));
      return [[Math.max(...h), -30 + gauss() * 4, 0.08, ...h]];
    }));
    return C.resonances({ ...C.sustainModel(sus), parts: C.partialModels(sus) }, midi, 440);
  };
  let found = 0, ghost = 0;
  for (let k = 0; k < 30; k++) {
    const at = k % 2 ? 56 + rnd() * 4 : 82 + rnd() * 4, q = find(at), hit = q.find(w => Math.abs(w.m - at) < 0.6); // G3 前後（基音と2倍音）と G♯5 前後（ほとんど倍音だけ）
    found += !!hit; ghost += q.length - !!hit + find(null).length;
    for (const c of hit?.cells ?? []) assert(Math.abs(midi[c.s] + c.n + 12 * Math.log2(c.h) - at) < 2.7);
    if (hit) assert(hit.cells.some(c => c.h > 1 && c.ratio <= 0.75), '倍音で当たった所が出る');
  }
  assert(found >= 28 && ghost <= 6, `見つけた ${found}/30、余計 ${ghost}`);
}

// ---- ネック・ナット・弦高の助言 ----
{ // 開放だけビビる弦はナット。1F もビビる弦や、1F を測っていない弦は決めつけない
  const v = (...a) => a.map(v => v == null ? undefined : { v });
  assert.deepEqual(C.diagnose([v(9, 0, 0), v(9, 9, 0), v(0, 0, 0), v(9, null, 0)]).nut, [0]);
}
const nut = (...a) => { const { dir, mm, why } = C.nutAdvice(...a); return [dir, mm && +mm.toFixed(2), why]; };
assert.deepEqual([nut(0.3, 0.2, false, true), nut(0.1, 0.2, true, false), nut(0.25, 0.2, false, true), nut(0.05, 0.2, false, false), nut(0.2, 0.2, true, false), nut(null, 0.2, true, true)],
  [[-1, 0.21, undefined], [1, 0.21, undefined], [0, undefined, 'sharp'], [0, undefined, ''], [0, undefined, 'buzz'], [null, undefined, 'buzz']]);
{ // ギターの目安: 開放弦での 0.46〜0.51 mm（12F の弦高 1.6 mm）を、2F に触れさせる測り方に直した値と合う
  const x = n => 1 - 2 ** (-n / 12), gap = open => { const h = (open - x(1) * 3.2) / (1 - 2 * x(1)); return h * (x(2) - x(1)) / x(2); };
  near(C.SETUP('guitar').nut, (gap(0.46) + gap(0.51)) / 2, 0.03, 'ナットの目安');
}
const neck = (...a) => { const { dir, turn } = C.neckAdvice(...a); return [dir, dir && turn]; };
assert.deepEqual([neck(0.5, 0.25, 'none'), neck(0.15, 0.25, 'flat'), neck(0.3, 0.25, 'low'), neck(0.5, 0.25, 'flat')], [[1, 1 / 4], [-1, 1 / 8], [0, 0], [0, 0]]); // 大きい → 締める、小さい → 緩める、目安どおり、減らすと悪化する
assert(C.neckAdvice(null, 0.25, 'bowed').guess);
assert.deepEqual([C.heightAdvice(null, 2, 0), C.heightAdvice(null, 2, 3), C.heightAdvice(2, 2, 3), C.heightAdvice(1, 2, 3), C.heightAdvice(2, 2, 0)], [null, 0.2, 0.2, 0.6, 0]);
near(C.heightAdvice(2.5, 2, 0), -0.5, 1e-9, '下げる量');

// ---- 言語 ---- 並んだ順に見て、日本語も英語も無ければ英語
assert.deepEqual([['ja-JP', 'en'], ['fr', 'ja'], ['en-US', 'ja'], ['fr'], ['jam'], [], [undefined], [undefined, 'JA']].map(C.pickLang), ['ja', 'ja', 'en', 'en', 'en', 'en', 'en', 'ja']);

console.log(`OK（ピッチ検出の最大誤差 ${worst.toFixed(3)} セント）`);
