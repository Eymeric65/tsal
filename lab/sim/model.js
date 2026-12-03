// The TSAL as a behavioural model, read from kicad/TSAL.kicad_sch (V2.0, 2024-10-12).
// Runs in the browser (the lab) and in Node (tests/lab.test.mjs). No DOM here.
//
// What is logic here: the AHCT gates (one threshold, 1.4 V typical), the LM393 windows, the D
// flip-flop (SN74HCS72: PRE / CLR active low, Q takes D = GND on the falling edge of CLK).
// What is an RC here: the fault delay (R19 / C21 against the trimmer RV1), PRE / CLR at
// power-up (R30 / C22, R35 / C23 against R26 / R27), the 555 (R39 + R15 + R17 / C15).
// What comes from ngspice (lab/sim/spice.js, scenario "power cycle"): how fast Q3 / Q4 empty
// C22 / C23 at power-off, in OFF_CURVE below.

export const V = 5;
// Reference dividers, from the resistor values (the article rounds them to 0.75 V / 4.25 V).
export const SCS_LO = (V * 12) / (82 + 12); // R23 / R24: 0.638 V
export const SCS_HI = (V * 82) / (12 + 82); // R21 / R22: 4.362 V
export const RED_LO = (V * 12) / (12 + 12); // R41 / R42: 2.5 V
export const MID = (V * 50) / (100 + 50); // R26 / R27: 1.667 V
export const TTL = 1.4; // SN74AHCT1G inputs, typical threshold
export const TAU_DELAY = 390e3 * 2.2e-6; // R19 C21
export const TAU_DIS1 = 500e3 * 2.2e-6; // R30 C22 (PRE)
export const TAU_DIS2 = 500e3 * 1e-6; // R35 C23 (CLR)
// 555 astable: charges from 5 V through R39 + R15 + R17, discharges through R17.
export const TAU_555_UP = (10e3 + 2e3 + 200e3) * 1e-6;
export const TAU_555_DOWN = 200e3 * 1e-6;
// RESET pin while the discharge transistor is on: 5 V through R39 into R15.
export const RESET_LOW = (V * 2e3) / (10e3 + 2e3);
// dis1 / dis2 after the 5 V goes away, with Q3 / Q4 (ngspice, Si2343CDS model, rail down in 10 ms).
// [seconds after power-off, dis1, dis2], starting from 5 V.
export const OFF_CURVE = [
	[0, 5, 5],
	[0.005, 1.711, 1.647],
	[0.01, 1.658, 1.589],
	[0.02, 1.6, 1.522],
	[0.05, 1.509, 1.402],
	[0.1, 1.418, 1.26],
	[0.2, 1.284, 1.03],
	[0.5, 0.975, 0.565],
	[1, 0.619, 0.208],
	[2, 0.249, 0.028],
	[4, 0.04, 0],
];

// What the VCU and the sensors send (assumed: the schematic only fixes the 0.64-4.36 V window).
export const LEVELS = {
	intentOpen: 1.0,
	intentClosed: 4.0,
	vehicleNoHV: 4.0, // VoltageAIR: logic 1 = no voltage on the vehicle side
	vehicleHV: 1.0,
	dclinkNoHV: 1.0,
	dclinkHV: 3.5, // above 2.5 V: the red light flashes
};

export function defaultInputs() {
	return {
		power: true,
		relays: { air1: { closed: false, wire: 'ok' }, air2: { closed: false, wire: 'ok' }, pre: { closed: false, wire: 'ok' } },
		intent: { air1: { closed: false, wire: 'ok' }, air2: { closed: false, wire: 'ok' }, pre: { closed: false, wire: 'ok' } },
		vehicle: { hv: false, wire: 'ok' },
		dclink: { hv: false, wire: 'ok' },
		wiper: 1.5, // RV1 wiper voltage: C21 passes it before PRE releases, so a fault present at power-up latches
		vreset: 0.5, // LM555 reset threshold (datasheet: 0.4 min, 0.5 typ, 1 max)
	};
}

// A wire to an SCS input: cut -> the 500k pull-down wins (0 V); shorted -> 0 V or 5 V.
const scsWire = (v, wire) => (wire === 'cut' || wire === 'gnd' ? 0 : wire === 'vcc' ? V : v);
// A relay auxiliary contact to GND with a 10k pull-up: cut -> reads open, shorted -> reads closed.
const relayNode = (r) => (r.wire === 'cut' ? V : r.wire === 'gnd' || r.closed ? 0 : V);
const hi = (v) => v > TTL;
const lerpCurve = (t, col) => {
	const c = OFF_CURVE;
	if (t >= c[c.length - 1][0]) return c[c.length - 1][col];
	let i = 1;
	while (c[i][0] < t) i++;
	const [t0, t1] = [c[i - 1][0], c[i][0]];
	return c[i - 1][col] + ((c[i][col] - c[i - 1][col]) * (t - t0)) / (t1 - t0);
};

/** The combinational part: every net that only depends on the inputs. */
export function analog(inp) {
	const n = {};
	n.AIR_1 = relayNode(inp.relays.air1);
	n.AIR_2 = relayNode(inp.relays.air2);
	n.PreCharge = relayNode(inp.relays.pre);
	const lvl = (o) => (o.closed ? LEVELS.intentClosed : LEVELS.intentOpen);
	// U1 / U2 are followers: the buffered net is the connector voltage.
	n.Int_AIR_1 = scsWire(lvl(inp.intent.air1), inp.intent.air1.wire);
	n.Int_AIR_2 = scsWire(lvl(inp.intent.air2), inp.intent.air2.wire);
	n.Int_PreCharge = scsWire(lvl(inp.intent.pre), inp.intent.pre.wire);
	n.VoltageAIR = scsWire(inp.vehicle.hv ? LEVELS.vehicleHV : LEVELS.vehicleNoHV, inp.vehicle.wire);
	n.DC_Link_In = scsWire(inp.dclink.hv ? LEVELS.dclinkHV : LEVELS.dclinkNoHV, inp.dclink.wire);
	return n;
}

/** Logic levels from the analog nets (1 = high). */
export function logic(n) {
	const L = {};
	const air1 = hi(n.AIR_1), air2 = hi(n.AIR_2), pre = hi(n.PreCharge);
	const i1 = hi(n.Int_AIR_1), i2 = hi(n.Int_AIR_2), ip = hi(n.Int_PreCharge), vair = hi(n.VoltageAIR);
	L.G1 = air1 && air2;
	L.G2 = pre && vair;
	L.Lightning_cond = L.G1 && L.G2; // G10
	L.G3 = air1 && i1; // AIR+ open while it should be closed
	L.G4 = air2 && i2;
	L.G5 = pre && ip;
	L.relayFault = L.G3 || L.G4 || L.G5; // G9, G12
	L.IntDetect = i1 && (i2 || ip); // G7, G6: voltage should be on the vehicle side
	L.voltageFault = L.IntDetect && vair; // G11: ... but the detection says there is none
	L.Int_log = !(L.relayFault || L.voltageFault); // G13 (1 = no fault)
	const inWin = (v) => v > SCS_LO && v < SCS_HI;
	L.scs = { Int_AIR_1: inWin(n.Int_AIR_1), Int_AIR_2: inWin(n.Int_AIR_2), Int_PreCharge: inWin(n.Int_PreCharge), VoltageAIR: inWin(n.VoltageAIR) };
	L.SCS_compliance = Object.values(L.scs).every(Boolean); // CP3, CP4, R28
	L.DC_Link_In_SCS = n.DC_Link_In > RED_LO && n.DC_Link_In < SCS_HI; // CP2, R39
	return L;
}

export function createState() {
	return { t: 0, on: false, tOff: 10, dis1: 0, dis2: 0, dis1Off: 0, dis2Off: 0, c21: 0, q: 1, qRandom: false, intDel: false, c15: 0, clign: false, events: [] };
}

/**
 * Advance the board by dt seconds (keep dt <= 5 ms). Returns every net the lab shows.
 * state is changed in place.
 */
export function step(s, inp, dt) {
	s.t += dt;
	const n = analog(inp);
	const L = logic(n);
	const out = { n, L };
	// Events are i18n keys (lab/sim/i18n.js).
	const log = (what) => s.events.push({ t: s.t, what });

	if (!inp.power) {
		if (s.on) {
			s.on = false;
			s.tOff = 0;
			s.dis1Off = s.dis1;
			s.dis2Off = s.dis2;
			log('evOff');
		}
		s.tOff += dt;
		// Q3 / Q4 empty C22 / C23 (curve from ngspice), never above where they started.
		s.dis1 = Math.min(s.dis1Off, lerpCurve(s.tOff, 1));
		s.dis2 = Math.min(s.dis2Off, lerpCurve(s.tOff, 2));
		s.c21 *= Math.exp(-dt / TAU_DELAY);
		s.c15 *= Math.exp(-dt / TAU_555_DOWN);
		s.clign = false;
		s.intDel = false;
		return Object.assign(out, { powered: false, PRE: false, CLR: false, INT: false, Int_del: false, G15: false, green: false, red: false, c21: s.c21, dis1: s.dis1, dis2: s.dis2, c15: s.c15 });
	}

	const PRE = s.dis1 > MID;
	const CLR = s.dis2 > MID;
	if (!s.on) {
		s.on = true;
		log('evOn');
		// The flip-flop wakes up in an unknown state if neither PRE nor CLR holds it.
		if (PRE && CLR) {
			s.q = Math.random() < 0.5 ? 1 : 0;
			s.qRandom = true;
			log('evRandom');
		} else s.qRandom = false;
	}
	s.dis1 += (V - s.dis1) * (1 - Math.exp(-dt / TAU_DIS1));
	s.dis2 += (V - s.dis2) * (1 - Math.exp(-dt / TAU_DIS2));

	// Fault delay: G16 inverts PRE, G15 = Int_log OR NOT PRE drives R19 / C21.
	const G15 = L.Int_log || !PRE;
	s.c21 += ((G15 ? V : 0) - s.c21) * (1 - Math.exp(-dt / TAU_DELAY));
	const Int_del = s.c21 > inp.wiper; // CP1 with R20

	// SN74HCS72, 1st half: D = GND, CLK = Int_del (falling edge), PRE / CLR active low.
	const q0 = s.q;
	if (!PRE) s.q = 1; // PRE low wins (both low: Q and /Q both high, Q = 1 too)
	else if (!CLR) s.q = 0;
	else if (s.intDel && !Int_del) s.q = 0;
	if (q0 !== s.q) log(s.q ? 'evSet' : 'evTrip');
	s.intDel = Int_del;
	const INT = s.q === 1;

	// Green: G14 = SCS compliance AND INT, G8 = that AND the lighting condition -> Q1.
	const G14 = L.SCS_compliance && INT;
	const green = L.Lightning_cond && G14;

	// Red: the 555 runs while RESET (DC-Link_In_SCS) is above its threshold.
	let reset;
	if (!L.DC_Link_In_SCS) reset = true; // comparators pull the node to GND
	else reset = !s.clign && inp.vreset > RESET_LOW; // discharge on: the node sits at RESET_LOW
	if (reset) {
		s.clign = false;
		s.c15 *= Math.exp(-dt / TAU_555_DOWN);
	} else {
		if (!s.clign && s.c15 < V / 3) s.clign = true; // trigger
		if (s.clign) {
			s.c15 += (V - s.c15) * (1 - Math.exp(-dt / TAU_555_UP));
			if (s.c15 > (2 * V) / 3) s.clign = false; // threshold
		} else s.c15 *= Math.exp(-dt / TAU_555_DOWN);
	}

	return Object.assign(out, {
		powered: true,
		PRE,
		CLR,
		G15,
		Int_del,
		INT,
		qRandom: s.qRandom,
		G14,
		green,
		red: s.clign,
		redEnabled: L.DC_Link_In_SCS,
		resetStuck: L.DC_Link_In_SCS && inp.vreset > RESET_LOW,
		c21: s.c21,
		dis1: s.dis1,
		dis2: s.dis2,
		c15: s.c15,
	});
}

/** Diagnostic LEDs: [ref, label key, lit 0..1]. LEDs on an analog net light from about 1.8 V. */
export function leds(o) {
	if (!o.powered) return LED_LIST.map(([ref, key]) => [ref, key, 0]);
	const { n, L } = o;
	const fromNet = (v) => Math.max(0, Math.min(1, (v - 1.8) / 2));
	const lit = {
		D1: n.AIR_1 < TTL ? 1 : 0, // relay closed
		D3: n.AIR_2 < TTL ? 1 : 0,
		D4: n.PreCharge < TTL ? 1 : 0,
		D5: L.Lightning_cond ? 1 : 0,
		D6: o.G15 ? 0 : 1, // Int_log: fault seen, before the delay
		D2: o.G14 ? 0 : 1, // INT: latched, or SCS fault
		D7: fromNet(n.VoltageAIR), // no voltage on the vehicle side
		D8: fromNet(n.DC_Link_In),
		D9: fromNet(n.Int_AIR_1),
		D10: fromNet(n.Int_AIR_2),
		D11: fromNet(n.Int_PreCharge),
	};
	return LED_LIST.map(([ref, key]) => [ref, key, lit[ref]]);
}

export const LED_LIST = [
	['D1', 'ledAir1'],
	['D3', 'ledAir2'],
	['D4', 'ledPre'],
	['D9', 'ledIntAir1'],
	['D10', 'ledIntAir2'],
	['D11', 'ledIntPre'],
	['D7', 'ledVoltageAir'],
	['D8', 'ledDcLink'],
	['D5', 'ledLightCond'],
	['D6', 'ledIntLog'],
	['D2', 'ledInt'],
];
