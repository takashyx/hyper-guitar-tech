// 手順1: 1音弾くごとにズレ・サステイン・ビビリを同時に測り、3列のマップに出す。下に診断と共振の推定
'use strict';
{
  const KEEP = 4;          // 1マスに残す測定の回数（新しい順）
  const BUZZ_MAX = 20;     // ビビリの色が振り切れる dB
  let layer = 'cents', lastAt = null; // layer = 3D に出すもの
  const take = (map, { s, n }, v) => { const c = map[s][n] ??= []; if (v) map[s][n] = [...c, v.map(x => x == null ? null : +x.toFixed(3))].slice(-KEEP); };
  const topSec = () => Math.max(4, ...M.sus.cells.flat().map(c => c?.sec ?? 0));
  const isDead = c => c?.ratio != null && c.ratio <= DEAD;
  const PART = [['音全体', 'Whole note'], ['基音', 'Fundamental'], ['2倍音', '2nd harmonic'], ['3倍音', '3rd harmonic']];
  const part = h => tr(...PART[h]), partRatio = (s, n) => M.sus.parts.map(p => p[s][n]?.ratio); // 倍音ごとの、まわりとの比
  const secs = c => `${c.sec.toFixed(1)} ${tr('秒', 's')}`;

  // 列ごとの見た目。cell = { pole, amt, text, tip, cls } | null
  const LAYERS = {
    cents: { title: ['オクターブ', 'Intonation'], sum: ['平均', 'Average'], cell: (s, n) => { if (!n) return S.open[s] == null ? null : { pole: 'mid', amt: 0, text: '0', tip: tr('オクターブの基準', 'reference for intonation') }; const v = OCT.measured(s)[n]; if (v == null) return null; const [pole, amt] = OCT.tint(v); return { pole, amt, text: sg(v, 0).replace('+', ''), tip: cents(v) }; },
      legend: () => `<div class="legend">${tr('低い', 'Flat')}<i></i>${tr('高い', 'Sharp')}</div>` },
    sus: { title: ['サステイン', 'Sustain'], sum: ['デッドポイント', 'Dead spots'], cell: (s, n) => { const c = M.sus.cells[s][n]; if (!c) return null; return { pole: short(c) ? 'bad' : 'sus', amt: isDead(c) ? 1 : short(c) ? .45 : c.sec / topSec() * .8, cls: isDead(c) ? 'bad' : '', text: c.sec.toFixed(1), tip: `${secs(c)}${c.ratio == null ? '' : tr(`、まわりの ${pct(c.ratio)}%`, `, ${pct(c.ratio)}% of its neighbors`)}` }; },
      legend: () => `<div class="legend">${tr('短い', 'Short')}<i class="sus"></i>${tr('長い', 'Long')}<span><b class="chip bad"></b>${tr('デッドポイント', 'Dead spot')} <b class="chip half"></b>${tr('弱め', 'Weak')}</span></div>` },
    buzz: { title: ['ビビリ', 'Buzz'], sum: ['ビビリ', 'Buzzing notes'], cell: (s, n) => { const c = M.buzz.cells[s][n]; if (!c) return null; const hard = c.v >= C.BUZZ_HARD; return { pole: 'bad', amt: buzzing(c) ? hard ? 1 : .45 : 0, cls: hard ? 'bad' : '', text: c.v == null ? '…' : buzzing(c) ? hard ? tr('強', '++') : tr('弱', '+') : '', tip: c.v == null ? tr('測定中（8か所たまると判定します）', 'measuring (judged once 8 notes are in)') : buzzing(c) ? `${tr('ビビリ', 'buzz')}${c.ear ? tr('（耳で確認）', ' (by ear)') : ` +${c.v.toFixed(0)} dB`}` : tr('きれい', 'clean') }; },
      legend: () => `<div class="legend"><span><b class="chip bad"></b>${tr('強い', 'Strong (++)')} <b class="chip half"></b>${tr('弱い', 'Weak (+)')} <b class="chip"></b>${tr('きれい', 'Clean')}</span></div>` },
  };
  // 縦向きのマップ。上がナット、左が低音弦（ネックを立てて正面から見た向き）
  const shownFrets = () => { const L = new Set(strings().flatMap(s => fretList(s))); return Array.from({ length: S.frets + 1 }, (_, n) => n).filter(n => L.has(n) || strings().some(s => S.rel[s][n] != null && n)); };
  const vmap = (key, at) => {
    const { title, cell } = LAYERS[key], strs = strings().reverse(), dots = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
    return `<table class="vmap" aria-label="${tr(`${title[0]}マップ`, `${title[1]} map`)}"><tr><th></th>${strs.map(s => `<th scope="col" class="${at?.s === s ? 'on' : ''}" title="${sname(s)}">${C.noteName(midi()[s]).replace(/\d/, '')}</th>`).join('')}</tr>
      ${shownFrets().map(n => `<tr><th scope="row" class="${dots.includes(n) ? 'dot' : ''} ${at?.n === n ? 'on' : ''}">${n}</th>${strs.map(s => {
        const v = cell(s, n), here = at && at.s === s && at.n === n, tip = `${place(s, n)} ${C.noteName(midi()[s] + n)}: ${v ? v.tip : tr('未測定', 'not measured')}`;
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
    return `<h3><button data-layer="${key}" aria-pressed="${layer === key}" title="${tr('上の3Dに出す', 'Show in the 3D view above')}">${tr(...LAYERS[key].title)}${key === 'buzz' ? beta() : ''}</button></h3><p class="sum">${tr(...LAYERS[key].sum)} ${was == null ? '' : `<span class="sub">${show(was)} →</span> `}<b class="${k && v ? 'badtext' : ''}">${ready() ? show(v) : '–'}</b>${k ? '' : tr(' セント', ' cents')}</p>`; };

  const record = p => {
    const at = cur, { s, n } = at;
    keep(s, n, p.cents);
    if (n) take(S.sus, at, p.sus && [p.sus.t, p.sus.l, p.sus.e, ...p.sus.h]);
    take(S.buzz, at, p.buzz && [p.buzz.r, p.buzz.l]);
    S.tuned[s] = false; lastAt = at; think();
    const c = M.sus.cells[s][n], b = M.buzz.cells[s][n];
    const out = [n ? cents(OCT.measured(s)[n]) : tr('基準にしました', 'set as the reference'), p.sus && c && `${secs(c)}${isDead(c) ? tr('（デッドポイント）', ' (dead spot)') : short(c) ? tr('（短め）', ' (a bit short)') : ''}`, b?.v != null && (buzzing(b) ? tr('ビビリあり', 'buzz') : tr('ビビリなし', 'no buzz'))].filter(Boolean).join(tr('・', ' · '));
    ok(`${n ? tr(brief(s, n), place(s, n)) : tr(`${s + 1}弦の開放`, place(s, n))}: ${out}${doubt(at) ? tr('。あとでもう1回測ります', '. You’ll play this one again later') : ''}`, at);
    advance(after(at)); render();
  };

  const measureStage = () => {
    const { s, n } = cur, near = M.sus.cells[s].filter(c => c?.ratio != null), usual = near.length ? near.reduce((a, c) => a + c.sec / c.ratio, 0) / near.length : topSec(); // その弦の傾向どおりの減り方
    const again = S.buzz[s][n]?.length || S.sus[s][n]?.length;
    return {
      top: `<div class="top">${heading(cur)}${status()}</div>`,
      cents: `<p class="read" id="read">–</p>${gauge(0)}`,
      sus: `<p class="read" id="readS">${n ? '–' : tr('開放は対象外', 'Skipped')}</p><svg class="curve" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true"><path class="grid" d="M0 33.3H300M0 66.6H300M100 0V100M200 0V100"/><path id="usual" d="M0 0L300 ${(300 / usual).toFixed(1)}"/><polyline id="curve"/></svg><p class="axis" aria-hidden="true"><span>${tr('0 秒', '0 s')}</span><span>1</span><span>2</span><span>${tr('3 秒', '3 s')}</span></p>`,
      buzz: `<p class="read" id="readB">–</p>${buzzbar()}`,
      help: (again ? tr('<b>確認のため、もう1回測ります。</b>', '<b>One more time, to double-check.</b> ') : '') + (n ? tr('いつもの強さで弾いて、2秒ほどそのまま鳴らします。', 'Play at your usual strength and let it ring for about 2 seconds. ') : tr('まず開放弦です。±50セント以内なら、ぴったりでなくても測れます。', 'Open string first. It doesn’t have to be perfectly in tune; within ±50 cents is fine. ')) + tr('ほかの弦は手で止めてください。', 'Mute the other strings with your hand. '),
    };
  };
  // 直前に測った所（または選んだ所）の3つの値と、耳での判定
  const detail = () => {
    const p = cur && S.buzz[cur.s][cur.n] ? cur : lastAt; if (!p) return '';
    const { s, n } = p, v = Object.values(LAYERS).map(l => l.cell(s, n)?.tip).filter(Boolean), b = M.buzz.cells[s][n], parts = partRatio(s, n).flatMap((r, i) => r == null ? [] : `${part(i + 1)} ${pct(r)}%`);
    return `<div class="row detail"><b>${place(s, n)}</b><span>${v.join(tr('・', ' · '))}${parts.length ? ` <span class="sub">(${parts.join(tr('・', ' · '))})</span>` : ''}</span>
      ${b ? `<button data-ear="${s},${n}" aria-pressed="${b.ear === true}">${tr('ビビって聞こえた', 'I heard buzz')}</button>${buzzing(b) ? `<button data-clean="${s},${n}">${tr('ビビっていない', 'No buzz here')}</button>` : ''}` : ''}<button data-forget="${s},${n}">${tr('この測定を消す', 'Delete this measurement')}</button></div>`;
  };

  // ---- 診断 ----
  const WHY = {
    none: ['目立ったビビリはありません。', 'No noticeable buzz. '],
    flat: ['ロー側（1〜5F）だけがビビっています。反り不足のときの出方です。', 'Only the low frets (1–5) buzz. That’s the pattern of too little relief. '],
    bowed: ['ハイ側（12F〜）だけがビビっています。反りすぎか、ハイ側の弦高不足のときの出方です。', 'Only the high frets (12 and up) buzz. That’s the pattern of too much relief, or action that’s too low up there. '],
    low: ['ビビリが片側に偏らず出ています。弦高が低いときの出方です。', 'The buzz isn’t limited to one end. That’s the pattern of low action. '],
  };
  const report = () => {
    if (!ready()) return '';
    const { why } = M, sharp = strings().filter(OCT.sharp), rest = why.total - why.nut.length, [avg] = summary(), oct = OCT.forecast(), D = M.sus.cells.flatMap((r, s) => r.map((c, n) => ({ s, n, ...c }))).filter(c => short(c)).sort((a, b) => a.ratio - b.ratio), waves = C.resonances(M.sus, midi(), S.a4, WEAK), split = M.sus.parts.flat(2).some(c => c?.ratio != null);
    const heardAll = M.buzz.cells.flat().some(c => c?.v != null), judged = M.sus.cells.flat().some(c => c?.ratio != null);
    const line = (i, name, text) => `<li><button data-step="${i}">${name}</button><span>${text}</span></li>`;
    return `<section><h2>${tr('診断と、調整の順番', 'Diagnosis and order of adjustment')}</h2><ol class="plan">
      ${line(2, tr('ネック', 'Neck'), `${heardAll ? tr(...WHY[why.shape]) : tr('ビビリは、まだ判定できるだけの測定がありません。', 'Not enough measurements yet to judge buzz. ')}${S.relief == null ? tr('反りの実測値と合わせて判断します。', 'Decide together with the relief you measure.') : ''}`)}
      ${line(3, tr('ナット', 'Nut'), `${why.nut.length ? tr(`${comma(why.nut.map(sname))} は開放弦だけがビビっています（溝が低いときの出方）。`, `Buzz only when open (the pattern of a slot that’s too low): ${comma(why.nut.map(sname))}. `) : ''}${sharp.length ? tr(`${comma(sharp.map(sname))} は 1〜3F が高めです（溝が高いときの出方）。`, `Sharp on frets 1–3 (the pattern of a slot that’s too high): ${comma(sharp.map(sname))}. `) : ''}${tr('1F とのすき間を測って判断します。', 'Measure the gap at fret 1 to decide.')}`)}
      ${line(4, tr('オクターブ', 'Intonation'), oct == null ? tr('測定が足りません。', 'Not enough measurements.') : tr(`平均 ${avg.toFixed(1)} → ${oct.toFixed(1)} セントまで合わせられる見込みです。`, `The average error should come down from ${avg.toFixed(1)} to ${oct.toFixed(1)} cents.`))}
      ${line(5, tr('弦高', 'Action'), rest ? tr(`${rest} か所のビビリを見ながら決めます。`, `Set it while watching the ${many(rest, 'buzzing note')}.`) : tr(`${why.nut.length ? 'ナット以外の' : ''}ビビリがないので、下げる余地があるか確かめます。`, `No buzz${why.nut.length ? ' apart from the nut' : ''}, so check whether it can go lower.`))}</ol>
      ${why.high.length ? `<p class="badtext"><b>${tr(`${why.high.join('・')}F のフレットが高い（または手前が低い）可能性があります。`, `Possible high fret (or a low one just before it): ${comma(why.high)}.`)}</b></p><p class="sub">${tr('その手前だけがビビり、そこで急に止まっています。反りや弦高では直りにくいので、フレットのすり合わせを相談してください。', 'Only the notes just before it buzz, and the buzz stops abruptly there. Relief and action rarely fix this, so ask a repair shop about leveling the frets.')}</p>` : ''}
      <p class="sub">${tr('ビビリの判定はベータ版です。耳で聞いた印象と違う所は、マスを選んで直してください。', 'Buzz detection is in beta. If your ears disagree, select the cell and correct it. ')}<a href="#help-buzz">${tr('判定のしかた', 'How it’s judged')}</a></p>
      ${M.buzz.dark ? `<p class="warntext">${tr('高い音がほとんど入ってきていないため、ビビリを判定できていません。トーンを全開にして測り直してください。', 'Buzz can’t be judged because almost no high frequencies are coming in. Turn the tone all the way up and measure again.')}</p>` : ''}</section>
      <section><h2>${tr('デッドポイントと共振', 'Dead spots and resonance')}</h2>
      ${waves.length ? `<p class="sub">${tr('弦は、基音のほかに2倍・3倍の高さの音（倍音）でも鳴っています。そのどれかが共振に当たると、当たった倍音だけが早く消えます。% は、まわりの傾向と比べた余韻の長さです。', 'A string sounds not only at its fundamental but also at 2 and 3 times that pitch (harmonics). When one of them hits a resonance, that harmonic alone dies out early. The % is how long it rings compared with its neighbors. ')}</p><div class="cards">${waves.map(w => resonance(w, waves)).join('')}</div>` : ''}
      ${D.length ? `<div class="scroll"><table class="list"><tr><th>${tr('場所', 'Position')}</th><th>${tr('音', 'Note')}</th><th>${tr('サステイン', 'Sustain')}</th><th>${split ? part(0) : tr('まわりとの比', 'vs. neighbors')}</th>${split ? `${[1, 2, 3].map(h => `<th>${part(h)}</th>`).join('')}<th>${tr('当たった共振', 'Resonance hit')}</th>` : ''}<th>${tr('判定', 'Verdict')}</th></tr>
      ${D.map(c => `<tr><td><b>${place(c.s, c.n)}</b></td><td>${C.noteName(midi()[c.s] + c.n)} <span class="sub">${C.midiFreq(midi()[c.s] + c.n, S.a4).toFixed(1)} Hz</span></td><td>${secs(c)}</td><td>${pct(c.ratio)}%</td>${split ? `${partRatio(c.s, c.n).map(r => `<td>${ratio(r)}</td>`).join('')}<td>${waves.flatMap(w => w.cells.filter(q => q.s === c.s && q.n === c.n && q.ratio <= WEAK).map(q => `${part(q.h)} → ${hz(w)} Hz`)).join('<br>') || '–'}</td>` : ''}<td>${isDead(c) ? `<b class="badtext">${tr('デッドポイント', 'Dead spot')}</b>` : tr('弱め', 'Weak')}</td></tr>`).join('')}</table></div>
      ${split ? '' : `<p>${tr('この測定には、倍音ごとの記録がありません。マスを押して1本の弦で5か所以上測り直すと、その弦は、どの倍音が共振に当たったかまで出ます。', 'These measurements have no data for each harmonic. Press cells to remeasure at least 5 notes on a string, and the app will show which harmonic hits a resonance on that string.')}</p>`}
      <p class="sub">${tr('弾く強さの影響は取り除いてあります。ネックやボディの共振が原因なので、反りや弦高の調整ではほとんど動きません。', 'The effect of how hard you played is removed. Dead spots come from neck and body resonances, so adjusting relief or action barely moves them. ')}<a href="#help-dead">${tr('対策を見る', 'What you can do')}</a></p>` : judged ? `<p class="done">✓ ${waves.length ? tr('音全体が早く消えるデッドポイントは見つかっていません', 'No dead spots found where the whole note dies out') : tr('デッドポイントは見つかっていません', 'No dead spots found')}</p>` : `<p class="sub">${tr('1本の弦で5か所測ると判定を始めます。', 'Judging starts once 5 notes on one string are measured.')}</p>`}</section>`;
  };
  const ratio = r => r == null ? '–' : r <= WEAK ? `<b class="badtext">${pct(r)}%</b>` : `${pct(r)}%`;
  const hz = w => w.f.toFixed(w.f < 100 ? 1 : 0);
  // 共振1つ分。どの倍音が、どこを弾いたときに当たるか
  const resonance = (w, waves) => {
    const note = Math.round(w.m), off = (w.m - note) * 100, hit = w.cells.filter(c => c.ratio <= WEAK), down = hit[0], lower = (w.f * (1 - 2 ** (-(50 + off) / 1200))).toFixed(1);
    const rows = [0, 1, 2, 3].map(h => [h, w.cells.filter(c => c.h === h)]).filter(([, c]) => c.length), name = h => C.noteName(Math.round(w.m - 12 * Math.log2(h || 1)));
    // 倍音の記録が無いとき: この音の2倍・3倍が、別に見つかった共振と重なるなら、そちらが原因かもしれない
    const [other, k] = hit.some(c => c.h) ? [] : [2, 3].flatMap(k => waves.filter(o => Math.abs(o.m - w.m - 12 * Math.log2(k)) <= 0.6).map(o => [o, k]))[0] ?? [];
    return `<div class="card"><p class="sub">${tr('推定した固有周波数', 'Estimated resonant frequency')}${w.sure ? '' : tr('（目安）', ' (rough guide)')}</p><p class="hz"><b>${hz(w)}</b> Hz <span class="sub">± ${(w.f * (2 ** (w.err / 1200) - 1)).toFixed(1)}</span></p>
      <p>${tr(`${C.noteName(note)} から ${sg(off, 0)} セント・鋭さ`, `${sg(off, 0)} cents from ${C.noteName(note)} · sharpness`)} Q ${w.q > 28 ? '≥' : '≈'} ${w.q.toFixed(0)}</p>
      <table class="list"><tr><th>${tr('当たる倍音', 'What hits it')}</th><th>${tr('近い音', 'Closest note')}</th><th>${tr('余韻', 'Ring')}</th></tr>
      ${rows.map(([h, c]) => `<tr><td>${part(h)}</td><td>${name(h)}</td><td>${c.map(q => `<span class="spot">${brief(q.s, q.n)} (${ratio(q.ratio)})</span>`).join(' ')}</td></tr>`).join('')}</table>
      <ul class="sub">${other ? `<li>${tr(`この音の${k}倍音は ${hz(other)} Hz の共振とも重なるので、そちらが原因かもしれません`, `The ${k === 2 ? '2nd' : '3rd'} harmonic of this note also falls on the ${hz(other)} Hz resonance, which may be the real cause`)}</li>` : ''}
      ${rows.some(([, c]) => c.some(q => q.ratio <= WEAK) && c.some(q => q.ratio > WEAK)) ? `<li>${tr('同じ行の、赤くない所で弾けば避けられます', 'To avoid the problem, play it at a spot in the same row that isn’t red')}</li>` : ''}
      <li>${tr(`共振は動かないので、半音下げチューニングだと ${down.s + 1}弦 ${down.n + 1}F あたりへ移ります`, `The resonance stays put, so tuning down a half step moves it to around ${brief(down.s, down.n + 1)}`)}</li>
      <li>${tr(`重りをヘッドに付けて約 ${lower} Hz 下げると、音と音の間に入って目立ちにくくなります`, `A weight on the headstock that lowers it by about ${lower} Hz puts it between two notes, where it’s less noticeable`)}</li></ul></div>`;
  };

  STEPS[1] = {
    title: ['測定とマップ', 'Measure'],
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
        caption: { cents: tr('オクターブのズレ：棒が高いほど大きいズレ。青は低い、オレンジは高い', 'Intonation: taller = further off, blue flat, orange sharp'), sus: tr('サステイン：棒が高いほど、まわりより早く消える音。赤がデッドポイント', 'Sustain: taller = dies out sooner, red = dead spot'), buzz: tr('ビビリ：棒が高いほど強いビビリ', 'Buzz: taller = stronger') }[layer],
      };
    },
    view() {
      const L = cells(), got = L.filter(known).length, m = cur && measureStage();
      return `<section class="lab"><progress max="${L.length}" value="${got}" aria-label="${tr('測定の進み', 'Measurement progress')}"></progress>
        <div class="${m ? 'stage' : ''}" ${m ? 'id="stage" data-state="wait" data-zone="0"' : ''}>${m ? m.top : `<p class="big done">✓ ${tr('全部測れました', 'Everything is measured')}</p>`}
        <div class="cols">${Object.keys(LAYERS).map(k => `<div class="col">${head(k)}${m ? `<div class="meter">${m[k]}</div>` : ''}${vmap(k, cur)}${LAYERS[k].legend()}</div>`).join('')}</div>
        ${m ? `<p class="sub">${m.help}${tr('マスを押すと、そこを測ります。', 'Press a cell to measure that note.')}</p>` : ''}</div>
        ${detail()}
        <div class="row bar">${moveButtons()}<span class="sub">${got} / ${L.length} ${tr('か所', 'notes')}</span><button data-step="2" class="${cur ? '' : 'primary'}" ${ready() ? '' : 'disabled'}>${tr('ネックの調整へ', 'Go to neck')}</button></div>
        ${cur ? manual() : ''}<p><button data-do="clear">${tr('この楽器の測定をすべて消す', 'Delete all measurements of this instrument')}</button></p></section>${report()}`;
    },
    DO: {
      clear: () => { if (confirm(tr('この楽器の測定をすべて消します。元に戻せません。', 'Delete all measurements of this instrument? This can’t be undone.'))) { Object.assign(S, C.blank(midi().length), { prev: null }); rewind(); } },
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
