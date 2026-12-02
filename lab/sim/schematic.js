// The schematic pane: docs/schematic.svg (exported by KiCad) shown as an image, moved with a
// CSS transform (the GPU does it, no re-layout while dragging). Blocks from lab/blocks.json.
const SHEET_MM = 419.989; // A3 width, the sheet's SVG width
const BASE = 3000; // layout width in px: sharp up to about 3x zoom on a wide screen

export async function mount(viewport, bar, t) {
	const { blocks } = await (await fetch(new URL('../blocks.json', import.meta.url))).json();
	const layer = document.createElement('div');
	layer.style.cssText = `position:absolute;left:0;top:0;transform-origin:0 0;width:${BASE}px`;
	const img = new Image();
	img.alt = 'TSAL V2.0 schematic';
	img.draggable = false;
	img.style.width = `${BASE}px`;
	img.src = new URL('../../docs/schematic.svg', import.meta.url).href;
	const mark = document.createElement('div');
	mark.className = 'mark';
	mark.hidden = true;
	layer.append(img, mark);
	viewport.append(layer);
	await img.decode().catch(() => {});
	const pxPerMm = BASE / SHEET_MM;
	const sheetH = (img.naturalHeight / img.naturalWidth) * BASE;

	let k = 1, x = 0, y = 0;
	const apply = () => (layer.style.transform = `translate(${x}px, ${y}px) scale(${k})`);
	const fit = (rx, ry, rw, rh) => {
		const W = viewport.clientWidth, H = viewport.clientHeight;
		k = Math.min(W / rw, H / rh) * 0.92;
		x = (W - rw * k) / 2 - rx * k;
		y = (H - rh * k) / 2 - ry * k;
		apply();
	};
	const whole = () => ((mark.hidden = true), fit(0, 0, BASE, sheetH), press(null));
	const zoomAt = (cx, cy, f) => {
		const nk = Math.min(4, Math.max(0.1, k * f));
		x = cx - ((cx - x) * nk) / k;
		y = cy - ((cy - y) * nk) / k;
		k = nk;
		apply();
	};

	viewport.addEventListener('wheel', (e) => {
		e.preventDefault();
		const r = viewport.getBoundingClientRect();
		zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
	}, { passive: false });
	const pts = new Map();
	let pinch = 0;
	viewport.addEventListener('pointerdown', (e) => {
		viewport.setPointerCapture(e.pointerId);
		pts.set(e.pointerId, [e.clientX, e.clientY]);
		viewport.classList.add('dragging');
	});
	viewport.addEventListener('pointermove', (e) => {
		if (!pts.has(e.pointerId)) return;
		const [px, py] = pts.get(e.pointerId);
		pts.set(e.pointerId, [e.clientX, e.clientY]);
		if (pts.size === 2) {
			const [[ax, ay], [bx, by]] = [...pts.values()];
			const d = Math.hypot(ax - bx, ay - by);
			const r = viewport.getBoundingClientRect();
			if (pinch) zoomAt((ax + bx) / 2 - r.left, (ay + by) / 2 - r.top, d / pinch);
			pinch = d;
		} else {
			x += e.clientX - px;
			y += e.clientY - py;
			apply();
		}
	});
	const up = (e) => {
		pts.delete(e.pointerId);
		pinch = 0;
		if (!pts.size) viewport.classList.remove('dragging');
	};
	viewport.addEventListener('pointerup', up);
	viewport.addEventListener('pointercancel', up);

	const buttons = new Map();
	const press = (id) => buttons.forEach((b, bid) => b.setAttribute('aria-pressed', String(bid === id)));
	function focus(id) {
		const b = blocks.find((q) => q.id === id);
		if (!b) return whole();
		const [x0, y0, x1, y1] = b.rect.map((v) => v * pxPerMm);
		Object.assign(mark.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
		mark.hidden = false;
		fit(x0, y0, x1 - x0, y1 - y0);
		press(id);
	}
	function translate() {
		const l = document.documentElement.lang;
		buttons.forEach((btn, id) => (btn.textContent = id ? blocks.find((q) => q.id === id).caption[l] ?? id : t('whole')));
	}
	for (const id of [null, ...blocks.map((b) => b.id)]) {
		const btn = document.createElement('button');
		btn.onclick = () => (id ? focus(id) : whole());
		buttons.set(id, btn);
		bar.append(btn);
	}
	translate();
	whole();
	return { focus, translate };
}
