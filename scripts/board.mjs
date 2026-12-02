// The lab's 3D board, generated from the KiCad PCB.
//
//   npm run board
//
// The PCB points at 3D models I never put in the repo (vendor STEP files from my old library)
// and at KiCad 6/8 library paths. This script copies the PCB to a temporary folder, points every
// footprint at the standard KiCad model of the same package, then:
//   - kicad-cli pcb export glb  -> lab/sim/board.glb.gz (copper, pads, silkscreen, solder mask,
//     parts), gzipped: 10 MB -> 1.3 MB, the page unpacks it
// The page finds the parts to light up (LEDs, J5, J9) by their names in the GLB.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, statSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const ROOT = join(dirname(new URL(import.meta.url).pathname), '..');
const PCB = join(ROOT, 'kicad/TSAL.kicad_pcb');
const OUT = join(ROOT, 'lab/sim');

// footprint -> standard KiCad model (relative to the 3D library), for the models I don't ship.
const LIB = '${KICAD10_3DMODEL_DIR}';
const SUBST = {
	'EPSA:3296Y1223LF': 'Potentiometer_THT.3dshapes/Potentiometer_Bourns_3296Y_Vertical.step',
	'EPSA:CAPC2012X130N': 'Capacitor_SMD.3dshapes/C_0805_2012Metric.step',
	'EPSA:MOLEX_22-11-2022': 'Connector_Molex.3dshapes/Molex_KK-254_AE-6410-02A_1x02_P2.54mm_Vertical.step',
	'EPSA:MOLEX_22-11-2032': 'Connector_Molex.3dshapes/Molex_KK-254_AE-6410-03A_1x03_P2.54mm_Vertical.step',
	'EPSA:MOLEX_22-11-2042': 'Connector_Molex.3dshapes/Molex_KK-254_AE-6410-04A_1x04_P2.54mm_Vertical.step',
	'EPSA:RESC3216X70N': 'Resistor_SMD.3dshapes/R_1206_3216Metric.step',
	'EPSA:SOIC127P600X175-14N': 'Package_SO.3dshapes/SOIC-14_3.9x8.7mm_P1.27mm.step',
	'EPSA:SOIC127P600X175-8N': 'Package_SO.3dshapes/SOIC-8_3.9x4.9mm_P1.27mm.step',
	'EPSA:SOT95P237X112-3N': 'Package_TO_SOT_SMD.3dshapes/SOT-23-3.step',
	'EPSA:SOT95P280X145-5N': 'Package_TO_SOT_SMD.3dshapes/SOT-23-5.step',
	'EPSA:TSR-2': 'Converter_DCDC.3dshapes/Converter_DCDC_TRACO_TSR-1_THT.step',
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
		b = b.replace(/\(model "[^"]+"[\s\S]*?\n\t\t\)/, `(model "${LIB}/${SUBST[name]}"\n\t\t\t(offset (xyz 0 0 0))\n\t\t\t(scale (xyz 1 1 1))\n\t\t\t(rotate (xyz 0 0 0))\n\t\t)`);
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

const gz = gzipSync(readFileSync(glb), { level: 9 });
writeFileSync(join(OUT, 'board.glb.gz'), gz);
console.log(`board.glb ${(statSync(glb).size / 1e6).toFixed(1)} MB -> board.glb.gz ${(gz.length / 1e6).toFixed(2)} MB`);
rmSync(tmp, { recursive: true });
