// The car's HV side as a drawing, after the TSAC figure of the article. Click a relay to send the
// VCU command, click the HV connector to (un)plug it. update(car) redraws contacts and voltages.
import { closed, HV } from './car.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
	const e = document.createElementNS(NS, tag);
	for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
	parent?.append(e);
	return e;
};
const line = (p, x1, y1, x2, y2, cls = '') => el('line', { x1, y1, x2, y2, class: cls }, p);
const text = (p, x, y, s, cls = '', anchor = 'middle') => Object.assign(el('text', { x, y, class: cls, 'text-anchor': anchor }, p), { textContent: s });

// Relay contacts: pivot, closed end; the blade swings up when open.
const CONTACTS = { air1: [140, 70, 185], pre: [165, 165, 205], air2: [140, 220, 185] };
const NAMES = { air1: 'AIR+', air2: 'AIR−', pre: 'Precharge' };

export function mountCar(host, onRelay, onPlug, t) {
	const svg = el('svg', { viewBox: '0 0 570 275', class: 'carsvg', role: 'img' });
	host.replaceChildren(svg);
	el('rect', { x: 8, y: 22, width: 358, height: 246, class: 'box dashed' }, svg);
	text(svg, 16, 36, 'TSAC', 'small', 'start');
	el('rect', { x: 452, y: 22, width: 110, height: 246, class: 'box' }, svg);
	const tInv = text(svg, 507, 36, '', 'small');

	// battery
	el('rect', { x: 22, y: 60, width: 50, height: 170, class: 'battery' }, svg);
	text(svg, 47, 140, `${HV.vbat} V`, 'small');
	const tBat = text(svg, 47, 155, '', 'tiny');
	text(svg, 47, 75, '+', 'small');
	text(svg, 47, 224, '−', 'small');

	const hot = {}; // wires coloured by voltage
	const wire = (key, ...pts) => {
		const g = hot[key] ?? (hot[key] = el('g', {}, svg));
		for (let i = 0; i < pts.length - 1; i++) line(g, ...pts[i], ...pts[i + 1], 'wire');
	};
	// battery side: always at battery voltage
	wire('bat', [72, 70], [100, 70]);
	el('rect', { x: 100, y: 65, width: 22, height: 10, class: 'part' }, svg); // fuse
	wire('bat', [122, 70], [140, 70]);
	wire('batm', [72, 220], [140, 220]);
	wire('batm', [110, 220], [110, 165], [120, 165]);
	el('rect', { x: 120, y: 158, width: 30, height: 14, class: 'part' }, svg); // R1
	text(svg, 135, 186, 'R1 4k7', 'tiny');
	wire('batm', [150, 165], [165, 165]);
	// vehicle side bus (TSAC) and the precharge return
	wire('bus', [185, 70], [352, 70]);
	wire('busm', [185, 220], [352, 220]);
	wire('busm', [205, 165], [215, 165], [215, 220]);
	// MES1: VoltageAIR
	wire('bus', [262, 70], [262, 127]);
	wire('busm', [262, 163], [262, 220]);
	el('circle', { cx: 262, cy: 145, r: 18, class: 'part' }, svg);
	text(svg, 262, 150, 'V', 'small');
	text(svg, 290, 120, 'MES1', 'tiny', 'start');
	const tBus = text(svg, 290, 150, '', 'value', 'start');
	text(svg, 290, 132, 'VoltageAIR', 'tiny', 'start');
	// HV connector and cable to the inverter
	const plug = el('g', { class: 'clickable', tabindex: 0, role: 'button' }, svg);
	el('rect', { x: 352, y: 52, width: 28, height: 186, class: 'connector' }, plug);
	const tPlug = text(plug, 366, 252, '', 'tiny');
	plug.addEventListener('click', onPlug);
	plug.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPlug()));
	wire('dc', [380, 70], [510, 70], [510, 135]);
	wire('dcm', [380, 220], [510, 220], [510, 157]);
	line(svg, 490, 137, 530, 137, 'plate');
	line(svg, 490, 155, 530, 155, 'plate');
	text(svg, 507, 186, 'DC-link', 'tiny');
	const tDc = text(svg, 507, 202, '', 'value');
	const plugGap = [];

	// relays: contact blade + a button above for the VCU command
	const blades = {}, buttons = {}, faults = {};
	for (const [k, [x, y, x2]] of Object.entries(CONTACTS)) {
		el('circle', { cx: x, cy: y, r: 2.5, class: 'dot' }, svg);
		el('circle', { cx: x2, cy: y, r: 2.5, class: 'dot' }, svg);
		blades[k] = line(svg, x, y, x2, y, 'blade');
		const by = k === 'air2' ? y + 14 : y - 36;
		const g = el('g', { class: 'clickable relaybtn', tabindex: 0, role: 'button' }, svg);
		el('rect', { x: x - 22, y: by, width: 92, height: 20, rx: 3 }, g);
		buttons[k] = text(g, x + 24, by + 14, '', 'btnlabel');
		g.addEventListener('click', () => onRelay(k));
		g.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onRelay(k)));
		faults[k] = text(svg, x2 + 6, y - 4, '', 'fault', 'start');
	}

	return {
		update(car) {
			for (const [k, [x, y, x2]] of Object.entries(CONTACTS)) {
				const c = closed(car, k);
				blades[k].setAttribute('x2', c ? x2 : x2 - 6);
				blades[k].setAttribute('y2', c ? y : y - 16);
				buttons[k].textContent = `${NAMES[k]} · ${car.cmd[k] ? t('closed') : t('open')}`;
				buttons[k].parentNode.classList.toggle('on', car.cmd[k]);
				faults[k].textContent = car.relay[k] === 'ok' ? '' : t(car.relay[k] === 'welded' ? 'fWelded' : 'fStuck');
			}
			const shade = (key, v) => hot[key].setAttribute('class', v > HV.threshold ? 'live' : v > 5 ? 'warm' : 'dead');
			shade('bat', HV.vbat);
			shade('batm', HV.vbat);
			shade('bus', car.vBus);
			shade('busm', car.vBus);
			shade('dc', car.vDc);
			shade('dcm', car.vDc);
			tBus.textContent = `${Math.round(car.vBus)} V`;
			tDc.textContent = `${Math.round(car.vDc)} V`;
			tInv.textContent = t('inverter');
			tBat.textContent = t('battery');
			tPlug.textContent = car.plug ? t('plugged') : t('unplugged');
			plug.classList.toggle('off', !car.plug);
			plugGap.forEach((l) => l.setAttribute('visibility', car.plug ? 'visible' : 'hidden'));
		},
	};
}
