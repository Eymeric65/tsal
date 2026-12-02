## はじめに

この記事は、私がFormula Studentのチーム（EPSA、エコール・セントラル・リヨン）にいたときに、TSALについて個人的に取り組んだことをすべてまとめたものです。このTSALはFSG 2023のルールに合わせたものです。この**TSALのモデルがルールに適合する**ことは保証できません。車検（scrutineering）に通るためには、チームの皆さんがすべてをしっかり理解しておく必要があります。
このガイドは主に、TSALの重要な部品とその動き方についてのものです。

*更新（2026年12月）：この記事は、2024年10月12日に製造に出したV2.0そのものを説明する内容になりました。最初の版から変わった点は3つあり、下の「V2.0で変わったこと」にまとめています。以下の回路図の画像はすべてKiCadファイルから直接生成しています。クリックすると原寸で開けます。ファイルは`.rar`ではなく、GitHubに置いています：[Eymeric65/tsal](https://github.com/Eymeric65/tsal)。*

## 基板の概要

ここからTSALの各部品を詳しく見ていきます。TSALは緑のランプと赤のランプでできています。それぞれのランプには、どう点灯すべきかを決める条件と設計原則があります。この基板と以下の記事は正論理の規約で書いています：論理0は0Vです。

### 緑のランプの主なルール

緑のランプは、車のすべてのパワーリレーが開いているときに点灯する必要があります：

-   プリチャージ
-   AIR 負極
-   AIR 正極
-   そして、TSAC内のAIRの車両側で検出される電圧が50V未満

<figure>
  <img src="../docs/article/TSAC-enclosure.webp" alt="TSAC内のリレー：プリチャージ、AIR+、AIR-" loading="lazy" />
  <figcaption>Tractive System Accumulator Containerの筐体</figcaption>
</figure>

上の回路図は、TSAC内の一般的なリレーの配置を表しています。

### 赤のランプの主なルール

赤のランプは、DCリンクコンデンサの端子間電圧が60V DCを超えたときに点滅する必要があります（ACの場合は別の値です）。

### 緑のランプのラッチ

このルール群がいちばん厄介なので、しっかり理由を説明します。

TSALは車両の安全を保証するものです。その意味で、どんな故障にも対応できなければなりません。TSALが誰かに車両は安全だと誤解させたら、感電するおそれがあるからです！そのために、一見複雑な2つのルール、EV4.10.13とEV4.10.14が定められています。どう実装するか、そしてなぜこのルールがあるのかを説明します。

ラッチ機構がない場合を例に、部品をひとつずつ壊してみて、TSALのおかげで問題に気づけるかどうかを見てみます。

-   赤のランプの電圧検出信号が常に60V未満：緑が消えるとTSALが消える。故障を検出できる。
-   赤のランプの電圧検出信号が常に60V以上：起動時にTSALがオレンジと緑で点滅する。故障を検出できる。
-   AIR信号のひとつが常に開：**この故障は検出できません！**
-   AIR信号のひとつが常に閉：起動時にTSALの緑が消えている。故障を検出できる。
-   緑の電圧検出信号が常に60V未満：**この故障は検出できません！**
-   緑の電圧検出信号が常に60V以上：起動時にTSALの緑が消えている。故障を検出できる。

上のリストのとおり、起動時の時点で6つの故障のうち2つが検出できません。TSACの外にまだ電圧が残っているなら、TSALが緑を表示しないことを確実にしたいです。このケースは、ほかの問題と重なると危険になりえます。だからこの状態を検出する必要があります。AIRが開いているのか、ケーブルがつながっていないのかを判断する唯一の方法は、AIRの状態を、AIRを閉じたいかどうかと比べることです。

そのためには、AIRの意図した状態（intentional state）をTSALに送る必要があります。意図した状態はSCSに適合しているので、グラウンドや電源への短絡、断線を検出できます。これで、この信号の接続に関する問題はすべてなくせます。（この機能はVCU側に必要です。）

#### リレーの意図した状態に対する故障の真理値表

次の表は、ラッチのルールを実際の真理値表に置き換えたもので、リレーの出力が（意図した状態に対して）故障しているかどうかを検出できます。リレーはノーマルオープンなので、12Vを送ると閉じます。

| リレー | Int | SCS出力 | Int\_Logic | Rel\_Logic | コメント |
| --- | --- | --- | --- | --- | --- |
| 閉 | 12V | 0 | 1 | 0 | 問題なし |
| **開** | **12V** | **1** | **1** | **1** | **故障** |
| 閉 | 0V | 0 | 0 | 0 | 使用している（補助）接点の意図した状態は開 |
| 開 | 0V | 0 | 0 | 1 | 問題なし |

*SCS真理値表：リレー故障の検出*

#### 電圧検出の意図した状態に対する故障の真理値表

電圧検出が故障しているかどうかの検出も同じです。電圧が検出されるはずのリレーの意図した状態と、電圧検出の実際の読み取りが違っていれば、検出に故障があるということです。

電圧が検出されるはずのリレーの意図した状態は、次のときに論理1になります：

-   意図したAIR 1が閉（12V入力）
-   意図したAIR 2が閉（12V入力）

次の表は、ラッチのルールを実際の真理値表に置き換えたもので、電圧検出システムが故障しているかどうかを検出できます。この電圧検出機構は、電圧が検出されないときに論理1を出します（VoltageAir\_Logic）。

| VoltageAIR | IntDetect | VoltageAir\_Logic | SCS | コメント |
| --- | --- | --- | --- | --- |
| 50 V | 1 | 0 | 0 | 問題なし |
| 50 V | 0 | 0 | 0 | 意図した電圧なし |
| **0 V** | **1** | **1** | **1** | **故障** |
| 0 V | 0 | 1 | 0 | 問題なし |

*SCS真理値表：電圧故障の検出*

この2つの表は、読むだけでなくページの下でクリックして試すこともできます。

## 基板の詳細

ここからは、それぞれのシステムを見て、その動きを説明します。その前にひとつだけ：回路図の中に見えるメモ（フランス語で、疑問符付きのものもあります）は、設計していた当時の私のものです。どこに自信がなかったかが分かるので、そのまま残しています。

### 電源

<!-- figure:power -->
<figure class="tsal-fig" id="fig-power">
  <a href="/lab/tsal/docs/article/blocks/power-full.webp"><img src="../docs/article/blocks/power.webp" alt="電源：12V入力、ロジック用5V" loading="lazy" /></a>
  <figcaption>電源：12V入力、ロジック用5V · <a href="/lab/tsal/docs/article/blocks/power-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=power">ラボで開く ▶</a></figcaption>
</figure>

基板は低電圧系の12Vで動きます。小さなDC/DCコンバーター（TSR 2-2450）で、ロジック全体の5Vを作っています。

### 非SCS信号の入力

<!-- figure:relay-inputs -->
<figure class="tsal-fig" id="fig-relay-inputs">
  <a href="/lab/tsal/docs/article/blocks/relay-inputs-full.webp"><img src="../docs/article/blocks/relay-inputs.webp" alt="リレー入力（非SCS）とLED" loading="lazy" /></a>
  <figcaption>リレー入力（非SCS）とLED · <a href="/lab/tsal/docs/article/blocks/relay-inputs-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=relay-inputs">ラボで開く ▶</a></figcaption>
</figure>

このシステムは、各補助リレー接点の状態を検出します。抵抗を通して接点の片方の端子に5Vを送り、それがプルダウンされていればリレーは閉じています。5Vはリレーが開、0Vはリレーが閉という意味です。リレーが閉じたときにLEDが点灯するようにしています。

### SCS信号の入力

<!-- figure:intentional-input -->
<figure class="tsal-fig" id="fig-intentional-input">
  <a href="/lab/tsal/docs/article/blocks/intentional-input-full.webp"><img src="../docs/article/blocks/intentional-input.webp" alt="VCUからの意図状態入力、DCリンクのコネクタ、プルダウン" loading="lazy" /></a>
  <figcaption>VCUからの意図状態入力、DCリンクのコネクタ、プルダウン · <a href="/lab/tsal/docs/article/blocks/intentional-input-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=intentional-input">ラボで開く ▶</a></figcaption>
</figure>

<!-- figure:input-buffer -->
<figure class="tsal-fig" id="fig-input-buffer">
  <a href="/lab/tsal/docs/article/blocks/input-buffer-full.webp"><img src="../docs/article/blocks/input-buffer.webp" alt="入力バッファ" loading="lazy" /></a>
  <figcaption>入力バッファ · <a href="/lab/tsal/docs/article/blocks/input-buffer-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=input-buffer">ラボで開く ▶</a></figcaption>
</figure>

ルールでは、基板のほかのすべての入力がSCSルールに適合している必要があります。この[SCS信号の実装](/ja/chauquest/fs-scs-how-to-detect-open-circuit-in-analog-signal/)は別の記事ですでに詳しく説明しているので、ここでの説明は手短にします。

-   断線を検出するためのプルダウン。
-   信号にバッファを入れて、低インピーダンスの信号に戻す。
-   信号が0.75Vから4.25Vの間にあるかを検出する。

<!-- figure:scs-compliance -->
<figure class="tsal-fig" id="fig-scs-compliance">
  <a href="/lab/tsal/docs/article/blocks/scs-compliance-full.webp"><img src="../docs/article/blocks/scs-compliance.webp" alt="SCSウィンドウ（0.75V〜4.25V）とDCリンク検出。V2.0のR39、R41、R42を含む" loading="lazy" /></a>
  <figcaption>SCSウィンドウ（0.75V〜4.25V）とDCリンク検出。V2.0のR39、R41、R42を含む · <a href="/lab/tsal/docs/article/blocks/scs-compliance-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=scs-compliance">ラボで開く ▶</a></figcaption>
</figure>

赤のランプ用にDCリンクの信号を読むのもこのブロックで、V2.0でいちばん変わったのもここです（下の「V2.0で変わったこと」を参照）。

### 赤のランプの仕組み

<!-- figure:red-light -->
<figure class="tsal-fig" id="fig-red-light">
  <a href="/lab/tsal/docs/article/blocks/red-light-full.webp"><img src="../docs/article/blocks/red-light.webp" alt="赤のランプ：NE555による点滅とNMOSドライバ" loading="lazy" /></a>
  <figcaption>赤のランプ：NE555による点滅とNMOSドライバ · <a href="/lab/tsal/docs/article/blocks/red-light-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=red-light">ラボで開く ▶</a></figcaption>
</figure>

赤のランプの点灯機構は、緑のランプの機構から完全に分離されている必要があります。この回路はタイミングにNE555を使っています。NMOSをオンにして、赤のランプを直接駆動します。

### 緑のランプの仕組み

ルールでは、緑のランプにラッチ機構が必要です。この機構のせいで、緑のランプの設計は複雑になります。次の節で、緑のランプの各部分を分解して説明します。

#### 緑のランプの点灯条件と故障条件

<!-- figure:logic -->
<figure class="tsal-fig" id="fig-logic">
  <a href="/lab/tsal/docs/article/blocks/logic-full.webp"><img src="../docs/article/blocks/logic.webp" alt="点灯条件と故障検出のロジック" loading="lazy" /></a>
  <figcaption>点灯条件と故障検出のロジック · <a href="/lab/tsal/docs/article/blocks/logic-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=logic">ラボで開く ▶</a></figcaption>
</figure>

緑のランプの条件は、4つの入力のANDだけです。条件が成立したときにLEDが点灯するようにしています。

故障の検出も同じブロックにあります。各部分を説明します：

-   ひとつの部分は、リレーの信号が意図した状態と違うかどうかを検出します（参照：SCS真理値表：リレー故障の検出）。
-   別の部分は、AIRの電圧検出が故障しているかどうかを検出します（参照：SCS真理値表：電圧故障の検出）。
-   そして、4つのシステム（リレー3つと電圧検出）全体のNORをとります。論理1がエラーなしを意味するので、NORである必要があります（参照：立ち下がりエッジのラッチ機構）。
-   SCSの故障が検出されないときはSCS適合信号がHighなので、信号を反転したあとにANDをとります。

エラーが検出されたときにLEDが点灯するようにしています（NORの出力が0V、またはSCS適合信号が0）。

#### ラッチの初期化機構

<!-- figure:latch-init -->
<figure class="tsal-fig" id="fig-latch-init">
  <a href="/lab/tsal/docs/article/blocks/latch-init-full.webp"><img src="../docs/article/blocks/latch-init.webp" alt="Dラッチの初期化機構" loading="lazy" /></a>
  <figcaption>Dラッチの初期化機構 · <a href="/lab/tsal/docs/article/blocks/latch-init-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=latch-init">ラボで開く ▶</a></figcaption>
</figure>

<!-- figure:latch -->
<figure class="tsal-fig" id="fig-latch">
  <a href="/lab/tsal/docs/article/blocks/latch-full.webp"><img src="../docs/article/blocks/latch.webp" alt="初期化時の放電（Q3、Q4）" loading="lazy" /></a>
  <figcaption>初期化時の放電（Q3、Q4） · <a href="/lab/tsal/docs/article/blocks/latch-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=latch">ラボで開く ▶</a></figcaption>
</figure>

ラッチとDラッチの初期化機構は、LV電源を入れ直すことでしかラッチをリセットできないように設計しています。システムは標準的な車載用Dラッチ（SN74HCS72-Q1）をベースにしています。

次のタイミングチャートは、PRE、CLR、INT（出力）、Int del（INTのトリガー）がどう動くかを示しています：

<figure>
  <img src="../docs/article/Latch_init_mechanism.webp" alt="電源投入時と故障時のPRE、CLR、INT、Int delのタイミング" loading="lazy" />
  <figcaption>電源投入時、そして故障時のPRE、CLR、INT、Int del</figcaption>
</figure>

#### 意図した状態の故障の遅延

Formula Studentのルールでは、故障からその検出までの間に遅延を入れてよいことになっています（エラーの誤読を防ぐためです）。さらに、起動時にシステムが故障していたら強制的にラッチさせる初期化時の安全機構も実装しました。初期化フェーズの間ずっとPREがLowなので、起動時にInt\_Logがすでに故障状態（LOW）であっても、C21が強制的に充電されます。

<!-- figure:delay -->
<figure class="tsal-fig" id="fig-delay">
  <a href="/lab/tsal/docs/article/blocks/delay-full.webp"><img src="../docs/article/blocks/delay.webp" alt="故障の遅延（約300ms、トリマで調整）" loading="lazy" /></a>
  <figcaption>故障の遅延（約300ms、トリマで調整） · <a href="/lab/tsal/docs/article/blocks/delay-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=delay">ラボで開く ▶</a></figcaption>
</figure>

このシステムは「Int log」を、可変抵抗で選べる値（約300ms）だけ遅らせます。INTがLowのときにLEDが点灯するようにしています（システムが作動した状態）。

#### 緑のランプのLEDドライバー

<!-- figure:green-driver -->
<figure class="tsal-fig" id="fig-green-driver">
  <a href="/lab/tsal/docs/article/blocks/green-driver-full.webp"><img src="../docs/article/blocks/green-driver.webp" alt="緑のランプのドライバ（プッシュプル）" loading="lazy" /></a>
  <figcaption>緑のランプのドライバ（プッシュプル） · <a href="/lab/tsal/docs/article/blocks/green-driver-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=green-driver">ラボで開く ▶</a></figcaption>
</figure>

ラッチの結果と点灯条件を比較して、MOSFETを駆動します。

### LEDインジケーターのまとめ

<!-- figure:leds -->
<figure class="tsal-fig" id="fig-leds">
  <a href="/lab/tsal/docs/article/blocks/leds-full.webp"><img src="../docs/article/blocks/leds.webp" alt="診断用LEDとDラッチ（DL1）" loading="lazy" /></a>
  <figcaption>診断用LEDとDラッチ（DL1） · <a href="/lab/tsal/docs/article/blocks/leds-full.webp">原寸で開く ▶</a> · <a href="/lab/tsal/lab/sim/?lang=ja#block=leds">ラボで開く ▶</a></figcaption>
</figure>

各LEDインジケーターと、それぞれの点灯条件をまとめます：

-   **INT LED**：エラーでシステムがラッチされたときに点灯
-   **Light\_cond LED**：リレーが安全な動作を示す構成になっているときに点灯（ラッチがなければTSALは緑に点灯）
-   **Int\_log LED**：SCSまたはリレー構成のエラーが検出されたときに点灯（ラッチされる直前）
-   **リレーLED**：リレーが閉じているときに点灯
-   **意図したリレーLED**：リレーが閉じているべきときに点灯
-   **VoltageAIR LED**：電圧が60V未満のときに点灯
-   **DC-Link LED**：電圧が60V以上のときに点灯（TSALの赤が点滅するのと同じ）

## V2.0で変わったこと

この記事の最初の版は、最初に描いた状態のV2.0を説明していました。最後の製造までに3つの点が変わりました。最初の版が正しかったふりをするより、ちゃんと見せたいと思います：

1.  **DCリンク検出のプルアップ抵抗が抜けていました。** DCリンクの信号をチェックする2つのコンパレータはオープンコレクタ出力なのに、プルアップ抵抗を忘れていました。今はR39（10k）があります。これがないと、コンパレータが出力を離したときに出力がフローティングになります。
2.  **赤のランプのしきい値。** 点滅を有効にする前に、DCリンクの信号を0.75Vではなく**2.5V**と比較するようにしました（R41とR42、5Vから12k / 12kの分圧）。
3.  **オペアンプのピン配置。** ライブラリを整理していたときに、単体のオペアンプ（U2、SC-70-5）の電源ピンと出力ピンがPCB上で入れ替わってしまいました。このミスを含んだガーバーが2024年6月に一度生成されています。**古いファイルを持っている場合は、注文する前にU2のピン2（GND）、ピン4（出力）、ピン5（+5V）を必ず確認してください。**

## 基板をシミュレーションする

この基板には専用のラボができました：**[TSALラボを開く](/lab/tsal/lab/sim/?lang=ja)**。すべてのリレーを開閉し、VCUのように意図状態を送り、どの配線でも断線・短絡させて、緑ランプと赤ランプの反応を見ることができます。上の回路図の各図にも、そのブロックでラボを開くリンクがあります。

ラボは2つの部分でできています：

-   ロジック（ゲート、SCSのウィンドウ、Dフリップフロップ、TSAL全体の動作）はJavaScriptで書かれていて、リアルタイムに動きます。回路図をゲートごとにたどっていて、上の2つの真理値表はそのテストの一部です。
-   アナログ部分（故障遅延、起動時のラッチ初期化、電源断時のQ3とQ4による放電、赤ランプの555）は、ブラウザの中でngspiceで動きます。モデルは、データシートから書き起こした私の[kicad-sim-lib](https://github.com/Eymeric65/kicad-sim-lib)のものです。

もちろん、製造からかなり経ってから基板をシミュレーションしてみると、いくつか気づいたことがありました。上のV2.0の間違いと同じように、ここに残しておきます：

1.  **起動時にすでにある故障はラッチされません**（トリマーが約300 msのとき）。初期化はPREがLowの間C21を充電させますが、PREは0.45秒後にHighに戻り、そのときC21はまだ約2 Vです。この時点でInt\_logがすでにLowだと、C21はトリマーの電圧に届かず、Int\_delはHighにならず、Dフリップフロップは必要な立ち下がりエッジを受け取りません。トリマーを約2 V以下（遅延が約0.77秒以上）に設定したときだけ働きます。C21が初めてトリマーの電圧を超える前、つまり起動から約1秒以内に現れた故障も同じです。
2.  **赤ランプは555のRESETピンにほとんど余裕がありません。** R39（10k）とR15（2k）によって、555が放電するたびにRESETピンは0.83 Vになります。LM555のデータシートではリセットしきい値は標準0.5 Vですが、最大1 Vです。運の悪い部品だと、赤ランプは一度も点滅しません。
3.  **SCSのウィンドウは0.75 V〜4.25 Vではなく、0.64 V〜4.36 Vです。** 12k / 82kの分圧で決まる値です。危険ではありませんが、上に書いた値は狙った値で、基板上の値ではありません。

これらはシミュレーションの結果で、実際の基板では測っていません。作る場合は、この3点を実物で確認してください！

## 基板の配線

配線はごく標準的です。基板は58 x 58 mm、2層で、両面に部品があります（裏面はコンデンサと抵抗だけです）。

<!-- figure:pcb -->
<figure class="tsal-fig" id="fig-pcb">
  <a href="/lab/tsal/docs/article/blocks/pcb.webp"><img src="../docs/article/blocks/pcb.webp" alt="両面の銅層：表は赤、裏は青（ほとんどがグラウンドのベタ）" loading="lazy" /></a>
  <figcaption>両面の銅層：表は赤、裏は青（ほとんどがグラウンドのベタ） · <a href="/lab/tsal/docs/article/blocks/pcb.webp">原寸で開く ▶</a></figcaption>
</figure>

<figure>
  <img src="../docs/TSAL-topdown.jpg" alt="TSAL V2.0基板の上面図" loading="lazy" />
  <figcaption>V2.0基板の上面図</figcaption>
</figure>

## ファイルの入手

すべてGitHubにあります：**[Eymeric65/tsal](https://github.com/Eymeric65/tsal)**。中身は次のとおりです：

-   KiCadプロジェクト（A3一枚の回路図とPCB）。シンボルとフットプリントは埋め込んであるので、私のライブラリなしで開けます。
-   2024年10月12日に生成した、製造に出したガーバーとドリルファイル。
-   KiCadなしで読める、回路図全体の画像。

部品表はもう置いていません。以前のものは上の3つの抵抗を追加する前に書き出したものだったので、間違ったものを渡すよりは消すことにしました。KiCadからもう一度書き出してください。ワンクリックです。

## 注意事項

これらのファイルは製造業者に送ったそのままの状態ですが、このバージョンのテストレポートは持っていません。ファイルは「現状のまま」提供します。設計に間違いがあるかもしれません（上のV2.0の節がその証拠です ^^）。

この基板をそのまま製作する場合は、私のロゴを残してください。以前のFSチームとは関係なく、私が作ったという意味なだけです ^^。

EPSAのチームに感謝します！
