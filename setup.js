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
      if (!p.buzz) { render(); retry = tr('うまく読み取れませんでした。もう1回お願いします', 'Couldn’t read that one. Please play it again'); return; }
      const v = [p.buzz.r, p.buzz.l].map(v => v == null ? null : +v.toFixed(3));
      S.buzz[s][n] = [v, v]; S.ear[s][n] = null; // 確かめ直しなので、「測定とマップ」でもう1回とは言わない
      if (pitch) keep(s, n, p.cents);
      think(); const c = M.buzz.cells[s][n];
      ok(`${place(s, n)}: ${pitch && n ? cents(p.cents - OCT.lift(s, n)) + tr('・', ' · ') : ''}${buzzing(c) ? tr('まだビビリます', 'still buzzes') : tr('きれい', 'clean')}`, { s, n });
      next(); render();
    } };
  };
  const probing = () => { const p = probe.list[probe.i];
    return `<h3>${tr(`確かめる（${probe.i + 1} / ${probe.list.length}）`, `Check (${probe.i + 1} / ${probe.list.length})`)}</h3>${stage({ ...p, buzz: true, pitch: probe.pitch, help: tr('チューニングを合わせてから、いつもの強さで1音ずつ弾いてください。', 'Tune up first, then play one note at a time at your usual strength.') })}
      <div class="row bar"><button data-do="probeskip">${tr('とばす', 'Skip')}</button><button data-do="probestop">${tr('やめる', 'Cancel')}</button></div>`; };
  const outcome = () => result ? `<p class="result ${result.now ? '' : 'done'}" role="status">${tr('ビビリ', 'Buzzing notes:')} ${result.was} → <b>${result.now}</b>${tr(' か所', '')}</p>` : '';
  const buzzMap = () => `<div class="col"><h3>${tr('ビビリ', 'Buzz')}${beta()} <span class="sub">${tr(`${M.why.total} か所`, many(M.why.total, 'note'))}</span></h3>${STEPS[1].vmap('buzz', probe?.list[probe.i])}</div>`;
  const scene = () => ({ act: step === 5 ? act : null, rows: M.buzz.cells.map(r => r.map(c => c?.v)), max: 20, tint: (v, s, n) => buzzing(M.buzz.cells[s][n]) ? ['bad', v >= C.BUZZ_HARD ? 1 : .45] : ['mid', 0], known: () => true,
    saddles: strings().map(s => ({ now: S.pos[s], goal: null, ok: false })), caption: tr('ビビリ：棒が高いほど強いビビリ', 'Buzz: taller = stronger') });
  const DO = {
    probeskip: next,
    probestop: () => { probe = null; },
  };
  const reset = () => { probe = result = null; };
  const turnText = t => `${t === 1 / 4 ? '1/4' : '1/8'} ${tr('回転', 'turn')}`;

  STEPS[2] = {
    title: ['ネック', 'Neck'], reset, goal, scene,
    done: () => S.relief != null && !C.neckAdvice(S.relief, S.reliefGoal, M.why.shape).dir,
    view() {
      const { shape } = M.why, a = C.neckAdvice(S.relief, S.reliefGoal, shape), d = S.relief == null ? 0 : S.relief - S.reliefGoal;
      const verdict = a.guess ? a.dir ? tr(`ビビリの出方からは、${a.dir > 0 ? '反りすぎ' : '反り不足'}が疑われます`, `The buzz pattern suggests too ${a.dir > 0 ? 'much' : 'little'} relief`) : tr('反りを測ると、判断できます', 'Measure the relief to decide')
        : a.clash ? tr('ネックはそのまま。弦高で調整します', 'Leave the neck alone. Adjust the action instead')
        : a.dir ? tr(`ロッドを${a.dir > 0 ? '締める' : '緩める'}　${turnText(a.turn)}`, `${a.dir > 0 ? 'Tighten' : 'Loosen'} the truss rod by ${turnText(a.turn)}`) : tr('✓ 反りは目安どおり', '✓ Relief is on target');
      const reason = a.guess ? tr('ロッドを回す前に、実際の反りを測ってください。音だけでは、弦高の影響と区別しきれません。', 'Measure the actual relief before you turn the truss rod. Sound alone can’t fully separate it from the effect of the action.')
        : a.clash ? tr('反りは目安より大きいのに、ロー側がビビっています。反りを減らすとさらに悪くなります。', 'The relief is above target, yet the low frets buzz. Reducing the relief would make that worse.')
        : a.dir ? tr(`反りが目安より ${Math.abs(d).toFixed(2)} mm ${d > 0 ? '大きい' : '小さい'}状態です。多くの楽器では、ロッドのナットを${a.dir > 0 ? '時計回り（締める）で反りが減り' : '反時計回り（緩める）で反りが増え'}ます。`, `The relief is ${Math.abs(d).toFixed(2)} mm ${d > 0 ? 'above' : 'below'} target. On most instruments, turning the truss rod nut ${a.dir > 0 ? 'clockwise (tighter) reduces' : 'counterclockwise (looser) increases'} the relief.`)
        : shape === 'flat' ? tr('まだロー側がビビるなら、目安の範囲で反りを少し増やすか、弦高で逃がします。', 'If the low frets still buzz, add a little relief within the usual range, or raise the action.') : tr('ビビリが残っていれば、弦高で調整します。', 'If any buzz remains, take care of it with the action.');
      return `<section><h2>${tr('ネックの反り', 'Neck relief')}</h2><div class="split"><div>
        ${probe ? probing() : `${outcome()}
        <div class="row"><label>${tr('今の反り', 'Relief now')} <input type="number" data-set="relief" min="-3" max="3" step="0.01" value="${S.relief ?? ''}" placeholder="${tr('例', 'e.g.')} 0.35"> mm</label><label>${tr('目安', 'Target')} <input type="number" data-set="reliefGoal" min="0" max="2" step="0.01" value="${S.reliefGoal}"> mm</label></div>
        <p class="sub">${tr('チューニングした状態で 1F と最終フレットを同時に押さえ、8F の頂点と弦の隙間を測ります。すき間ゲージがなければ、名刺1枚が約 0.2 mm です。', 'Tuned to pitch, hold down fret 1 and the last fret at the same time, and measure the gap between the top of fret 8 and the string. No feeler gauge? A business card is about 0.2 mm.')}</p>
        <p class="big ${a.dir === 0 && !a.guess ? 'done' : ''}">${verdict}</p><p>${reason}</p>
        ${a.dir && !a.guess ? `<p class="sub">${tr('一度に回すのは 1/4 回転まで。固いと感じたら止めて、専門店に相談してください。回したら数分待ち、チューニングし直してから反りを測り直します。', 'Never turn more than 1/4 turn at a time. If it feels stiff, stop and ask a repair shop. After turning, wait a few minutes, retune, and measure the relief again.')}</p>` : ''}
        <div class="row bar"><button data-do="rod" class="${a.dir && !a.guess ? 'primary' : ''}" ${S.buzz.flat().length ? '' : 'disabled'}>${tr('ロッドを回したので確かめる', 'I turned the rod: check')}</button><button class="${a.dir && !a.guess ? '' : 'primary'}" data-step="3">${tr('ナットの調整へ', 'Go to nut')}</button></div>`}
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
    title: ['ナット', 'Nut'], reset, goal,
    done: () => strings().every(s => nutOf(s).dir === 0),
    scene: () => ({ ...scene(), act, rows: strings().map(OCT.now), max: OCT.SCALE_MAX, tint: OCT.tint, sel: (s, n) => n > 0 && n <= 3, caption: tr('今のズレ：1〜3F だけが高く（オレンジに）残る弦は、溝が高い疑い', 'Sharp (orange) only on frets 1–3: the slot may be too high') }),
    view() {
      const rows = strings().map(s => {
        const { dir, mm, why } = nutOf(s), b = buzzing(M.buzz.cells[s][0]);
        const what = dir === -1 ? `<b>▼ ${tr('溝を下げる 約', 'Lower the slot by about')} ${mm.toFixed(2)} mm</b> <span class="sub">${tr('0.05 mm ずつ削って、そのつど確かめます', 'File 0.05 mm at a time and check after each pass')}</span>`
          : dir === 1 ? `<b>▲ ${tr('溝を上げる 約', 'Raise the slot by about')} ${mm.toFixed(2)} mm</b> <span class="sub">${tr('溝を埋めて切り直すか、ナットを交換します', 'Fill the slot and recut it, or replace the nut')}</span>`
          : dir == null ? `<span class="sub">${{ buzz: tr('開放だけがビビるので、溝が低い疑い。', 'Buzzes only when open, so the slot may be too low. '), sharp: tr('1〜3F が高いので、溝が高い疑い。', 'Frets 1–3 are sharp, so the slot may be too high. ') }[why] ?? ''}${tr('すき間を測ると判断できます', 'Measure the gap to decide')}</span>`
          : `<span class="done">✓ ${tr('高さはこのまま', 'Height is fine')}</span>${{ buzz: ` <span class="sub">${tr('開放のビビリは、溝の幅や角度も確かめてください', 'For the open-string buzz, check the slot’s width and angle too')}</span>`, sharp: ` <span class="sub">${tr('1〜3F が高いのは、押さえる力が強いせいかもしれません', 'Frets 1–3 may be sharp because you press hard')}</span>` }[why] ?? ''}`;
        return `<tr class="${s === act ? 'on' : ''}"><td><b>${sname(s)}</b></td><td data-l="${tr('すき間', 'Gap')}"><input type="number" data-nut="${s}" min="0" max="3" step="0.01" value="${S.nut[s] ?? ''}" aria-label="${tr(`${sname(s)} の 1F とのすき間 mm`, `${sname(s)}: gap at fret 1 in mm`)}"> mm</td><td data-l="${tr('1〜3F', 'Frets 1–3')}">${cent(OCT.low(s))} ${tr('セント', 'cents')}</td><td data-l="${tr('開放', 'Open')}">${M.buzz.cells[s][0]?.v == null ? '–' : b ? `<b class="badtext">${tr('ビビリ', 'Buzz')}</b>` : tr('きれい', 'Clean')}</td><td class="wide">${what}</td><td><button data-slot="${s}" ${has(s) ? '' : 'disabled'}>${tr('動かしたので確かめる', 'I changed it: check')}</button></td></tr>`;
      }).join('');
      return `<section><h2>${tr('ナットの溝の高さ', 'Nut slot height')}</h2>${probe ? `<div class="split"><div>${probing()}</div>${buzzMap()}</div>` : `${result ? `<p class="result" role="status">${tr('1〜3F のズレ', 'Error on frets 1–3:')} ${cent(result.was)} → <b>${cent(result.now)}</b> ${tr('セント', 'cents')} <span class="sub">${tr('すき間を測り直して入力してください', 'Measure the gap again and enter it')}</span></p>` : ''}
        <p>${tr('2F と 3F の間を押さえて弦を 2F に触れさせ、1F の頂点と弦のすき間を測ります。', 'Press between frets 2 and 3 so the string touches fret 2, and measure the gap between the top of fret 1 and the string.')}</p>
        <p class="sub">${tr('先にネックの反りを決めてください。すき間ゲージがなければ、名刺1枚が約 0.2 mm です。1〜3F のズレは、サドルを合わせたあとにも残る見込みの値です。', 'Set the neck relief first. No feeler gauge? A business card is about 0.2 mm. The error on frets 1–3 is what’s expected to remain after the saddles are set.')}</p>
        <div class="scroll"><table class="list stack"><tr><th>${tr('弦', 'String')}</th><th>${tr('1F とのすき間', 'Gap at fret 1')}</th><th>${tr('1〜3F のズレ', 'Error on frets 1–3')}</th><th>${tr('開放のビビリ', 'Open buzz')}${beta()}</th><th>${tr('どうする', 'What to do')}</th><th></th></tr>${rows}</table></div>
        <div class="row bar"><label>${tr('すき間の目安', 'Target gap')} <input type="number" data-set="nutGoal" min="0" max="1" step="0.01" value="${S.nutGoal}"> mm</label></div>
        <p><b>${tr('溝は削りすぎると戻せません。', 'You can’t undo a slot that’s filed too deep.')}</b>${tr('専用のヤスリがなければ、専門店に任せるのが確実です。', ' Without proper nut files, a repair shop is the safe choice.')}${S.temper === 'bf' ? tr('Buzz Feiten の専用ナットは、取扱店に相談してください。', ' For a Buzz Feiten nut, ask an authorized shop.') : ''}</p>
        <div class="row bar"><button class="primary" data-step="4">${tr('オクターブ調整へ', 'Go to intonation')}</button><a href="#help-nut">${tr('測り方と目安の出典', 'How to measure, and sources')}</a></div>`}</section>`;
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
    title: ['弦高', 'Action'], reset, goal, scene,
    done: () => strings().every(s => advise(s) === 0),
    view() {
      const rows = strings().map(s => {
        const v = advise(s), b = need(s), sad = Math.abs(v) * C.SADDLE_PER_17F;
        const what = v == null ? `<span class="sub">${tr('ビビリなし。高さを測ると、下げられるか分かります', 'No buzz. Measure the height to see whether it can go lower')}</span>` : v === 0 ? `<span class="done">✓ ${tr('このまま', 'Leave it')}</span>`
          : `<b>${v > 0 ? tr('▲ 上げる', '▲ Raise') : tr('▼ 下げてもよい', '▼ Can go down')} ${Math.abs(v).toFixed(1)} mm</b> <span class="sub">${tr(`サドルで ${sad.toFixed(1)} mm（ネジ約 ${(sad / S.screw).toFixed(1)} 回転）`, `${sad.toFixed(1)} mm at the saddle (about ${(sad / S.screw).toFixed(1)} screw turns)`)}</span>`;
        return `<tr class="${s === act ? 'on' : ''}"><td><b>${sname(s)}</b></td><td><input type="number" data-height="${s}" min="0" max="10" step="0.1" value="${S.height[s] ?? ''}" aria-label="${tr(`${sname(s)} の弦高 mm`, `${sname(s)}: action in mm`)}"> mm</td><td data-l="${tr('目安', 'Target')}">${tall(s).toFixed(1)} mm</td><td data-l="${tr('ビビリ', 'Buzz')}">${b ? `<b class="badtext">${tr(`${b} か所`, many(b, 'note'))}</b>` : tr('なし', 'None')}</td><td class="wide">${what}</td><td><button data-lift="${s}" ${S.buzz[s].some(c => c?.length) ? '' : 'disabled'}>${tr('動かしたので確かめる', 'I changed it: check')}</button></td></tr>`;
      }).join('');
      const redo = strings().filter(s => S.recheck[s] && has(s));
      return `<section><h2>${tr('弦高', 'Action')}</h2>${probe ? `<div class="split"><div>${probing()}</div>${buzzMap()}</div>` : `${outcome()}
        <p class="sub">${tr('1F を押さえ（またはカポ）、17F の頂点と弦の隙間を測ります。少しずつ動かして、ビビリが消える所で止めます。', 'Hold down fret 1 (or use a capo) and measure the gap between the top of fret 17 and the string. Move it a little at a time and stop where the buzz goes away.')}</p>
        <div class="scroll"><table class="list stack"><tr><th>${tr('弦', 'String')}</th><th>${tr('今の高さ', 'Height now')}</th><th>${tr('目安', 'Target')}</th><th>${tr('ビビリ', 'Buzz')}${beta()}</th><th>${tr('どうする', 'What to do')}</th><th></th></tr>${rows}</table></div>
        <div class="row bar"><label>${tr('目安 1弦側', 'Target, string 1 side')} <input type="number" data-tall="0" min="0.3" max="6" step="0.1" value="${S.tall[0]}"> mm</label><label>${tr('低音側', 'Low-string side')} <input type="number" data-tall="1" min="0.3" max="6" step="0.1" value="${S.tall[1]}"> mm</label></div>
        ${M.why.high.length ? `<p class="sub">${tr(`${M.why.high.join('・')}F の手前のビビリは、フレットの高さが原因とみて数に入れていません。`, `Buzz just before a possible high fret (${comma(M.why.high)}) isn’t counted here.`)}</p>` : ''}
        ${M.why.nut.length ? `<p class="sub">${tr(`${comma(M.why.nut.map(sname))} の開放だけのビビリは、ナットの溝が原因とみて数に入れていません。`, `Open-only buzz that points to the nut slot isn’t counted here: ${comma(M.why.nut.map(sname))}.`)}</p>` : ''}
        ${redo.length ? `<p><b>${tr('弦高を変えた弦は、押さえたときの音程も少し変わります。', 'Changing the action also shifts the fretted pitch a little.')}</b>${tr(`オクターブをもう一度確かめてください（${comma(redo.map(s => `${s + 1}弦`))}）。`, ` Check the intonation again: string${redo.length > 1 ? 's' : ''} ${comma(redo.map(s => s + 1))}.`)}</p>` : ''}
        <div class="row bar">${redo.length ? `<button class="primary" data-step="4">${tr('オクターブを確かめ直す', 'Recheck intonation')}</button>` : ''}<button class="${redo.length ? '' : 'primary'}" data-step="6">${tr('仕上げのチューニングへ', 'Go to final tuning')}</button></div>`}</section>`;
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
