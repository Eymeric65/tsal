// npm test: the lab's JS model against the article's truth tables, and against ngspice.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { Simulation } from 'eecircuit-engine';
import * as M from '../lab/sim/model.js';
import { latchScenario, redScenario, tidy, MODEL_FILES } from '../lab/sim/spice.js';

const ROOT = join(dirname(new URL(import.meta.url).pathname), '..');
let failed = 0;
const check = (name, ok, detail = '') => {
	console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
	if (!ok) failed++;
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// Run the model with these inputs for `seconds`, from power-up.
function run(mut, seconds = 3, s = M.createState(), inp = M.defaultInputs()) {
	mut?.(inp);
	let o;
	for (let t = 0; t < seconds; t += 1e-3) o = M.step(s, inp, 1e-3);
	return { o, s, inp };
}

// --- Relay intentional fault truth table (article) -------------------------------------------
for (const [closed, intent, fault] of [
	[true, true, false],
	[false, true, true],
	[true, false, false],
	[false, false, false],
]) {
	const L = M.logic(M.analog((() => {
		const i = M.defaultInputs();
		i.relays.air1.closed = closed;
		i.intent.air1.closed = intent;
		return i;
	})()));
	check(`relay table: AIR+ ${closed ? 'closed' : 'opened'}, intent ${intent ? 'closed' : 'open'} -> ${fault ? 'faulty' : 'no issue'}`, L.relayFault === fault);
}

// --- Voltage detection truth table (article) -------------------------------------------------
for (const [hv, intDetect, fault] of [
	[true, true, false],
	[true, false, false],
	[false, true, true],
	[false, false, false],
]) {
	const i = M.defaultInputs();
	i.vehicle.hv = hv;
	i.intent.air1.closed = intDetect;
	i.intent.air2.closed = intDetect;
	i.relays.air1.closed = intDetect;
	i.relays.air2.closed = intDetect;
	const L = M.logic(M.analog(i));
	check(`voltage table: ${hv ? '50 V' : '0 V'}, IntDetect ${+intDetect} -> ${fault ? 'faulty' : 'no issue'}`, L.voltageFault === fault);
}

// --- Whole board -------------------------------------------------------------------------------
check('idle car, no fault: green on, red off', (({ o }) => o.green && !o.red && o.INT)(run()));
{
	const { o } = run((i) => (i.intent.air1.wire = 'cut'));
	check('cut intentional wire: SCS fault, green off', !o.L.SCS_compliance && !o.green);
}
{
	const { o } = run((i) => (i.dclink.hv = true));
	check('DC-link above threshold: red flashes', o.redEnabled);
}
{
	// AIR+ intended closed but reads open (cut aux wire) after power-up: latched after the delay.
	const s = M.createState(), inp = M.defaultInputs();
	run(null, 2, s, inp);
	inp.intent.air1.closed = true;
	inp.relays.air1.wire = 'cut';
	let tTrip = NaN;
	for (let t = 0; t < 2; t += 1e-3) {
		const o = M.step(s, inp, 1e-3);
		if (!o.INT && isNaN(tTrip)) tTrip = t;
	}
	// C21 is still charging 2 s after power-up: the delay is shorter than the settled one.
	const c21 = 5 * (1 - Math.exp(-2 / M.TAU_DELAY)); // G15 is high during init too
	const expect = M.TAU_DELAY * Math.log(c21 / inp.wiper);
	check('fault 2 s after power-up latches after the RC delay', near(tTrip, expect, 0.02), `${tTrip.toFixed(3)} s, RC says ${expect.toFixed(3)} s`);
	inp.intent.air1.closed = false;
	inp.relays.air1.wire = 'ok';
	const { o } = run(null, 1, s, inp);
	check('fault gone: stays latched (green off) until a power cycle', !o.INT && !o.green);
	inp.power = false;
	run(null, 0.5, s, inp);
	inp.power = true;
	check('LV power cycle clears the latch', run(null, 2, s, inp).o.green);
}

// --- Against ngspice ---------------------------------------------------------------------------
const sim = new Simulation();
await sim.start();
const lib = Object.fromEntries(MODEL_FILES.map((f) => [f, readFileSync(join(ROOT, 'lab/sim/models', f), 'utf8')]));
async function spice(sc) {
	sim.setNetList(sc.netlist.replace(/^\.include\s+(\S+)\s*$/gm, (_, f) => lib[f]));
	const r = tidy(await sim.runSim());
	const err = sim.getError().filter((e) => /abort|too small|error/i.test(e));
	if (err.length) throw new Error(err.join('\n'));
	return { r, m: sc.measure(r) };
}

for (const wiper of [3.5, 1.5]) {
	for (const faultAtStart of [false, true]) {
		const { m } = await spice(latchScenario({ wiper, fault: faultAtStart ? [[0, true]] : [], tEnd: 2.5 }));
		const s = M.createState(), inp = M.defaultInputs();
		inp.wiper = wiper;
		if (faultAtStart) {
			inp.intent.air1.closed = true;
			inp.relays.air1.wire = 'cut';
		}
		inp.power = false;
		M.step(s, inp, 0.01);
		inp.power = true;
		let jsTrip = NaN;
		for (let t = 0.01; t < 2.5; t += 1e-3) {
			const o = M.step(s, inp, 1e-3);
			if (!o.INT && isNaN(jsTrip)) jsTrip = t;
		}
		const spTrip = m.INT.find((e) => !e.up)?.t ?? NaN;
		const agree = isNaN(jsTrip) === isNaN(spTrip) && (isNaN(jsTrip) || near(jsTrip, spTrip, 0.03));
		check(`power-up, wiper ${wiper} V, fault at start ${faultAtStart}: JS and ngspice agree`, agree, `INT falls: JS ${isNaN(jsTrip) ? 'never' : jsTrip.toFixed(3) + ' s'}, ngspice ${isNaN(spTrip) ? 'never' : spTrip.toFixed(3) + ' s'}`);
	}
}
for (const tf of [1.5, 5]) {
	// A fault tf seconds after power-up: ngspice and the JS model give the same delay.
	const { m } = await spice(latchScenario({ wiper: 3.5, fault: [[tf, true]], tEnd: tf + 1 }));
	const sp = (m.INT.find((e) => !e.up)?.t ?? NaN) - tf;
	const s = M.createState(), inp = M.defaultInputs();
	inp.wiper = 3.5;
	inp.power = false;
	M.step(s, inp, 0.01);
	inp.power = true;
	let js = NaN;
	for (let t = 0.01; t < tf + 1; t += 1e-3) {
		if (t >= tf) (inp.intent.air1.closed = true), (inp.relays.air1.wire = 'cut');
		const o = M.step(s, inp, 1e-3);
		if (!o.INT && isNaN(js)) js = t - tf;
	}
	check(`fault ${tf} s after power-up: delay, JS vs ngspice`, near(js, sp, 0.02), `ngspice ${sp.toFixed(3)} s, JS ${js.toFixed(3)} s, settled RC ${(M.TAU_DELAY * Math.log(5 / 3.5)).toFixed(3)} s`);
}
{
	// Power cycle: off for 50 ms re-initialises (PRE and CLR go low again).
	const { m } = await spice(latchScenario({ wiper: 3.5, power: [[0.01, true], [1.5, false], [1.55, true]], tEnd: 2.5 }));
	const reinit = m.PRE.some((e) => e.up && e.t > 1.55) && m.CLR.some((e) => e.up && e.t > 1.55);
	check('50 ms power cycle: PRE and CLR go low and come back (re-initialised)', reinit);
}
for (const [vreset, flashes] of [
	[0.5, true],
	[1.0, false],
]) {
	const { m } = await spice(redScenario({ dclink: 3.5, vreset }));
	check(`red light, RESET threshold ${vreset} V: ${flashes ? 'flashes' : 'stuck off'}`, flashes ? m.flashes >= 3 : m.flashes === 0, `${m.flashes} flashes, period ${(m.period * 1000).toFixed(0)} ms, RESET low ${m.resetLow.toFixed(2)} V`);
	const s = M.createState(), inp = M.defaultInputs();
	inp.dclink.hv = true;
	inp.vreset = vreset;
	let n = 0, prev = false;
	for (let t = 0; t < 1; t += 1e-3) {
		const o = M.step(s, inp, 1e-3);
		if (o.red && !prev) n++;
		prev = o.red;
	}
	check(`red light, RESET threshold ${vreset} V: JS model agrees`, flashes ? Math.abs(n - m.flashes) <= 1 : n <= 1, `JS ${n} flashes`);
}
{
	const { m } = await spice(redScenario({ dclink: 3.5, vreset: 0.5 }));
	const period = M.TAU_555_UP * Math.log(2) + M.TAU_555_DOWN * Math.log(2);
	check('555 period: ngspice matches the RC formula', near(m.period, period, 0.01), `ngspice ${(m.period * 1000).toFixed(0)} ms, RC ${(period * 1000).toFixed(0)} ms`);
}

// Every guided tour: what each step says the TSAL shows is what the car + TSAL models give.
{
	const C = await import('../lab/sim/car.js');
	const { TOURS, runTour } = await import('../lab/sim/tours.js');
	for (const id of Object.keys(TOURS)) {
		const r = runTour(id), s = M.createState(), inp = M.defaultInputs(), steps = r.tour.steps;
		let out, red = false;
		const bad = [];
		const look = (k) => {
			const got = { green: out.green, red, INT: out.INT };
			for (const [x, v] of Object.entries(steps[k].expect)) if (got[x] !== v) bad.push(`${steps[k].say}: ${x} ${got[x]}`);
		};
		r.tick(0);
		const total = steps.reduce((a, x) => a + x.wait, 0) + 2.5;
		for (let t = 0; t < total; t += 1e-3) {
			const prev = r.step;
			if (r.tick(1e-3)) (look(prev), (red = false));
			C.stepCar(r.car, 1e-3);
			C.carInputs(r.car, inp);
			out = M.step(s, inp, 1e-3);
			red ||= out.red;
		}
		look(r.step);
		check(`tour "${id}": the TSAL does what the text says`, !bad.length, bad.join(', '));
	}
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
