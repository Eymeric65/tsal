// ngspice in a worker, so the page keeps running while it simulates.
// eecircuit-engine: ngspice compiled to WebAssembly (MIT), pinned, from jsdelivr.
import { tidy, MODEL_FILES } from './spice.js';

const ENGINE = 'https://cdn.jsdelivr.net/npm/eecircuit-engine@1.9.0/dist/eecircuit-engine.mjs';
let sim = null;
let lib = null;
let queue = Promise.resolve();

async function ready() {
	if (sim) return;
	postMessage({ status: 'loading' });
	const [{ Simulation }, files] = await Promise.all([
		import(ENGINE),
		Promise.all(MODEL_FILES.map((f) => fetch(new URL(`./models/${f}`, import.meta.url)).then((r) => r.text()))),
	]);
	lib = Object.fromEntries(MODEL_FILES.map((f, i) => [f, files[i]]));
	sim = new Simulation();
	await sim.start();
}

onmessage = ({ data: { id, netlist } }) => {
	// One simulation at a time: the engine is not re-entrant.
	queue = queue.then(async () => {
		try {
			await ready();
			postMessage({ id, status: 'running' });
			const t0 = performance.now();
			sim.setNetList(netlist.replace(/^\.include\s+(\S+)\s*$/gm, (_, f) => lib[f] ?? `* missing ${f}`));
			const r = await sim.runSim();
			const err = sim.getError().filter((e) => /abort|too small|error/i.test(e));
			if (err.length) throw new Error(err.slice(0, 3).join(' · '));
			postMessage({ id, result: tidy(r), seconds: (performance.now() - t0) / 1000 });
		} catch (e) {
			postMessage({ id, error: String(e.message ?? e) });
		}
	});
};
