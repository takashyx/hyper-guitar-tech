// 手順4・6: オクターブ調整（重視エリアを選ぶ → サドルを動かす）と、仕上げのチューニング
'use strict';
const OCT = {}; // 測定画面でも使うもの
{
  const PRESETS = { ref: ['規定のフレットだけ', 'Reference fret only'], all: ['全体を均等に', 'Even across the neck'], low: ['ロー（0–4F）', 'Low (0–4)'], mid: ['ミドル（5–11F）', 'Middle (5–11)'], high: ['ハイ（12F〜）', 'High (12+)'] };
  const FOCUS = 10;     // 重視エリアの重み（それ以外は 1）
  const SCALE_MAX = 10; // ヒートマップの色が振り切れるセント
  let sub = 'plan', phase = 'move', corner = null, lastOpen = 0, checked = null; // sub = 計画を立てる画面か、サドルを動かす画面か
  // checked = 直前の確認結果 { from, to }（12F 換算セント。from が null なら、ネックや弦高を変えた後の測り直し）

  // ---- 計算のまとめ ----
  const inArea = (s, n) => {
    if (S.area) { const [a, b, c, d] = S.area; return s >= a && s <= b && n >= c && n <= d; }
    return { all: false, ref: n === spec(s)[2], low: n <= 4, mid: n >= 5 && n <= 11, high: n >= 12 }[S.preset];
  };
  // 目標とのズレ（開放弦は合っている前提なので 0F は常に 0）
  const lift = (s, n) => C.target(spec(s), n) - C.target(spec(s), 0);
  const measured = s => has(s) ? S.rel[s].slice(0, S.frets + 1).map((v, n) => v == null ? null : v - lift(s, n)) : [];
  function plan(s) {
    const d = C.fill(measured(s), S.frets + 1), only = S.preset === 'ref' && !S.area && d[spec(s)[2]] != null;
    const q = C.fit(d, d.map((_, n) => inArea(s, n) ? FOCUS : only ? 0 : 1), S.scale, only ? 0 : S.cap, S.over[s]);
    return { ...q, d, r: C.predict(d, q, S.scale) };
  }
  // サドル調整中に見るフレット: 規定のフレット、測っていなければ 12F に最も近い測定点
  const checkFret = s => {
    const rel = S.rel[s], ref = spec(s)[2];
    return rel[ref] != null ? ref : rel.map((v, n) => v == null || !n ? null : n).filter(n => n).sort((a, b) => Math.abs(a - 12) - Math.abs(b - 12))[0];
  };
  const at12 = x => x * C.centsPerMm(12, S.scale);
  const remaining = s => plan(s).x - S.pos[s];
  const settled = s => has(s) && !S.recheck[s] && Math.abs(at12(remaining(s))) <= okCents(); // 確認フレットによらず 12F 換算で判定
  const todo = () => strings().find(s => has(s) && !settled(s));
  const openGoal = s => C.target(spec(s), 0) + (has(s) ? plan(s).t : 0);
  // 計画どおりに動かしたとき、確認フレットが開放弦から何セントになるはずか
  const aimRel = (s, c) => S.rel[s][c] - C.centsPerMm(c, S.scale) * plan(s).x;

  // ---- 表示の部品 ----
  const move = x => Math.abs(x) < 0.05 ? tr('動かさない', 'Leave it') : `${x > 0 ? tr('ネックから遠ざける', 'Away from the neck') : tr('ネックに近づける', 'Toward the neck')} ${Math.abs(x).toFixed(1)} mm${tr(`（ネジ約 ${(Math.abs(x) / S.screw).toFixed(1)} 回転）`, ` (about ${(Math.abs(x) / S.screw).toFixed(1)} screw turns)`)}`;
  const mean = v => v.length ? (v.reduce((a, b) => a + Math.abs(b), 0) / v.length).toFixed(1) : '–';
  const tint = v => [v < 0 ? 'flat' : 'sharp', Math.min(1, Math.abs(v) / SCALE_MAX)];
  const look = (rows, raw) => (s, n) => {
    const v = rows[s]?.[n]; if (v == null) return null;
    const known = !raw || raw[s]?.[n] != null, [pole, amt] = tint(v);
    return { pole, amt, text: known ? sg(v, 0) : '', tip: cents(v) + (known ? '' : tr('（補間）', ' (interpolated)')), cls: known ? '' : 'guess' };
  };
  const legend = () => `<div class="legend">${tr('低い（♭）', 'Flat (♭) ')}−${SCALE_MAX}<i></i>+${SCALE_MAX} ${tr('高い（♯）', 'Sharp (♯)')}<span>${tr('数字は目標からのズレ（セント）。薄い色は補間。', 'Numbers are cents off target. Pale colors are interpolated.')}</span></div>`;
  // サドルの現在位置と目標。画面の右がブリッジ側（マップや 3D と同じ向き）
  const rail = s => {
    const x = remaining(s), all = plan(s).x, R = Math.max(1, Math.abs(x), Math.abs(all)) * 1.25, at = mm => 50 + mm / R * 50;
    return `<div class="rail" role="img" aria-label="${tr(`サドルは目標まであと ${Math.abs(x).toFixed(1)} mm`, `Saddle: ${Math.abs(x).toFixed(1)} mm to the target`)}"><span>${tr('ネック側', 'Neck')}</span><div class="${settled(s) ? 'fit' : ''}">
      <u style="left:${Math.min(50, at(-x))}%;width:${Math.abs(50 - at(-x))}%"></u><i class="from" style="left:${at(-all)}%"></i><i class="goal" style="left:50%"></i><i class="now" style="left:${at(-x)}%"></i></div><span>${tr('ブリッジ側', 'Bridge')}</span></div>
      <p class="sub key"><b class="now"></b>${tr('今', 'Now')} <b class="goal"></b>${tr('目標', 'Target')} <b class="from"></b>${tr('最初の位置', 'Starting point')}</p>`;
  };

  const now = s => has(s) ? C.predict(plan(s).d, { x: S.pos[s], t: S.tuned[s] ? plan(s).t : 0 }, S.scale) : []; // 今のサドル位置でのズレ
  // サドルを合わせても 1〜3F に残る高さ（測った所の平均）。大きければナットの溝が高い疑い
  const low = s => { const v = has(s) ? plan(s).r.slice(0, 4).filter((v, n) => n && S.rel[s][n] != null) : []; return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const sharp = s => low(s) > 4;
  Object.assign(OCT, { SCALE_MAX, tint, lift, now, measured, low, sharp,
    forecast: () => { const v = strings().filter(has).flatMap(s => plan(s).r.slice(1).filter((v, i) => S.rel[s][i + 1] != null)); return v.length ? v.reduce((a, b) => a + Math.abs(b), 0) / v.length : null; } });
  function planView() {
    const P = strings().map(s => has(s) ? plan(s) : null), raw = strings().map(measured);
    const pick = (key, f) => P.flatMap((p, s) => p ? p[key].filter((v, n) => n && v != null && f(s, n)) : []);
    const focus = S.area || S.preset !== 'all';
    const stat = (t, f) => `<div>${t}<br><b>${mean(pick('d', f))} → <span class="done">${mean(pick('r', f))}</span></b> ${tr('セント', 'cents')}</div>`;
    const nut = strings().filter(sharp).map(sname);
    return `<section><h2>${tr('オクターブ：どこを重視して合わせますか', 'Intonation: which area matters most?')}</h2>
      <div class="row">${Object.entries(PRESETS).map(([k, t]) => `<button data-preset="${k}" aria-pressed="${!S.area && S.preset === k}">${tr(...t)}</button>`).join('')}</div>
      <p class="sub" role="status">${corner ? tr(`始点は ${corner.s + 1}弦 ${corner.n}F です。対角のマスを押してください。`, `Starting at ${brief(corner.s, corner.n)}. Now press the opposite corner.`) : S.preset === 'ref' && !S.area ? tr(`一般的な手順と同じく、${S.temper === 'bf' ? 'Buzz Feiten の規定のフレット' : '12F'} だけをぴったり合わせます。`, `Like the usual procedure, this gets only ${S.temper === 'bf' ? 'the Buzz Feiten reference fret' : 'fret 12'} exactly right.`) : tr('下のマップでマスを2つ押すと、その間の四角い範囲を自由に選べます。', 'Press two cells in the map below to choose the rectangle between them.')}</p>
      <div class="stats" data-live>${focus ? stat(tr('重視エリアの平均', 'Average in your area'), inArea) : ''}${stat(tr('全体の平均', 'Overall average'), () => true)}<div class="sub">${tr('今 → 調整後の予測', 'Now → predicted after adjustment')}</div></div>
      <h3>${tr('今のズレ', 'Current error')}</h3>${heat(look(P.map(p => p?.d ?? []), raw), { sel: (s, n) => corner ? corner.s === s && corner.n === n : inArea(s, n), click: true, label: tr('今のズレ', 'Current error') })}
      <h3>${tr('調整後の予測', 'Predicted after adjustment')}</h3>${heat(look(P.map(p => p?.r ?? []), raw), { sel: inArea, label: tr('調整後の予測', 'Predicted after adjustment'), live: true })}${legend()}</section>
      <section><h2>${tr('サドルの移動量', 'Saddle moves')}</h2>
      ${nut.length ? `<p>⚠ ${tr(`${comma(nut)} は調整後も 1〜3F が高めに残ります。サドルでは直らないので、先にナットの溝の高さを確かめてください。`, `Frets 1–3 will stay sharp even after adjustment on: ${comma(nut)}. The saddle can’t fix that, so check the nut slot height first. `)}<button data-step="3">${tr('ナットへ', 'Go to nut')}</button></p>` : ''}
      <div class="scroll"><table class="list stack"><tr><th>${tr('弦', 'String')}</th><th>${tr('サドル', 'Saddle')}</th><th>${tr('開放弦', 'Open string')}</th><th>${tr('手で試す（右がブリッジ側）', 'Try it by hand (right = bridge side)')}</th></tr>
      ${P.map((p, s) => p ? `<tr><td>${sname(s)}</td><td class="wide" data-live>${move(p.x)}</td><td data-l="${tr('開放弦', 'Open string')}" data-live>${cents(openGoal(s))}</td><td><div class="row" style="flex-wrap:nowrap"><input type="range" data-over="${s}" min="-6" max="6" step="0.1" value="${p.x.toFixed(1)}" aria-label="${tr(`${sname(s)} のサドル移動`, `${sname(s)}: saddle move`)}"><button data-auto="${s}" ${S.over[s] == null ? 'disabled' : ''}>${tr('最適値', 'Best')}</button></div></td></tr>` : `<tr><td>${sname(s)}</td><td colspan="3" class="sub">${tr('測定が足りません', 'Not enough measurements')}</td></tr>`).join('')}</table></div>
      <p class="row"><label>${tr('開放弦をずらしてよい幅', 'Open strings may shift by up to')} ±<input type="number" data-set="cap" min="0" max="5" step="0.5" value="${S.cap}"> ${tr('セント', 'cents')}</label></p>
      <p class="sub">${tr('重視エリアを合わせるために、開放弦をわずかにずらす上限です。0 にするとサドルだけで調整します。', 'The most the open strings may be detuned to favor your area. Set it to 0 to use the saddles alone.')}</p>
      <button class="primary" data-sub="move">${tr('サドル調整へ進む', 'Go to the saddles')}</button></section>`;
  }
  function moveView() {
    const s = act, all = strings().filter(has).every(settled);
    if (!has(s)) return `<section>${tabs(settled)}<p>${tr(`${sname(s)} は測定が足りません。`, `${sname(s)}: not enough measurements.`)}</p><button data-step="1">${tr('測定に戻る', 'Back to measuring')}</button></section>`;
    const c = checkFret(s), x = remaining(s), again = S.recheck[s], next = S.height.some(v => v != null) ? 6 : 5, k = { move: 0, open: 1, fret: 2 }[phase], fin = settled(s), tuner = openGoal(s) + aimRel(s, c);
    const how = `<ol class="mini">${[tr('サドルを動かす', 'Move the saddle'), tr('開放弦を合わせる', 'Tune the open string'), tr(`${c}F で確かめる`, `Check at fret ${c}`)].map((t, i) => `<li ${i === k && (k || !fin && !again) ? 'aria-current="step"' : ''}>${i + 1}. ${t}</li>`).join('')}</ol>`;
    return `<section><h2>${tr('サドルを動かす', 'Move the saddles')}</h2>${tabs(settled)}${how}
      ${phase === 'move' ? `${checked ? `<p class="result ${fin ? 'done' : ''}" role="status">${checked.from == null ? tr('今のズレ', 'Current error:') : `${tr('ズレ', 'Error:')} ${sg(checked.from)} →`} <b>${sg(checked.to)}</b> ${tr('セント（12F 換算）', 'cents (as at fret 12)')}</p>` : ''}
        ${again ? `<p class="big">${tr('今のズレを確かめます', 'Check the current error first')}</p><p>${tr('ネックや弦高を変えると、押さえたときの音程も変わります。サドルを動かす前に、開放弦と規定のフレットを弾いてください。', 'Changing the neck or the action also changes the fretted pitch. Before you move the saddle, play the open string and the reference fret.')}</p>`
          : `${fin ? `<p class="big done">✓ ${tr(`${s + 1}弦は完了`, `String ${s + 1} is done`)}</p>` : `<p class="big">${x > 0 ? '→' : '←'} ${move(x)}</p>`}${rail(s)}`}
        ${fin || again ? '' : `<p>${tr('弦を少し緩めてからサドルを動かし、開放弦を合わせ直してください。', 'Loosen the string a little, move the saddle, then tune the open string again.')}</p>`}
        <div class="row bar"><button class="${fin ? '' : 'primary'}" data-do="moved">${again ? tr('確かめる', 'Check') : fin ? tr('もう一度確かめる', 'Check again') : tr('動かしたので確かめる', 'I moved it: check')}</button>${fin && !all ? `<button class="primary" data-do="nextstr">${tr('次の弦へ', 'Next string')}</button>` : ''}<button class="${all ? 'primary' : ''}" data-step="${next}">${next === 5 ? tr('弦高の調整へ', 'Go to action') : tr('仕上げのチューニングへ', 'Go to final tuning')}</button><button data-sub="plan">${tr('重視するエリアを選び直す', 'Choose a different area')}</button></div>`
      : `${stage({ s, n: k === 1 ? 0 : c, zone: k === 1 ? 5 : okCents() * C.centsPerMm(c, S.scale) / C.centsPerMm(12, S.scale),
          help: k === 1 ? tr('開放弦を 0 の近くに合わせます。±5セントに入れば次へ進みます。', 'Tune the open string close to 0. Within ±5 cents, it moves on.') : tr(`押さえて弾き、1秒ほど伸ばします。0 が目標です（普通のチューナーなら ${C.noteName(midi()[s] + c)} の ${sg(tuner)} セント）。`, `Fret it, play, and hold for about 1 second. Aim for 0 (on an ordinary tuner: ${C.noteName(midi()[s] + c)} ${sg(tuner)} cents).`) })}
        <div class="row bar"><button data-do="cancel">${tr('やめる', 'Cancel')}</button></div>${manual(openGoal(s) + (k === 1 ? 0 : lastOpen + aimRel(s, c)))}`}</section>`;
  }
  function finalView() {
    const s = act, t = S.tuned, hz = (C.midiFreq(midi()[s], S.a4) * 2 ** (openGoal(s) / 1200)).toFixed(2);
    return `<section><h2>${tr('仕上げのチューニング', 'Final tuning')}</h2>${tabs(s => t[s])}
      ${t.every(Boolean) ? `<p class="big done">✓ ${tr('全部の弦が合いました', 'Every string is in tune')}</p><p>${tr('もう一度測ると、調整の前後を比べられます。', 'Measure again to compare before and after.')}</p><p><button class="primary" data-do="again">${tr('測り直して確認する', 'Measure again')}</button></p>` : ''}
      ${stage({ s, n: 0, zone: okCents(), help: tr(`目標は ${hz} Hz（平均律から ${sg(openGoal(s))} セント）。緑の範囲で止まると次の弦に進みます。`, `The target is ${hz} Hz (${sg(openGoal(s))} cents from equal temperament). Hold it in the green zone to move to the next string.`) })}</section>`;
  }
  const scene = () => {
    const P = strings().map(s => has(s) ? plan(s) : null), raw = strings().map(measured), planning = step === 4 && sub === 'plan';
    return {
      rows: P.map((p, s) => p ? planning ? p.r : now(s) : []), max: SCALE_MAX, tint, known: (s, n) => raw[s][n] != null, sel: (s, n) => planning && inArea(s, n), act: planning ? null : act,
      saddles: P.map((p, s) => ({ now: S.pos[s], goal: p ? p.x : null, ok: settled(s) })),
      caption: `${planning ? tr('調整後の予測', 'Predicted') : tr('今のズレ', 'Current error')}${tr('：棒が高いほど大きいズレ。青は低い、オレンジは高い', ': taller = further off, blue flat, orange sharp')}`,
    };
  };

  STEPS[4] = {
    title: ['オクターブ', 'Intonation'], scene,
    done: () => strings().some(has) && strings().filter(has).every(settled),
    // 開き直したとき、もうサドルを動かし始めていれば、続きの弦から
    reset(same) {
      phase = 'move'; corner = null; checked = null;
      if (!same) { sub = S.pos.some(Boolean) ? 'move' : 'plan'; act = todo() ?? 0; }
    },
    goal() {
      if (sub !== 'move' || phase === 'move' || !has(act)) return null;
      if (phase === 'open') return { s: act, n: 0, off: openGoal(act), limit: 5, got: ({ cents: v }) => { lastOpen = v; phase = 'fret'; ok(tr(`開放はOK。次は ${checkFret(act)}F`, `Open string OK. Next: fret ${checkFret(act)}`)); render(); } };
      const s = act, n = checkFret(s), p = plan(s);
      return { s, n, off: openGoal(s) + lastOpen + aimRel(s, n), bar: v => v + p.r[n] - p.t, got: ({ cents: v }) => {
        const from = S.recheck[s] ? null : at12(remaining(s));
        S.pos[s] = p.x - v / C.centsPerMm(n, S.scale); S.recheck[s] = false; phase = 'move'; checked = { from, to: at12(remaining(s)) };
        render();
      } };
    },
    view: () => sub === 'plan' ? planView() : moveView(),
    DO: {
      moved: () => { phase = 'open'; checked = null; }, cancel: () => { phase = 'move'; },
      nextstr: () => { act = todo() ?? act; checked = null; },
    },
    click(d) {
      if (d.sub) { sub = d.sub; phase = 'move'; corner = checked = null; act = todo() ?? 0; }
      else if (d.preset) { S.preset = d.preset; S.area = corner = null; S.tuned.fill(false); }
      else if (d.auto) { S.over[d.auto] = null; S.tuned.fill(false); }
      else return false;
      return true;
    },
    cell(p) {
      if (!corner) { corner = p; return; }
      S.area = [Math.min(p.s, corner.s), Math.max(p.s, corner.s), Math.min(p.n, corner.n), Math.max(p.n, corner.n)];
      corner = null; S.tuned.fill(false);
    },
    change(d, v) { if (d.over) S.over[d.over] = v; },
    input(d, v) { if (!d.over) return false; S.over[d.over] = v; return true; },
  };

  STEPS[6] = {
    title: ['仕上げ', 'Final tuning'], scene, view: finalView,
    done: () => S.tuned.every(Boolean),
    goal: () => ({ s: act, n: 0, off: openGoal(act), limit: okCents(), got: () => {
      ok(tr(`${act + 1}弦 OK`, `String ${act + 1} OK`)); S.tuned[act] = true;
      act = strings().find(s => !S.tuned[s]) ?? act; render();
    } }),
    DO: { again: () => { if (confirm(tr('今の測定を消して、最初から測り直します。平均のズレと、デッドポイント・ビビリの数は、比べられるように残します。', 'Delete the current measurements and start over? The average error and the number of dead spots and buzzing notes are kept for comparison.'))) STEPS[1].again(); } },
  };
}
