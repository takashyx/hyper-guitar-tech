// 手順1: 1音弾くごとにズレ・サステイン・ビビリを同時に測り、3列のマップに出す。下に診断と共振の推定
'use strict';
{
  const KEEP = 4;          // 1マスに残す測定の回数（新しい順）
  const BUZZ_MAX = 20;     // ビビリの色が振り切れる dB
  let layer = 'cents', lastAt = null; // layer = 3D に出すもの
  const take = (map, { s, n }, v) => { const c = map[s][n] ??= []; if (v) map[s][n] = [...c, v.map(x => x == null ? null : +x.toFixed(3))].slice(-KEEP); };
  const topSec = () => Math.max(4, ...M.sus.cells.flat().map(c => c?.sec ?? 0));
  const isDead = c => c?.ratio != null && c.ratio <= DEAD;

  // 列ごとの見た目。cell = { pole, amt, text, tip, cls } | null
  const LAYERS = {
    cents: { title: 'オクターブ', sum: '平均', cell: (s, n) => { if (!n) return S.open[s] == null ? null : { pole: 'mid', amt: 0, text: '0', tip: 'オクターブの基準' }; const v = OCT.measured(s)[n]; if (v == null) return null; const [pole, amt] = OCT.tint(v); return { pole, amt, text: sg(v, 0).replace('+', ''), tip: `${sg(v)} セント` }; },
      legend: '<div class="legend">低い<i></i>高い</div>' },
    sus: { title: 'サステイン', sum: 'デッドポイント', cell: (s, n) => { const c = M.sus.cells[s][n]; if (!c) return null; return { pole: short(c) ? 'bad' : 'sus', amt: isDead(c) ? 1 : short(c) ? .45 : c.sec / topSec() * .8, cls: isDead(c) ? 'bad' : '', text: c.sec.toFixed(1), tip: `${c.sec.toFixed(1)} 秒${c.ratio == null ? '' : `、まわりの ${pct(c.ratio)}%`}` }; },
      legend: '<div class="legend">短い<i class="sus"></i>長い<span><b class="chip bad"></b>デッドポイント <b class="chip half"></b>弱め</span></div>' },
    buzz: { title: 'ビビリ', sum: 'ビビリ', cell: (s, n) => { const c = M.buzz.cells[s][n]; if (!c) return null; const hard = c.v >= C.BUZZ_HARD; return { pole: 'bad', amt: buzzing(c) ? hard ? 1 : .45 : 0, cls: hard ? 'bad' : '', text: c.v == null ? '…' : buzzing(c) ? hard ? '強' : '弱' : '', tip: c.v == null ? '測定中（8か所たまると判定します）' : buzzing(c) ? `ビビリ${c.ear ? '（耳で確認）' : ` +${c.v.toFixed(0)} dB`}` : 'きれい' }; },
      legend: '<div class="legend"><span><b class="chip bad"></b>強い <b class="chip half"></b>弱い <b class="chip"></b>きれい</span></div>' },
  };
  // 縦向きのマップ。上がナット、左が低音弦（ネックを立てて正面から見た向き）
  const shownFrets = () => { const L = new Set(strings().flatMap(s => fretList(s))); return Array.from({ length: S.frets + 1 }, (_, n) => n).filter(n => L.has(n) || strings().some(s => S.rel[s][n] != null && n)); };
  const vmap = (key, at) => {
    const { title, cell } = LAYERS[key], strs = strings().reverse(), dots = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
    return `<table class="vmap" aria-label="${title}マップ"><tr><th></th>${strs.map(s => `<th scope="col" class="${at?.s === s ? 'on' : ''}" title="${sname(s)}">${C.noteName(midi()[s]).replace(/\d/, '')}</th>`).join('')}</tr>
      ${shownFrets().map(n => `<tr><th scope="row" class="${dots.includes(n) ? 'dot' : ''} ${at?.n === n ? 'on' : ''}">${n}</th>${strs.map(s => {
        const v = cell(s, n), here = at && at.s === s && at.n === n, tip = `${place(s, n)} ${C.noteName(midi()[s] + n)}: ${v ? v.tip : '未測定'}`;
        const cls = ['cell', !v && 'none', v?.amt > .75 && 'strong', v?.cls, here && 'cur', flash?.s === s && flash.n === n && 'hit'].filter(Boolean).join(' ');
        return `<td><button data-cell="${s},${n}" class="${cls}" title="${tip}" aria-label="${tip}" style="--pole:var(--${v?.pole ?? 'mid'});--amt:${pct(clamp(v?.amt ?? 0, 0, 1))}%">${v?.text ?? ''}</button></td>`;
      }).join('')}</tr>`).join('')}</table>`;
  };

  // 今の状態を3つの数字で [ズレの平均, デッドポイントの数, ビビる所の数]
  const summary = () => {
    const e = strings().flatMap(s => OCT.measured(s).slice(1).filter(v => v != null).map(Math.abs));
    return [e.length ? +(e.reduce((a, b) => a + b, 0) / e.length).toFixed(1) : 0, M.sus.cells.flat().filter(isDead).length, M.why.total];
  };
  const head = key => { const k = ['cents', 'sus', 'buzz'].indexOf(key), v = summary()[k], was = S.prev?.[k], show = x => x.toFixed(k ? 0 : 1);
    return `<h3><button data-layer="${key}" aria-pressed="${layer === key}" title="上の3Dに出す">${LAYERS[key].title}${key === 'buzz' ? BETA : ''}</button></h3><p class="sum">${LAYERS[key].sum} ${was == null ? '' : `<span class="sub">${show(was)} →</span> `}<b class="${k && v ? 'badtext' : ''}">${ready() ? show(v) : '–'}</b>${k ? '' : ' セント'}</p>`; };

  const record = p => {
    const at = cur, { s, n } = at;
    keep(s, n, p.cents);
    if (n) take(S.sus, at, p.sus && [p.sus.t, p.sus.l, p.sus.e]);
    take(S.buzz, at, p.buzz && [p.buzz.r, p.buzz.l]);
    S.tuned[s] = false; lastAt = at; think();
    const c = M.sus.cells[s][n], b = M.buzz.cells[s][n];
    const out = [n ? `${sg(OCT.measured(s)[n])} セント` : '基準にしました', p.sus && c && `${c.sec.toFixed(1)} 秒${isDead(c) ? '（デッドポイント）' : short(c) ? '（短め）' : ''}`, b?.v != null && (buzzing(b) ? 'ビビリあり' : 'ビビリなし')].filter(Boolean).join('・');
    ok(`${n ? `${s + 1}弦 ${n}F` : `${s + 1}弦の開放`}: ${out}${doubt(at) ? '。あとでもう1回測ります' : ''}`, at);
    advance(after(at)); render();
  };

  const measureStage = () => {
    const { s, n } = cur, near = M.sus.cells[s].filter(c => c?.ratio != null), usual = near.length ? near.reduce((a, c) => a + c.sec / c.ratio, 0) / near.length : topSec(); // その弦の傾向どおりの減り方
    const again = S.buzz[s][n]?.length || S.sus[s][n]?.length;
    return {
      top: `<div class="top">${heading(cur)}${status}</div>`,
      cents: `<p class="read" id="read">–</p>${gauge(0)}`,
      sus: `<p class="read" id="readS">${n ? '–' : '開放は対象外'}</p><svg class="curve" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true"><path class="grid" d="M0 33.3H300M0 66.6H300M100 0V100M200 0V100"/><path id="usual" d="M0 0L300 ${(300 / usual).toFixed(1)}"/><polyline id="curve"/></svg><p class="axis" aria-hidden="true"><span>0 秒</span><span>1</span><span>2</span><span>3 秒</span></p>`,
      buzz: `<p class="read" id="readB">–</p>${buzzbar}`,
      help: (again ? '<b>確認のため、もう1回測ります。</b>' : '') + (n ? 'いつもの強さで弾いて、2秒ほどそのまま鳴らします。' : 'まず開放弦です。±50セント以内なら、ぴったりでなくても測れます。') + 'ほかの弦は手で止めてください。',
    };
  };
  // 直前に測った所（または選んだ所）の3つの値と、耳での判定
  const detail = () => {
    const p = cur && S.buzz[cur.s][cur.n] ? cur : lastAt; if (!p) return '';
    const { s, n } = p, v = Object.values(LAYERS).map(l => l.cell(s, n)?.tip).filter(Boolean), b = M.buzz.cells[s][n];
    return `<div class="row detail"><b>${place(s, n)}</b><span>${v.join('・')}</span>
      ${b ? `<button data-ear="${s},${n}" aria-pressed="${b.ear === true}">ビビって聞こえた</button>${buzzing(b) ? `<button data-clean="${s},${n}">ビビっていない</button>` : ''}` : ''}<button data-forget="${s},${n}">この測定を消す</button></div>`;
  };

  // ---- 診断 ----
  const WHY = {
    none: '目立ったビビリはありません。',
    flat: 'ロー側（1〜5F）だけがビビっています。反り不足のときの出方です。',
    bowed: 'ハイ側（12F〜）だけがビビっています。反りすぎか、ハイ側の弦高不足のときの出方です。',
    low: 'ビビリが片側に偏らず出ています。弦高が低いときの出方です。',
  };
  const list = c => c.map(({ s, n }) => `${s + 1}弦 ${n}F`).join('、');
  const report = () => {
    if (!ready()) return '';
    const { why } = M, sharp = strings().filter(OCT.sharp), rest = why.total - why.nut.length, [avg] = summary(), oct = OCT.forecast(), D = M.sus.cells.flatMap((r, s) => r.map((c, n) => ({ s, n, ...c }))).filter(c => short(c)).sort((a, b) => a.ratio - b.ratio), waves = C.resonances(M.sus.cells, midi(), S.a4, WEAK);
    const heardAll = M.buzz.cells.flat().some(c => c?.v != null), judged = M.sus.cells.flat().some(c => c?.ratio != null);
    const line = (i, name, text) => `<li><button data-step="${i}">${name}</button><span>${text}</span></li>`;
    return `<section><h2>診断と、調整の順番</h2><ol class="plan">
      ${line(2, 'ネック', `${heardAll ? WHY[why.shape] : 'ビビリは、まだ判定できるだけの測定がありません。'}${S.relief == null ? '反りの実測値と合わせて判断します。' : ''}`)}
      ${line(3, 'ナット', `${why.nut.length ? `${why.nut.map(sname).join('、')} は開放弦だけがビビっています（溝が低いときの出方）。` : ''}${sharp.length ? `${sharp.map(sname).join('、')} は 1〜3F が高めです（溝が高いときの出方）。` : ''}1F とのすき間を測って判断します。`)}
      ${line(4, 'オクターブ', oct == null ? '測定が足りません。' : `平均 ${avg.toFixed(1)} → ${oct.toFixed(1)} セントまで合わせられる見込みです。`)}
      ${line(5, '弦高', rest ? `${rest} か所のビビリを見ながら決めます。` : `${why.nut.length ? 'ナット以外の' : ''}ビビリがないので、下げる余地があるか確かめます。`)}</ol>
      ${why.high.length ? `<p class="badtext"><b>${why.high.join('・')}F のフレットが高い（または手前が低い）可能性があります。</b></p><p class="sub">その手前だけがビビり、そこで急に止まっています。反りや弦高では直りにくいので、フレットのすり合わせを相談してください。</p>` : ''}
      <p class="sub">ビビリの判定はベータ版です。耳で聞いた印象と違う所は、マスを選んで直してください。<a href="#help-buzz">判定のしかた</a></p>
      ${M.buzz.dark ? '<p class="warntext">高い音がほとんど入ってきていないため、ビビリを判定できていません。トーンを全開にして測り直してください。</p>' : ''}</section>
      <section><h2>デッドポイントと共振</h2>
      ${D.length ? `<div class="cards">${waves.map(resonance).join('')}</div>
      <div class="scroll"><table class="list"><tr><th>場所</th><th>音</th><th>周波数</th><th>サステイン</th><th>まわりとの比</th><th>判定</th></tr>
      ${D.map(c => `<tr><td><b>${place(c.s, c.n)}</b></td><td>${C.noteName(midi()[c.s] + c.n)}</td><td>${C.midiFreq(midi()[c.s] + c.n, S.a4).toFixed(1)} Hz</td><td>${c.sec.toFixed(1)} 秒</td><td>${pct(c.ratio)}%</td><td>${isDead(c) ? '<b class="badtext">デッドポイント</b>' : '弱め'}</td></tr>`).join('')}</table></div>
      <p class="sub">弾く強さの影響は取り除いてあります。ネックやボディの共振が原因なので、反りや弦高の調整ではほとんど動きません。<a href="#help-dead">対策を見る</a></p>` : judged ? '<p class="done">✓ デッドポイントは見つかっていません</p>' : '<p class="sub">1本の弦で5か所測ると判定を始めます。</p>'}</section>`;
  };
  // 共振1つ分。弦の音と重なるほど余韻が短くなる
  const resonance = w => {
    const note = Math.round(w.m), off = (w.m - note) * 100, down = w.cells[0];
    return `<div class="card"><p class="sub">推定した固有周波数</p><p class="hz"><b>${w.f.toFixed(w.f < 100 ? 1 : 0)}</b> Hz <span class="sub">± ${(w.f * (2 ** (w.err / 1200) - 1)).toFixed(1)}</span></p>
      <p>${C.noteName(note)} から ${sg(off, 0)} セント・鋭さ Q ≈ ${w.q.toFixed(0)}</p>
      <ul class="sub"><li>影響を受けた所: ${list(w.cells)}</li>
      ${w.same.length ? `<li>同じ ${C.noteName(note)} でも伸びる所: ${list(w.same)}（こちらで弾けば避けられます）</li>` : ''}
      <li>共振は動かないので、半音下げチューニングだと ${down.s + 1}弦 ${down.n + 1}F あたりへ移ります</li>
      <li>重りをヘッドに付けて約 ${(w.f * (1 - 2 ** (-(50 + off) / 1200))).toFixed(1)} Hz 下げると、音と音の間に入って目立ちにくくなります</li></ul></div>`;
  };

  STEPS[1] = {
    title: '測定とマップ',
    done: () => cells().every(known),
    reset: () => { lastAt = null; },
    goal() {
      if (!cur) return null;
      const { s, n } = cur;
      return { s, n, off: n ? S.open[s] ?? 0 : 0, want: { pitch: true, buzz: true, sus: n > 0 }, got: record, judge: b => judge(s, n, b),
        show: n ? v => v + C.centsPerMm(n, S.scale) * S.pos[s] - OCT.lift(s, n) : null,
        bar: (v, p) => layer === 'cents' ? v : layer === 'sus' ? 0 : judge(s, n, p.buzz) ?? 0 };
    },
    scene() {
      const cell = LAYERS[layer].cell, rows = { cents: s => OCT.now(s), sus: s => M.sus.cells[s].map(c => c && Math.max(0, 1 - (c.ratio ?? 1))), buzz: s => M.buzz.cells[s].map(c => c?.v) }[layer];
      return {
        rows: strings().map(rows), max: { cents: OCT.SCALE_MAX, sus: 0.7, buzz: BUZZ_MAX }[layer], known: (s, n) => layer !== 'cents' || S.rel[s][n] != null,
        tint: layer === 'cents' ? OCT.tint : (v, s, n) => { const c = cell(s, n); return c ? [c.pole, c.amt] : ['mid', 0]; },
        saddles: strings().map(s => ({ now: S.pos[s], goal: null, ok: false })), act: null,
        caption: { cents: 'オクターブのズレ：棒が高いほど大きいズレ。青は低い、オレンジは高い', sus: 'サステイン：棒が高いほど、まわりより早く消える音。赤がデッドポイント', buzz: 'ビビリ：棒が高いほど強いビビリ' }[layer],
      };
    },
    view() {
      const L = cells(), got = L.filter(known).length, m = cur && measureStage();
      return `<section class="lab"><progress max="${L.length}" value="${got}" aria-label="測定の進み"></progress>
        <div class="${m ? 'stage' : ''}" ${m ? 'id="stage" data-state="wait" data-zone="0"' : ''}>${m ? m.top : `<p class="big done">✓ 全部測れました</p>`}
        <div class="cols">${Object.keys(LAYERS).map(k => `<div class="col">${head(k)}${m ? `<div class="meter">${m[k]}</div>` : ''}${vmap(k, cur)}${LAYERS[k].legend}</div>`).join('')}</div>
        ${m ? `<p class="sub">${m.help}マスを押すと、そこを測ります。</p>` : ''}</div>
        ${detail()}
        <div class="row bar">${moveButtons()}<span class="sub">${got} / ${L.length} か所</span><button data-step="2" class="${cur ? '' : 'primary'}" ${ready() ? '' : 'disabled'}>ネックの調整へ</button></div>
        ${cur ? manual() : ''}<p><button data-do="clear">この楽器の測定をすべて消す</button></p></section>${report()}`;
    },
    DO: {
      clear: () => { if (confirm('この楽器の測定をすべて消します。元に戻せません。')) { Object.assign(S, C.blank(midi().length), { prev: null }); rewind(); } },
    },
    click(d) {
      const at = k => d[k].split(',').map(Number);
      if (d.layer) layer = d.layer;
      else if (d.ear) { const [s, n] = at('ear'); S.ear[s][n] = S.ear[s][n] === true ? null : true; }
      else if (d.clean) { const [s, n] = at('clean'); S.ear[s][n] = false; }
      else if (d.forget) { const [s, n] = at('forget'); if (n) S.rel[s][n] = null; else S.open[s] = null; S.sus[s][n] = S.buzz[s][n] = S.ear[s][n] = null; lastAt = flash = null; go({ s, n }); }
      else return false;
      return true;
    },
    again() { S.prev = summary(); Object.assign(S, C.blank(midi().length)); step = 1; rewind(); },
    vmap,
  };
}
// 聞き取った音程（セント）を記録する。サドルを動かした後の測定は、開始時の位置に換算
function keep(s, n, cents) { if (n) S.rel[s][n] = cents + C.centsPerMm(n, S.scale) * S.pos[s]; else S.open[s] = cents; }
// いま弾いた音を足したときの、そのマスのビビリの強さ dB（まだ判定できなければ null）
function judge(s, n, b) {
  if (!b) return null;
  const all = S.buzz.map(r => [...r]); all[s][n] = [[b.r, b.l]];
  return C.buzzModel(all, null, midi()).cells[s][n].v;
}
