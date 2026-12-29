// HyperGuitarTech の共通部分: 楽器の登録と保存、画面の骨組み、マイク、聞き取り、3D ネック。
// 手順は STEPS[1..] に、measure.js（測定とマップ）/ setup.js（ネック・ナット・弦高）/ octave.js（オクターブ・仕上げ）が次の形で登録する:
//   title, view(), done()          見出し [日本語, 英語]・画面・済んだか
//   goal()?   いま聞き取るもの = { s, n, off（平均律からのセント）, want: { pitch, sus, buzz }, got(結果), limit?, show?, bar? }
//   scene()?  3D に出す内容、DO{}? ボタン、click(d)? / cell(p)? / change(d, v)? / input(d, v)? その画面の操作、reset(同じ画面で弦だけ替えたか)?
'use strict';
const C = Core, $ = id => document.getElementById(id), KEY = 'hyper-guitar-tech';
const STEPS = [{ title: ['設定', 'Settings'] }];
const okCents = () => S.temper === 'bf' ? 0.5 : 1; // 合ったとみなす誤差。Buzz Feiten は目標が ±1 セントなので細かく見る
const DEAD = 0.6, WEAK = 0.75;   // サステインの、まわりの傾向に対する比。これ以下をデッドポイント・弱めとみなす

// ---- 言語 ---- 画面で選んだもの、無ければブラウザの設定。文言は tr(日本語, 英語) でその場に並べて書く
let lang = C.pickLang([(() => { try { return localStorage[KEY + '-lang']; } catch {} })(), ...(navigator.languages ?? [navigator.language])]);
const tr = (ja, en) => lang === 'ja' ? ja : en;
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`; // 英語の単数・複数

// ---- 状態（登録した楽器ごとに、設定と測定結果を自動保存） ----
let DB, S; // DB = { i: 選択中, list: [楽器, …] }、S = 選択中の楽器
let step = 0, cur, act, manualOpen = false, flash = null;
let M;     // 測定からの推定 = { sus: サステイン（parts は倍音ごと）, buzz: ビビリ, why: ビビリの原因 }
const T = () => STEPS[step];
const midi = () => C.INSTRUMENTS[S.inst].midi;
const strings = () => midi().map((_, s) => s);
const title = r => r.name || 'default';
function save() {
  try { localStorage[KEY] = JSON.stringify(DB); } catch { $('note').textContent = tr('⚠ このブラウザに保存できませんでした。上の「保存」でファイルに残してください。', '⚠ This browser couldn’t save your data. Use “Save” at the top to keep it in a file.'); }
}
function load() {
  let d; try { d = JSON.parse(localStorage[KEY] ?? localStorage.oct); } catch {} // oct は改名前の保存先
  DB = { i: 0, list: C.restoreAll(d) };
  use(d?.I ? DB.list.findIndex(r => r.inst === d.inst) : d?.i);
}
function use(i) {
  if (!DB.list.length) DB.list.push(C.instrument('guitar'));
  DB.i = DB.list[i] ? i : 0; S = DB.list[DB.i];
  rewind();
  if (step > 1 && !ready()) step = 0;
}
const rewind = () => { act = 0; flash = null; for (const t of STEPS) t.reset?.(); advance(); };
function think() { const buzz = C.buzzModel(S.buzz, S.ear, midi()); M = { sus: { ...C.sustainModel(S.sus), parts: C.partialModels(S.sus) }, buzz, why: C.diagnose(buzz.cells) }; }

// ---- 測る場所 ----
const spec = s => S.temper === 'bf' ? S.bf[s] : [0, 0, 12]; // [開放, 押弦, 規定のフレット]
const has = s => S.open[s] != null && S.rel[s].some((v, n) => n > 0 && n <= S.frets && v != null);
const ready = () => strings().some(has);
const fretList = (s, range = S.range) => Array.from({ length: S.frets + 1 }, (_, n) => n)
  .filter(n => range === 'all' || range === 'std' && n <= 12 || [0, 1, 3, 5, 7, 9, 12, 15, 17, 19, S.frets, spec(s)[2]].includes(n));
const cells = () => strings().flatMap(s => fretList(s).map(n => ({ s, n })));
const buzzing = c => c?.v >= C.BUZZ, short = c => c?.ratio != null && c.ratio <= WEAK;
// 怪しい所と、いつもよりずっと弱く弾いた所は、もう1回測って確かめる（楽器全体がビビるときは、きりがないので省く）
const doubt = ({ s, n }) => {
  const b = M.buzz.cells[s][n], all = M.buzz.cells.flat().filter(Boolean);
  return Math.max(S.sus[s][n]?.length ?? 0, S.buzz[s][n]?.length ?? 0) < 2 && (short(M.sus.cells[s][n]) || b?.soft || buzzing(b) && all.filter(buzzing).length < 0.3 * all.length);
};
const known = p => (p.n ? S.rel[p.s][p.n] != null && !!S.sus[p.s][p.n] : S.open[p.s] != null) && !!S.buzz[p.s][p.n] && !doubt(p);
// i 番目から先で、まだ測っていない所へ。無ければ頭から探し、全部済んだら cur = null
function advance(i = 0) { think(); const L = cells(); go([...L.slice(i), ...L.slice(0, i)].find(p => !known(p))); }
const go = p => { cur = p ? S.open[p.s] == null ? { s: p.s, n: 0 } : p : null; }; // 開放弦が基準なので、フレットより先に測る
const after = ({ s, n }) => cells().findIndex(p => p.s === s && p.n >= n) + 1;
function shift(dir) {
  const L = cells(), i = cur ? L.findIndex(p => p.s === cur.s && p.n >= cur.n) : L.length, was = cur;
  go(L[Math.max(0, Math.min(L.length - 1, i + dir))]);
  if (dir > 0 && cur.s === was.s && cur.n === was.n) DO.skipstr(); // 先に測るべき場所へ戻されたら、その弦ごととばす
}

// ---- 表示の部品 ----
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sg = (v, k = 1) => { const t = v.toFixed(k); return +t === 0 ? (0).toFixed(k) : (v > 0 ? '+' : '−') + t.replace('-', ''); };
const esc = t => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt()};`);
const sname = s => tr(`${s + 1}弦 ${C.noteName(midi()[s])}`, `String ${s + 1} (${C.noteName(midi()[s])})`);
const place = (s, n) => tr(`${s + 1}弦 ${n ? n + 'フレット' : '開放'}`, `String ${s + 1}, ${n ? 'fret ' + n : 'open'}`);
const brief = (s, n) => tr(`${s + 1}弦 ${n}F`, `string ${s + 1} fret ${n}`);
const comma = v => v.join(tr('、', ', '));
const cents = (v, k) => `${sg(v, k)} ${tr('セント', 'cents')}`;
const pct = v => Math.round(v * 100);
const beta = () => `<span class="beta">${tr('ベータ', 'Beta')}</span>`; // ビビリの判定に付ける。実際の楽器ではまだ十分に確かめていない
const tabs = done => `<div class="row tabs">${strings().map(s => `<button data-str="${s}" aria-pressed="${s === act}">${done(s) ? '✓ ' : ''}${sname(s)}</button>`).join('')}</div>`;

// 弦 × フレットの表。look(s,n) = { v, pole, amt（0–1）, text, tip, cls } | null
function heat(look, { sel, click, label, live }) {
  const dots = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24], cols = Array.from({ length: S.frets + 1 }, (_, n) => n);
  const cell = (s, n) => {
    const v = look(s, n);
    const cls = ['cell', !v && 'none', v?.amt > .75 && 'strong', v?.cls, sel?.(s, n) && 'sel'].filter(Boolean).join(' ');
    const tip = `${place(s, n)} ${C.noteName(midi()[s] + n)}: ${v ? v.tip : tr('未測定', 'not measured')}`;
    const attr = `class="${cls}" title="${tip}" style="--pole:var(--${v?.pole ?? 'mid'});--amt:${Math.round(clamp(v?.amt ?? 0, 0, 1) * 100)}%"`;
    return click ? `<button data-cell="${s},${n}" ${attr} aria-label="${tip}">${v?.text ?? ''}</button>` : `<div ${attr}>${v?.text ?? ''}</div>`;
  };
  return `<div class="scroll" ${live ? 'data-live' : ''}><table class="heat" aria-label="${label}"><tr><th></th>${cols.map(n => `<th scope="col" class="${dots.includes(n) ? 'dot' : ''}">${n || tr('開放', 'Open')}</th>`).join('')}</tr>
    ${strings().map(s => `<tr><th scope="row">${sname(s)}</th>${cols.map(n => `<td>${cell(s, n)}</td>`).join('')}</tr>`).join('')}</table></div>`;
}

// 針の位置（%）。中央ほど目盛りを広く取り、±50 セントまで入れる
const gx = c => 50 + Math.sign(c) * Math.sqrt(Math.min(1, Math.abs(c) / 50)) * 47;
const gauge = zone => `<div class="gauge" aria-hidden="true">${zone ? `<em style="left:${gx(-zone)}%;right:${100 - gx(zone)}%"></em>` : ''}${[-50, -20, -10, -5, 0, 5, 10, 20, 50].map(c => `<span style="left:${gx(c)}%">${sg(c, 0)}</span>`).join('')}<i id="needle"></i></div>
    <div class="strobe" id="strobe" aria-hidden="true"><i></i><i></i><i></i></div>
    <p class="axis" aria-hidden="true"><span>◀ ${tr('低い', 'Flat')}</span><span>${zone ? tr('縞が止まればぴったり', 'Stripes stop = in tune') : tr('縞が止まれば 0', 'Stripes stop = 0')}</span><span>${tr('高い', 'Sharp')} ▶</span></p>`;
const buzzbar = () => `<div class="buzzbar" aria-hidden="true"><i id="buzzbar"></i></div><p class="axis" aria-hidden="true"><span>${tr('きれい', 'Clean')}</span><span>${tr('ビビリ', 'Buzz')}</span></p>`;
const status = () => `<div class="status"><div class="ring" aria-hidden="true"><b id="icon">♪</b></div><p id="hint" role="status"></p><button class="primary" id="go" data-do="mic">${tr('マイクを開始', 'Start microphone')}</button></div>`;
const heading = ({ s, n }) => `<p class="big">${place(s, n)} <span>${C.noteName(midi()[s] + n)}</span></p>`;
// 1つだけ聞き取る画面。zone = 合格とする ± セント。buzz ならビビリだけを見る（pitch も渡せば両方）
const stage = ({ s, n, help, zone = 0, buzz, pitch = !buzz }) => `<div class="stage" id="stage" data-state="wait" data-zone="${zone}">
  <div class="top">${heading({ s, n })}<p class="read" id="${pitch ? 'read' : 'readB'}">–</p></div>${status()}${pitch ? gauge(zone) : ''}${pitch && buzz ? '<p class="read" id="readB" style="font-size:1.2rem">–</p>' : ''}${buzz ? buzzbar() : ''}<p class="sub">${help}</p></div>`;
const manual = goal => `<details ${manualOpen ? 'open' : ''}><summary class="sub">${tr('マイクを使わずに入力する', 'Enter without the microphone')}</summary><form class="row"><label>${tr('チューナーの表示', 'Tuner reading')} <input type="number" step="0.1" min="-50" max="50" required name="v" data-man="1"> ${tr('セント', 'cents')}</label><button>${tr('記録', 'Record')}</button>${goal == null ? '' : `<span class="sub">${tr('目標は ', 'Target: ')}${cents(goal)}</span>`}</form></details>`;
const moveButtons = () => `<button data-do="back">${tr('戻る', 'Back')}</button>${cur ? `<button data-do="skip">${tr('とばす', 'Skip')}</button><button data-do="skipstr">${tr('次の弦へ', 'Next string')}</button>` : ''}`;

// ---- 設定 ----
const measuredAny = () => S.open.some(v => v != null) || [...S.sus, ...S.buzz].some(r => r.some(c => c?.length));
const RANGE = { quick: ['主なフレットだけ', 'Main frets only'], std: ['標準（0〜12F と、ハイの主なフレット）', 'Standard (frets 0–12 plus the main high frets)'], all: ['全フレット', 'Every fret'] };
const settings = () => `<section><h2>${tr('楽器', 'Instrument')}</h2>
    <p class="sub">${tr('設定と測定結果は、楽器ごとにこのブラウザへ自動で保存されます。閲覧データを消すと一緒に消え、Safari は、しばらく開かないだけで消すこともあります。残しておきたいときや、別の端末へ移すときは、画面上部の「保存」でファイルに書き出し、「読み込み」で戻してください。', 'Settings and measurements are saved in this browser automatically, for each instrument. Clearing your browsing data erases them, and Safari may drop them if you don’t visit for a while. To keep them, or to move to another device, use “Save” at the top to write a file and “Load” to bring it back.')}</p>
    <div class="row">
      <label>${tr('名前', 'Name')} <input type="text" data-set="name" maxlength="40" value="${esc(S.name)}" placeholder="default"></label>
      <label>${tr('種類', 'Type')} <select data-set="inst" ${measuredAny() ? `disabled title="${tr('測定した楽器の種類は変えられません', 'The type can’t be changed after measuring')}"` : ''}>${Object.entries(C.INSTRUMENTS).map(([k, v]) => `<option value="${k}" ${k === S.inst ? 'selected' : ''}>${tr(...v.label)}</option>`).join('')}</select></label>
      <button data-do="add">${tr('別の楽器を追加', 'Add another instrument')}</button><button data-do="remove">${tr('この楽器を削除', 'Delete this instrument')}</button>
    </div>
    <div class="row">
      <label>${tr('基準音 A4', 'Reference pitch A4')} <input type="number" data-set="a4" min="400" max="480" step="0.1" value="${S.a4}" list="a4s"> Hz</label>
      <datalist id="a4s"><option>432<option>435<option>440<option>441<option>442<option>443<option>444</datalist>
      <label>${tr('スケール長', 'Scale length')} <input type="number" data-set="scale" min="400" max="1000" step="0.5" value="${S.scale}"> mm</label>
      <label>${tr('フレット数', 'Frets')} <input type="number" data-set="frets" min="12" max="27" step="1" value="${S.frets}"></label>
      <label>${tr('調律', 'Temperament')} <select data-set="temper"><option value="et">${tr('平均律', 'Equal temperament')}</option><option value="bf" ${S.temper === 'bf' ? 'selected' : ''}>Buzz Feiten</option></select></label>
      <label>${tr('サドルのネジ 1回転', 'Saddle screw, one turn')} <input type="number" data-set="screw" min="0.1" max="2" step="0.005" value="${S.screw}"> mm</label>
    </div>
    <p class="sub">${tr('ネジの値は M3 で 0.5、インチネジ（#4-40）で 0.635 です。', 'Use 0.5 for M3 screws and 0.635 for inch screws (#4-40).')}</p>
    ${S.temper === 'bf' ? `<h3>${tr('Buzz Feiten の目標（セント）', 'Buzz Feiten targets (cents)')}</h3>
    <p class="sub">${tr('専用ナット（シェルフナット）に加工済みの楽器が前提です。', 'This assumes the instrument already has the dedicated (shelf) nut. ')}${S.inst === 'guitar' ? '' : tr('開放弦はオフセットなしで合わせ、押さえた音が表の値になるようサドルを動かします。', 'Tune the open strings with no offset, then move the saddles until the fretted notes match the table. ')}<a href="#help-bf">${tr('手順と出典を見る', 'Procedure and sources')}</a></p>
    <div class="scroll"><table class="list"><tr><th>${tr('弦', 'String')}</th><th>${tr('開放', 'Open')}</th><th>${tr('押弦', 'Fretted')}</th><th>${tr('規定のフレット', 'Reference fret')}</th><th>${tr('チューナーに登録する音', 'Note to store in your tuner')}</th></tr>
    ${strings().map(s => `<tr><td>${sname(s)}</td>${S.bf[s].map((v, k) => `<td><input type="number" data-bf="${s},${k}" step="${k === 2 ? 1 : 0.1}" min="${k === 2 ? 1 : -20}" max="${k === 2 ? S.frets : 20}" value="${v}" aria-label="${sname(s)} ${tr(['開放', '押弦', '規定のフレット'], ['open', 'fretted', 'reference fret'])[k]}"></td>`).join('')}<td><b>${C.noteName(midi()[s] + S.bf[s][2])}: ${sg(S.bf[s][1])}</b></td></tr>`).join('')}</table></div>
    <p><button data-do="bfreset">${tr('初期値に戻す', 'Reset to defaults')}</button></p>` : ''}
    </section>
    <section><h2>${tr('測定', 'Measurement')}</h2>
    <p>${tr(`1音弾くごとに、オクターブのズレ・サステイン・ビビリ${beta()}を同時に測ります。そのあとネック、ナット、オクターブ、弦高の順に調整します。`, `Every note you play measures intonation, sustain and buzz${beta()} at once. After that, you adjust the neck, nut, intonation and action, in that order.`)}</p>
    <div class="row">${Object.entries(RANGE).map(([k, t]) => `<button data-range="${k}" aria-pressed="${S.range === k}">${tr(...t)}${tr('・', ' · ')}${strings().flatMap(s => fretList(s, k)).length} ${tr('音', 'notes')}</button>`).join('')}</div>
    <ul class="sub"><li>${tr('弦を張り替えたら、30分ほど弾くか一晩置いてから始めてください。', 'After changing strings, play for about 30 minutes or leave them overnight before you start.')}</li>
      <li>${tr('弾く力はそろえなくて大丈夫です。影響は計算で取り除きます。いつもの強さで弾いて、2秒ほど鳴らしたままにします。', 'You don’t have to pick evenly; the calculation removes the effect. Play at your usual strength and let each note ring for about 2 seconds.')}</li>
      <li>${tr('トーンは全開、エフェクトは切ってください。高い音が入らないとビビリを判定できません。', 'Turn the tone knob all the way up and switch effects off. Buzz can’t be judged without the high frequencies.')}</li></ul>
    <p><button class="primary" data-step="1">${tr('測定へ進む', 'Start measuring')}</button></p></section>`;

// ---- 描画 ----
const helping = () => location.hash.startsWith('#help'); // ヘルプは index.html に直接書いてある
const view = () => helping() ? '' : T().view();
STEPS[0].view = settings;
function render() { $('note').textContent = ''; save(); draw(); }
// index.html に直接書いてある所を、今の言語にそろえる
function translate() {
  document.documentElement.lang = lang;
  const put = (id, text, attrs = {}) => { if (text) $(id).textContent = text; for (const k in attrs) $(id).setAttribute(k, attrs[k]); };
  put('lang', tr('English', '日本語'), { lang: tr('en', 'ja') }); // 切り替え先の言語名
  put('save', tr('保存', 'Save'), { title: tr('登録した全部の楽器を、1つのファイルに書き出します', 'Write all your instruments to one file') });
  put('load', tr('読み込み', 'Load'), { title: tr('保存したファイルの楽器を追加します。今ある楽器は消えません', 'Add the instruments in a saved file. Your current instruments stay') });
  put('mic', tr('マイクを開始', 'Start microphone'));
  put('inst', '', { 'aria-label': tr('楽器を切り替える', 'Switch instrument') });
  put('dev', '', { 'aria-label': tr('入力デバイス', 'Input device') });
  put('level', '', { title: tr('入力の大きさ', 'Input level') });
  put('nav', '', { 'aria-label': tr('手順', 'Steps') });
  put('neck', '', { 'aria-label': tr('ネックの3D表示。下の表と同じ内容です', '3D view of the neck. It shows the same content as the tables below'), title: tr('ドラッグで回転、ダブルクリックで元の向き', 'Drag to rotate, double-click to reset') });
  for (const e of $('help').children) { // 使い方は言語ごとに書いてある。#help-… の飛び先は、出している方だけに付ける
    e.hidden = e.lang !== lang;
    e.querySelectorAll('[data-at]').forEach(a => { if (e.hidden) a.removeAttribute('id'); else a.id = a.dataset.at; });
  }
}
function draw() {
  think();
  document.title = `${helping() ? tr('使い方', 'How to use') : tr(...T().title)} – HyperGuitarTech`;
  $('nav').hidden = $('main').hidden = helping(); $('help').hidden = !helping();
  $('tohelp').textContent = helping() ? tr('← 調整に戻る', '← Back') : tr('使い方', 'How to use'); $('tohelp').href = helping() ? '#' : '#help';
  $('inst').hidden = DB.list.length === 1 && JSON.stringify(S) === JSON.stringify(C.instrument(S.inst)); // まだ何も登録していないうちは、切り替える相手がない
  $('inst').replaceChildren(...DB.list.map((r, i) => new Option(`${i + 1}. ${title(r)}`, i, false, i === DB.i)));
  const f = document.activeElement, key = Object.entries(f?.dataset ?? {}).map(([k, v]) => `[data-${k}="${v}"]`).join('');
  manualOpen = document.querySelector('details')?.open ?? manualOpen;
  const where = step, left = draw.where === where ? [...document.querySelectorAll('.scroll')].map(e => e.scrollLeft) : [];
  draw.where = where;
  $('nav').innerHTML = STEPS.map((t, i) => `<button data-step="${i}" ${i === step ? 'aria-current="step"' : ''} ${i > 1 && !ready() ? 'disabled' : ''}>${i && (i === 1 || ready()) && t.done() ? '✓ ' : i ? i + ' ' : ''}${tr(...t.title)}</button>`).join('');
  $('main').innerHTML = view();
  document.querySelectorAll('.scroll').forEach((e, i) => { e.scrollLeft = left[i] ?? 0; });
  if (key) document.querySelector(f.tagName + key)?.focus({ preventScroll: true });
  aim();
  $('mic').hidden = !!stream || !!$('stage'); if ($('go')) $('go').hidden = !!stream;
  neck.theme(); setScene();
}
// data-live の付いた所だけ描き直す（スライダーを動かしている最中に、つまみを作り直さないため）
function patch() {
  const t = document.createElement('div'); t.innerHTML = view();
  const next = t.querySelectorAll('[data-live]');
  document.querySelectorAll('[data-live]').forEach((e, i) => e.replaceChildren(...next[i].childNodes));
  setScene();
}

// ---- 3D ネックとストロボ（画面の書き換えごとに動かす） ----
let scene, raf = 0, heard = null, lv = 0, last = 0;
const neck = createNeck($('neck'), () => kick()), phase3 = [0, 0, 0];
function setScene() {
  const m = (T().scene ?? STEPS[1].scene)();
  scene = { names: midi().map(C.noteName), frets: S.frets, known: () => true, sel: () => false, ...m };
  $('cap').textContent = m.caption;
  kick();
}
const kick = () => { raf ||= requestAnimationFrame(frame); };
function frame(t) {
  raf = 0;
  const state = $('stage')?.dataset.state, dt = Math.min(0.05, (t - last) / 1000); last = t;
  const live = goal && { s: goal.s, n: goal.n, v: heard == null ? null : (goal.bar ?? (v => v))(heard, part), level: heard == null ? 0 : lv,
    color: { ok: 'good', warn: 'warn' }[state] ?? 'accent', text: heard == null || !goal.want.pitch ? (goal.n ? tr(`${goal.n}F`, `Fret ${goal.n}`) : tr('開放', 'Open')) : sg(heard) };
  const strobe = $('strobe');
  // 縞の流れる速さ = ズレ（セント）。下の段ほど 2 倍・4 倍と敏感。速すぎる縞は薄くして、ちらつきを抑える
  if (strobe && heard != null) [...strobe.children].forEach((e, i) => {
    const v = clamp(heard * 0.15 * 2 ** i, -18, 18);
    phase3[i] = (phase3[i] + v * dt) % 1;
    e.style.backgroundPositionX = phase3[i] * 56 + 'px'; e.style.opacity = 1 - Math.abs(v) / 18 * 0.8;
  });
  const moving = neck.frame(scene, live, t);
  if (moving || goal) kick();
}

// ---- 聞き取り ----
let ctx, an, lp, full, stream, buf, wave, goal = null, loudest, badAt, was, retry, tone;
let part = {}, onset = null, fails = 0; // part = いま鳴っている音から分かったこと { cents, sus, buzz, drop }
const capture = C.createCapture(), decay = C.createDecay();
const ICON = { nomic: '♪', wait: '♪', listen: '♪', ok: '✓', warn: '!' };
function say(state, text, p = 0, icon = ICON[state]) {
  const e = $('stage');
  e.dataset.state = state; e.style.setProperty('--p', state === 'ok' ? 1 : p);
  if ($('hint').textContent !== text) $('hint').textContent = text;
  $('icon').textContent = icon;
}
// 結果を知らせる。次の音を弾くか、少したつと消える
const ok = (text, at) => { flash = { text, until: performance.now() + 1800, ...at }; };
const idle = () => flash && (!stream || performance.now() < flash.until) ? say('ok', flash.text) : !stream ? say('nomic', tr('マイクを開始してください', 'Start the microphone')) : retry ? say('warn', retry) : say('wait', tr('弾いてください', 'Play the note'));
function aim() {
  goal = helping() ? null : T().goal?.() ?? null;
  capture.reset(); decay.reset();
  heard = null; loudest = 0; badAt = 0; was = false; retry = null; tone = 0; part = {}; onset = null; fails = 0;
  if (!goal) return;
  goal.want ??= { pitch: true };
  goal.m = midi()[goal.s] + goal.n;
  if (lp) lp.frequency.value = Math.min(ctx.sampleRate / 2.1, 4 * C.midiFreq(goal.m, S.a4));
  idle();
}
// どう違う音なのかを言葉にする
function why(status, r) {
  if (status !== 'off') return tr('音がはっきりしません。1本だけ鳴らしてください', 'The sound isn’t clear. Let only one string ring');
  if (!goal.n) { const v = Math.abs(r.cents).toFixed(0); return r.cents > 0 ? tr(`開放弦が ${v} セント高い → 緩める`, `The open string is ${v} cents sharp → loosen`) : tr(`開放弦が ${v} セント低い → 締める`, `The open string is ${v} cents flat → tighten`); }
  const k = Math.round(r.cents / 100) || Math.sign(r.cents);
  return tr(`${C.noteName(goal.m + k)} に聞こえます（${Math.abs(k)}フレット${k > 0 ? '上' : '下'}の音）`, `Sounds like ${C.noteName(goal.m + k)} (${many(Math.abs(k), 'fret')} ${k > 0 ? 'higher' : 'lower'})`);
}
function tick() {
  setTimeout(tick, 80);
  if (!stream || ctx.state !== 'running') return;
  an.getFloatTimeDomainData(buf);
  const now = performance.now(), f = C.midiFreq(goal?.m ?? 57, S.a4) * 2 ** ((goal?.off ?? 0) / 1200), r = C.detect(buf, ctx.sampleRate, f);
  lv = clamp(1 + 0.32 * Math.log10(r.rms * 3 + 1e-6), 0, 1);
  document.documentElement.style.setProperty('--lv', lv);
  if (!goal) return;
  loudest = Math.max(loudest, r.rms);
  const res = listen(now, r, f);
  if (res.status === 'got') return;
  $('stage').classList.toggle('live', heard != null);
  if (res.status === 'wait') {
    badAt = 0;
    if (was) { was = false; retry = tr('短すぎました。もう1回、長めに伸ばしてください', 'Too short. Play it again and let it ring longer'); }
    return r.clarity >= .9 && loudest < .001 ? say('warn', tr('音が小さいです。入力の音量を上げてください', 'Too quiet. Turn up the input level')) : idle();
  }
  flash = retry = null;
  if (res.status === 'unclear' || res.status === 'off') { // 弾いた瞬間は乱れるので、続いたときだけ知らせる
    badAt ||= now;
    return now - badAt > 450 ? say('warn', why(res.status, r)) : say('listen', tr('聞いています…', 'Listening…'));
  }
  badAt = 0; was = true;
  if (goal.limit && Math.abs(r.cents) > goal.limit) return r.cents > 0 ? say('listen', tr('高い → 緩める', 'Sharp → loosen'), 0, '▼') : say('listen', tr('低い → 締める', 'Flat → tighten'), 0, '▲');
  say('listen', goal.want.sus && part.cents != null ? tr('止めずに、鳴らしたままにしてください', 'Keep it ringing. Don’t mute it') : tr('そのまま伸ばして…', 'Hold the note…'), res.progress);
}
// 1回弾いた音から、ズレ・サステイン・ビビリを並行して測る。必要なものがそろったら goal.got
function listen(now, r, f) {
  const { want } = goal, p = capture.push(now, r), on = p.status !== 'wait' && r.cents != null && r.clarity >= .9, sr = ctx.sampleRate;
  if (capture.onset != null && capture.onset !== onset) { onset = capture.onset; part = {}; if ($('readB')) { $('readB').textContent = '…'; $('buzzbar').style.width = 0; } } // 弾き直したら最初から
  heard = on ? goal.show ? goal.show(r.cents) : r.cents : null;
  if (want.pitch && on) {
    const zone = +$('stage').dataset.zone, fit = zone && Math.abs(heard) <= zone;
    $('read').textContent = cents(heard);
    $('needle').style.left = gx(heard) + '%';
    $('stage').dataset.side = fit ? 'fit' : heard < 0 ? 'flat' : 'sharp';
  }
  if (p.status === 'done' && !(Math.abs(p.cents) > goal.limit)) part.cents ??= p.cents;
  if (want.buzz && part.buzz === undefined && onset != null && now - onset >= 240 && on && Math.abs(r.cents) <= 60) {
    full.getFloatTimeDomainData(wave);
    part.buzz = C.strikeTone(wave, sr, f);
    const v = goal.judge(part.buzz);
    $('readB').textContent = v == null ? tr('測定中', 'Measuring') : v >= C.BUZZ ? tr('ビビリ', 'Buzz') : tr('きれい', 'Clean'); $('readB').classList.toggle('bad', v >= C.BUZZ);
    $('buzzbar').style.width = clamp((v ?? 0) / 20 * 100, 2, 100) + '%';
  }
  let d = p;
  if (want.sus && !part.sus) {
    if (r.clarity >= .9 && Math.abs(r.cents) <= 60) tone = r.cents;
    d = decay.push(now, r, C.level(buf, sr, f * 2 ** (tone / 1200)));
    const [a] = d.pts;
    if (a) { part.drop = a.db - d.pts.at(-1).db; $('curve').setAttribute('points', d.pts.map(q => `${(q.t - a.t) / 10},${(a.db - q.db) / 30 * 100}`).join(' ')); }
    if (d.est) $('readS').textContent = tr(`約 ${d.est.t.toFixed(1)} 秒`, `~${d.est.t.toFixed(1)} s`);
    if (d.status === 'done') part.sus = d.est;
    if (d.status === 'cut' || d.status === 'weak') {
      if (++fails < 2 || part.cents == null) {
        was = false; heard = null; capture.reset();
        retry = d.status === 'cut' ? tr('途中で音が止まりました。もう1回、最後まで鳴らしてください', 'The note stopped partway. Play it again and let it ring out') : tr('音がすぐ雑音に埋もれました。入力の音量を上げるか、少し強めに弾いてください', 'The note sank into the noise right away. Turn up the input level or play a little harder');
        return { status: 'wait' };
      }
      part.sus = null; // 2回続けて読めなければ、サステインなしで先へ進む
    }
  }
  if ((!want.pitch || part.cents != null) && (!want.buzz || part.buzz !== undefined) && (!want.sus || part.sus !== undefined)) { goal.got(part); return { status: 'got' }; }
  if (!want.sus || part.cents == null) return { ...p, progress: want.sus ? .35 * p.progress : p.progress };
  return { ...d, progress: .35 + .65 * d.progress };
}

async function startMic(id) {
  $('micmsg').textContent = '';
  if (!navigator.mediaDevices?.getUserMedia) return void ($('micmsg').textContent = tr('このページではマイクを使えません。https か localhost で開いてください。', 'The microphone isn’t available on this page. Open it over https or on localhost.'));
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    stream?.getTracks().forEach(t => t.stop());
    stream = s;
    const first = !ctx, track = s.getAudioTracks()[0];
    let src; // 96kHz などの機器でも同じ長さを見られるように 48kHz にそろえる。Firefox は変換できないので機器に合わせる
    if (first) for (const o of [{ sampleRate: 48000 }, {}]) try { ctx = new AudioContext(o); src = ctx.createMediaStreamSource(s); break; } catch (e) { if (!o.sampleRate) { ctx = null; throw e; } ctx.close(); }
    src ??= ctx.createMediaStreamSource(s);
    await ctx.resume();
    if (first) {
      an = new AnalyserNode(ctx, { fftSize: 16384 }); lp = new BiquadFilterNode(ctx, { type: 'lowpass', Q: 0.7 }); lp.connect(an); buf = new Float32Array(an.fftSize);
      full = new AnalyserNode(ctx, { fftSize: 32768 }); wave = new Float32Array(full.fftSize); // ビビリ用に、高い音を落とさない波形
    }
    startMic.src?.disconnect();
    (startMic.src = src).connect(lp); src.connect(full);
    track.onended = () => { stream = null; $('micmsg').textContent = tr('入力が切れました。接続を確認して、もう一度マイクを開始してください。', 'The input was lost. Check the connection and start the microphone again.'); draw(); };
    const now = track.getSettings().deviceId;
    $('dev').replaceChildren(...(await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput').map(d => new Option(d.label || tr('入力', 'Input'), d.deviceId, false, d.deviceId === now)));
    $('dev').hidden = $('level').hidden = false;
    draw();
    navigator.wakeLock?.request('screen').catch(() => {}); // 作業中に画面を消さない
    if (first) tick();
  } catch (e) { $('micmsg').textContent = tr(`マイクを開始できませんでした（${e.name}）。ブラウザのマイク許可と入力デバイスを確認してください。`, `Couldn’t start the microphone (${e.name}). Check the browser’s microphone permission and your input device.`); }
}

// ---- 操作 ----
const DO = {
  mic: () => { startMic(); return true; },
  lang: () => { lang = tr('en', 'ja'); flash = retry = null; $('note').textContent = $('micmsg').textContent = ''; try { localStorage[KEY + '-lang'] = lang; } catch {} translate(); if (helping()) route(); else draw(); return true; },
  back: () => shift(-1), skip: () => shift(1),
  skipstr: () => { const p = cells().find(p => p.s === cur.s + 1); if (p) go(p); },
  bfreset: () => { S.bf = C.buzzFeiten(S.inst); },
  add: () => { DB.list.push(C.instrument(S.inst)); use(DB.list.length - 1); },
  remove: () => { if (confirm(tr(`「${title(S)}」の設定と測定結果を削除します。元に戻せません。`, `Delete the settings and measurements of “${title(S)}”? This can’t be undone.`))) { DB.list.splice(DB.i, 1); use(0); } },
  import: () => { $('file').click(); return true; },
  export: () => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(DB)], { type: 'application/json' }));
    a.href = url; a.download = `${KEY}-${new Date().toLocaleDateString('sv')}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e4);
    $('note').textContent = tr(`${DB.list.length} 本の楽器をファイルに保存しました（${a.download}）。`, `Saved ${many(DB.list.length, 'instrument')} to a file (${a.download}).`);
    return true;
  },
};
// 今ある楽器は上書きせず、追加だけする（まったく同じものは飛ばす）
async function importFile(file) {
  let got = []; try { got = C.restoreAll(JSON.parse(await file.text())); } catch {}
  const have = new Set(DB.list.map(r => JSON.stringify(r))), add = got.filter(r => !have.has(JSON.stringify(r)));
  if (add.length) use(DB.list.push(...add) - add.length);
  render();
  $('note').textContent = add.length ? tr(`${add.length} 本の楽器を読み込みました。`, `Loaded ${many(add.length, 'instrument')}.`) : got.length ? tr('同じ内容がすでに登録されています。', 'You already have the same data.') : tr('このファイルからは楽器を読み込めませんでした。', 'No instruments could be read from this file.');
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.step) { step = +d.step; act = 0; flash = null; T().reset?.(); }
  else if (d.str) { act = +d.str; flash = null; T().reset?.(true); }
  else if (d.cell) { const [s, n] = d.cell.split(',').map(Number); flash = null; if (step === 1) go({ s, n }); else T().cell?.({ s, n }); }
  else if (d.range) { S.range = d.range; advance(); }
  else if (d.do) { if ((T().DO?.[d.do] ?? DO[d.do])()) return; }
  else if (!T().click?.(d)) return;
  render();
});
document.addEventListener('input', e => { if (T().input?.(e.target.dataset, +e.target.value)) patch(); });
document.addEventListener('change', e => {
  const el = e.target, d = el.dataset;
  if (el.id === 'inst') { use(+el.value); return render(); }
  if (el.id === 'dev') return void startMic(el.value);
  if (el.id === 'file') { if (el.files[0]) importFile(el.files[0]); el.value = ''; return; } // 同じファイルをもう一度選んでも反応するように空へ戻す
  if (!Object.keys(d).length || d.man) return;
  if (!el.checkValidity() || (el.value === '' && el.type !== 'text')) { el.reportValidity(); return; }
  const v = ['number', 'range'].includes(el.type) ? +el.value : el.value;
  if (d.set === 'inst') { DB.list[DB.i] = C.restore({ ...C.instrument(v), name: S.name, a4: S.a4, temper: S.temper, cap: S.cap, screw: S.screw, range: S.range, preset: S.preset }); use(DB.i); } // 種類で決まる値だけ初期値に戻す
  else if (d.set) S[d.set] = v;
  if (d.set === 'temper') { S.cap = v === 'bf' ? 0 : 2; S.preset = v === 'bf' ? 'ref' : 'all'; S.area = null; advance(); } // Buzz Feiten の標準手順は、規定のフレットだけを合わせる
  if (d.bf) { const [s, k] = d.bf.split(','); S.bf[s][k] = v; }
  T().change?.(d, v);
  if (d.bf || d.over || ['a4', 'scale', 'temper', 'cap'].includes(d.set)) S.tuned.fill(false); // 目標が変わったら最終チューニングはやり直し
  if (d.set === 'frets') advance();
  render();
});
document.addEventListener('submit', e => { e.preventDefault(); goal?.got({ cents: +e.target.v.value - goal.off }); });

function route() {
  draw();
  const at = helping() && $(location.hash.slice(1)); if (at) at.scrollIntoView(); else scrollTo(0, 0);
}
function boot() {
  $('mic').onclick = () => startMic();
  addEventListener('hashchange', route);
  addEventListener('resize', kick);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { neck.theme(); kick(); });
  // 別のタブで変えた分を取り込む（古い内容で上書きしないため）
  addEventListener('storage', e => { if (e.key === KEY) { load(); draw(); } });
  translate(); load(); route();
}
