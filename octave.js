// 手順4・6: オクターブ調整（重視エリアを選ぶ → サドルを動かす）と、仕上げのチューニング
'use strict';
const OCT = {}; // 測定画面でも使うもの
{
  const PRESETS = { ref: '規定のフレットだけ', all: '全体を均等に', low: 'ロー（0–4F）', mid: 'ミドル（5–11F）', high: 'ハイ（12F〜）' };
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
  const move = x => Math.abs(x) < 0.05 ? '動かさない' : `${x > 0 ? 'ネックから遠ざける' : 'ネックに近づける'} ${Math.abs(x).toFixed(1)} mm（ネジ約 ${(Math.abs(x) / S.screw).toFixed(1)} 回転）`;
  const mean = v => v.length ? (v.reduce((a, b) => a + Math.abs(b), 0) / v.length).toFixed(1) : '–';
  const tint = v => [v < 0 ? 'flat' : 'sharp', Math.min(1, Math.abs(v) / SCALE_MAX)];
  const look = (rows, raw) => (s, n) => {
    const v = rows[s]?.[n]; if (v == null) return null;
    const known = !raw || raw[s]?.[n] != null, [pole, amt] = tint(v);
    return { pole, amt, text: known ? sg(v, 0) : '', tip: sg(v) + ' セント' + (known ? '' : '（補間）'), cls: known ? '' : 'guess' };
  };
  const legend = `<div class="legend">低い（♭）−${SCALE_MAX}<i></i>+${SCALE_MAX} 高い（♯）<span>数字は目標からのズレ（セント）。薄い色は補間。</span></div>`;
  // サドルの現在位置と目標。画面の右がブリッジ側（マップや 3D と同じ向き）
  const rail = s => {
    const x = remaining(s), all = plan(s).x, R = Math.max(1, Math.abs(x), Math.abs(all)) * 1.25, at = mm => 50 + mm / R * 50;
    return `<div class="rail" role="img" aria-label="サドルは目標まであと ${Math.abs(x).toFixed(1)} mm"><span>ネック側</span><div class="${settled(s) ? 'fit' : ''}">
      <u style="left:${Math.min(50, at(-x))}%;width:${Math.abs(50 - at(-x))}%"></u><i class="from" style="left:${at(-all)}%"></i><i class="goal" style="left:50%"></i><i class="now" style="left:${at(-x)}%"></i></div><span>ブリッジ側</span></div>
      <p class="sub key"><b class="now"></b>今 <b class="goal"></b>目標 <b class="from"></b>最初の位置</p>`;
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
    const stat = (t, f) => `<div>${t}<br><b>${mean(pick('d', f))} → <span class="done">${mean(pick('r', f))}</span></b> セント</div>`;
    const nut = strings().filter(sharp).map(sname);
    return `<section><h2>オクターブ：どこを重視して合わせますか</h2>
      <div class="row">${Object.entries(PRESETS).map(([k, t]) => `<button data-preset="${k}" aria-pressed="${!S.area && S.preset === k}">${t}</button>`).join('')}</div>
      <p class="sub" role="status">${corner ? `始点は ${corner.s + 1}弦 ${corner.n}F です。対角のマスを押してください。` : S.preset === 'ref' && !S.area ? `一般的な手順と同じく、${S.temper === 'bf' ? 'Buzz Feiten の規定のフレット' : '12F'} だけをぴったり合わせます。` : '下のマップでマスを2つ押すと、その間の四角い範囲を自由に選べます。'}</p>
      <div class="stats" data-live>${focus ? stat('重視エリアの平均', inArea) : ''}${stat('全体の平均', () => true)}<div class="sub">今 → 調整後の予測</div></div>
      <h3>今のズレ</h3>${heat(look(P.map(p => p?.d ?? []), raw), { sel: (s, n) => corner ? corner.s === s && corner.n === n : inArea(s, n), click: true, label: '今のズレ' })}
      <h3>調整後の予測</h3>${heat(look(P.map(p => p?.r ?? []), raw), { sel: inArea, label: '調整後の予測', live: true })}${legend}</section>
      <section><h2>サドルの移動量</h2>
      ${nut.length ? `<p>⚠ ${nut.join('、')} は調整後も 1〜3F が高めに残ります。サドルでは直らないので、先にナットの溝の高さを確かめてください。<button data-step="3">ナットへ</button></p>` : ''}
      <div class="scroll"><table class="list stack"><tr><th>弦</th><th>サドル</th><th>開放弦</th><th>手で試す（右がブリッジ側）</th></tr>
      ${P.map((p, s) => p ? `<tr><td>${sname(s)}</td><td class="wide" data-live>${move(p.x)}</td><td data-l="開放弦" data-live>${sg(openGoal(s))} セント</td><td><div class="row" style="flex-wrap:nowrap"><input type="range" data-over="${s}" min="-6" max="6" step="0.1" value="${p.x.toFixed(1)}" aria-label="${sname(s)} のサドル移動"><button data-auto="${s}" ${S.over[s] == null ? 'disabled' : ''}>最適値</button></div></td></tr>` : `<tr><td>${sname(s)}</td><td colspan="3" class="sub">測定が足りません</td></tr>`).join('')}</table></div>
      <p class="row"><label>開放弦をずらしてよい幅 ±<input type="number" data-set="cap" min="0" max="5" step="0.5" value="${S.cap}"> セント</label></p>
      <p class="sub">重視エリアを合わせるために、開放弦をわずかにずらす上限です。0 にするとサドルだけで調整します。</p>
      <button class="primary" data-sub="move">サドル調整へ進む</button></section>`;
  }
  function moveView() {
    const s = act, all = strings().filter(has).every(settled);
    if (!has(s)) return `<section>${tabs(settled)}<p>${sname(s)} は測定が足りません。</p><button data-step="1">測定に戻る</button></section>`;
    const c = checkFret(s), x = remaining(s), again = S.recheck[s], next = S.height.some(v => v != null) ? 6 : 5, k = { move: 0, open: 1, fret: 2 }[phase], fin = settled(s), tuner = openGoal(s) + aimRel(s, c);
    const how = `<ol class="mini">${['サドルを動かす', '開放弦を合わせる', `${c}F で確かめる`].map((t, i) => `<li ${i === k && (k || !fin && !again) ? 'aria-current="step"' : ''}>${i + 1}. ${t}</li>`).join('')}</ol>`;
    return `<section><h2>サドルを動かす</h2>${tabs(settled)}${how}
      ${phase === 'move' ? `${checked ? `<p class="result ${fin ? 'done' : ''}" role="status">${checked.from == null ? '今のズレ' : `ズレ ${sg(checked.from)} →`} <b>${sg(checked.to)}</b> セント（12F 換算）</p>` : ''}
        ${again ? '<p class="big">今のズレを確かめます</p><p>ネックや弦高を変えると、押さえたときの音程も変わります。サドルを動かす前に、開放弦と規定のフレットを弾いてください。</p>'
          : `${fin ? `<p class="big done">✓ ${s + 1}弦は完了</p>` : `<p class="big">${x > 0 ? '→' : '←'} ${move(x)}</p>`}${rail(s)}`}
        ${fin || again ? '' : '<p>弦を少し緩めてからサドルを動かし、開放弦を合わせ直してください。</p>'}
        <div class="row bar"><button class="${fin ? '' : 'primary'}" data-do="moved">${again ? '確かめる' : fin ? 'もう一度確かめる' : '動かしたので確かめる'}</button>${fin && !all ? `<button class="primary" data-do="nextstr">次の弦へ</button>` : ''}<button class="${all ? 'primary' : ''}" data-step="${next}">${next === 5 ? '弦高の調整へ' : '仕上げのチューニングへ'}</button><button data-sub="plan">重視するエリアを選び直す</button></div>`
      : `${stage({ s, n: k === 1 ? 0 : c, zone: k === 1 ? 5 : okCents() * C.centsPerMm(c, S.scale) / C.centsPerMm(12, S.scale),
          help: k === 1 ? '開放弦を 0 の近くに合わせます。±5セントに入れば次へ進みます。' : `押さえて弾き、1秒ほど伸ばします。0 が目標です（普通のチューナーなら ${C.noteName(midi()[s] + c)} の ${sg(tuner)} セント）。` })}
        <div class="row bar"><button data-do="cancel">やめる</button></div>${manual(openGoal(s) + (k === 1 ? 0 : lastOpen + aimRel(s, c)))}`}</section>`;
  }
  function finalView() {
    const s = act, t = S.tuned;
    return `<section><h2>仕上げのチューニング</h2>${tabs(s => t[s])}
      ${t.every(Boolean) ? '<p class="big done">✓ 全部の弦が合いました</p><p>もう一度測ると、調整の前後を比べられます。</p><p><button class="primary" data-do="again">測り直して確認する</button></p>' : ''}
      ${stage({ s, n: 0, zone: okCents(), help: `目標は ${(C.midiFreq(midi()[s], S.a4) * 2 ** (openGoal(s) / 1200)).toFixed(2)} Hz（平均律から ${sg(openGoal(s))} セント）。緑の範囲で止まると次の弦に進みます。` })}</section>`;
  }
  const scene = () => {
    const P = strings().map(s => has(s) ? plan(s) : null), raw = strings().map(measured), planning = step === 4 && sub === 'plan';
    return {
      rows: P.map((p, s) => p ? planning ? p.r : now(s) : []), max: SCALE_MAX, tint, known: (s, n) => raw[s][n] != null, sel: (s, n) => planning && inArea(s, n), act: planning ? null : act,
      saddles: P.map((p, s) => ({ now: S.pos[s], goal: p ? p.x : null, ok: settled(s) })),
      caption: `${planning ? '調整後の予測' : '今のズレ'}：棒が高いほど大きいズレ。青は低い、オレンジは高い`,
    };
  };

  STEPS[4] = {
    title: 'オクターブ', scene,
    done: () => strings().some(has) && strings().filter(has).every(settled),
    // 開き直したとき、もうサドルを動かし始めていれば、続きの弦から
    reset(same) {
      phase = 'move'; corner = null; checked = null;
      if (!same) { sub = S.pos.some(Boolean) ? 'move' : 'plan'; act = todo() ?? 0; }
    },
    goal() {
      if (sub !== 'move' || phase === 'move' || !has(act)) return null;
      if (phase === 'open') return { s: act, n: 0, off: openGoal(act), limit: 5, got: ({ cents: v }) => { lastOpen = v; phase = 'fret'; ok(`開放はOK。次は ${checkFret(act)}F`); render(); } };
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
    title: '仕上げ', scene, view: finalView,
    done: () => S.tuned.every(Boolean),
    goal: () => ({ s: act, n: 0, off: openGoal(act), limit: okCents(), got: () => {
      ok(`${act + 1}弦 OK`); S.tuned[act] = true;
      act = strings().find(s => !S.tuned[s]) ?? act; render();
    } }),
    DO: { again: () => { if (confirm('今の測定を消して、最初から測り直します。平均のズレと、デッドポイント・ビビリの数は、比べられるように残します。')) STEPS[1].again(); } },
  };
}
