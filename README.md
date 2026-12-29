# HyperGuitarTech

**Open the app: https://takashyx.github.io/hyper-guitar-tech/**

[日本語](#日本語)

A web page that helps you set up a guitar or bass. Play one note at a time, and it measures intonation, sustain and buzz (beta) all at once. Then it walks you through the adjustments in order: neck → nut → intonation → action → final tuning.

## Features

- **Fretboard maps** of intonation, sustain and buzz, note by note, with a 3D view of the neck
- **Step-by-step setup**: targets for neck relief, nut slot height and action, and how far to move each saddle
- **Dead spots and resonance**: finds notes that die out early, estimates the resonant frequencies behind them, and shows which harmonic (fundamental, 2nd or 3rd) is hit
- **Final tuning** with a needle and a strobe
- **Equal temperament or Buzz Feiten** targets, with editable Buzz Feiten values
- **Several instruments**: settings and measurements are saved per instrument, and can be saved to a file and loaded back
- **English and Japanese**: follows your browser’s language, with a switch at the top

Supported instruments: 6-string guitar, and 4-, 5- (low B) and 6-string (high C / low B) bass.

## Getting started

1. Open the [app](https://takashyx.github.io/hyper-guitar-tech/) and allow the microphone. An audio interface gives the most reliable results.
2. Turn the tone knob all the way up, and switch off distortion, compression, reverb and other effects.
3. Choose your instrument, then play the notes it asks for.

The full guide, including how to measure and where the numbers come from, is in the app under “How to use”.

## Good to know

- Sound is analyzed in your browser and never uploaded. Measurements stay in that browser, so clearing its data deletes them. Use “Save” at the top to keep a copy in a file.
- Buzz detection is in beta. Before you turn the truss rod or file a nut slot, confirm with actual measurements and your ears.
- Resonant frequencies are estimates based on sound alone. They can’t tell whether the neck or the body is resonating.

## Development

Plain HTML and JavaScript, with no build step and no dependencies. Open `index.html` in Chrome, or serve the folder on localhost. Run the tests with Node.js:

```sh
node test.js
```

---

# 日本語

**アプリを開く: https://takashyx.github.io/hyper-guitar-tech/**

ギターとベースの調整を手伝う Web ページです。1音ずつ弾くと、オクターブのズレ・サステイン・ビビリ（ベータ）を同時に測ります。そのあと、ネック → ナット → オクターブ → 弦高 → 仕上げのチューニングの順に、調整のしかたを案内します。

## できること

- **指板のマップ**: オクターブ・サステイン・ビビリを1音ごとに表示。3D のネックでも見られます
- **手順に沿った調整**: ネックの反り・ナットの溝の高さ・弦高の目安と、サドルを動かす量を出します
- **デッドポイントと共振**: 早く消える音を見つけ、原因になっている固有周波数を推定し、どの倍音（基音・2倍音・3倍音）が当たっているかを示します
- **仕上げのチューニング**: 針とストロボで合わせます
- **平均律と Buzz Feiten**: どちらを目標にするか選べ、Buzz Feiten の値は変えられます
- **複数の楽器**: 設定と測定結果を楽器ごとに保存。ファイルへの保存と読み込みもできます
- **日本語と英語**: ブラウザの言語に合わせて表示し、画面上部で切り替えられます

対応する楽器は、6弦ギターと、4弦・5弦（Low B）・6弦（High C / Low B）のベースです。

## 使い始める

1. [アプリ](https://takashyx.github.io/hyper-guitar-tech/)を開き、マイクの使用を許可します。オーディオインターフェースにつなぐのがいちばん確実です。
2. トーンを全開にし、歪み・コンプ・空間系のエフェクトを切ります。
3. 楽器を選び、画面に出る音を順に弾きます。

測り方や数値の出典などの詳しい説明は、アプリの「使い方」にあります。

## 知っておいてほしいこと

- 音はブラウザの中だけで解析し、どこにも送りません。測定結果もそのブラウザに保存されるので、閲覧データを消すと一緒に消えます。残したいときは、画面上部の「保存」でファイルにしてください。
- ビビリの判定はベータ版です。ロッドを回す、溝を削るといった作業は、実測値と耳で確かめてから決めてください。
- 固有周波数は、音だけから求めた推定値です。共振しているのがネックかボディかまでは分かりません。

## 開発

素の HTML と JavaScript だけで、ビルドも依存ライブラリもありません。`index.html` を Chrome で開くか、localhost で配信すれば動きます。テストは Node.js で実行します。

```sh
node test.js
```
