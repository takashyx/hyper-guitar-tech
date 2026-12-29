// 音程・サドル計算とピッチ検出。DOM には触らない。検査: node test.js
(function (root) {
  'use strict';

  const K = 1200 / Math.LN2; // 対数比 → セント
  const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const noteName = m => NOTES[m % 12] + (Math.floor(m / 12) - 1);
  const midiFreq = (m, a4) => a4 * 2 ** ((m - 69) / 12);

  // midi は 1弦（細い方）から順
  const INSTRUMENTS = {
    guitar: { label: ['ギター（6弦）', 'Guitar (6-string)'], scale: 648, frets: 22, midi: [64, 59, 55, 50, 45, 40] },
    bass4: { label: ['ベース（4弦）', 'Bass (4-string)'], scale: 864, frets: 21, midi: [43, 38, 33, 28] },
    bass5: { label: ['ベース（5弦 Low B）', 'Bass (5-string, low B)'], scale: 864, frets: 24, midi: [43, 38, 33, 28, 23] },
    bass6: { label: ['ベース（6弦 High C / Low B）', 'Bass (6-string, high C / low B)'], scale: 864, frets: 24, midi: [48, 43, 38, 33, 28, 23] },
  };

  // Buzz Feiten: [開放セント, 押弦セント, 押弦フレット]。出典は US5955689 の Tempered Tuning Tables。
  // ギターはエレキの表。ベースは MTD の Mike Tobias がオーナーに伝えたという手順（TalkBass に転載）とも一致し、
  // 特許にない High C（G弦と同じ）はその手順による。どれも画面で編集できる。
  const BF_GUITAR = [[0, 0, 12], [1, 0, 12], [-2, 1, 12], [-2, 1, 12], [-2, 0, 12], [-2, 0, 12]];
  const BF_BASS = { 48: [0, -1, 12], 43: [0, -1, 12], 38: [0, -1, 12], 33: [0, 1, 12], 28: [0, 1, 7], 23: [0, 1, 7] };
  const buzzFeiten = inst =>
    INSTRUMENTS[inst].midi.map((m, i) => [...(inst === 'guitar' ? BF_GUITAR[i] : BF_BASS[m])]);

  // 反り（8F、1F と最終フレットを押さえて）と弦高（17F、1F を押さえて。[1弦, 最低音弦]）の目安 mm。
  // Fender の出荷時の値（指板R 9.5〜12インチ）: ギター .010" と 4/64"、ベース .012" と 5/64"〜6/64"
  // nut は、2F に触れるまで押さえたときの 1F とのすき間。ベースは名刺1枚（Premier Guitar）。
  // ギターは Musicians Institute の開放弦での値 .018"〜.020" を、この測り方に換算したもの
  const SETUP = inst => inst === 'guitar' ? { relief: 0.25, tall: [1.6, 1.6], nut: 0.15 } : { relief: 0.3, tall: [2, 2.4], nut: 0.2 };

  // 楽器1本分の保存データ（設定 + 測定結果）
  // rel[弦][フレット] = 開放弦から見たセント誤差（平均律基準、サドルは測定開始時の位置）
  // pos = サドルの現在位置（測定開始時から何 mm ネックから遠いか）、recheck = ネックや弦高を動かしたので測り直す弦
  // sus[弦][フレット] = [[サステイン秒, 弾いた強さ dB, 不確かさ log2, 基音・2倍音・3倍音それぞれのサステイン秒（読めなければ null）], …]
  //   （1回弾くごとに1つ。[] は測れなかった。倍音ごとの秒数は、前の版で測ったものには無い）
  // buzz[弦][フレット] = [[高い成分の割合 dB, 弾いた強さ dB], …]、ear = 耳で付けたビビリの印
  const blank = n => {
    const each = v => Array.from({ length: n }, () => Array.isArray(v) ? [...v] : v);
    return { rel: each([0]), open: each(null), over: each(null), pos: each(0), recheck: each(false), tuned: each(false), sus: each([]), buzz: each([]), ear: each([]) };
  };
  const instrument = inst => {
    const { scale, frets, midi } = INSTRUMENTS[inst], { relief, tall, nut } = SETUP(inst);
    return { name: '', inst, a4: 440, temper: 'et', cap: 2, screw: 0.5, range: 'std', preset: 'all', area: null, scale, frets, bf: buzzFeiten(inst),
      relief: null, reliefGoal: relief, nut: midi.map(() => null), nutGoal: nut, height: midi.map(() => null), tall, prev: null, ...blank(midi.length) };
  };
  // 外から来たデータを検査する。おかしな項目は初期値に戻し、楽器として読めなければ null
  function restore(raw) {
    if (!Object.hasOwn(INSTRUMENTS, raw?.inst)) return null;
    const d = instrument(String(raw.inst));
    const num = (v, lo, hi, or) => typeof v === 'number' && v >= lo && v <= hi ? v : or;
    const int = (v, lo, hi, or) => Number.isInteger(v) ? num(v, lo, hi, or) : or;
    const each = (key, f) => d[key].map((or, s) => f(raw[key]?.[s], or));
    const area = [0, 1, 2, 3].map(k => int(raw.area?.[k], 0, 27, null));
    const cells = f => v => Array.isArray(v) ? Array.from(v.slice(0, 28), f) : [];
    const takes = (size, ok) => cells(c => Array.isArray(c) ? c.filter(k => Array.isArray(k) && ok(k)).map(k => k.slice(0, size)) : null);
    const range = raw.range ?? (raw.every || raw.susAll ? 'all' : 'std'); // every / susAll は、測る量をツールごとに選んでいた頃の項目
    return {
      ...d,
      name: typeof raw.name === 'string' ? raw.name.slice(0, 40) : '',
      a4: num(raw.a4, 400, 480, d.a4), temper: raw.temper === 'bf' ? 'bf' : 'et',
      cap: num(raw.cap, 0, 5, d.cap), screw: num(raw.screw, 0.1, 2, d.screw), range: ['quick', 'all'].includes(range) ? range : 'std',
      preset: ['ref', 'low', 'mid', 'high'].includes(raw.preset) ? raw.preset : 'all', area: area.includes(null) ? null : area,
      scale: num(raw.scale, 400, 1000, d.scale), frets: int(raw.frets, 12, 27, d.frets),
      bf: each('bf', (v, or) => [num(v?.[0], -20, 20, or[0]), num(v?.[1], -20, 20, or[1]), int(v?.[2], 1, 27, or[2])]),
      relief: num(raw.relief, -3, 3, null), reliefGoal: num(raw.reliefGoal, 0, 2, d.reliefGoal),
      nut: each('nut', v => num(v, 0, 3, null)), nutGoal: num(raw.nutGoal, 0, 1, d.nutGoal),
      height: each('height', v => num(v, 0, 10, null)), tall: each('tall', (v, or) => num(v, 0.3, 6, or)),
      prev: Array.isArray(raw.prev) && [0, 1, 2].every(k => num(raw.prev[k], 0, 999, null) != null) ? raw.prev.slice(0, 3) : null,
      rel: each('rel', v => Array.isArray(v) ? [0, ...Array.from(v.slice(1, 28), c => num(c, -300, 300, null))] : [0]),
      open: each('open', v => num(v, -100, 100, null)), over: each('over', v => num(v, -6, 6, null)),
      pos: each('pos', v => num(v, -50, 50, 0)), recheck: each('recheck', v => v === true), tuned: each('tuned', v => v === true),
      sus: each('sus', takes(6, k => num(k[0], 0.02, 60) && num(k[1], -200, 100, null) != null && num(k[2], 0, 9, null) != null && (k.length === 3 || [3, 4, 5].every(i => k[i] === null || num(k[i], 0.02, 60))))),
      buzz: each('buzz', takes(2, k => (k[0] === null || num(k[0], -200, 0, null) != null) && num(k[1], -200, 100, null) != null)),
      ear: each('ear', cells(v => typeof v === 'boolean' ? v : null)),
    };
  }
  // 保存データ全体 → 楽器の配列。I があるのは、種類ごとに1本だけだった頃の形式
  const restoreAll = d => (d?.I ? Object.entries(d.I).map(([inst, r]) => ({ ...d, ...r, inst })) : [d?.list ?? []].flat()).map(restore).filter(Boolean);

  // サドルを動かして開放弦を合わせ直したとき、n フレットに効く度合い（12F = 1）
  const reach = n => 2 ** (n / 12) - 1;
  // サドルをネックから 1mm 遠ざけたとき n フレットが下がるセント（開放弦は合わせ直す前提）
  const centsPerMm = (n, scale) => K * reach(n) / scale;

  // 目標セント。開放と基準フレット以外は規定がないので、
  // 「平均律で完璧な楽器を、その 2 点に合うようサドルだけで調整した」カーブとする。
  const target = ([open, fret, ref], n) => open + (fret - open) * reach(n) / reach(ref);

  // 測定点の間を直線補間。両端の外側は null のまま
  function fill(v, len) {
    const out = Array(len).fill(null);
    let p = -1;
    for (let i = 0; i < len; i++) {
      if (v[i] == null) continue;
      out[i] = v[i];
      if (p >= 0) for (let j = p + 1; j < i; j++) out[j] = v[p] + (v[i] - v[p]) * (j - p) / (i - p);
      p = i;
    }
    return out;
  }

  // Σ w (d + t − a·x)² を最小化。x = サドル移動 mm（＋でネックから遠ざける）、t = 開放弦のずらし（|t| ≤ cap）
  // fixedX を渡すと x を固定して t だけ解く。解けないときは null
  function fit(d, w, scale, cap, fixedX) {
    let sw = 0, sa = 0, saa = 0, sd = 0, sad = 0;
    d.forEach((v, n) => {
      if (v == null) return;
      const a = centsPerMm(n, scale);
      sw += w[n]; sa += w[n] * a; saa += w[n] * a * a; sd += w[n] * v; sad += w[n] * a * v;
    });
    if (!saa) return null;
    const clamp = t => Math.max(-cap, Math.min(cap, t));
    if (fixedX != null) return { x: fixedX, t: clamp((fixedX * sa - sd) / sw) };
    const det = sw - sa * sa / saa;
    const t = det > 1e-9 ? clamp((sa * sad / saa - sd) / det) : 0;
    return { x: (sad + t * sa) / saa, t };
  }

  const predict = (d, { x, t }, scale) => d.map((v, n) => v == null ? null : v + t - centsPerMm(n, scale) * x);

  // 想定周波数 f の前後 range セントだけを見る自己相関（NSDF）。{rms, cents?, clarity?} を返す
  function detect(buf, sr, f, range = 400) {
    const T = sr / f, r = 2 ** (range / 1200);
    const lo = Math.max(2, Math.floor(T / r)), hi = Math.ceil(T * r);
    const n = Math.min(buf.length, Math.max(4096, Math.ceil(8 * T) + hi));
    const x = buf.slice(buf.length - n);
    let mean = 0, e = 0;
    for (let i = 0; i < n; i++) mean += x[i] / n;
    for (let i = 0; i < n; i++) { x[i] -= mean; e += x[i] * x[i]; }
    const rms = Math.sqrt(e / n);
    if (rms < 1e-4) return { rms };
    const nsdf = lag => {
      let a = 0, b = 0;
      for (let i = 0, m = n - lag; i < m; i++) { const p = x[i], q = x[i + lag]; a += p * q; b += p * p + q * q; }
      return b ? 2 * a / b : 0;
    };
    let best = lo, v = [];
    for (let l = lo; l <= hi; l++) { v[l] = nsdf(l); if (v[l] > v[best]) best = l; }
    if (best === lo || best === hi) return { rms };
    const b = v[best];
    const peak = (l, a, b, c) => l + (a - c) / (2 * (a - 2 * b + c));
    let lag = peak(best, v[best - 1], b, v[best + 1]);
    // 1/2・1/3 周期でも同じだけ一致するなら、鳴っているのは倍音側の別の音
    for (const k of [2, 3]) {
      const s = Math.floor(lag / k);
      if (s > 1 && Math.max(nsdf(s), nsdf(s + 1)) > 0.95 * b) return { rms };
    }
    // 2, 4, 8… 周期先のピークまで追って、1周期あたりの読み取り誤差を縮める
    for (let m = 2; lag * m < n / 2; m *= 2) {
      let l = Math.round(lag * m), y = [nsdf(l - 1), nsdf(l), nsdf(l + 1)], step = 0;
      while (step++ < 4 && y[1] < Math.max(y[0], y[2])) {
        l += y[0] > y[2] ? -1 : 1;
        y = [nsdf(l - 1), nsdf(l), nsdf(l + 1)];
      }
      if (y[1] < 0.8 || y[1] < Math.max(y[0], y[2])) break;
      lag = peak(l, ...y) / m;
    }
    return { rms, clarity: b, cents: K * Math.log(T / lag) };
  }

  // 音量の跳ね上がりを「弾いた」とみなす。鳴り残りや電源ハムでは反応しない
  function createStrike(gate) {
    let low, peak, onset; // low / peak は最後に弾いてからの音量の最小・最大
    const reset = () => { low = Infinity; peak = 0; onset = null; };
    reset();
    return {
      reset,
      release: () => { onset = null; }, // 鳴り終わった
      push(t, rms) {
        low = Math.min(low, rms);
        const fresh = rms > gate && rms > 1.5 * low;
        if (fresh) { onset = t; low = peak = rms; }
        return { fresh, onset, faded: rms < Math.max(gate, 0.06 * peak) };
      },
    };
  }

  // 弾いた音が安定したら中央値を返す。hold より先に消える音（デッドポイントなど）は、brief だけ安定していれば採る
  function createCapture({ skip = 250, hold = 700, brief = 300, spread = 3, limit = 50, gate = 0.001 } = {}) {
    const strike = createStrike(gate);
    let run = [];
    const reset = () => { strike.reset(); run = []; }, done = () => ({ status: 'done', progress: 1, cents: median(run.map(r => r.cents)) });
    return {
      reset, onset: null, // onset = いま鳴っている音を弾いた時刻
      push(t, { rms, cents, clarity }) {
        const { fresh, onset, faded } = strike.push(t, rms);
        this.onset = faded ? null : onset;
        if (fresh) run = [];
        if (onset == null || faded) {
          const q = run.length && run[run.length - 1].t - run[0].t >= brief ? done() : { status: 'wait', progress: 0 };
          strike.release(); run = []; return q;
        }
        if (cents == null || clarity < 0.9) { run = []; return { status: 'unclear', progress: 0 }; }
        if (Math.abs(cents) > limit) { run = []; return { status: 'off', progress: 0 }; }
        if (t - onset < skip) return { status: 'listen', progress: 0 };
        run.push({ t, cents });
        const range = () => { const c = run.map(r => r.cents); return Math.max(...c) - Math.min(...c); };
        while (range() > spread || t - run[0].t > hold * 1.3) run.shift();
        const len = t - run[0].t;
        if (len < hold) return { status: 'listen', progress: len / hold };
        return done();
      },
    };
  }

  // ---- サステイン ----
  const median = v => { const c = [...v].sort((p, q) => p - q); return c.length % 2 ? c[c.length >> 1] : (c[c.length / 2 - 1] + c[c.length / 2]) / 2; };

  // 1〜3倍音の合計音量 db、それぞれの音量 h、倍音の谷間から見た雑音 noise（どれも dB）。ms は見ている長さ
  function level(buf, sr, f) {
    const n = Math.min(buf.length, Math.max(4096, Math.ceil(8 * sr / f))), from = buf.length - n;
    const power = h => {
      const w = 2 * Math.PI * f * h / sr;
      let re = 0, im = 0;
      for (let i = 0; i < n; i++) { const x = buf[from + i] * (1 - Math.cos(2 * Math.PI * i / n)); re += x * Math.cos(w * i); im += x * Math.sin(w * i); }
      return (re * re + im * im) / (n * n) + 1e-20;
    };
    const dB = p => 10 * Math.log10(p), h = [1, 2, 3].map(power);
    return { db: dB(h[0] + h[1] + h[2]), h: h.map(dB), noise: dB(3 * Math.max(power(1.5), power(2.5))), ms: n / sr * 1000 };
  }

  // 減衰の傾きからサステイン（30 dB 下がるまでの秒数）を出す。
  // 傾きは全 2 点間の中央値なので、うなりや一瞬の雑音に強い。l は弾いた瞬間に戻した音量（＝弾いた強さ）
  function decayFit(pts, t0) {
    const slopes = [];
    pts.forEach((p, i) => pts.slice(i + 1).forEach(q => slopes.push((q.db - p.db) / (q.t - p.t) * 1000)));
    const k = Math.min(-1, median(slopes)), at = pts.map(p => p.db - k * (p.t - t0) / 1000), l = median(at);
    const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length / 1000;
    const err = Math.sqrt(at.reduce((a, v) => a + (v - l) ** 2, 0) / (pts.length - 2) / pts.reduce((a, p) => a + (p.t / 1000 - mt) ** 2, 0));
    return { t: 30 / -k, l, e: err / -k / Math.LN2 };
  }

  // 倍音1本だけのサステイン秒。雑音に埋もれる手前までで読む。短すぎる・乱れているときは null
  function partial(pts, k, t0) {
    const end = pts.findIndex(p => p.h[k] == null), v = (end < 0 ? pts : pts.slice(0, end)).map(p => ({ t: p.t, db: p.h[k] }));
    if (v.length < 4 || v.at(-1).t - v[0].t < 200) return null;
    const { t, e } = decayFit(v, t0);
    return e < 0.3 ? t : null;
  }

  // 弾いてから音が減っていく様子を追う。十分に傾きが読めたところで done
  function createDecay({ limit = 60, gate = 0.001, max = 2500, floor = 8 } = {}) {
    const strike = createStrike(gate);
    let pts = [], good = 0, off = false;
    const reset = () => { strike.reset(); pts = []; good = 0; off = false; };
    return {
      reset,
      push(t, { cents, clarity, rms }, lv) {
        const { fresh, onset } = strike.push(t, rms);
        if (fresh) { pts = []; good = 0; off = false; }
        if (onset == null) return { status: 'wait', progress: 0, pts };
        if (cents != null && clarity >= 0.9) { if (Math.abs(cents) <= limit) good++; else off = true; }
        const age = t - onset - lv.ms - 60; // 弾いた瞬間が見ている範囲から抜けてからが本番
        if (age > 300 && good < 2) { const status = off ? 'off' : 'unclear'; if (rms < gate) reset(); return { status, progress: 0, pts: [] }; }
        if (age < 0) return { status: 'listen', progress: 0, pts };
        const end = status => { const p = pts; reset(); return { status, progress: 0, pts: p }; };
        const quiet = lv.db - lv.noise < floor, last = pts[pts.length - 1];
        const rate = last ? (last.db - lv.db) / (t - last.t) * 1000 : 0;
        const usual = pts.length > 2 ? median(pts.slice(1).map((p, i) => (pts[i].db - p.db) / (p.t - pts[i].t) * 1000)) : 40;
        if (rate > Math.max(60, 4 * usual)) return end('cut'); // 手で止めた
        if (!quiet) pts.push({ t, db: lv.db, h: lv.h.map(v => v - lv.noise + 4.8 < floor ? null : v) }); // 4.8 dB: noise は3本分の合計
        const span = pts.length ? pts[pts.length - 1].t - pts[0].t : 0, enough = pts.length >= 4 && span >= 200;
        if (quiet && !enough) return end('weak');
        const est = enough ? decayFit(pts, onset) : null, drop = enough ? pts[0].db - lv.db : 0;
        if (enough && (quiet || span >= max || drop >= 20 || (span >= 1200 && est.e < 0.06))) { const p = pts; est.h = [0, 1, 2].map(k => partial(p, k, onset)); reset(); return { status: 'done', progress: 1, pts: p, est }; }
        return { status: 'listen', progress: Math.max(span / max, drop / 20), pts, est };
      },
    };
  }

  // 連立一次方程式（ガウスの消去法）
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
      [M[i], M[p]] = [M[p], M[i]];
      for (let r = 0; r < n; r++) if (r !== i) { const k = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }

  // 弾く強さのばらつきを取り除いたサステインを、全部の測定からまとめて推定する。
  //   log2(秒) = 全体の水準 + フレットによる傾向（1次・2次）+ 弾いた強さの効き + 弦ごとの差（水準・傾き）+ マス固有の差 + 誤差
  // デッドポイントは「マス固有の差」に出る。傾向が引きずられないよう、外れたマスの重みを下げながら繰り返し解く。
  // 戻り値 cells[s][n] = { sec: いつもの強さで弾いたときの秒数, ratio: 傾向に対する比, takes }、gain = 10 dB 強く弾いたときの変化（log2）
  function sustainModel(sus) {
    const N = sus.length, obs = [];
    sus.forEach((r, s) => r.forEach((c, n) => c?.forEach(([t, l, e]) => obs.push({ s, n, y: Math.log2(t), l, w: 0.0225 / (0.0225 + e * e) }))));
    const cells = sus.map(() => []);
    if (!obs.length) return { cells, gain: 0 };
    const ref = sus.map((_, s) => { const v = obs.filter(o => o.s === s).map(o => o.l); return v.length ? median(v) : 0; });
    const X = (s, n, l) => { const u = n / 12, x = Array(4 + 2 * N).fill(0); x[0] = 1; x[1] = u; x[2] = u * u; x[3] = l; x[4 + s] = 1; x[4 + N + s] = u; return x; };
    const ridge = i => i === 0 ? 1e-6 : i === 1 ? 0.05 : i === 2 ? 0.3 : i === 3 ? 0.1 : i < 4 + N ? 0.05 : 0.3; // 測定が少ないうちは控えめに
    for (const o of obs) { o.x = X(o.s, o.n, (o.l - ref[o.s]) / 10); o.r = 1; }
    let b, dot = x => x.reduce((a, v, i) => a + v * b[i], 0);
    for (let k = 0; k < 20; k++) {
      const d = 4 + 2 * N, A = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => i === j ? ridge(i) : 0)), y = Array(d).fill(0);
      for (const { x, y: v, w, r } of obs) for (let i = 0; i < d; i++) if (x[i]) { y[i] += w * r * x[i] * v; for (let j = 0; j < d; j++) A[i][j] += w * r * x[i] * x[j]; }
      b = solve(A, y);
      const res = obs.map(o => o.y - dot(o.x)), sd = Math.max(0.12, 1.48 * median(res.map(Math.abs)));
      obs.forEach((o, i) => { const u = Math.abs(res[i]) / sd; o.r = k < 6 ? Math.min(1, 1.5 / u) : u < 4 ? (1 - (u / 4) ** 2) ** 2 : 0; });
    }
    sus.forEach((r, s) => {
      const known = r.filter(c => c?.length).length;
      r.forEach((c, n) => {
        if (!c?.length) return;
        const o = obs.filter(o => o.s === s && o.n === n), w = o.reduce((a, o) => a + o.w, 0);
        const own = o.reduce((a, o) => a + o.w * (o.y - dot(o.x)), 0) / (w + 0.05), base = dot(X(s, n, 0));
        cells[s][n] = { sec: 2 ** (base + own), ratio: known >= 5 ? 2 ** own : null, takes: o.length }; // 1本の弦で5か所測るまでは判定しない
      });
    });
    return { cells, gain: b[3] };
  }

  // ---- ビビリ ----
  // 弦がフレットに当たると、弾いた直後に高い成分（4kHz〜）が増える。その割合を測る。
  // raw = 直近 0.6 秒ほどの生の波形。弾いた瞬間を中から探し、30ms 後からの 85ms を見る。
  // 戻り値 { r: 高い成分の割合 dB（雑音に埋もれていたら null = ビビっていない）, l: 音量 dB（＝弾いた強さ） }、弾いた瞬間が無ければ null
  function strikeTone(raw, sr, f) {
    const hop = Math.round(sr / 200), w = Math.max(2, Math.ceil(200 / f)), after = 0.03 * sr, len = Math.round(0.085 * sr);
    const E = Array.from({ length: Math.floor(raw.length / hop) }, (_, i) => { let e = 1e-12; for (let k = i * hop; k < (i + 1) * hop; k++) e += raw[k] * raw[k]; return e; });
    const sum = (a, b) => { let e = 0; for (let i = a; i < b; i++) e += E[i]; return e; };
    let at = -1, best = 8; // 音量が 9 dB 以上跳ね上がった所のうち最大
    for (let i = w; i * hop + after + len <= raw.length; i++) { const g = sum(i, i + w) / sum(i - w, i); if (g > best) { best = g; at = i; } }
    if (at < 0) return null;
    // 8次のハイパス（2次を4段）。基音や低い倍音を十分に落とす
    const x = Float64Array.from(raw), c = Math.cos(2 * Math.PI * 4000 / sr), sn = Math.sin(2 * Math.PI * 4000 / sr);
    for (const q of [0.51, 0.6, 0.9, 2.563]) {
      const al = sn / 2 / q, a0 = 1 + al, b = (1 + c) / 2 / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < x.length; i++) { const v = x[i], y = b * (v - 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
    }
    const power = (v, from, n) => { let e = 1e-14; for (let i = from; i < from + n; i++) e += v[i] * v[i]; return e / n; };
    const from = Math.round(at * hop + after), all = power(raw, from, len), hi = power(x, from, len);
    let noise = Infinity; for (let k = 2 * hop; k + 4 * hop <= at * hop; k += 2 * hop) noise = Math.min(noise, power(x, k, 4 * hop)); // 弾く前のいちばん静かな所
    return { r: noise < Infinity && hi < 2 * noise ? null : 10 * Math.log10(hi / all), l: 10 * Math.log10(all) };
  }

  // 高い成分の割合は、弦・フレット・ピックアップ・弾き方で変わる。なめらかな傾向（全体 + フレット 1次・2次 + 高い音 + 弦ごと）を
  // きれいな音の側に寄せて推定し、そこからはみ出した dB をビビリの強さとする。
  // buzz[弦][フレット] = [[r, l], …]、ear[弦][フレット] = 耳で付けた印（true / false）。戻り値 cells[s][n] = { v: dB, takes, soft, ear }
  const BUZZ = 6, BUZZ_HARD = 12;
  function buzzModel(buzz, ear, midi) {
    const N = buzz.length, obs = [], cells = buzz.map(() => []);
    // 強く弾いてもきれいなら、きれい。同じくらいの強さで弾いた中では、いちばんきれいな音を採る（押さえそこねを除く）
    const pick = c => { const top = Math.max(...c.map(k => k[1])); return c.filter(k => k[1] >= top - 4).reduce((a, k) => (k[0] ?? -999) < (a[0] ?? -999) ? k : a); };
    buzz.forEach((r, s) => r.forEach((c, n) => { if (c?.length) { const [v, l] = pick(c); obs.push({ s, n, v, l, takes: c.length }); } }));
    const use = obs.filter(o => o.v != null), d = 4 + N;
    // 高い音の項: 622Hz（75）あたりから、4kHz 以上に弦本来の低い倍音が入ってくる分
    const X = o => { const u = o.n / 12, x = Array(d).fill(0); x[0] = 1; x[1] = u; x[2] = u * u; x[3] = Math.max(0, (midi[o.s] + o.n - 75) / 12); x[4 + o.s] = 1; return x; };
    let b = Array(d).fill(0); const base = o => X(o).reduce((a, v, i) => a + v * b[i], 0);
    for (let k = 0; k < 30 && use.length; k++) {
      const A = b.map((_, i) => b.map((_, j) => i !== j ? 0 : i === 0 ? 1e-6 : i === 1 ? 0.05 : i === 2 ? 0.3 : i === 3 ? 0.02 : 0.05)), y = Array(d).fill(0);
      const res = use.map(o => o.v - (k ? base(o) : median(use.map(q => q.v)))), sd = Math.max(1, 1.48 * median(res.map(Math.abs)));
      use.forEach((o, i) => {
        const u = res[i] / sd, w = u > 0 ? 1 / (1 + u * u) : 1 / (1 - u / 3), x = X(o);
        for (let i = 0; i < d; i++) if (x[i]) { y[i] += w * x[i] * o.v; for (let j = 0; j < d; j++) A[i][j] += w * x[i] * x[j]; }
      });
      b = solve(A, y);
    }
    const enough = obs.length >= 8;
    for (const o of obs) {
      const mark = ear?.[o.s]?.[o.n], v = o.v == null ? 0 : Math.max(0, o.v - base(o)), usual = median(obs.filter(q => q.s === o.s).map(q => q.l));
      cells[o.s][o.n] = { v: mark === true ? Math.max(v, BUZZ_HARD) : mark === false ? 0 : enough ? v : null, takes: o.takes, soft: o.l < usual - 6, ear: mark };
    }
    return { cells, dark: enough && use.length < obs.length / 2 }; // dark = 高い音が入ってきておらず判定できない
  }

  // ビビる場所の形から原因を推定する（弦とフレットの衝突シミュレーションで確かめた形）
  //   反り不足 → ロー側だけ、反りすぎ → ハイ側だけ、弦高不足 → 全体、1本だけ高いフレット → その手前だけで急に止まる
  //   nut = 開放はビビるのに 1F を押さえるときれいな弦。ナットの溝が低い疑い
  function diagnose(cells) {
    const frets = [...new Set(cells.flatMap(r => Object.keys(r).map(Number)))].sort((a, b) => a - b);
    const at = n => cells.map(r => r[n]).filter(c => c?.v != null), share = n => { const v = at(n); return v.length ? v.filter(c => c.v >= BUZZ).length / v.length : 0; };
    const p = Object.fromEntries(frets.map(n => [n, share(n)])), total = cells.flat().filter(c => c?.v >= BUZZ).length;
    const around = (a, b) => { const v = frets.filter(n => n >= a && n <= b).map(n => p[n]); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0; };
    const high = frets.filter(n => n > 1 && at(n).length > 1 && p[n - 1] >= 0.5 && p[n] <= p[n - 1] - 0.5 && around(n, n + 3) <= 0.35 && around(n - 7, n - 4) <= 0.35);
    const caused = n => high.some(h => n < h && n >= h - 3);
    const mean = (a, b) => { const v = frets.filter(n => n >= a && n <= b && !caused(n)).map(n => p[n]); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0; };
    const low = mean(1, 5), mid = mean(6, 11), top = mean(12, 99), most = Math.max(low, mid, top);
    const shape = most < 0.12 ? 'none' : low >= 0.2 && top <= low / 4 && mid <= low ? 'flat' : top >= 0.2 && low <= top / 4 && mid <= top ? 'bowed' : 'low'; // 片側だけなら反り、それ以外は弦高
    return { total, shape, high, caused, nut: cells.flatMap((r, s) => r[0]?.v >= BUZZ && r[1] && !(r[1].v >= BUZZ) ? [s] : []) };
  }

  // 倍音ごとに同じ推定をする。戻り値 [基音, 2倍音, 3倍音] の cells
  const partialModels = sus => [3, 4, 5].map(i => sustainModel(sus.map(r => r.map(c => c?.filter(k => k[i]).map(k => [k[i], k[1], 0.1])))).cells);

  // ---- 早く消える音から固有周波数を逆算 ----
  // 弦の倍音のどれかがネックなどの共振と重なると、その倍音だけが余計に早く減る。余計な減りの大きさは、弾いた音の高さではなく
  // その倍音の周波数で決まる（Paté ほか 2014）。だから 基音・2倍音・3倍音 をそれぞれの周波数に並べ、共振の山（ローレンツ型）に
  // まとめて当てはめて中心を求める。山の高さは弦と倍音ごとに変えてよい（場所によって共振の揺れ幅が違うため）。
  // 倍音ごとの記録が無い弦は、全体のサステインを基音の高さに置く（h = 0）。戻り値は効きの大きい順の
  // [{ f: Hz, m: 音の高さ（MIDI 番号、小数）, err: ± セント, q: 鋭さ（29 が上限）, sure: 確からしいか, cells: [{ s, n, h: 何倍音か, ratio }]（影響を受けた所と、同じ高さで受けなかった所） }, …]
  function resonances({ cells, parts = [] }, midi, a4, weak = 0.75) {
    const all = midi.flatMap((open, s) => {
      const row = (r, h) => (r ?? []).flatMap((c, n) => c?.ratio ? { s, n, h, row: s * 4 + h, m: open + n + 12 * Math.log2(h || 1), ratio: c.ratio, e: 1 / c.ratio - 1 } : []);
      const split = parts.flatMap((p, i) => row(p[s], i + 1));
      return split.length ? split : row(cells[s], 0);
    });
    const out = [], sd = all.length ? Math.max(0.1, 1.48 * median(all.map(c => Math.abs(c.e)))) : 0; // sd = 測定のばらつき
    for (;;) {
      const seeds = all.filter(c => !c.used && c.e >= 1 / weak - 1).sort((a, b) => b.e - a.e), top = seeds[0];
      if (!top) return out;
      const near = seeds.filter(c => Math.abs(c.m - top.m) <= 2), rows = [...new Set(near.map(c => c.row))];
      const obs = all.filter(c => rows.includes(c.row) && Math.abs(c.m - top.m) <= 5), fits = [];
      for (let m = top.m - 2; m <= top.m + 2.001; m += 0.05) for (const w of [0.3, 0.45, 0.7, 1, 1.5, 2.2]) { // w = 山の半値半幅（半音）
        let sse = 0; const k = {};
        for (const r of rows) {
          let a = 0, b = 1e-9; const o = obs.filter(c => c.row === r), L = o.map(c => 1 / (1 + ((c.m - m) / w) ** 2));
          o.forEach((c, i) => { a += L[i] * c.e; b += L[i] * L[i]; });
          k[r] = Math.max(0, a / b); o.forEach((c, i) => { sse += (c.e - k[r] * L[i]) ** 2; });
        }
        fits.push({ m, w, sse, k });
      }
      const best = fits.reduce((a, b) => b.sse < a.sse ? b : a), limit = best.sse + 0.02 + 2 * best.sse / Math.max(1, obs.length - 2 - rows.length); // 測定のばらつき（約10%）で動きうる範囲
      const ok = fits.filter(q => q.sse <= limit).map(q => q.m);
      near.forEach(c => { c.used = true; });
      // 倍音1本ずつの減り方は、うなりで大きめにばらつく。ばらつきでは説明できないほど合い、別の弦や倍音でもそろうか、音全体でも短いものだけを採る
      const gain = (obs.reduce((a, c) => a + c.e * c.e, 0) - best.sse) / (sd * sd);
      if (top.h && (gain < 30 || rows.length < 2 && !near.some(c => cells[c.s][c.n]?.ratio <= weak))) continue;
      out.push({ f: midiFreq(best.m, a4), m: best.m, err: Math.max(20, (Math.max(...ok) - Math.min(...ok)) * 50), q: 1 / (2 ** (best.w / 12) - 2 ** (-best.w / 12)), sure: gain >= 50 && rows.length > 1,
        cells: all.filter(c => near.includes(c) || Math.abs(c.m - best.m) <= 0.5).sort((a, b) => a.h - b.h || a.ratio - b.ratio) });
    }
  }

  // 反りをどちらへ動かすか。dir: 1 = 締める（反りを減らす）/ −1 = 緩める（反りを増やす）/ 0 = そのまま。
  // clash = 反りは大きめなのにロー側がビビる（減らすと悪化するので動かさない）
  function neckAdvice(relief, goal, shape) {
    if (relief == null) return { dir: shape === 'flat' ? -1 : shape === 'bowed' ? 1 : 0, turn: 1 / 8, guess: true };
    const d = relief - goal, clash = d > 0.05 && shape === 'flat';
    return { dir: Math.abs(d) <= 0.05 + 1e-9 || clash ? 0 : Math.sign(d), turn: Math.abs(d) > 0.15 ? 1 / 4 : 1 / 8, clash };
  }
  // 17F の弦高を何 mm 変えるか（＋で上げる）。判断できなければ null
  function heightAdvice(h, goal, buzzing) {
    if (buzzing) return h == null ? 0.2 : Math.min(0.6, Math.max(0.2, goal - h));
    return h == null ? null : h > goal + 0.15 ? goal - h : 0;
  }
  // ナットの溝をどうするか。gap = 1F とのすき間、buzz = 開放だけがビビる、sharp = 1〜3F が高く残る。
  // dir: 1 = 上げる / −1 = 下げる / 0 = そのまま / null = 測らないと分からない（削ると戻せないので、音だけでは決めない）。mm = 溝を動かす量
  const NUT_PER_1F = (1 - 2 ** (-2 / 12)) / (2 ** (-1 / 12) - 2 ** (-2 / 12)); // 1F のすき間を 1mm 変えるのに、溝を動かす mm
  function nutAdvice(gap, goal, buzz, sharp) {
    if (gap == null) return { dir: null, why: buzz ? 'buzz' : sharp ? 'sharp' : '' };
    const d = gap - goal, mm = Math.abs(d) * NUT_PER_1F;
    if (buzz) return d < -1e-9 ? { dir: 1, mm } : { dir: 0, why: 'buzz' }; // 高さは足りているのにビビる → 溝の形
    return d > 0.05 + 1e-9 ? { dir: -1, mm } : { dir: 0, why: sharp ? 'sharp' : '' };
  }
  const SADDLE_PER_17F = 1 / (1 - 2 ** (-16 / 12)); // 1F を押さえて 17F で 1mm 変えるのに、サドルを動かす mm

  // 望む順に並んだ言語コードから、使えるものを選ぶ。日本語も英語も無ければ英語
  const pickLang = list => list.map(l => String(l).toLowerCase().split(/[-_]/)[0]).find(l => l === 'ja' || l === 'en') ?? 'en';

  const api = { pickLang, INSTRUMENTS, noteName, midiFreq, buzzFeiten, blank, instrument, restore, restoreAll, centsPerMm, target, fill, fit, predict, detect, createCapture, level, createDecay, sustainModel, partialModels, strikeTone, buzzModel, diagnose, BUZZ, BUZZ_HARD, SETUP, resonances, neckAdvice, nutAdvice, heightAdvice, SADDLE_PER_17F };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
