// 手順2・3・5: ネックの反り、ナットの溝、弦高。動かしたあとは、変わった所だけを弾き直して確かめる
'use strict';
{
  let probe = null, result = null; // probe = 弾き直し中 { list, i, score, was, pitch }、result = その結果 { was, now }。score() = 良くなったかを見る数字、pitch = 音程も測る
  const count = strs => strs.flatMap(s => M.buzz.cells[s]).filter(buzzing).length;
  // 確かめる場所: ビビっている所（弦ごとに強い順で4つまで）。無ければ、ロー・ミドル・ハイの代表
  const spots = strs => strs.flatMap(s => {
    const hot = M.buzz.cells[s].map((c, n) => ({ s, n, v: c?.v })).filter(buzzing).sort((a, b) => b.v - a.v).slice(0, 4).sort((a, b) => a.n - b.n);
    return hot.length ? hot : [1, 5, 9, 12, 17].filter(n => n <= S.frets && S.buzz[s][n]?.length).map(n => ({ s, n }));
  });
  const start = (list, score, pitch = false) => { result = null; probe = list.length ? { list, i: 0, score, was: score(), pitch } : null; };
  const startBuzz = strs => start(spots(strs), () => count(strs));
  const next = () => { if (++probe.i === probe.list.length) { result = { was: probe.was, now: probe.score() }; probe = null; } };
  const goal = () => {
    if (!probe) return null;
    const { s, n } = probe.list[probe.i], { pitch } = probe;
    return { s, n, off: pitch && n ? S.open[s] ?? 0 : 0, want: { buzz: true, pitch }, show: v => v - OCT.lift(s, n), bar: (v, p) => pitch ? v : judge(s, n, p.buzz) ?? 0, judge: b => judge(s, n, b), got: p => {
      if (!p.buzz) { render(); retry = 'うまく読み取れませんでした。もう1回お願いします'; return; }
      const v = [p.buzz.r, p.buzz.l].map(v => v == null ? null : +v.toFixed(3));
      S.buzz[s][n] = [v, v]; S.ear[s][n] = null; // 確かめ直しなので、「測定とマップ」でもう1回とは言わない
      if (pitch) keep(s, n, p.cents);
      think(); const c = M.buzz.cells[s][n];
      ok(`${place(s, n)}: ${pitch && n ? `${sg(p.cents - OCT.lift(s, n))} セント・` : ''}${buzzing(c) ? 'まだビビリます' : 'きれい'}`, { s, n });
      next(); render();
    } };
  };
  const probing = () => { const p = probe.list[probe.i];
    return `<h3>確かめる（${probe.i + 1} / ${probe.list.length}）</h3>${stage({ ...p, buzz: true, pitch: probe.pitch, help: 'チューニングを合わせてから、いつもの強さで1音ずつ弾いてください。' })}
      <div class="row bar"><button data-do="probeskip">とばす</button><button data-do="probestop">やめる</button></div>`; };
  const outcome = () => result ? `<p class="result ${result.now ? '' : 'done'}" role="status">ビビリ ${result.was} → <b>${result.now}</b> か所</p>` : '';
  const buzzMap = () => `<div class="col"><h3>ビビリ${BETA} <span class="sub">${M.why.total} か所</span></h3>${STEPS[1].vmap('buzz', probe?.list[probe.i])}</div>`;
  const scene = () => ({ act: step === 5 ? act : null, rows: M.buzz.cells.map(r => r.map(c => c?.v)), max: 20, tint: (v, s, n) => buzzing(M.buzz.cells[s][n]) ? ['bad', v >= C.BUZZ_HARD ? 1 : .45] : ['mid', 0], known: () => true,
    saddles: strings().map(s => ({ now: S.pos[s], goal: null, ok: false })), caption: 'ビビリ：棒が高いほど強いビビリ' });
  const DO = {
    probeskip: next,
    probestop: () => { probe = null; },
  };
  const reset = () => { probe = result = null; };
  const turnText = t => t === 1 / 4 ? '1/4 回転' : '1/8 回転';

  STEPS[2] = {
    title: 'ネック', reset, goal, scene,
    done: () => S.relief != null && !C.neckAdvice(S.relief, S.reliefGoal, M.why.shape).dir,
    view() {
      const { shape } = M.why, a = C.neckAdvice(S.relief, S.reliefGoal, shape), d = S.relief == null ? 0 : S.relief - S.reliefGoal;
      const verdict = a.guess ? a.dir ? `ビビリの出方からは、${a.dir > 0 ? '反りすぎ' : '反り不足'}が疑われます` : '反りを測ると、判断できます'
        : a.clash ? 'ネックはそのまま。弦高で調整します'
        : a.dir ? `ロッドを${a.dir > 0 ? '締める' : '緩める'}　${turnText(a.turn)}` : '✓ 反りは目安どおり';
      const reason = a.guess ? 'ロッドを回す前に、実際の反りを測ってください。音だけでは、弦高の影響と区別しきれません。'
        : a.clash ? '反りは目安より大きいのに、ロー側がビビっています。反りを減らすとさらに悪くなります。'
        : a.dir ? `反りが目安より ${Math.abs(d).toFixed(2)} mm ${d > 0 ? '大きい' : '小さい'}状態です。多くの楽器では、ロッドのナットを${a.dir > 0 ? '時計回り（締める）で反りが減り' : '反時計回り（緩める）で反りが増え'}ます。`
        : shape === 'flat' ? 'まだロー側がビビるなら、目安の範囲で反りを少し増やすか、弦高で逃がします。' : 'ビビリが残っていれば、弦高で調整します。';
      return `<section><h2>ネックの反り</h2><div class="split"><div>
        ${probe ? probing() : `${outcome()}
        <div class="row"><label>今の反り <input type="number" data-set="relief" min="-3" max="3" step="0.01" value="${S.relief ?? ''}" placeholder="例 0.35"> mm</label><label>目安 <input type="number" data-set="reliefGoal" min="0" max="2" step="0.01" value="${S.reliefGoal}"> mm</label></div>
        <p class="sub">チューニングした状態で 1F と最終フレットを同時に押さえ、8F の頂点と弦の隙間を測ります。すき間ゲージがなければ、名刺1枚が約 0.2 mm です。</p>
        <p class="big ${a.dir === 0 && !a.guess ? 'done' : ''}">${verdict}</p><p>${reason}</p>
        ${a.dir && !a.guess ? '<p class="sub">一度に回すのは 1/4 回転まで。固いと感じたら止めて、専門店に相談してください。回したら数分待ち、チューニングし直してから反りを測り直します。</p>' : ''}
        <div class="row bar"><button data-do="rod" class="${a.dir && !a.guess ? 'primary' : ''}" ${S.buzz.flat().length ? '' : 'disabled'}>ロッドを回したので確かめる</button><button class="${a.dir && !a.guess ? '' : 'primary'}" data-step="3">ナットの調整へ</button></div>`}
        </div>${buzzMap()}</div></section>`;
    },
    // 反りが変わると音程も変わるので、オクターブは今の状態を測ってから動かす
    DO: { ...DO, rod: () => { S.recheck.fill(true); S.tuned.fill(false); startBuzz(strings()); } },
  };

  // ---- ナットの溝 ----
  // 溝を動かすと変わるのは、おもに開放と 1〜3F。音程とビビリを測り直す
  const nutOf = s => C.nutAdvice(S.nut[s], S.nutGoal, M.why.nut.includes(s), OCT.sharp(s));
  const cent = v => v == null ? '–' : sg(v);
  STEPS[3] = {
    title: 'ナット', reset, goal,
    done: () => strings().every(s => nutOf(s).dir === 0),
    scene: () => ({ ...scene(), act, rows: strings().map(OCT.now), max: OCT.SCALE_MAX, tint: OCT.tint, sel: (s, n) => n > 0 && n <= 3, caption: '今のズレ：1〜3F だけが高く（オレンジに）残る弦は、溝が高い疑い' }),
    view() {
      const rows = strings().map(s => {
        const { dir, mm, why } = nutOf(s), b = buzzing(M.buzz.cells[s][0]);
        const what = dir === -1 ? `<b>▼ 溝を下げる 約 ${mm.toFixed(2)} mm</b> <span class="sub">0.05 mm ずつ削って、そのつど確かめます</span>`
          : dir === 1 ? `<b>▲ 溝を上げる 約 ${mm.toFixed(2)} mm</b> <span class="sub">溝を埋めて切り直すか、ナットを交換します</span>`
          : dir == null ? `<span class="sub">${{ buzz: '開放だけがビビるので、溝が低い疑い。', sharp: '1〜3F が高いので、溝が高い疑い。' }[why] ?? ''}すき間を測ると判断できます</span>`
          : `<span class="done">✓ 高さはこのまま</span>${{ buzz: ' <span class="sub">開放のビビリは、溝の幅や角度も確かめてください</span>', sharp: ' <span class="sub">1〜3F が高いのは、押さえる力が強いせいかもしれません</span>' }[why] ?? ''}`;
        return `<tr class="${s === act ? 'on' : ''}"><td><b>${sname(s)}</b></td><td data-l="すき間"><input type="number" data-nut="${s}" min="0" max="3" step="0.01" value="${S.nut[s] ?? ''}" aria-label="${sname(s)} の 1F とのすき間 mm"> mm</td><td data-l="1〜3F">${cent(OCT.low(s))} セント</td><td data-l="開放">${M.buzz.cells[s][0]?.v == null ? '–' : b ? '<b class="badtext">ビビリ</b>' : 'きれい'}</td><td class="wide">${what}</td><td><button data-slot="${s}" ${has(s) ? '' : 'disabled'}>動かしたので確かめる</button></td></tr>`;
      }).join('');
      return `<section><h2>ナットの溝の高さ</h2>${probe ? `<div class="split"><div>${probing()}</div>${buzzMap()}</div>` : `${result ? `<p class="result" role="status">1〜3F のズレ ${cent(result.was)} → <b>${cent(result.now)}</b> セント <span class="sub">すき間を測り直して入力してください</span></p>` : ''}
        <p>2F と 3F の間を押さえて弦を 2F に触れさせ、1F の頂点と弦のすき間を測ります。</p>
        <p class="sub">先にネックの反りを決めてください。すき間ゲージがなければ、名刺1枚が約 0.2 mm です。1〜3F のズレは、サドルを合わせたあとにも残る見込みの値です。</p>
        <div class="scroll"><table class="list stack"><tr><th>弦</th><th>1F とのすき間</th><th>1〜3F のズレ</th><th>開放のビビリ${BETA}</th><th>どうする</th><th></th></tr>${rows}</table></div>
        <div class="row bar"><label>すき間の目安 <input type="number" data-set="nutGoal" min="0" max="1" step="0.01" value="${S.nutGoal}"> mm</label></div>
        <p><b>溝は削りすぎると戻せません。</b>専用のヤスリがなければ、専門店に任せるのが確実です。${S.temper === 'bf' ? 'Buzz Feiten の専用ナットは、取扱店に相談してください。' : ''}</p>
        <div class="row bar"><button class="primary" data-step="4">オクターブ調整へ</button><a href="#help-nut">測り方と目安の出典</a></div>`}</section>`;
    },
    DO,
    click(d) {
      if (!d.slot) return false;
      const s = act = +d.slot;
      S.recheck[s] = true; S.tuned[s] = false; S.nut[s] = null; // 削ると戻せないので、動かした量は当てにせず測り直してもらう
      start([0, 1, 2, 3].filter(n => !n || S.rel[s][n] != null).map(n => ({ s, n })), () => OCT.low(s), true);
      return true;
    },
    change(d, v) { if (d.nut) S.nut[d.nut] = v; },
  };

  // ---- 弦高 ----
  const N = () => strings().length, tall = s => S.tall[0] + (S.tall[1] - S.tall[0]) * s / (N() - 1);
  // すり合わせが要る所と、ナットが原因の所のビビリは、弦高の判断に入れない
  const need = s => M.buzz.cells[s].filter((c, n) => buzzing(c) && !M.why.caused(n) && (n || !M.why.nut.includes(s))).length;
  const advise = s => C.heightAdvice(S.height[s], tall(s), need(s));
  STEPS[5] = {
    title: '弦高', reset, goal, scene,
    done: () => strings().every(s => advise(s) === 0),
    view() {
      const rows = strings().map(s => {
        const v = advise(s), b = need(s), sad = Math.abs(v) * C.SADDLE_PER_17F;
        const what = v == null ? '<span class="sub">ビビリなし。高さを測ると、下げられるか分かります</span>' : v === 0 ? '<span class="done">✓ このまま</span>'
          : `<b>${v > 0 ? '▲ 上げる' : '▼ 下げてもよい'} ${Math.abs(v).toFixed(1)} mm</b> <span class="sub">サドルで ${sad.toFixed(1)} mm（ネジ約 ${(sad / S.screw).toFixed(1)} 回転）</span>`;
        return `<tr class="${s === act ? 'on' : ''}"><td><b>${sname(s)}</b></td><td><input type="number" data-height="${s}" min="0" max="10" step="0.1" value="${S.height[s] ?? ''}" aria-label="${sname(s)} の弦高 mm"> mm</td><td data-l="目安">${tall(s).toFixed(1)} mm</td><td data-l="ビビリ">${b ? `<b class="badtext">${b} か所</b>` : 'なし'}</td><td class="wide">${what}</td><td><button data-lift="${s}" ${S.buzz[s].some(c => c?.length) ? '' : 'disabled'}>動かしたので確かめる</button></td></tr>`;
      }).join('');
      const redo = strings().filter(s => S.recheck[s] && has(s));
      return `<section><h2>弦高</h2>${probe ? `<div class="split"><div>${probing()}</div>${buzzMap()}</div>` : `${outcome()}
        <p class="sub">1F を押さえ（またはカポ）、17F の頂点と弦の隙間を測ります。少しずつ動かして、ビビリが消える所で止めます。</p>
        <div class="scroll"><table class="list stack"><tr><th>弦</th><th>今の高さ</th><th>目安</th><th>ビビリ${BETA}</th><th>どうする</th><th></th></tr>${rows}</table></div>
        <div class="row bar"><label>目安 1弦側 <input type="number" data-tall="0" min="0.3" max="6" step="0.1" value="${S.tall[0]}"> mm</label><label>低音側 <input type="number" data-tall="1" min="0.3" max="6" step="0.1" value="${S.tall[1]}"> mm</label></div>
        ${M.why.high.length ? `<p class="sub">${M.why.high.join('・')}F の手前のビビリは、フレットの高さが原因とみて数に入れていません。</p>` : ''}
        ${M.why.nut.length ? `<p class="sub">${M.why.nut.map(sname).join('、')} の開放だけのビビリは、ナットの溝が原因とみて数に入れていません。</p>` : ''}
        ${redo.length ? `<p><b>弦高を変えた弦は、押さえたときの音程も少し変わります。</b>オクターブをもう一度確かめてください（${redo.map(s => `${s + 1}弦`).join('、')}）。</p>` : ''}
        <div class="row bar">${redo.length ? '<button class="primary" data-step="4">オクターブを確かめ直す</button>' : ''}<button class="${redo.length ? '' : 'primary'}" data-step="6">仕上げのチューニングへ</button></div>`}</section>`;
    },
    DO,
    click(d) {
      if (!d.lift) return false;
      const s = act = +d.lift, v = advise(s);
      S.recheck[s] = true; S.tuned[s] = false;
      if (S.height[s] != null && v) S.height[s] = +(S.height[s] + v).toFixed(2); // 指示どおり動かしたとみなす。違えば書き直せる
      startBuzz([s]);
      return true;
    },
    change(d, v) { if (d.height) S.height[d.height] = v; if (d.tall) S.tall[d.tall] = v; },
  };
}
