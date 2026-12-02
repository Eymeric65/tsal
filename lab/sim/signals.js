// What each plotted signal is, and the schematic block it comes from (lab/blocks.json).
// The lanes of the scope and of the ngspice plots use these names as labels.
export const SIGNALS = {
	'+5V': {
		block: 'power',
		en: 'The 5 V logic supply, made from the car\'s 12 V. Everything below starts when it rises and stops when it falls.',
		fr: 'L\'alimentation 5 V de la logique, faite à partir du 12 V de la voiture. Tout ce qui suit démarre quand elle monte et s\'arrête quand elle tombe.',
		ja: '車両の12 Vから作るロジック用5 V電源。以下の信号はすべて、これが立ち上がると動き始め、落ちると止まります。',
	},
	Int_log: {
		block: 'logic',
		en: 'Output of the fault logic (G13). 5 V: the relays do what the VCU asks and the voltage is where it should be. 0 V: they disagree. It reacts at once; the delay comes after.',
		fr: 'Sortie de la logique de défaut (G13). 5 V : les relais font ce que le VCU demande et la tension est là où elle doit être. 0 V : ils ne sont pas d\'accord. Elle réagit tout de suite ; le délai vient après.',
		ja: '故障検出ロジック（G13）の出力。5 V：リレーがVCUの指令どおりで、電圧もあるべき所にある。0 V：食い違いがある。即座に反応し、遅延はこの後に入ります。',
	},
	'dis1 · dis2 · mid': {
		block: 'latch',
		en: 'C22 (dis1) and C23 (dis2) charge through 500k (R30, R35) at power-up. CP5 compares them with mid (1.67 V, R26 / R27): dis2 passes it first and releases CLR, dis1 later and releases PRE. At power-off, Q3 / Q4 empty them through R37, so the next power-up starts again from 0 V.',
		fr: 'C22 (dis1) et C23 (dis2) se chargent à travers 500k (R30, R35) à l\'allumage. CP5 les compare à mid (1,67 V, R26 / R27) : dis2 le passe en premier et relâche CLR, dis1 plus tard et relâche PRE. À l\'extinction, Q3 / Q4 les vident à travers R37, donc l\'allumage suivant repart de 0 V.',
		ja: '起動時、C22（dis1）とC23（dis2）が500k（R30、R35）を通して充電されます。CP5がmid（1.67 V、R26 / R27）と比較し、先にdis2が超えてCLRを解放、後からdis1が超えてPREを解放します。電源オフ時はQ3 / Q4がR37を通して放電するので、次の起動はまた0 Vから始まります。',
	},
	'PRE · CLR': {
		block: 'latch-init',
		en: 'Preset and clear of the D-latch DL1, active at 0 V. Both are low at power-up, which sets the latch (INT high). CLR releases first, then PRE. While PRE is low, G15 forces C21 to charge whatever the fault logic says.',
		fr: 'Preset et clear de la bascule D DL1, actifs à 0 V. Les deux sont bas à l\'allumage, ce qui met le latch (INT haut). CLR se relâche en premier, puis PRE. Tant que PRE est bas, G15 force C21 à se charger, quoi que dise la logique de défaut.',
		ja: 'DラッチDL1のプリセットとクリア（0 Vでアクティブ）。起動時は両方Lで、ラッチがセット（INTがH）されます。先にCLR、次にPREが解放されます。PREがLの間、G15は故障ロジックに関係なくC21を充電させます。',
	},
	'C21 · wiper': {
		block: 'delay',
		en: 'The fault delay. C21 charges through R19 (390k) while there is no fault and discharges while there is one. CP1 compares it with the RV1 trimmer wiper (second trace): the time C21 takes to fall under the wiper is the fault delay.',
		fr: 'Le délai du défaut. C21 se charge à travers R19 (390k) tant qu\'il n\'y a pas de défaut et se décharge pendant un défaut. CP1 la compare au curseur du trimmer RV1 (deuxième trace) : le temps que met C21 à passer sous le curseur, c\'est le délai.',
		ja: '故障の遅延。故障がない間C21はR19（390k）を通して充電され、故障中は放電します。CP1がトリマRV1のワイパー電圧（2本目の線）と比較し、C21がそれを下回るまでの時間が故障遅延です。',
	},
	Int_del: {
		block: 'delay',
		en: 'Output of CP1: 5 V while C21 is above the wiper. Its falling edge is the clock of the D-latch, the moment a fault gets latched.',
		fr: 'Sortie de CP1 : 5 V tant que C21 est au-dessus du curseur. Son front descendant est l\'horloge de la bascule D, le moment où un défaut est verrouillé.',
		ja: 'CP1の出力：C21がワイパー電圧より上の間は5 V。その立ち下がりがDラッチのクロックで、故障がラッチされる瞬間です。',
	},
	INT: {
		block: 'leds',
		en: 'Q output of the D-latch. 5 V: not latched. D is tied to GND, so a falling edge of Int_del brings it to 0 V, and only PRE (the next LV power-up) brings it back.',
		fr: 'Sortie Q de la bascule D. 5 V : pas verrouillé. D est relié à la masse, donc un front descendant d\'Int_del la met à 0 V, et seul PRE (le prochain allumage de la BT) la remonte.',
		ja: 'DラッチのQ出力。5 V：ラッチしていない。DはGNDにつながっているので、Int_delの立ち下がりで0 Vになり、元に戻せるのはPRE（次のLV起動）だけです。',
	},
	'INT (Q)': { same: 'INT' },
	Green: {
		block: 'green-driver',
		en: 'The green lamp: Light_cond (every relay open, no voltage on the vehicle side) AND every SCS input inside its window AND INT high.',
		fr: 'La lampe verte : Light_cond (tous les relais ouverts, pas de tension côté véhicule) ET toutes les entrées SCS dans leur fenêtre ET INT haut.',
		ja: '緑ランプ：Light_cond（全リレー開、車両側に電圧なし）かつ全SCS入力がウィンドウ内かつINTがH。',
	},
	Red: {
		block: 'red-light',
		en: 'The red lamp: the 555 output. It flashes while the DC-link signal is between 2.5 V and 4.36 V (voltage above 60 V on the inverter side).',
		fr: 'La lampe rouge : la sortie du 555. Elle clignote tant que le signal du DC-link est entre 2,5 V et 4,36 V (plus de 60 V côté onduleur).',
		ja: '赤ランプ：555の出力。DC-link信号が2.5〜4.36 Vの間（インバータ側が60 V以上）点滅します。',
	},
	'DC-Link_In': {
		block: 'intentional-input',
		en: 'The DC-link sensor signal at the connector: 1 V under 60 V, 3.5 V above (assumed levels, inside the SCS window).',
		fr: 'Le signal du capteur de DC-link au connecteur : 1 V sous 60 V, 3,5 V au-dessus (niveaux supposés, dans la fenêtre SCS).',
		ja: 'コネクタでのDC-linkセンサ信号：60 V未満で1 V、以上で3.5 V（仮定の値、SCSウィンドウ内）。',
	},
	'RESET (DC-Link_In_SCS)': {
		block: 'scs-compliance',
		en: 'The 555 RESET pin: output of CP2 (DC-link signal inside 2.5–4.36 V) with the R39 pull-up. The dashed line is the reset threshold you chose: under it, the 555 stops. R15 to DISCHARGE pulls the pin down to 0.83 V each time the 555 discharges.',
		fr: 'La broche RESET du 555 : sortie de CP2 (signal du DC-link entre 2,5 et 4,36 V) avec le pull-up R39. Le pointillé est le seuil de reset choisi : en dessous, le 555 s\'arrête. R15 vers DISCHARGE tire la broche à 0,83 V à chaque décharge du 555.',
		ja: '555のRESETピン：CP2の出力（DC-link信号が2.5〜4.36 V内）とR39のプルアップ。破線は選んだリセット閾値で、これを下回ると555は止まります。555が放電するたびに、DISCHARGEへのR15がピンを0.83 Vまで引き下げます。',
	},
	'C15 (trigger, threshold)': {
		block: 'red-light',
		en: 'The 555 timing capacitor. It swings between 1/3 and 2/3 of 5 V; its charge and discharge times give the flashing period.',
		fr: 'Le condensateur de temps du 555. Il oscille entre 1/3 et 2/3 de 5 V ; ses temps de charge et de décharge donnent la période du clignotement.',
		ja: '555のタイミングコンデンサ。5 Vの1/3と2/3の間を往復し、充電と放電の時間が点滅周期になります。',
	},
	'Clign (555 out)': {
		block: 'red-light',
		en: 'The 555 output. It drives the NMOS that switches the red lamp.',
		fr: 'La sortie du 555. Elle commande le NMOS qui allume la lampe rouge.',
		ja: '555の出力。赤ランプを切り替えるNMOSを駆動します。',
	},
	'Red lamp (A)': {
		block: 'red-light',
		en: 'The current in the red lamp, through the NMOS.',
		fr: 'Le courant dans la lampe rouge, à travers le NMOS.',
		ja: 'NMOSを通って赤ランプに流れる電流。',
	},
};

/** Fills a <dl> with the signals of these lanes (a name, or [name, shown label]); clicking one shows its block. */
export function listSignals(dl, labels, lang, show) {
	dl.replaceChildren();
	for (const item of labels) {
		const [key, label] = Array.isArray(item) ? item : [item, item];
		const s = SIGNALS[key]?.same ? SIGNALS[SIGNALS[key].same] : SIGNALS[key];
		if (!s) continue;
		const dt = document.createElement('dt');
		const b = document.createElement('button');
		b.textContent = label;
		b.title = s.block;
		b.onclick = () => show(s.block);
		dt.append(b);
		const dd = document.createElement('dd');
		dd.textContent = s[lang] ?? s.en;
		dl.append(dt, dd);
	}
}
