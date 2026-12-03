// The analog blocks of the TSAL, as ngspice netlists. The values are the board's (kicad/TSAL.kicad_sch);
// the models are the kicad-sim-lib ones, copied in lab/sim/models/. Runs in the browser (worker.js)
// and in Node (tests/lab.test.mjs). Each scenario returns { netlist, signals, measure(result) }.
//
// Three scenarios:
//   latch  - the fault delay, the latch and its power-up (PRE, CLR, C21, Int_del, INT), with the
//            LV supply switched on and off at will, Q3 / Q4 emptying C22 / C23 at power-off.
//   red    - the red light: CP2's window on the DC-link signal, the 555 and its RESET pin, Q2.
// The logic gates around them are in model.js.

export const MODEL_FILES = ['comparators.lib', 'logic.lib', 'mosfets.lib', 'timers.lib', 'passives.lib'];

const pwl = (pts) => `PWL(${pts.map(([t, v]) => `${+t.toFixed(6)} ${+v.toFixed(4)}`).join(' ')})`;

/**
 * A timeline of [t, on] events -> PWL source: onV while on, offV while off, each change taking
 * edge(on) seconds. An event at t = 0 sets the starting state.
 */
function timeline(events, onV, offV, edge) {
	let cur = events[0]?.[0] === 0 ? events[0][1] : false;
	const pts = [[0, cur ? onV : offV]];
	for (const [t, on] of events) {
		if (on === cur) continue;
		const t0 = Math.max(t, pts[pts.length - 1][0] + 1e-6);
		pts.push([t0, cur ? onV : offV], [t0 + edge(on), on ? onV : offV]);
		cur = on;
	}
	return pwl(pts);
}

export function latchScenario({ wiper = 3.5, power = [[0.01, true]], fault = [], tEnd = 3 }) {
	const part = Math.min(1, Math.max(0, 1 - wiper / 5)); // RV1: CCW on 5 V, CW on GND
	const netlist = `* TSAL fault delay, latch and power-up
.include comparators.lib
.include logic.lib
.include mosfets.lib
.include passives.lib
* LV supply: up in 2 ms, down in 10 ms (the 5 V rail and its decoupling)
V5 +5V 0 ${timeline(power, 5, 0, (on) => (on ? 2e-3 : 10e-3))}
* Int_log from the logic (G13): 5 V = no fault
VLOG Int_log 0 ${timeline(fault, 0, 5, () => 1e-6)}
* G16 = NOT PRE, G15 = Int_log OR NOT PRE
XG16 PRE PRE 0 nPRE +5V SN74AHCT1G02
XG15 Int_log nPRE 0 G15 +5V SN74AHCT1G32
R19 G15 C21 390k
C21 C21 0 2.2u
XRV1 +5V wiper 0 TRIMMER Rtot=22k Part=${part.toFixed(4)}
XCP1 C21 wiper Int_del +5V 0 LM393LV
R20 Int_del +5V 10k
* PRE / CLR at power-up
R26 mid +5V 100k
R27 mid 0 50k
R30 dis1 +5V 500k
C22 dis1 0 2.2u
R35 dis2 +5V 500k
C23 dis2 0 1u
XCP5 CLR mid dis2 0 dis1 mid PRE +5V LM393LV_DUAL
R33 PRE +5V 5k
R36 CLR +5V 5k
* Q3 / Q4 empty C22 / C23 when the 5 V goes away
R38 +5V gate 10k
R40 gate 0 100k
XQ3 gate dis1 drain Si2343CDS
XQ4 gate dis2 drain Si2343CDS
R37 drain 0 1k
* the latch: D = GND, CLK = Int_del
XDL1 CLR 0 Int_del PRE INT nQ 0 nQ2 Q2 0 0 0 0 +5V SN74HCS72
.tran 1m ${tEnd} 0 2m
.end
`;
	return {
		netlist,
		lanes: [
			{ key: 'v(+5v)', label: '+5V', max: 5.5 },
			{ key: 'v(int_log)', label: 'Int_log', max: 5.5 },
			{ keys: ['v(dis1)', 'v(dis2)', 'v(mid)'], label: 'dis1 · dis2 · mid', max: 5.5 },
			{ keys: ['v(pre)', 'v(clr)'], label: 'PRE · CLR', max: 5.5 },
			{ keys: ['v(c21)', 'v(wiper)'], label: 'C21 · wiper', max: 5.5 },
			{ key: 'v(int_del)', label: 'Int_del', max: 5.5 },
			{ key: 'v(int)', label: 'INT (Q)', max: 5.5 },
		],
		measure(r) {
			return {
				PRE: edges(r, 'v(pre)', 2.5),
				CLR: edges(r, 'v(clr)', 2.5),
				Int_del: edges(r, 'v(int_del)', 2.5),
				INT: edges(r, 'v(int)', 2.5),
				intEnd: last(r, 'v(int)') > 2.5,
			};
		},
	};
}

export function redScenario({ dclink = 3.5, vreset = 0.5, tEnd = 1 }) {
	const netlist = `* TSAL red light
.include comparators.lib
.include timers.lib
.include mosfets.lib
V5 +5V 0 5
* DC-link signal (J8, buffered by U1): ${dclink} V from t = 0.1 s
VDC DC_Link_In 0 PWL(0 1 0.1 1 0.1001 ${dclink})
R41 +5V ref_2v5 12k
R42 ref_2v5 0 12k
R21 +5V ref_4v25 12k
R22 ref_4v25 0 82k
XCP2 DC_Link_In_SCS DC_Link_In ref_4v25 0 DC_Link_In ref_2v5 DC_Link_In_SCS +5V LM393LV_DUAL
R39 +5V DC_Link_In_SCS 10k
* pin and trace capacitance (without it the node has none at all)
CN DC_Link_In_SCS 0 100p
R15 DIS DC_Link_In_SCS 2k
R17 C15 DIS 200k
C15 C15 0 1u
C19 CTRL 0 10n
* LM555: RESET threshold ${vreset} V (datasheet: 0.4 min, 0.5 typ, 1 max)
XTI1 0 C15 Clign DC_Link_In_SCS CTRL C15 DIS +5V TIMER555 rdiv=5k vreset=${vreset}
R18 Clign gate 10k
XQ2 gate 0 lamp SQ2348ES
* the red lamp on J9, assumed 12 V / 0.5 A
V12 +12V 0 12
RL +12V lamp 24
.tran 0.5m ${tEnd} 0 0.05m
.end
`;
	return {
		netlist,
		lanes: [
			{ key: 'v(dc_link_in)', label: 'DC-Link_In', max: 5.5 },
			{ key: 'v(dc_link_in_scs)', label: 'RESET (DC-Link_In_SCS)', max: 5.5, ref: vreset },
			{ key: 'v(c15)', label: 'C15 (trigger, threshold)', max: 5.5 },
			{ key: 'v(clign)', label: 'Clign (555 out)', max: 5.5 },
			{ key: 'i(v12)', label: 'Red lamp (A)', max: 0.6, scale: -1 },
		],
		measure(r) {
			const e = edges(r, 'v(clign)', 2.5).filter((x) => x.up);
			const period = e.length > 2 ? (e[e.length - 1].t - e[1].t) / (e.length - 2) : NaN;
			const scs = r.v['v(dc_link_in_scs)'].filter((_, i) => r.x[i] > 0.2);
			return { flashes: e.length, period, resetLow: scs.length ? Math.min(...scs) : NaN };
		},
	};
}

/** { x: time, v: { 'v(net)': values } } from an eecircuit-engine result. */
export function tidy(result) {
	const v = {};
	for (const d of result.data) v[d.name.toLowerCase()] = d.values;
	return { x: result.data[0].values, v };
}

export function edges(r, key, level) {
	const y = r.v[key];
	const out = [];
	if (!y) return out;
	for (let i = 1; i < y.length; i++) {
		if ((y[i - 1] - level) * (y[i] - level) < 0) {
			const t = r.x[i - 1] + ((level - y[i - 1]) / (y[i] - y[i - 1])) * (r.x[i] - r.x[i - 1]);
			out.push({ t, up: y[i] > level });
		}
	}
	return out;
}
const last = (r, key) => r.v[key]?.[r.v[key].length - 1];
