// The car around the TSAL, after the TSAC figure of the article: battery, AIR+ (K3), AIR- (K5),
// precharge (K4 + R1 4k7) in parallel with AIR-, the vehicle-side bus with its voltage sensor
// (MES1, VoltageAIR), the HV connector, and the inverter with its DC-link capacitor.
// The VCU commands the relays; its commands are also the intentional states sent to the TSAL.
// stepCar() moves the voltages, carInputs() turns the car into the TSAL inputs of model.js.

export const HV = {
	vbat: 504, // 140s, 3.6 V per cell
	rPre: 4700, // R1
	cDc: 300e-6, // inverter DC-link (assumed)
	rAir: 0.05, // closing both AIRs: the bus follows the battery almost at once
	tauBleed: 1.2, // discharge circuit, active while the battery is disconnected (assumed): under 60 V in about 2.6 s
	tauBus: 0.02, // TSAC side alone (HV connector unplugged): almost no capacitance
	threshold: 60,
};
export const RELAYS = ['air1', 'air2', 'pre']; // AIR+ (AIR_1), AIR- (AIR_2), precharge

export function defaultCar() {
	return {
		lv: true,
		cmd: { air1: false, air2: false, pre: false }, // VCU commands = intentional states
		relay: { air1: 'ok', air2: 'ok', pre: 'ok' }, // ok | welded | stuck (stays open)
		aux: { air1: 'ok', air2: 'ok', pre: 'ok' }, // auxiliary contact cable to the TSAL: ok | cut | gnd
		intent: { air1: 'ok', air2: 'ok', pre: 'ok' }, // VCU cable to the TSAL: ok | cut | gnd | vcc
		vsense: { fault: 'ok', wire: 'ok' }, // MES1 -> VoltageAIR: fault ok | low (says < 60 V) | high
		dsense: { fault: 'ok', wire: 'ok' }, // DC-link sensor
		plug: true, // HV connector between the TSAC and the inverter
		vBus: 0, // TSAC side of the AIRs
		vDc: 0, // inverter DC-link
	};
}

/** Is the relay's main contact closed? The coils are powered by the LV (shutdown circuit). */
export function closed(car, k) {
	if (car.relay[k] === 'welded') return true;
	if (car.relay[k] === 'stuck') return false;
	return car.lv && car.cmd[k];
}

export function stepCar(car, dt) {
	const p = closed(car, 'air1'), m = closed(car, 'air2'), pre = closed(car, 'pre');
	// Which way the battery reaches the bus: both AIRs, or AIR+ and the precharge resistor.
	const tauIn = p && m ? HV.rAir * HV.cDc : p && pre ? HV.rPre * HV.cDc : Infinity;
	const toward = (v, target, tau) => v + (target - v) * (1 - Math.exp(-dt / tau));
	if (car.plug) {
		// The discharge circuit only works while the battery is disconnected.
		const v = isFinite(tauIn) ? toward(car.vDc, HV.vbat, tauIn) : car.vDc * Math.exp(-dt / HV.tauBleed);
		car.vDc = car.vBus = v;
	} else {
		// Unplugged: the TSAC side has nearly no capacitance, the DC-link only bleeds.
		car.vBus = isFinite(tauIn) ? toward(car.vBus, HV.vbat, HV.tauBus) : car.vBus * Math.exp(-dt / HV.tauBus);
		car.vDc *= Math.exp(-dt / HV.tauBleed);
	}
}

/** The TSAL inputs (model.js) for this car. */
export function carInputs(car, inp) {
	inp.power = car.lv;
	for (const k of RELAYS) {
		inp.relays[k].closed = closed(car, k);
		inp.relays[k].wire = car.aux[k];
		inp.intent[k].closed = car.lv && car.cmd[k];
		inp.intent[k].wire = car.intent[k];
	}
	const sense = (s, v) => (s.fault === 'low' ? false : s.fault === 'high' ? true : v > HV.threshold);
	inp.vehicle.hv = sense(car.vsense, car.vBus);
	inp.vehicle.wire = car.vsense.wire;
	inp.dclink.hv = sense(car.dsense, car.vDc);
	inp.dclink.wire = car.dsense.wire;
	return inp;
}
