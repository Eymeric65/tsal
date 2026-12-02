// Guided tours: what to do in the car, step by step. Each step waits `wait` seconds of simulated
// time after the previous one, then changes the car and shows its text (i18n key `say`).
// `expect` is what the TSAL should show at the end of the step; tests/lab.test.mjs checks it.
import { defaultCar } from './car.js';

const cmd = (o) => (car) => Object.assign(car.cmd, o);
const ALL_OPEN = { air1: false, air2: false, pre: false };

// The normal start of the tractive system, the one every tour builds on.
const precharge = [
	{ wait: 1.5, say: 'tPre', act: cmd({ air1: true, pre: true }), expect: { green: false, red: true, INT: true } },
	{ wait: 2.5, say: 'tAirMinus', act: cmd({ air2: true }), expect: { green: false, red: true, INT: true } },
	{ wait: 0.5, say: 'tPreOff', act: cmd({ pre: false }), expect: { green: false, red: true, INT: true } },
];

export const TOURS = {
	normal: {
		key: 'tourNormal',
		steps: [
			{ wait: 0, say: 'tRest', act: () => {}, expect: { green: true, red: false, INT: true } },
			...precharge,
			{ wait: 3, say: 'tShutdown', act: cmd(ALL_OPEN), expect: { red: true, INT: true } },
			{ wait: 3.5, say: 'tDischarged', act: () => {}, expect: { green: true, red: false, INT: true } },
		],
	},
	stuck: {
		key: 'tourStuck',
		steps: [
			{ wait: 0, say: 'tStuck', act: (c) => (c.relay.air1 = 'stuck'), expect: { green: true, INT: true } },
			{ wait: 1.5, say: 'tStuckCmd', act: cmd({ air1: true, pre: true }), expect: { green: false, red: false, INT: false } },
			{ wait: 2, say: 'tStuckOpen', act: cmd(ALL_OPEN), expect: { green: false, INT: false } },
			{ wait: 2, say: 'tFixCycle', act: (c) => ((c.relay.air1 = 'ok'), (c.lv = false)), expect: { green: false } },
			{ wait: 0.5, say: 'tLvOn', act: (c) => (c.lv = true), expect: {} },
			{ wait: 2, say: 'tBack', act: () => {}, expect: { green: true, INT: true } },
		],
	},
	welded: {
		key: 'tourWelded',
		steps: [
			{ wait: 0, say: 'tWelded', act: (c) => (c.relay.air2 = 'welded'), expect: { green: false, red: false, INT: true } },
			{ wait: 3, say: 'tWeldedWhy', act: () => {}, expect: { green: false, INT: true } },
		],
	},
	blind: {
		key: 'tourBlind',
		steps: [
			{ wait: 0, say: 'tBlind', act: (c) => (c.vsense.fault = 'low'), expect: { green: true, INT: true } },
			{ wait: 1.5, say: 'tBlindPre', act: cmd({ air1: true, pre: true }), expect: { green: false, red: true, INT: false } },
			{ wait: 2, say: 'tBlindOpen', act: cmd(ALL_OPEN), expect: { green: false, INT: false } },
		],
	},
	cut: {
		key: 'tourCut',
		steps: [
			{ wait: 0, say: 'tCut', act: (c) => (c.vsense.wire = 'cut'), expect: { green: false, INT: true } },
			{ wait: 2, say: 'tCutFix', act: (c) => (c.vsense.wire = 'ok'), expect: {} },
			{ wait: 1, say: 'tCutBack', act: () => {}, expect: { green: true, INT: true } },
		],
	},
	startup: {
		key: 'tourStartup',
		steps: [
			{ wait: 0, say: 'tStartOff', act: (c) => ((c.lv = false), (c.relay.air1 = 'stuck'), cmd({ air1: true, pre: true })(c)), expect: {} },
			{ wait: 1, say: 'tStartOn', act: (c) => (c.lv = true), expect: {} },
			{ wait: 2, say: 'tStartLatched', act: () => {}, expect: { green: false, INT: false } },
			{ wait: 0.5, say: 'tStartStop', act: cmd(ALL_OPEN), expect: {} },
			{ wait: 2, say: 'tStartStill', act: () => {}, expect: { green: false, INT: false } },
		],
	},
};

/** Starts a tour: a fresh car, then step(car, t) returns the index of the step being shown. */
export function runTour(id) {
	const tour = TOURS[id];
	const car = defaultCar();
	let i = -1, next = 0, elapsed = 0;
	return {
		car,
		tour,
		/** Advance by dt seconds; returns true when a new step started. */
		tick(dt) {
			elapsed += dt;
			let moved = false;
			while (i + 1 < tour.steps.length && elapsed >= next) {
				i++;
				tour.steps[i].act(car);
				next += tour.steps[i + 1]?.wait ?? Infinity;
				moved = true;
			}
			return moved;
		},
		get step() {
			return i;
		},
	};
}
