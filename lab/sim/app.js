// The lab page. Left: the car simulation (tours, the car of car.js / carview.js, the board's
// reaction from model.js in real time) or the analog simulation (ngspice). Right, always shown:
// the schematic or the 3D board. Below,
// and three panes below: ngspice (spice.js in worker.js), the 3D board, the schematic.
import * as M from './model.js';
import { latchScenario, redScenario, edges } from './spice.js';
import { drawLanes } from './plot.js';
import { TEXT, lang, t } from './i18n.js';
import { defaultCar, stepCar, carInputs, RELAYS } from './car.js';
import { mountCar } from './carview.js';
import { TOURS, runTour } from './tours.js';
import { listSignals } from './signals.js';

const $ = (s) => document.querySelector(s);
const inp = M.defaultInputs();
let sim = M.createState();
let speed = 1;
let out = null;
let powerBackAt = null; // sim time at which a power cycle switches back on

// --- controls: the car ------------------------------------------------------------------------
const NAMES = { air1: 'AIR+', air2: 'AIR−', pre: 'Precharge' };
const controls = []; // redraw functions
let car = defaultCar();
let tour = null; // a running tour (tours.js)

function seg(el, options, get, set) {
	el.replaceChildren(
		...options.map(([v, key]) => {
			const b = document.createElement('button');
			b.dataset.v = String(v);
			b.dataset.t = key;
			b.onclick = () => (set(v), refresh());
			return b;
		})
	);
	controls.push(() => el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(get())))));
}
// A labelled <select> on obj[key]; obj is looked up again each time, since a tour replaces the car.
function pick(label, getObj, key, choices) {
	const r = document.createElement('label');
	r.className = 'row';
	const n = document.createElement('span');
	n.className = 'name';
	n.textContent = label;
	const s = document.createElement('select');
	for (const [v, tk] of choices) {
		const o = document.createElement('option');
		o.value = v;
		o.dataset.t = tk;
		s.append(o);
	}
	s.onchange = () => ((getObj()[key] = s.value), refresh());
	controls.push(() => ((s.value = getObj()[key]), s.classList.toggle('bad', getObj()[key] !== 'ok')));
	r.append(n, s);
	return r;
}
const WIRE = (...c) => c.map((v) => [v, { ok: 'wireOk', cut: 'wireCut', gnd: 'wireGnd', vcc: 'wireVcc' }[v]]);

const carView = mountCar(
	$('#carsvg'),
	(k) => ((car.cmd[k] = !car.cmd[k]), refresh()),
	() => ((car.plug = !car.plug), refresh()),
	t
);
seg($('#power'), [[true, 'on'], [false, 'off']], () => car.lv, (v) => ((car.lv = v), (powerBackAt = null)));
$('#cycle').onclick = () => {
	car.lv = false;
	powerBackAt = sim.t + 0.5;
	refresh();
};
for (const k of RELAYS) $('#relayFaults').append(pick(NAMES[k], () => car.relay, k, [['ok', 'relayOk'], ['welded', 'relayWelded'], ['stuck', 'relayStuck']]));
const SENSE = [['ok', 'senseOk'], ['low', 'senseLow'], ['high', 'senseHigh']];
$('#sensorFaults').append(pick('VoltageAIR (MES1)', () => car.vsense, 'fault', SENSE), pick('DC-link', () => car.dsense, 'fault', SENSE));
for (const k of RELAYS) {
	$('#cables').append(pick(`${NAMES[k]} · `, () => car.aux, k, WIRE('ok', 'cut', 'gnd')), pick(`${NAMES[k]} · `, () => car.intent, k, WIRE('ok', 'cut', 'gnd', 'vcc')));
}
$('#cables').append(pick('VoltageAIR', () => car.vsense, 'wire', WIRE('ok', 'cut', 'gnd', 'vcc')), pick('DC-link', () => car.dsense, 'wire', WIRE('ok', 'cut', 'gnd', 'vcc')));
// The cable rows say which cable they are: "AIR+ · aux. contact", "AIR+ · VCU intention".
controls.push(() => $('#cables').querySelectorAll('.row').forEach((r, i) => {
	const n = r.querySelector('.name');
	if (i < 6) n.textContent = `${NAMES[RELAYS[i >> 1]]} · ${t(i % 2 ? 'cIntent' : 'cAux')}`;
}));
controls.push(() => carView.update(car));

// --- tours -------------------------------------------------------------------------------------
function startTour(id) {
	tour = runTour(id);
	car = tour.car;
	inp.wiper = 1.5;
	sim = M.createState();
	Object.values(hist).forEach((a) => (a.length = 0));
	lastSample = -1;
	shownEvents = 0;
	$('#events').replaceChildren();
	powerBackAt = null;
	tour.tick(0);
	buildTours();
	refresh();
}
function stopTour() {
	tour = null;
	buildTours();
}
function buildTours() {
	$('#tourList').replaceChildren(
		...Object.entries(TOURS).map(([id, tr]) => {
			const b = document.createElement('button');
			b.className = 'btn';
			b.dataset.t = tr.key;
			b.textContent = t(tr.key);
			const on = tour?.tour === tr;
			b.setAttribute('aria-pressed', String(on));
			if (on) b.classList.add('primary');
			b.onclick = () => startTour(id);
			return b;
		})
	);
	$('#tourStop').hidden = !tour;
	drawStory();
}
function drawStory() {
	if (!tour) return void $('#story').replaceChildren();
	$('#story').replaceChildren(
		...tour.tour.steps.slice(0, tour.step + 1).map((st, i) => Object.assign(document.createElement('li'), { textContent: t(st.say), className: i === tour.step ? 'now' : '' }))
	);
}
$('#tourStop').onclick = stopTour;

const wiper = $('#wiper'), vreset = $('#vreset');
wiper.value = inp.wiper;
vreset.value = inp.vreset;
wiper.oninput = () => ((inp.wiper = +wiper.value), refresh());
vreset.oninput = () => ((inp.vreset = +vreset.value), refresh());
controls.push(() => {
	$('#wiperHelp').textContent = t('wiperHelp', { v: inp.wiper.toFixed(2), ms: Math.round(M.TAU_DELAY * Math.log(5 / inp.wiper) * 1000) });
	$('#vresetHelp').textContent = t('vresetHelp', { v: inp.vreset.toFixed(2), low: M.RESET_LOW.toFixed(2) });
});
seg($('#speed'), [[1, 'x1'], [0.25, 'x025']], () => speed, (v) => (speed = v));
TEXT.en.x1 = TEXT.fr.x1 = TEXT.ja.x1 = '×1';
TEXT.en.x025 = TEXT.fr.x025 = TEXT.ja.x025 = '×¼';

// LEDs
const ledEls = {};
for (const [ref, key] of M.LED_LIST) {
	const d = document.createElement('div');
	d.className = 'led';
	d.innerHTML = `<i></i><span><span data-t="${key}"></span> <b>${ref}</b></span>`;
	ledEls[ref] = d.querySelector('i');
	$('#leds').append(d);
}

// --- real-time loop ---------------------------------------------------------------------------
const HIST = 4; // seconds on the scope
const hist = { t: [], Int_log: [], PRE: [], CLR: [], c21: [], wiper: [], Int_del: [], INT: [], green: [], red: [] };
let lastSample = -1;
let shownEvents = 0;
let last = performance.now();

function frame(now) {
	const dt = Math.min(0.25, (now - last) / 1000) * speed;
	last = now;
	for (let k = 0; k < Math.round(dt / 1e-3); k++) {
		if (powerBackAt != null && sim.t >= powerBackAt) (car.lv = true), (powerBackAt = null), refresh();
		if (tour?.tick(1e-3)) drawStory(), refresh();
		stepCar(car, 1e-3);
		carInputs(car, inp);
		out = M.step(sim, inp, 1e-3);
		if (sim.t - lastSample >= 0.005) {
			lastSample = sim.t;
			const b = (x) => (x ? 5 : 0);
			hist.t.push(sim.t);
			hist.Int_log.push(b(out.powered && out.L.Int_log));
			hist.PRE.push(b(out.PRE));
			hist.CLR.push(b(out.CLR));
			hist.c21.push(out.c21);
			hist.wiper.push(inp.wiper);
			hist.Int_del.push(b(out.Int_del));
			hist.INT.push(b(out.INT));
			hist.green.push(b(out.green));
			hist.red.push(b(out.red));
			while (hist.t[0] < sim.t - HIST) for (const a of Object.values(hist)) a.shift();
		}
	}
	if (out) draw();
	requestAnimationFrame(frame);
}

function draw() {
	$('#lampGreen').classList.toggle('on', out.green);
	$('#lampRed').classList.toggle('on', out.red);
	for (const [ref, , lit] of M.leds(out)) {
		ledEls[ref].style.background = lit ? `color-mix(in oklab, var(--led) ${Math.round(30 + 70 * lit)}%, var(--neutral-800))` : '';
		ledEls[ref].style.boxShadow = lit ? `0 0 ${0.6 * lit}rem var(--led)` : '';
	}
	board3d?.update(out);
	carView.update(car);
	drawLanes($('#scope'), {
		x: hist.t,
		window: [Math.max(0, sim.t - HIST), Math.max(HIST, sim.t)],
		lanes: [
			{ label: 'Int_log', max: 5.5, traces: [{ y: hist.Int_log }] },
			{ label: 'PRE · CLR', max: 5.5, traces: [{ y: hist.PRE }, { y: hist.CLR }] },
			{ label: 'C21 · wiper', max: 5.5, traces: [{ y: hist.c21 }, { y: hist.wiper }] },
			{ label: 'Int_del', max: 5.5, traces: [{ y: hist.Int_del }] },
			{ label: 'INT', max: 5.5, traces: [{ y: hist.INT }] },
			{ label: t('green'), max: 5.5, traces: [{ y: hist.green, color: 'var(--lamp-green)' }] },
			{ label: t('red'), max: 5.5, traces: [{ y: hist.red }] },
		].map((l) => ({ ...l, traces: l.traces.map((tr) => ({ ...tr, color: tr.color?.startsWith('var') ? getComputedStyle(document.body).getPropertyValue('--lamp-green') : tr.color })) })),
	});
	whyList();
	controls.forEach((f) => f());
	if (sim.events.length !== shownEvents) {
		for (const e of sim.events.slice(shownEvents)) {
			const li = document.createElement('li');
			li.textContent = `${e.t.toFixed(3)} s · ${t(e.what)}`;
			$('#events').prepend(li);
		}
		shownEvents = sim.events.length;
	}
}

let lastWhy = '';
function whyList() {
	const items = [];
	const add = (key, vars, bad = false) => items.push([t(key, vars), bad]);
	if (!out.powered) add('rOff');
	else {
		const { n, L } = out;
		const closedList = Object.entries({ air1: n.AIR_1, air2: n.AIR_2, pre: n.PreCharge }).filter(([, v]) => v < M.TTL).map(([k]) => NAMES[k]);
		if (closedList.length) add('rRelays', { list: closedList.join(', ') });
		if (n.VoltageAIR <= M.TTL) add('rVehicle');
		const scsBad = Object.entries(L.scs).filter(([, ok]) => !ok).map(([k]) => k);
		if (scsBad.length) add('rScs', { list: scsBad.join(', ') }, true);
		if (!out.INT) add('rLatched', {}, true);
		else if (!L.Int_log) add(out.Int_del ? 'rFaultPending' : 'rFaultStart', { v: out.c21.toFixed(2) }, !out.Int_del);
		if (out.qRandom) add('rRandom', {}, true);
		if (out.green) add('rGreen');
		if (out.redEnabled) add(out.resetStuck ? 'rRedStuck' : 'rRedOn', { v: inp.vreset.toFixed(2), low: M.RESET_LOW.toFixed(2) }, out.resetStuck);
		else add('rRedNo', { v: n.DC_Link_In.toFixed(2) });
	}
	const key = JSON.stringify(items);
	if (key === lastWhy) return;
	lastWhy = key;
	$('#why').replaceChildren(...items.map(([s, bad]) => Object.assign(document.createElement('li'), { textContent: s, className: bad ? 'bad' : '' })));
}

function refresh() {
	controls.forEach((f) => f());
	lastWhy = '';
}

// --- ngspice pane -----------------------------------------------------------------------------
let worker = null, nextId = 1;
const pending = new Map();
function spice(netlist) {
	if (!worker) {
		worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
		worker.onmessage = ({ data }) => {
			if (data.status === 'loading') $('#spStatus').textContent = t('loading');
			else if (data.status === 'running') $('#spStatus').textContent = t('running');
			else if (pending.has(data.id)) pending.get(data.id)(data), pending.delete(data.id);
		};
	}
	const id = nextId++;
	return new Promise((resolve) => (pending.set(id, resolve), worker.postMessage({ id, netlist })));
}

// Replays a scenario in the JS model, to show it next to ngspice. fault: [[t, faulty]], power: [[t, on]].
function jsReplay({ wiper, power, fault, tEnd }) {
	const s = M.createState(), i = M.defaultInputs();
	i.wiper = wiper;
	let trip = NaN;
	for (let tt = 0; tt < tEnd; tt += 1e-3) {
		i.power = power.filter(([t0]) => t0 <= tt).at(-1)?.[1] ?? false;
		const f = fault.filter(([t0]) => t0 <= tt).at(-1)?.[1] ?? false;
		i.intent.air1.closed = f;
		i.relays.air1.wire = f ? 'cut' : 'ok';
		const o = M.step(s, i, 1e-3);
		if (o.powered && !o.INT && isNaN(trip)) trip = tt;
		if (o.INT) trip = NaN;
	}
	return trip;
}

const fx = (x) => (isNaN(x) ? '–' : x.toFixed(3));
const SCENARIOS = {
	latch: {
		key: 'scLatch',
		params: () => [['faultAtStart', 'check', !(out?.L.Int_log ?? true)], ['wiper', 'number', inp.wiper, 0.5, 4.5, 0.05]],
		build: (p) => {
			const fault = p.faultAtStart ? [[0, true]] : [];
			return { sc: latchScenario({ wiper: p.wiper, fault, tEnd: 2.5 }), replay: { wiper: p.wiper, power: [[0.01, true]], fault, tEnd: 2.5 } };
		},
	},
	delay: {
		key: 'scDelay',
		params: () => [['faultAt', 'number', 5, 0.5, 8, 0.1], ['wiper', 'number', inp.wiper, 0.5, 4.5, 0.05]],
		build: (p) => {
			const fault = [[p.faultAt, true]];
			return { sc: latchScenario({ wiper: p.wiper, fault, tEnd: p.faultAt + 1.2 }), replay: { wiper: p.wiper, power: [[0.01, true]], fault, tEnd: p.faultAt + 1.2 }, faultAt: p.faultAt };
		},
	},
	cycle: {
		key: 'scCycle',
		params: () => [['offFor', 'number', 50, 1, 3000, 1], ['wiper', 'number', inp.wiper, 0.5, 4.5, 0.05]],
		build: (p) => {
			// A fault trips the latch, goes away, then the LV supply is switched off and on.
			const off = p.offFor / 1000;
			const power = [[0.01, true], [2.5, false], [2.5 + off, true]];
			const fault = [[1.2, true], [1.8, false]];
			const tEnd = 2.5 + off + 1.5;
			return { sc: latchScenario({ wiper: p.wiper, power, fault, tEnd }), replay: { wiper: p.wiper, power, fault, tEnd }, marks: [{ t: 2.5, label: 'off' }, { t: 2.5 + off, label: 'on' }] };
		},
	},
	red: {
		key: 'scRed',
		params: () => [['dcLevel', 'number', inp.dclink.hv ? M.LEVELS.dclinkHV : 3.5, 0, 5, 0.1], ['vreset', 'number', inp.vreset, 0.3, 1.2, 0.01]],
		build: (p) => ({ sc: redScenario({ dclink: p.dcLevel, vreset: p.vreset }) }),
	},
};
let scenario = 'latch';
let paramVals = {};

function buildScenarioBar() {
	$('#scenarios').replaceChildren(
		...Object.entries(SCENARIOS).map(([id, s]) => {
			const b = document.createElement('button');
			b.className = 'btn';
			b.dataset.t = s.key;
			b.textContent = t(s.key);
			b.setAttribute('aria-pressed', String(id === scenario));
			if (id === scenario) b.classList.add('primary');
			b.onclick = () => ((scenario = id), buildScenarioBar(), buildParams());
			return b;
		})
	);
}
function scenarioInfo() {
	$('#scHelp').textContent = t(`${SCENARIOS[scenario].key}Help`);
	const defaults = Object.fromEntries(SCENARIOS[scenario].params().map(([k, , d]) => [k, d]));
	const lanes = SCENARIOS[scenario].build({ ...defaults, ...paramVals }).sc.lanes;
	listSignals($('#spSignals'), lanes.map((l) => l.label), lang(), showBlock);
}
function buildParams() {
	paramVals = {};
	$('#params').replaceChildren(
		...SCENARIOS[scenario].params().map(([key, type, def, min, max, stepv]) => {
			const l = document.createElement('label');
			const span = document.createElement('span');
			span.dataset.t = key;
			span.textContent = t(key);
			const i = document.createElement('input');
			i.type = type === 'check' ? 'checkbox' : 'number';
			if (type === 'check') i.checked = def;
			else Object.assign(i, { value: def, min, max, step: stepv });
			paramVals[key] = def;
			i.oninput = () => (paramVals[key] = type === 'check' ? i.checked : +i.value);
			l.append(span, i);
			return l;
		})
	);
	scenarioInfo();
}
$('#spRun').onclick = async () => {
	const s = SCENARIOS[scenario];
	const b = s.build(paramVals);
	$('#spRun').disabled = true;
	$('#spMeasure').textContent = '';
	const res = await spice(b.sc.netlist);
	$('#spRun').disabled = false;
	if (res.error) return void ($('#spStatus').textContent = t('fail', { e: res.error }));
	$('#spStatus').textContent = t('done', { s: res.seconds.toFixed(1) });
	const r = res.result;
	const lanes = b.sc.lanes.map((l) => ({
		label: l.label,
		max: l.max,
		ref: l.ref,
		traces: (l.keys ?? [l.key]).map((k) => ({ y: l.scale ? r.v[k].map((v) => v * l.scale) : r.v[k] })),
	}));
	drawLanes($('#spPlot'), { x: r.x, lanes, window: [0, r.x[r.x.length - 1]], marks: b.marks ?? (b.faultAt ? [{ t: b.faultAt, label: 'fault' }] : []) });
	const m = b.sc.measure(r);
	const lines = [];
	if (scenario === 'red') {
		lines.push(m.flashes ? t('mRed', { n: m.flashes, p: Math.round(m.period * 1000) || '–', low: m.resetLow.toFixed(2) }) : t('mRedNone', { low: m.resetLow.toFixed(2) }));
	} else {
		const clr = m.CLR.find((e) => e.up)?.t, pre = m.PRE.find((e) => e.up)?.t;
		lines.push(t('mPre', { clr: fx(clr), pre: fx(pre) }));
		const after = b.faultAt ?? (scenario === 'cycle' ? 2.5 : 0);
		const fall = m.INT.filter((e) => !e.up && e.t > (scenario === 'cycle' ? 0 : after)).map((e) => e.t);
		lines.push(fall.length ? t('mLatchAt', { t: fall.map(fx).join(', ') }) : t('mLatchNone'));
		if (scenario === 'delay' && fall.length) lines.push(t('mDelay', { d: Math.round((fall[0] - b.faultAt) * 1000), rc: Math.round(M.TAU_DELAY * Math.log(5 / paramVals.wiper) * 1000) }));
		if (scenario === 'cycle') lines.push(t(m.intEnd ? 'mCycleClear' : 'mCycleKept'));
		if (b.replay && scenario !== 'cycle') {
			const js = jsReplay(b.replay);
			lines.push(t('mJs', { r: isNaN(js) ? t('mJsNever') : t('mJsAt', { t: fx(js) }) }));
		}
	}
	$('#spMeasure').replaceChildren(...lines.map((l) => Object.assign(document.createElement('div'), { textContent: l })));
};

// --- tabs, 3D, schematic ----------------------------------------------------------------------
let board3d = null;
const schematic = import('./schematic.js').then((m) => m.mount($('#sch'), $('#blockbar'), t));
function openTab(group, id) {
	document.querySelectorAll(`[role=tab][data-group=${group}]`).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
	document.querySelectorAll(`[role=tabpanel][data-group=${group}]`).forEach((p) => (p.hidden = p.id !== `${group}-${id}`));
	if (group === 'mode') refresh();
}
document.querySelectorAll('[role=tab]').forEach((b) => (b.onclick = () => openTab(b.dataset.group, b.dataset.tab)));
$('#load3d').onclick = async () => {
	$('#load3d').disabled = true;
	try {
		const m = await import('./board3d.js');
		board3d = await m.mount($('#three'));
	} catch (err) {
		// Say it instead of leaving a dead button (old browser, no WebGL, blocked CDN).
		console.error(err);
		$('#load3d').disabled = false;
		$('#three').append(Object.assign(document.createElement('p'), { className: 'help', textContent: `${t('load3dFail')} ${err.message ?? err}` }));
	}
};
/** Shows a block of lab/blocks.json on the schematic (from a signal name or a #block= link). */
async function showBlock(id) {
	openTab('view', 'sch');
	(await schematic).focus(id);
	const v = $('.viewer');
	if (v.getBoundingClientRect().bottom < 0 || v.getBoundingClientRect().top > innerHeight) v.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
const SCOPE_SIGNALS = () => ['Int_log', 'PRE · CLR', 'C21 · wiper', 'Int_del', 'INT', ['Green', t('green')], ['Red', t('red')]];

// #block=<id>: open the schematic on that block (links from the article's figures).
async function fromHash() {
	const id = new URLSearchParams(location.hash.slice(1)).get('block');
	if (!id) return;
	await showBlock(id);
}
addEventListener('hashchange', fromHash);

// --- language ---------------------------------------------------------------------------------
function translate() {
	document.documentElement.lang = lang();
	document.querySelectorAll('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t)));
	document.title = `${t('title')} · TSAL`;
	listSignals($('#scopeSignals'), SCOPE_SIGNALS(), lang(), showBlock);
	scenarioInfo();
	refresh();
}
addEventListener('cq-lang', (e) => {
	if (TEXT[e.detail?.lang]) {
		e.preventDefault();
		document.documentElement.lang = e.detail.lang;
		translate();
		schematic?.then((s) => s.translate());
		buildTours();
	}
});

translate();
buildTours();
buildScenarioBar();
buildParams();
openTab('mode', 'car');
openTab('view', 'sch');
fromHash();
requestAnimationFrame(frame);
