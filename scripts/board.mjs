// The lab's 3D board, generated from the KiCad PCB.
//
//   npm run board
//
// The PCB points at 3D models I never put in the repo (vendor STEP files from my old library)
// and at KiCad 6/8 library paths. This script copies the PCB to a temporary folder, points every
// footprint at the standard KiCad model of the same package, then:
//   - kicad-cli pcb export glb  -> lab/sim/board.glb.gz (copper, pads, silkscreen, solder mask,
//     parts), gzipped: 4 MB -> 1.3 MB, the page unpacks it
//   - the parts are merged by material (15 000 draw calls -> ~20) and simplified (220 000
//     triangles -> 120 000); the LEDs and the lamp connectors stay separate
// The page finds the parts to light up (LEDs, J5, J9) by their names in the GLB.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, statSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { dedup, flatten, join as joinMeshes, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

// Parts the page looks up by name (glows): they stay separate meshes, everything else is merged.
// BOARD_DEBUG=RV1,PS1 keeps more parts by name, to check where their models land.
const KEEP = new Set([...Array.from({ length: 11 }, (_, i) => `D${i + 1}`), 'J5', 'J9', ...(process.env.BOARD_DEBUG ?? '').split(',').filter(Boolean)]);

const ROOT = join(dirname(new URL(import.meta.url).pathname), '..');
const PCB = join(ROOT, 'kicad/TSAL.kicad_pcb');
const OUT = join(ROOT, 'lab/sim');

// footprint -> standard KiCad model (relative to the 3D library), for the models I don't ship.
// A string when my footprint has the same origin and orientation as KiCad's; otherwise
// { model, rot, offset }: KiCad's model rotate z (degrees, clockwise seen from the top) and offset
// (mm, y up) that put the pins of KiCad's footprint on the pads of mine (found by matching the pad
// positions of both footprints, then checked on the GLB).
const LIB = '${KICAD10_3DMODEL_DIR}';
const SUBST = {
	'EPSA:3296Y1223LF': { model: 'Potentiometer_THT.3dshapes/Potentiometer_Bourns_3296Y_Vertical.step', rot: 90, offset: [0, 0] },
	'EPSA:CAPC2012X130N': 'Capacitor_SMD.3dshapes/C_0805_2012Metric.step',
	'EPSA:MOLEX_22-11-2022': 'Connector_Molex.3dshapes/Molex_KK-254_AE-6410-02A_1x02_P2.54mm_Vertical.step',
	'EPSA:MOLEX_22-11-2032': 'Connector_Molex.3dshapes/Molex_KK-254_AE-6410-03A_1x03_P2.54mm_Vertical.step',
	'EPSA:MOLEX_22-11-2042': { model: 'Connector_Molex.3dshapes/Molex_KK-254_AE-6410-04A_1x04_P2.54mm_Vertical.step', rot: 0, offset: [-3.81, 0] },
	'EPSA:RESC3216X70N': 'Resistor_SMD.3dshapes/R_1206_3216Metric.step',
	'EPSA:SOIC127P600X175-14N': 'Package_SO.3dshapes/SOIC-14_3.9x8.7mm_P1.27mm.step',
	'EPSA:SOIC127P600X175-8N': 'Package_SO.3dshapes/SOIC-8_3.9x4.9mm_P1.27mm.step',
	'EPSA:SOT95P237X112-3N': 'Package_TO_SOT_SMD.3dshapes/SOT-23-3.step',
	'EPSA:SOT95P280X145-5N': 'Package_TO_SOT_SMD.3dshapes/SOT-23-5.step',
	'EPSA:TSR-2': { model: 'Converter_DCDC.3dshapes/Converter_DCDC_TRACO_TSR-1_THT.step', rot: 0, offset: [4.5, -3.89] },
};

function kicadCli(args, dirs) {
	const fs = dirs.map((d) => `--filesystem=${d}`);
	const tries = [['kicad-cli', args], ['flatpak', ['run', '--command=kicad-cli', ...fs, 'org.kicad.KiCad', ...args]]];
	for (const [cmd, a] of tries) {
		try {
			return execFileSync(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
		} catch (e) {
			if (e.code !== 'ENOENT') throw new Error(`${cmd} ${a.join(' ')}\n${e.stderr ?? e.message}`);
		}
	}
	throw new Error('kicad-cli not found: install KiCad 8+ (or the org.kicad.KiCad Flatpak)');
}

let pcb = await readFile(PCB, 'utf8');
// Each footprint is a top-level "\t(footprint ..." block: rewrite its model.
pcb = pcb.replace(/\n\t\(footprint "([^"]+)"([\s\S]*?)(?=\n\t\((?:footprint|gr_|segment|via|zone|arc|group|embedded|generated)|\n\)\s*$)/g, (all, name, body) => {
	let b = body.replace(/\(model "\$\{KICAD[68]_3DMODEL_DIR\}\/([^"]+)\.wrl"/g, `(model "${LIB}/$1.step"`);
	if (SUBST[name]) {
		// The vendor model's offset and rotation were for that model: the standard one is centred.
		const { model, rot = 0, offset: [x, y] = [0, 0] } = typeof SUBST[name] === 'string' ? { model: SUBST[name] } : SUBST[name];
		b = b.replace(/\(model "[^"]+"[\s\S]*?\n\t\t\)/, `(model "${LIB}/${model}"\n\t\t\t(offset (xyz ${x} ${y} 0))\n\t\t\t(scale (xyz 1 1 1))\n\t\t\t(rotate (xyz 0 0 ${rot}))\n\t\t)`);
	}
	return `\n\t(footprint "${name}"${b}`;
});

const tmp = mkdtempSync(join(tmpdir(), 'tsal-board-'));
const tmpPcb = join(tmp, 'TSAL.kicad_pcb');
await writeFile(tmpPcb, pcb);
await copyFile(join(ROOT, 'kicad/TSAL.kicad_pro'), join(tmp, 'TSAL.kicad_pro'));
await mkdir(OUT, { recursive: true });

const glb = join(tmp, 'board.glb');
const log = kicadCli(['pcb', 'export', 'glb', '-f', '--subst-models', '--include-tracks', '--include-pads', '--include-silkscreen', '--include-soldermask', '-o', glb, tmpPcb], [tmp]);
const missing = [...log.matchAll(/Could not add 3D model for ([^.]+)\./g)].map((m) => m[1]);
if (missing.length) console.warn(`no 3D model for: ${missing.join(', ')}`);

// KiCad writes one primitive per face set of every part: ~15 000 draw calls, too slow for a
// laptop. Merge everything that shares a material, except the parts in KEEP.
const io = new NodeIO();
const doc = await io.read(glb);
const before = doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0);
// A part is a named node whose meshes sit in unnamed sub-nodes. Note them for the KEEP parts,
// flatten the tree (every mesh node under the scene, in board coordinates), then gather each
// KEEP part's meshes back under one group of its name: join() merges within each group.
const parts = new Map();
for (const node of doc.getRoot().listNodes()) {
	if (!KEEP.has(node.getName())) continue;
	const meshes = [];
	node.traverse((n) => n.getMesh() && meshes.push(n));
	parts.set(node.getName(), meshes);
}
await doc.transform(flatten());
const scene = doc.getRoot().listScenes()[0];
for (const node of doc.getRoot().listNodes()) node.setName('');
for (const [ref, meshes] of parts) {
	const group = doc.createNode(ref);
	scene.addChild(group);
	for (const n of meshes) group.addChild(n);
}
await doc.transform(dedup(), joinMeshes(), weld(), prune());
// The STEP models are tessellated finely (round pins, fillets): ~220 000 triangles. Simplify to
// a 0.02 mm error, invisible at this scale, and the board turns smoothly on weak GPUs too.
const tris = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
const trisBefore = tris();
await MeshoptSimplifier.ready;
await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: 0, error: 0.02 / 1000 / 0.07, lockBorder: false }), prune());
console.log(`triangles: ${trisBefore} -> ${tris()}`);
// Name the board's layers for the page: KiCad exports the silkscreen 90% opaque and the solder
// mask 83%, and the mask, blended over it, washed the silkscreen out. The page draws the
// silkscreen opaque, on top.
for (const m of doc.getRoot().listMaterials()) {
	const [r, g, b, a] = m.getBaseColorFactor();
	if (a < 1 && r > 0.95 && g > 0.95 && b > 0.95) m.setName('silkscreen').setAlphaMode('OPAQUE').setBaseColorFactor([r, g, b, 1]);
	else if (a < 1) m.setName('soldermask');
}
await doc.transform(dedup());
const after = doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0);
console.log(`primitives: ${before} -> ${after}`);
const packed = await io.writeBinary(doc);

const gz = gzipSync(packed, { level: 9 });
writeFileSync(join(OUT, 'board.glb.gz'), gz);
console.log(`board.glb ${(packed.length / 1e6).toFixed(1)} MB -> board.glb.gz ${(gz.length / 1e6).toFixed(2)} MB`);
rmSync(tmp, { recursive: true });
