// The article's schematic and PCB figures, generated from the KiCad files so they can't drift
// from the board.
//
//   npm run figures
//
// 1. kicad-cli exports the schematic (and the two copper layers) as SVG. kicad-cli is taken from
//    PATH, else from the KiCad Flatpak (org.kicad.KiCad).
// 2. Each block of lab/blocks.json (a rectangle in schematic millimetres) becomes
//    docs/article/blocks/<id>.webp (what the article shows) and <id>-full.webp (twice as sharp,
//    for "open full size"). The whole sheet goes to docs/schematic.svg.
// 3. dossier/*.md: every <!-- figure:<id> --> marker is replaced by the figure, a link to the
//    lab on that block (or, while there is no lab, to its full size image). Running it again rewrites
//    the same figures in place, so a second run changes nothing.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import sharp from 'sharp';

const ROOT = join(dirname(new URL(import.meta.url).pathname), '..');
const SCH = join(ROOT, 'kicad/TSAL.kicad_sch');
const PCB = join(ROOT, 'kicad/TSAL.kicad_pcb');
const OUT = join(ROOT, 'docs/article/blocks');
const { blocks, lab } = JSON.parse(await readFile(join(ROOT, 'lab/blocks.json'), 'utf8'));
const WIDTH = 1600; // px of the widest figure
const MARGIN = 2; // mm around each block

function kicadCli(args) {
	const tries = [['kicad-cli', args], ['flatpak', ['run', '--command=kicad-cli', `--filesystem=${ROOT}`, 'org.kicad.KiCad', ...args]]];
	for (const [cmd, a] of tries) {
		try {
			return execFileSync(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
		} catch (e) {
			if (e.code !== 'ENOENT') throw new Error(`${cmd} ${a.join(' ')}\n${e.stderr ?? e.message}`);
		}
	}
	throw new Error('kicad-cli not found: install KiCad 8+ (or the org.kicad.KiCad Flatpak)');
}

// Inside the project folder, so the Flatpak sandbox can write there.
const tmp = mkdtempSync(join(ROOT, '.figures-'));
try {
	kicadCli(['sch', 'export', 'svg', '--exclude-drawing-sheet', '--no-background-color', '-o', tmp, SCH]);
	// Without the export date KiCad puts in <title>, a second run changes nothing.
	const sheet = (await readFile(join(tmp, 'TSAL.svg'), 'utf8')).replace(/(<title>SVG Image created as TSAL.svg) date [^<]*<\/title>/, '$1</title>');
	kicadCli(['pcb', 'export', 'svg', '--layers', 'F.Cu,B.Cu,Edge.Cuts,F.Silkscreen', '--mode-single', '--fit-page-to-board', '--exclude-drawing-sheet', '-o', join(tmp, 'pcb.svg'), PCB]);
	const pcb = await readFile(join(tmp, 'pcb.svg'), 'utf8');

	await rm(OUT, { recursive: true, force: true });
	await mkdir(OUT, { recursive: true });

	// The sheet's viewBox maps millimetres to its own units.
	const [vx, vy, vw, vh] = sheet.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
	const mmW = parseFloat(sheet.match(/width="([\d.]+)mm"/)[1]);
	const k = vw / mmW;

	for (const b of blocks) {
		const [x0, y0, x1, y1] = b.rect;
		const box = [vx + (x0 - MARGIN) * k, vy + (y0 - MARGIN) * k, (x1 - x0 + 2 * MARGIN) * k, (y1 - y0 + 2 * MARGIN) * k];
		const framed = sheet
			.replace(/viewBox="[^"]+"/, `viewBox="${box.join(' ')}"`)
			.replace(/width="[\d.]+mm"/, `width="${(box[2] / k).toFixed(2)}mm"`)
			.replace(/height="[\d.]+mm"/, `height="${(box[3] / k).toFixed(2)}mm"`);
		// What the article shows, and a sharper one for "open full size".
		const px = Math.round(Math.min(WIDTH, (x1 - x0) * 14));
		for (const [name, width, density] of [[`${b.id}.webp`, px, 300], [`${b.id}-full.webp`, px * 2, 600]])
			await sharp(Buffer.from(framed), { density, limitInputPixels: false }).resize({ width }).flatten({ background: '#ffffff' }).webp({ quality: 88 }).toFile(join(OUT, name));
	}
	// The whole sheet, exported by KiCad, to read it without KiCad.
	await writeFile(join(ROOT, 'docs/schematic.svg'), sheet);
	await sharp(Buffer.from(pcb), { density: 300 }).resize({ width: WIDTH }).flatten({ background: '#10141c' }).webp({ quality: 88 }).toFile(join(OUT, 'pcb.webp'));
} finally {
	await rm(tmp, { recursive: true, force: true });
}

// The markers in the articles. A figure already written is found again by its marker comment.
const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));
byId.pcb = { id: 'pcb', caption: { en: 'Both copper layers: top in red, bottom in blue (mostly the ground pour)', fr: 'Les deux couches de cuivre : dessus en rouge, dessous en bleu (surtout le plan de masse)', ja: '両面の銅層：表は赤、裏は青（ほとんどがグラウンドのベタ）' } };
const OPEN = { en: 'Open in the lab', fr: 'Ouvrir dans le labo', ja: 'ラボで開く' };
const ZOOM = { en: 'Open full size', fr: 'Ouvrir en grand', ja: '原寸で開く' };
for (const locale of ['en', 'fr', 'ja']) {
	const file = join(ROOT, 'dossier', `${locale}.md`);
	let md;
	try {
		md = await readFile(file, 'utf8');
	} catch {
		continue;
	}
	md = md.replace(/<!-- figure:([a-z0-9-]+) -->(?:\n<figure class="tsal-fig"[\s\S]*?<\/figure>)?/g, (all, id) => {
		const b = byId[id];
		if (!b) throw new Error(`${locale}.md: unknown figure "${id}"`);
		const caption = b.caption?.[locale] ?? b.caption?.en ?? '';
		const inLab = lab && b.lab !== false && id !== 'pcb';
		// Absolute site paths: pull-sources rewrites <img src> but not <a href>. The image links to
		// its full size (the site opens it in a pop-up); the lab link, when there is a lab, comes after.
		const full = `/lab/tsal/docs/article/blocks/${id}${id === 'pcb' ? '' : '-full'}.webp`;
		const links = [`<a href="${full}">${ZOOM[locale]} ▶</a>`];
		if (inLab) links.push(`<a href="${lab}?lang=${locale}#block=${id}">${OPEN[locale]} ▶</a>`);
		return `<!-- figure:${id} -->
<figure class="tsal-fig" id="fig-${id}">
  <a href="${full}"><img src="../docs/article/blocks/${id}.webp" alt="${caption.replace(/"/g, '&quot;')}" loading="lazy" /></a>
  <figcaption>${caption} · ${links.join(' · ')}</figcaption>
</figure>`;
	});
	await writeFile(file, md);
}
console.log(`[figures] ${blocks.length} blocks + pcb → docs/article/blocks/`);
