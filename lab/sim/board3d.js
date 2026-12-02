// The 3D board: board.glb.gz (exported by scripts/board.mjs from the KiCad PCB), three.js.
// The LEDs light up with the simulation; the two lamp connectors (J5 green, J9 red) get a glow.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { leds } from './model.js';

export async function mount(el) {
	// Served gzipped (10 MB -> 1.3 MB): unpack it here, whatever the server does with .glb.
	// (If the server already sent it with Content-Encoding: gzip, the bytes arrive unpacked.)
	let buf = await (await fetch(new URL('./board.glb.gz', import.meta.url))).arrayBuffer();
	const head = new Uint8Array(buf, 0, 2);
	if (head[0] === 0x1f && head[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
	const gltf = await new GLTFLoader().parseAsync(buf, '');

	const renderer = new THREE.WebGLRenderer({ antialias: true });
	renderer.setPixelRatio(Math.min(2, devicePixelRatio));
	el.replaceChildren(renderer.domElement);
	const scene = new THREE.Scene();
	scene.background = new THREE.Color(getComputedStyle(el).getPropertyValue('--bg').trim() || '#111');
	scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 2.2));
	const sun = new THREE.DirectionalLight(0xffffff, 2.5);
	sun.position.set(1, 2, 1.5);
	scene.add(sun);

	const board = gltf.scene;
	scene.add(board);
	const box = new THREE.Box3().setFromObject(board);
	const size = box.getSize(new THREE.Vector3());
	const center = box.getCenter(new THREE.Vector3());
	const span = Math.max(size.x, size.y, size.z);

	const camera = new THREE.PerspectiveCamera(35, 1, span / 100, span * 50);
	// KiCad's glTF is Y-up with the board in the X-Z plane: look from above, a bit tilted.
	const up = size.y < size.z ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
	camera.up.set(0, up.y ? 0 : 1, up.y ? -1 : 0);
	camera.position.copy(center).addScaledVector(up, span * 2.1).add(new THREE.Vector3(0, up.y ? 0 : -span * 0.9, up.y ? span * 0.9 : 0));
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.target.copy(center);
	controls.enableDamping = true;

	// Glows on the parts the simulation drives.
	const glows = new Map();
	const glowTex = (() => {
		const c = document.createElement('canvas');
		c.width = c.height = 64;
		const g = c.getContext('2d');
		const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
		grad.addColorStop(0, 'rgba(255,255,255,1)');
		grad.addColorStop(0.3, 'rgba(255,255,255,0.6)');
		grad.addColorStop(1, 'rgba(255,255,255,0)');
		g.fillStyle = grad;
		g.fillRect(0, 0, 64, 64);
		return new THREE.CanvasTexture(c);
	})();
	const addGlow = (ref, color, scale) => {
		const node = board.getObjectByName(ref);
		if (!node) return;
		const b = new THREE.Box3().setFromObject(node);
		const p = b.getCenter(new THREE.Vector3());
		const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
		s.position.copy(p).addScaledVector(up, b.getSize(new THREE.Vector3()).dot(up) / 2 + span * 0.004);
		s.scale.setScalar(span * scale);
		scene.add(s);
		glows.set(ref, s);
	};
	for (let i = 1; i <= 11; i++) addGlow(`D${i}`, 0xff4a2a, 0.06);
	addGlow('J5', 0x3fd47a, 0.22);
	addGlow('J9', 0xff4a2a, 0.22);

	const resize = () => {
		const w = el.clientWidth, h = el.clientHeight;
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
	};
	new ResizeObserver(resize).observe(el);
	resize();
	let visible = true;
	new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(el);
	renderer.setAnimationLoop(() => {
		if (!visible) return;
		controls.update();
		renderer.render(scene, camera);
	});

	return {
		update(o) {
			for (const [ref, , lit] of leds(o)) glows.get(ref) && (glows.get(ref).material.opacity = lit);
			glows.get('J5') && (glows.get('J5').material.opacity = o.green ? 1 : 0);
			glows.get('J9') && (glows.get('J9').material.opacity = o.red ? 1 : 0);
		},
	};
}
