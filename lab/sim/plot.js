// Lanes of traces on a canvas: one lane per signal, time across. Used by the live scope and by
// the ngspice results. Colours come from the page's CSS variables.

const css = (el, name, fallback) => getComputedStyle(el).getPropertyValue(name).trim() || fallback;

/**
 * lanes: [{ label, max, ref?, traces: [{ y: number[], color? }] }], x: number[] (seconds),
 * window: [t0, t1], marks: [{ t, label }] (vertical lines).
 */
export function drawLanes(canvas, { x, lanes, window: [t0, t1], marks = [] }) {
	const dpr = devicePixelRatio || 1;
	const w = canvas.clientWidth, h = canvas.clientHeight;
	if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
	}
	const g = canvas.getContext('2d');
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	g.clearRect(0, 0, w, h);
	const text = css(canvas, '--text', '#eee'), muted = css(canvas, '--muted', '#999'), border = css(canvas, '--border', '#333');
	const palette = [css(canvas, '--accent', 'steelblue'), css(canvas, '--accent-other', 'tomato'), css(canvas, '--lamp-green', '#4c4'), muted];
	const left = Math.min(150, w * 0.3), bottom = 18, laneH = (h - bottom) / lanes.length;
	const X = (t) => left + ((t - t0) / (t1 - t0)) * (w - left - 6);
	g.font = '11px ui-monospace, monospace';
	g.textBaseline = 'middle';
	lanes.forEach((lane, li) => {
		const top = li * laneH, y0 = top + laneH - 4, span = laneH - 10;
		const Y = (v) => y0 - (Math.max(0, Math.min(lane.max, v)) / lane.max) * span;
		// alternate bands, so a high trace is not read as the next lane's low one
		if (li % 2 === 0) {
			g.fillStyle = border;
			g.globalAlpha = 0.35;
			g.fillRect(0, top, w, laneH);
			g.globalAlpha = 1;
		}
		// "a · b · c" with one trace per name: each name in its trace's colour, as the legend
		const names = lane.label.split(' · ');
		let lx = 4;
		names.forEach((nm, k) => {
			const multi = names.length === lane.traces.length && names.length > 1;
			g.fillStyle = multi ? lane.traces[k].color ?? palette[k % palette.length] : text;
			g.fillText(nm, lx, top + laneH / 2);
			lx += g.measureText(nm).width;
			if (k < names.length - 1) (g.fillStyle = muted), g.fillText(' · ', lx, top + laneH / 2), (lx += g.measureText(' · ').width);
		});
		if (lane.ref != null) {
			g.strokeStyle = muted;
			g.setLineDash([3, 3]);
			g.beginPath();
			g.moveTo(left, Y(lane.ref));
			g.lineTo(w, Y(lane.ref));
			g.stroke();
			g.setLineDash([]);
		}
		lane.traces.forEach((tr, k) => {
			g.strokeStyle = tr.color ?? palette[k % palette.length];
			g.lineWidth = 1.5;
			g.beginPath();
			let started = false;
			// Skip points closer than a pixel: long ngspice results stay fast to draw.
			let lastX = -1;
			for (let i = 0; i < x.length; i++) {
				if (x[i] < t0 || x[i] > t1) continue;
				const px = X(x[i]);
				if (started && px - lastX < 0.5 && i < x.length - 1) continue;
				const py = Y(tr.y[i]);
				if (!started) g.moveTo(px, py), (started = true);
				else g.lineTo(px, py);
				lastX = px;
			}
			g.stroke();
		});
	});
	// time axis
	g.fillStyle = muted;
	const step = niceStep((t1 - t0) / 6);
	for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) {
		const px = X(t);
		g.fillRect(px, h - bottom, 1, 4);
		g.fillText(`${+t.toFixed(3)} s`, px + 3, h - bottom / 2 + 2);
	}
	for (const m of marks) {
		if (m.t < t0 || m.t > t1) continue;
		g.strokeStyle = palette[1];
		g.setLineDash([2, 4]);
		g.beginPath();
		g.moveTo(X(m.t), 0);
		g.lineTo(X(m.t), h - bottom);
		g.stroke();
		g.setLineDash([]);
		if (m.label) (g.fillStyle = palette[1]), g.fillText(m.label, X(m.t) + 3, 8);
	}
}

function niceStep(raw) {
	const p = 10 ** Math.floor(Math.log10(raw));
	for (const k of [1, 2, 5, 10]) if (raw <= k * p) return k * p;
	return 10 * p;
}
