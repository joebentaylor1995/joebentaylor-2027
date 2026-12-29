import * as THREE from 'three/webgpu';
import {
	pass,
	uniform,
	screenUV,
	screenCoordinate,
	vec2,
	vec3,
	vec4,
	float,
	Fn,
	Loop,
	mix,
	clamp,
	step,
	abs,
	max,
	fract,
	dot,
	positionLocal,
	normalize,
	getViewPosition,
	getScreenPosition,
	interleavedGradientNoise,
	select,
	atan,
	exp,
	pow,
	If,
	Break,
	reflect,
	texture,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { onBytes, tex } from './files.js';
import * as T from './track.js';
import * as W from './world.js';
import { buildPlaces, cullPlaces } from './places.js';
const { smoothstep } = W;
import { makeCar, dress, Drive, C } from './car.js';
import { FX, buildJets, SC } from './fx.js';
import { Sound } from './audio.js';
import { buildAgents } from './agents.js';
import { QTE } from './qte.js';
import { Pulse, KILL, placeCores } from './pulse.js';
import { buildHer, loadHer } from './witch.js';
import { loadAscii } from './ascii.js';
import { Boss, loadHand, FROM, TO } from './boss.js';
import { Weather, KINDS } from './weather.js';
import { Replay, Film } from './replay.js';
import * as Bd from './board.js';
import * as Sc from './scores.js';
import * as Ga from './garage.js';
import { loadArlo, buildArlo, buildRunner, wear } from './arlo.js';
import { Balls, Bark, balls, placeBalls } from './balls.js';
import { Haunt } from './haunt.js';
import { Guide } from './guide.js';
import { Flock } from './life.js';
import { PU, buildGate } from './gate.js';
import { Cells, cells, placeCells } from './cells.js';
import { Web, loadLost } from './web.js';
import { Tiny } from './tiny.js';
import { Horde, ITEMS, loadProps } from './horde.js';
import { D as DK, loadHome, buildHome, homeSky, homeSun, fogHome, roadX, roadY, bearing, slope } from './home.js';

const $ = id => document.getElementById(id),
	{ U } = W,
	TEST = __HOOKS__ && !!window.__test;
const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 1,
	calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
if (touch) document.body.classList.add('touch');
// the menu
const KEYS = touch
	? [
			['Thumb', 'Slide on the left to steer. The car drives itself.'],
			['Drift', 'Hold in tight bends. Once it sparks, let go for a burst of speed.'],
			[
				'Boost',
				'Refills by itself. Gold arrows fill it at once. In Horde you have to find one first. Outruns every agent.',
			],
			['Pulse', 'Deletes agents beside you, once you have picked up a charge.'],
			['Red', 'It lunges. Tap anywhere before the ring closes.'],
			['Amber', 'It brakes in front. Boost through it.'],
			['Pink', 'It drops holes. Steer round them.'],
			[
				'Her',
				'When her hand is stuck in the road, boost past the wrist. A pulse right then sets Arlo off, and hits twice as hard.',
			],
			[
				'Arlo',
				'One bark: come this way. Two: look out, that side. If you see two of him, only the real one barks and shows in the wet road.',
			],
			['Balls', 'Tennis balls add a little boost and earn him new collars.'],
			[
				'Horde',
				'Smash the blue crates, then tap the button to use what you get. Blue holes are yours, pink ones are theirs.',
			],
		]
	: [
			['← →', 'Steer'],
			['↑ ↓', 'Go and brake. WASD works too'],
			['Space', 'Slide. Once it sparks, let go for a burst of speed'],
			['Shift', 'Boost. Refills by itself, and gold arrows fill it at once. In Horde you have to find one first'],
			['E', 'Shockwave, once you have picked up a charge'],
			['B', 'Look behind'],
			['C', 'Change camera'],
			['R', 'Back on the road'],
			['P', 'Pause'],
			['Red', 'Lunges at you. Steer into it, or click, before the ring closes'],
			['Amber', 'Brakes in front. Boost through it'],
			['Pink', 'Drops holes. Steer round them'],
			[
				'Her',
				'When her hand is stuck in the road, boost past the wrist. A shockwave right then sets Arlo off, and hits twice as hard',
			],
			[
				'Arlo',
				'One bark: come this way. Two: look out, that side. If you see two of him, only the real one barks and shows in the wet road',
			],
			['Balls', 'Tennis balls add a little boost and earn him new collars'],
			[
				'Horde',
				'Smash the blue crates, then press E to use what you get. Blue holes are yours, pink ones are theirs',
			],
		];
$('how').innerHTML = KEYS.map(
	([k, t]) =>
		`<div><dt>${k
			.split(' ')
			.map(
				q =>
					`<span class="chip"${{ Red: ' style="background:#ff4a3d;color:#fff"', Amber: ' style="background:#ffb020"', Pink: ' style="background:#ff5fc4"' }[k] || ''}>${q}</span>`
			)
			.join('')}</dt><dd>${t}</dd></div>`
).join('');
$('credit').innerHTML =
	'<a href="https://sketchfab.com/3d-models/porshe-taycan-c6004141452e4d3ab048bf0fee52666d">Porshe Taycan</a> by Mikhail Hamanovich, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, simplified, recoloured and re-tyred. <a href="https://sketchfab.com/3d-models/tesla-model-y-2021-c0a86cac582d4b33aba0fb1b1912d970">Tesla Model Y 2021</a> by 763468712, CC BY 4.0, simplified and recoloured. Trees from <a href="https://github.com/dgreenheck/ez-tree">EZ-Tree</a> (MIT). Scans from <a href="https://polyhaven.com">Poly Haven</a> (CC0) and <a href="https://github.com/BabylonJS/Assets">Babylon.js Assets</a> (CC BY 4.0). Music: Locked In, New Year, New Me (Remix), UberEats and Goodbye. Voice, face and sound effects made with ImagineArt.';
const sheet = (b, id) => {
	const e = $(id),
		shut = e.querySelector('.shut');
	$(b).onclick = () => {
		e.classList.add('on');
		shut.focus({ preventScroll: true });
	};
	shut.onclick = () => {
		e.classList.remove('on');
		$(b).focus({ preventScroll: true });
	};
	e.onclick = q => {
		if (q.target === e) shut.onclick();
	};
};
sheet('tKeys', 'sKeys');
sheet('tAbout', 'sAbout');
sheet('tDay', 'sDay');
sheet('tTop', 'sTop');
sheet('tGar', 'sGar');
sheet('tSnd', 'sSnd');
const goText = t => {
	$('goT').textContent = t;
};

// ---------- renderer ----------
const Ld = window.__load,
	stage = (p, t) => Ld?.set(p, t);
onBytes((got, all) =>
	stage(
		0.12 + 0.6 * Math.min(1, got / all),
		`Loading the world, ${(got / 1e6).toFixed(1)} of ${(all / 1e6).toFixed(1)} MB`
	)
);
const tick = () => 0;
const renderer = new THREE.WebGPURenderer({
	canvas: $('view'),
	antialias: !window.__phone,
	powerPreference: 'high-performance',
	forceWebGL: window.__tier > 2,
});
{
	const was = renderer.onDeviceLost;
	renderer.onDeviceLost = i => {
		console.error('Graphics device lost', i?.message || i?.reason || '');
		if (i?.reason === 'destroyed') return;
		Promise.resolve().finally(() => Ld?.lost());
	};
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(),
	cam = new THREE.PerspectiveCamera(58, 1, 0.25, 9000);
// each step down gives up the thing you would miss least
const LEVELS = [
	{ dpr: 0.7, blur: 0, ssr: 0, grass: 0.25, lod: 0.6 },
	{ dpr: 0.85, blur: 1, ssr: 0, grass: 0.4, lod: 0.75 },
	{ dpr: 1, blur: 1, ssr: 1, grass: 0.55, lod: 0.88 },
	{ dpr: 1.3, blur: 1, ssr: 1, grass: 0.72, lod: 1 },
	{ dpr: 1.7, blur: 1, ssr: 1, grass: 0.85, lod: 1.1 },
];
const tier = window.__tier || 0; // a phone spends its memory on sharpness instead of on edge smoothing: more pixels, each drawn once
if (touch)
	LEVELS.splice(
		0,
		5,
		...[
			[1, 0.35, 0.75],
			[1.35, 0.5, 0.85],
			[1.7, 0.62, 0.95],
			[2, 0.72, 1],
			[2.5, 0.8, 1.05],
		].map(([dpr, grass, lod]) => ({ dpr, grass, lod, blur: tier > 1 ? 0 : 1, ssr: tier > 1 ? 0 : 1 }))
	);
// a phone starts where its last good run left it. It only ever climbs between runs, never on the road
const shape = () => (innerWidth * innerHeight > 4e5 ? 'open' : 'shut'),
	QK = () => 'fetch-quality2-' + shape(),
	kept = () => {
		try {
			const k = JSON.parse(localStorage.getItem(QK()));
			return k && Date.now() - k.t < 2592e5 ? k : {};
		} catch {
			return {};
		}
	},
	stow = q => {
		try {
			localStorage.setItem(QK(), JSON.stringify({ ...q, t: Date.now() }));
		} catch {}
	};
// about a million pixels is what a recent phone has been seen to hold at 60, whatever the size of its screen
const guess = () => {
		let q = 1;
		for (let i = 1; i < LEVELS.length; i++)
			if (innerWidth * innerHeight * Math.min(devicePixelRatio, LEVELS[i].dpr) ** 2 < 1.1e6) q = i;
		return q;
	},
	first = () => (tier > 1 ? 0 : Math.min(TOPL, Math.max(0, kept().q ?? guess())));
let TOPL = touch ? [4, 2, 1, 0][tier] : 4,
	level = touch ? first() : 3,
	form = shape();

let car,
	fx,
	trees,
	grass,
	rocks,
	extras,
	places,
	terrain,
	water,
	gate,
	front,
	dark,
	agents,
	sky,
	sun,
	hemi,
	env,
	envDark,
	envLive,
	envAt = 0,
	look3 = () => 0,
	pipe,
	_;
const snd = new Sound(),
	P = new Drive(),
	qte = new QTE(touch);
let pulse,
	her,
	arlo,
	fake,
	runner,
	felt,
	bits,
	web,
	tiny,
	howl,
	guide,
	haunt,
	flock,
	wreck,
	jets,
	envRuin,
	boss,
	wx,
	rep,
	film;
P.assist = touch ? 0.68 : 0.55;
const G = {
	state: 'load',
	time: 0,
	run: 0,
	seen: 0,
	quake: 0,
	front: -130,
	gap: 130,
	close: 999,
	shake: 0,
	cam: 0,
	note: 0,
	fade: 0,
	out: false,
	back: false,
	arch: 0,
	integ: 0,
	dmg: 0,
	level: 1,
	slow: 1,
	cine: 0,
	vu: 0,
};
const CM = {
	w: uniform(new THREE.Matrix4()),
	pi: uniform(new THREE.Matrix4()),
	p: uniform(new THREE.Matrix4()),
	v: uniform(new THREE.Matrix4()),
	eye: uniform(new THREE.Vector3()),
	pv: uniform(new THREE.Matrix4()),
	car: uniform(new THREE.Matrix4()),
	amt: uniform(0),
	rect: uniform(new THREE.Vector4()),
	warm: uniform(1),
	rush: uniform(0),
	cap: uniform(0.045),
	ca: uniform(0),
	sun: uniform(new THREE.Vector3()),
	asp: uniform(1),
	tall: uniform(0),
	white: uniform(0),
	glitch: uniform(0),
	dark: uniform(0),
	ssr: uniform(1),
	small: uniform(1),
	dof: uniform(0),
	focus: uniform(8),
	lens: uniform(0),
	lo: uniform(new THREE.Vector3(1, 1, 1)),
	hi: uniform(new THREE.Vector3(1, 1, 1)),
	con: uniform(1),
};
// each place is finished like its own film: what the shadows lean towards, what the highlights lean towards, and how deep the contrast goes
const FILM = {
	valley: [[0.9, 0.99, 1.16], [1.07, 1.0, 0.92], 1.13],
	out: [[0.93, 1.0, 1.1], [1.07, 1.01, 0.92], 1.11],
};
const film_ = k => {
	const f = G.out ? FILM.out : FILM.valley;
	['lo', 'hi'].forEach((q, j) => {
		const v = CM[q].value;
		v.set(v.x + (f[j][0] - v.x) * k, v.y + (f[j][1] - v.y) * k, v.z + (f[j][2] - v.z) * k);
	});
	CM.con.value += (f[2] - CM.con.value) * k;
};

async function boot() {
	await renderer.init();
	if (!renderer.backend.isWebGPUBackend) console.info('WebGPU is not available here, running on WebGL 2');
	cam.coordinateSystem = renderer.coordinateSystem;
	const [, , , , smoke] = await Promise.all([
		W.loadWorld(tick),
		Promise.all([loadHome(), loadArlo(), loadLost()]).then(tick),
		Promise.all([loadHer(), loadHand(), loadAscii()]),
		buildAgents().then(a => {
			agents = a;
			tick();
		}),
		tex('smoke', 0, false).then(r => (tick(), r)),
		document.fonts?.load('600 40px "Barlow Condensed"').catch(() => 0),
	]);
	car = await makeCar();
	dress(car, Ga.wrapNow());
	scene.add(car.root);
	stage(0.74, 'Building the road');
	await pause();
	const dome = f => {
			const s = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
			s.colorNode = f(positionLocal).min(vec3(60));
			return s;
		},
		sg = new THREE.SphereGeometry(1, 48, 32),
		mats = { dusk: dome(W.liveSkyDusk), dark: dome(homeSky) };
	sky = new THREE.Mesh(sg, mats.dusk);
	sky.scale.setScalar(8000);
	sky.frustumCulled = false;
	sky.renderOrder = -10;
	sky.userData = mats;
	const pm = new THREE.PMREMGenerator(renderer),
		es = new THREE.Scene(),
		em = new THREE.Mesh(sg, mats.dusk);
	em.scale.setScalar(50);
	em.frustumCulled = false;
	es.add(em);
	const shot = (mt, renderTarget = null) => {
		em.material = mt;
		return pm.fromScene(es, 0, 0.1, 100, { renderTarget });
	};
	const ruin = dome(W.liveSkyDusk);
	U.decay.value = 0.72;
	env = shot(ruin);
	await pause();
	U.decay.value = 1.42;
	envRuin = shot(ruin);
	U.decay.value = 0.72;
	await pause();
	DK.box.value = 1;
	envDark = shot(mats.dark);
	DK.box.value = 0;
	await pause();
	envLive = shot(ruin);
	scene.environment = envLive.texture;
	scene.fogNode = W.fogAll(fogHome);
	// the sky everything reflects is one picture that is painted over when the world changes
	look3 = k => {
		if (k === envAt) return;
		envAt = k;
		const from = [env, envRuin, envDark][k].texture,
			to = envLive.texture,
			n = Math.round(Math.log2(envLive.width)) + 1,
			L = Math.min(n, to.mipmaps?.length || n);
		if (renderer.backend.isWebGPUBackend)
			for (let m = 0; m < L; m++) {
				const q = Math.max(1, envLive.width >> m);
				try {
					renderer.backend.copyTextureToTexture(
						from,
						to,
						new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(q, q, 6)),
						null,
						m,
						m
					);
				} catch (e) {
					console.warn(e);
					break;
				}
			}
		else {
			const d = U.decay.value;
			DK.box.value = 1;
			U.decay.value = k === 1 ? 1.42 : 0.72;
			shot([ruin, ruin, mats.dark][k], envLive);
			DK.box.value = 0;
			U.decay.value = d;
		}
	};
	scene.add(sky);
	sun = new THREE.DirectionalLight(0xfff0d6, 4.4);
	sun.castShadow = true;
	const sh = sun.shadow;
	sh.mapSize.setScalar(tier > 1 ? 768 : touch ? 1280 : 3072);
	Object.assign(sh.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 10, far: 420 });
	sh.camera.layers.enable(1);
	sh.bias = -0.0005;
	sh.normalBias = 0.06;
	scene.add(sun, sun.target);
	hemi = new THREE.HemisphereLight(0xbfdcff, 0x5a7032, 0.5);
	scene.add(hemi);
	await pause();
	terrain = W.buildTerrain();
	water = W.buildWater();
	scene.add(terrain, water);
	stage(0.78, 'Planting trees');
	await pause();
	trees = W.buildTrees();
	scene.add(trees);
	stage(0.82, 'Growing grass');
	await pause();
	grass = W.buildGrass(touch ? 0.5 : 1);
	rocks = W.buildRocks();
	extras = W.buildFurniture();
	places = buildPlaces(false, touch ? 0.6 : 1);
	scene.add(grass, rocks, extras, places);
	stage(0.85, 'Waking the agents');
	await pause();
	gate = buildGate(touch);
	front = W.buildFront(touch ? 0.5 : 1);
	dark = buildHome(touch ? 0.5 : 1, grass, !!window.__phone);
	scene.add(gate, front, dark, agents.grp);
	fx = new FX(scene, smoke, touch ? 0.55 : 1);
	pulse = new Pulse(scene);
	her = buildHer();
	wreck = W.buildWreck(touch ? 0.5 : 1);
	jets = buildJets();
	car.root.add(jets.g);
	scene.add(her.sheet.quad, wreck);
	arlo = buildArlo(touch ? 14 : 30);
	runner = buildRunner(touch ? 12 : 26);
	scene.add(arlo.g, runner.g);
	felt = new Balls(scene);
	bits = new Cells(scene);
	web = new Web(scene, touch);
	tiny = new Tiny(scene, web, touch);
	howl = new Bark(scene);
	wear(Ga.collar());
	flock = new Flock(touch ? 34 : 70);
	scene.add(flock.mesh);
	boss = new Boss(scene, fx);
	fake = buildArlo(touch ? 8 : 16);
	scene.add(fake.g);
	haunt = new Haunt(arlo, fake, runner, boss.hand);
	guide = new Guide(snd);
	wx = new Weather(scene, touch ? 0.55 : 1);
	rep = new Replay({ P, G, C, car, her, boss, agents, pulse, fx, snd, world, drops: wx.drops });
	film = new Film($('film'));
	film.size(innerWidth < innerHeight);
	scene.traverse(o => {
		for (const m of [].concat(o.material || []))
			if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
	}); // see-through things are drawn once, not back then front: half the shaders, and nothing here shows the difference
	post();
	size();
	addEventListener('resize', () => {
		if (touch && shape() !== form) {
			form = shape();
			TOPL = [4, 2, 1, 0][tier];
			G.up = 0;
			regrade(first());
		} else size();
	});
	reset();
	G.state = 'title';
	frame(0, true);
	stage(0.88, 'Preparing your graphics card');
	if (!TEST) {
		snd.preload();
		snd.fetch();
	}
	// draw everything once while loading, so no shader is compiled mid-drive
	if (!TEST || (__HOOKS__ && window.__warm)) {
		const load = t => p => stage(p, t);
		for (const l of W.lods) for (const v of l.levels) for (const x of v.me) x.count = Math.max(1, x.count);
		her.g.visible = boss.hand.visible = true;
		her.V.show.value = boss.hand.userData.show.value = 0.5;
		her.paint(renderer, cam);
		await settle();
		boss.hand.userData.paint(renderer, cam);
		await settle();
		const more = [sky.userData.dark].map(m => {
			const o = new THREE.Mesh(sky.geometry, m);
			o.renderOrder = -10;
			o.scale.copy(sky.scale);
			scene.add(o);
			return o;
		});
		await warm(0.88, 0.98, load('Preparing your graphics card'));
		more.forEach(o => scene.remove(o));
		her.reset();
		boss.reset(1);
		wx.reset(1);
		frame(0, true);
		if (touch && renderer.backend.isWebGPUBackend) pm.dispose();
		W.release();
		await rehearse(0.98, 0.985, load('Rehearsing the drive'));
		stage(0.985, 'Finding the best quality for you');
		await pause();
		await probe();
	}
	// only lift the curtain once real frames are on the screen
	if (TEST) window.__ready = true;
	else {
		let n = 0;
		await new Promise(k =>
			renderer.setAnimationLoop(t => {
				loop(t);
				if (++n === 4) k();
			})
		);
	}
	stage(1, 'Ready');
	G.raised = true;
	Ld?.done();
	if (!TEST) snd.early();
	$('go').disabled = false;
	goText('Drive');
	records();
	if (!touch) $('go').focus({ preventScroll: true });
}
const pause = () => new Promise(r => setTimeout(r)),
	settle = () => renderer.backend.device?.queue?.onSubmittedWorkDone?.() ?? pause();
// time a few real frames behind the loading screen, so the first corner is already at the right quality
// build every shader a few at a time, each drawn as a single triangle. All at once is fine for a computer, but a phone kills the page
async function warm(from, to, tell) {
	const all = [],
		undo = [],
		lit = o => {
			let y = false;
			o.traverse(q => (y ||= q.isLight));
			return y;
		},
		set = (o, k, v) => {
			undo.push([o, k, o[k]]);
			o[k] = v;
		};
	const walk = (o, up) => {
		const own = o.isMesh || o.isSprite || o.isPoints || o.isLine;
		if (!own && !o.visible) {
			if (lit(o)) return;
			set(o, 'visible', true);
		}
		const p = own ? [...up, o] : up;
		if (own) all.push(p);
		for (const c of o.children) walk(c, p);
	};
	walk(scene, []);
	const ranges = new Map();
	for (const p of all) {
		const o = p[p.length - 1],
			g = o.geometry;
		set(o, 'visible', false);
		set(o, 'frustumCulled', false);
		if (g && !ranges.has(g)) {
			ranges.set(g, [g.drawRange.start, g.drawRange.count]);
			g.setDrawRange(0, 3);
		}
	}
	const n = touch ? 3 : 12;
	for (let i = 0; i < all.length; i += n) {
		const now = all.slice(i, i + n).flat();
		for (const o of now) o.visible = true;
		pipe.render();
		await settle();
		for (const o of now) o.visible = false;
		tell(from + (to - from) * Math.min(1, (i + n) / all.length));
		await pause();
	}
	for (const [g, d] of ranges) g.setDrawRange(...d);
	for (const [o, k, v] of undo.reverse()) o[k] = v;
}
// a quick run past everything that turns up later, behind the loading screen. Phones finish preparing an object the first time it is really on
// screen, and the first agent or the first house was freezing the drive while they did
async function rehearse(from, to, tell) {
	const go = [
			[70, 0],
			[478, 0],
			[690, 1],
			[905, 0],
			[1320, 1],
			[1590, 0, 1],
			[2250, 1],
			[2520, 0, 2],
			[3040, 0],
			[3700, 0],
			[4320, 0],
		],
		hush = snd.hush,
		t0 = performance.now();
	snd.hush = true;
	for (let i = 0; i < go.length && performance.now() - t0 < (__HOOKS__ && window.__reh ? 1e9 : 15000); i++) {
		// a slow phone never waits long for this
		const [d, b, w] = go[i];
		reset();
		P.reset(d, b);
		P.launch(42);
		G.seen = d;
		G.front = d - 60;
		P.y = P.gy = T.groundAt(P.x, d, st());
		G.state = 'run';
		G.cut = true;
		G.note = 99;
		try {
			for (let k = 0; k < 2; k++)
				agents.spawn({ P, front: G.front, vd: 40, kind: k, hard: 0, S: st(), ev: () => 0 });
			agents.a.forEach((a, k) => {
				if (a.on) {
					a.d = d + 11 + k * 5;
					a.u = k ? -3 : 3;
					a.code = k ? 0.6 : 0;
					a.y = T.groundAt(T.xOf(a.u, a.d, a.b), a.d, st());
				}
			});
			if (w) {
				wx.k.rain = w === 1 ? 1 : 0;
				wx.k.night = w === 2 ? 1 : 0;
				wx.apply(1 / 60);
			}
			if (i === 1) {
				P.charge = 1;
				P.free = 1;
			}
			if (i === 3) {
				pulse.n = 1;
				zap();
			}
			if (i === go.length - 1) tiny.mG.visible = tiny.mW.visible = true;
			for (let k = 0; k < 8; k++) play(1 / 60);
			if (d > FROM && boss.on) {
				boss.t = 2;
				for (let k = 0; k < 150 && !(boss.st === 'raise' && boss.t > 0.4); k++) {
					P.s = 42;
					play(1 / 60);
				}
				boss.fling(P.x, P.y + 1, P.z - 14, 6, 0, 0);
				boss.draw();
			}
			if (__HOOKS__ && window.__reh)
				(__HOOKS__ && window.__reh).push([
					d,
					G.state,
					agents.a.filter(a => a.on).length,
					boss.st,
					boss.hand.visible,
				]);
			G.lod = true;
			frame(1 / 60);
			frame(1 / 60);
			pipe.render();
			await settle();
		} catch (e) {
			console.error(e);
		}
		tell(from + ((to - from) * (i + 1)) / (go.length + 1));
		await pause();
	}
	reset();
	G.state = 'title';
	world('dark');
	G.cut = true;
	try {
		frame(1 / 60);
		pipe.render();
		await settle();
	} catch (e) {
		console.error(e);
	}
	snd.hush = hush;
	reset();
	G.state = 'title';
	inp.boost = inp.drift = false;
	G.cut = G.lod = true;
	frame(0, true);
	await pause();
}
async function probe() {
	if (TEST || !renderer.backend.device) return;
	const go = async () => {
		pipe.render();
		await settle();
		await pause();
		let b = 1e9;
		for (let i = 0; i < 4; i++) {
			const t = performance.now();
			frame(0.016);
			pipe.render();
			await settle();
			b = Math.min(b, performance.now() - t);
			stage(0.985);
			if (b > 400) break;
		}
		return b;
	}; // the quickest of four, so a busy moment elsewhere is not held against this computer
	for (let i = 0, up = false; i < 5; i++) {
		const ms = await go();
		G.probe = ms;
		if (ms > 15 && level > 0) {
			setLevel(level - (ms > 34 && level > 1 ? 2 : 1));
			if (up || ms < 19) break;
		} else if (!touch && ms < 6.5 && level < TOPL && devicePixelRatio > LEVELS[level].dpr) {
			setLevel(level + 1);
			up = true;
		} else break;
	}
}

const TAPS = touch ? 8 : 12;
// ---------- image ----------
function post() {
	pipe = new THREE.RenderPipeline(renderer);
	const sp = pass(scene, cam),
		col = sp.getTextureNode(),
		dep = sp.getTextureNode('depth');
	const inCar = wp => {
		const l = CM.car.mul(vec4(wp, 1)).xyz; /* grass poking up round it is not the car */
		const low = max(
			select(abs(l.z).greaterThan(2.02), float(0.22), float(0.035)),
			select(abs(l.x).greaterThan(1.03), float(0.62), float(0))
		);
		return step(abs(l.x), 1.25)
			.mul(step(abs(l.z), 2.62))
			.mul(step(low, l.y))
			.mul(step(l.y, max(1.62, select(abs(l.x).lessThan(1.1).and(abs(l.z).lessThan(1.1)), CM.tall, float(0)))));
	};
	// drops on the lens: each one sits, swells, slides, and bends whatever is behind it
	const drops = (p0, k, seed) => {
		const p = p0.mul(vec2(CM.asp.mul(k), k)),
			sl = U.time.mul(0.055).mul(k * 0.22),
			g = vec2(p.x, p.y.sub(sl)),
			id = g.floor(),
			h = q =>
				fract(
					dot(id, vec2(127.1, 311.7))
						.add(q + seed)
						.sin()
						.mul(43758.5453)
				),
			life = fract(U.time.mul(h(1).mul(0.1).add(0.07)).add(h(2))),
			at = vec2(h(3), h(4).add(life.mul(-0.25)))
				.mul(0.5)
				.add(0.25),
			d = fract(g).sub(at).mul(vec2(1, 0.78)),
			rad = h(5)
				.mul(0.17)
				.add(0.05)
				.mul(smoothstep(0, 0.1, life))
				.mul(smoothstep(1, 0.72, life))
				.mul(step(h(6), 0.46))
				.toVar(),
			l = d.length(),
			inside = clamp(rad.sub(l).div(rad.mul(0.45).add(0.004)), 0, 1).mul(step(0.012, rad));
		return d.mul(inside).mul(-1.7 / k);
	};
	const lens = () => {
		const o = drops(screenUV, 7, 0);
		return (touch ? o : o.add(drops(screenUV, 13, 40))).mul(CM.lens);
	};
	const shift = () => {
		const row = screenUV.y.mul(46).floor(),
			t = U.time.mul(14).floor(),
			h = fract(row.mul(12.9898).add(t.mul(78.233)).sin().mul(43758.5));
		return screenUV.add(lens()).add(vec2(step(0.86, h).mul(h.sub(0.93)).mul(CM.glitch).mul(1.1), 0));
	};
	// camera motion blur from depth. The car itself stays sharp
	const blurred = Fn(() => {
		const c = shift().toVar(),
			vp = getViewPosition(c, dep.sample(c).r, CM.pi).toVar(),
			wp = CM.w.mul(vec4(vp, 1)).xyz.toVar();
		const was = getScreenPosition(CM.pv.mul(vec4(wp, 1)).xyz, CM.p),
			v = c
				.sub(was)
				.mul(CM.amt)
				.add(c.sub(vec2(0.5, 0.46)).mul(CM.rush).mul(0.075))
				.toVar();
		const l = v.length().max(1e-5);
		v.mulAssign(l.min(CM.cap).div(l));
		v.mulAssign(inCar(wp).oneMinus());
		const j = interleavedGradientNoise(screenCoordinate.xy),
			sum = vec3(0).toVar(),
			wt = vec3(0).toVar(),
			far = vp.z.negate().max(0.1),
			coc = clamp(abs(far.sub(CM.focus)).sub(CM.focus.mul(0.12)).max(0).div(far), 0, 1)
				.mul(CM.dof)
				.mul(0.0125)
				.toVar(); // out of focus: how wide a point spreads, from how far it is from what the lens is set to
		// each step along the blur carries a different colour, so fast edges split into a spectrum
		Loop(TAPS, ({ i }) => {
			const an = float(i).mul(2.39996).add(j.mul(6.2832)),
				q = c
					.sub(v.mul(float(i).add(j).div(TAPS)))
					.add(vec2(an.cos().div(CM.asp), an.sin()).mul(float(i).add(0.5).div(TAPS).sqrt()).mul(coc))
					.toVar();
			const inside = step(CM.rect.x, q.x)
				.mul(step(q.x, CM.rect.z))
				.mul(step(CM.rect.y, q.y))
				.mul(smoothstep(CM.rect.w, CM.rect.w.sub(0.05), q.y));
			const w = mix(1, 0.0005, inside.mul(step(l, 0.0004).oneMinus()).mul(inCar(wp).oneMinus())).toVar();
			const h = float(i).add(0.5).div(TAPS),
				sp = mix(vec3(1), vec3(h.oneMinus(), abs(h.mul(2).sub(1)).oneMinus(), h).mul(2), CM.ca).mul(w);
			sum.addAssign(col.sample(q).rgb.min(vec3(40)).mul(sp));
			wt.addAssign(sp);
		});
		return vec4(sum.div(wt), 1);
	});
	const SHAFT = touch ? 5 : 12,
		bl = bloom(col, 0.24, 0.55, 1.5);
	const grade = src =>
		Fn(() => {
			const e = screenUV.sub(0.5),
				r2 = dot(e, e),
				c = src.rgb.add(bl.rgb).toVar();
			// speed streaks
			const an = atan(e.y, e.x).mul(70),
				sd = fract(an.floor().mul(12.9898).add(U.time.mul(22).floor().mul(4.13)).sin().mul(43758.5)),
				ln = step(0.965, sd)
					.mul(smoothstep(0.5, 0.1, abs(fract(an).sub(0.5))))
					.mul(smoothstep(0.1, 0.34, r2));
			c.addAssign(vec3(0.55, 0.75, 1).mul(ln).mul(CM.rush).mul(0.55));
			// the lens, when you drive into the sun
			const sp = CM.sun.xy,
				see = Fn(() => {
					const v = float(0).toVar();
					for (const [x, y] of [
						[0, 0],
						[0.006, 0],
						[-0.006, 0],
						[0, 0.01],
						[0, -0.01],
					])
						v.addAssign(step(0.99999, dep.sample(clamp(sp.add(vec2(x, y)), 0.002, 0.998)).r));
					return v.div(5);
				})(),
				fl = see.mul(CM.sun.z).toVar(),
				qs = screenUV.sub(sp).mul(vec2(CM.asp, 1)).toVar(),
				ql = qs.length();
			c.addAssign(
				vec3(1.5, 0.85, 0.42)
					.mul(
						exp(ql.mul(-5.5))
							.mul(0.2)
							.add(
								exp(abs(qs.y).mul(-170))
									.mul(exp(abs(qs.x).mul(-2.6)))
									.mul(0.8)
							)
					)
					.mul(fl)
			);
			for (const [k, r, cl] of [
				[0.55, 0.035, [0.5, 0.32, 0.12]],
				[1.25, 0.09, [0.1, 0.22, 0.3]],
				[1.6, 0.05, [0.32, 0.16, 0.3]],
				[2.1, 0.15, [0.12, 0.16, 0.08]],
			]) {
				const g = screenUV
					.sub(mix(sp, vec2(1).sub(sp), k / 2))
					.mul(vec2(CM.asp, 1))
					.length();
				c.addAssign(
					vec3(...cl)
						.mul(smoothstep(r, r * 0.82, g))
						.mul(
							smoothstep(r * 0.3, r, g)
								.mul(0.8)
								.add(0.2)
						)
						.mul(fl)
						.mul(0.32)
				);
			} // shafts of light: how much open sky lies between this point and the sun
			{
				const jj = interleavedGradientNoise(screenCoordinate.xy),
					st = sp.sub(screenUV).div(SHAFT),
					sum = float(0).toVar();
				Loop(SHAFT, ({ i }) => {
					const h = float(i).add(jj),
						q = screenUV.add(st.mul(h));
					sum.addAssign(step(0.99999, dep.sample(clamp(q, 0.002, 0.998)).r).mul(h.div(SHAFT).oneMinus()));
				});
				c.addAssign(
					vec3(1.5, 0.92, 0.5)
						.mul(sum.div(SHAFT * 0.5))
						.mul(exp(ql.mul(-2.1)))
						.mul(fl.mul(0.6).add(CM.sun.z.mul(0.4)))
						.mul(0.19)
						.mul(U.night.mul(-0.72).add(1))
						.mul(smoothstep(0.0, 0.28, ql).mul(0.65).add(0.35))
				);
			}
			c.mulAssign(r2.mul(-0.62).add(1.05));
			{
				const l0 = dot(c, vec3(0.2126, 0.7152, 0.0722)).max(1e-4),
					s = pow(l0.div(0.3), CM.con.sub(1)).clamp(0.62, 1.04),
					m = smoothstep(0.04, 0.9, l0);
				c.mulAssign(s.mul(mix(CM.lo, CM.hi, m)));
			}
			const l = dot(c, vec3(0.2126, 0.7152, 0.0722));
			c.assign(mix(vec3(l), c, 1.12));
			c.assign(mix(c, vec3(l).mul(vec3(0.35, 0.95, 1.9)), CM.glitch.mul(smoothstep(0.12, 0.5, r2)).mul(0.8)));
			c.mulAssign(
				interleavedGradientNoise(screenCoordinate.xy.add(fract(U.time.mul(7.3)).mul(211).floor()))
					.sub(0.5)
					.mul(0.05)
					.add(1)
			);
			return vec4(mix(c, vec3(6, 5.2, 4.2), CM.white), 1);
		})();
	// reflections: from every wet patch of road, follow the mirrored line of sight until it lands on something already in the picture
	const mirror = src =>
		Fn(() => {
			const c = screenUV.toVar(),
				o = src.rgb.toVar(),
				z = dep.sample(c).r.toVar(),
				wp = CM.w.mul(vec4(getViewPosition(c, z, CM.pi), 1)).xyz.toVar(),
				dd = wp.z.negate(),
				pa = W.pathAt(dd).toVar(),
				u = abs(wp.x.sub(pa.x)).div(pa.y);
			const wetR = smoothstep(7.5, 6.9, u)
					.mul(
						smoothstep(0.55, 0.25, abs(wp.y.sub(pa.z).sub(W.jellyAt(wp))).div(CM.small.mul(0.85).add(0.15)))
					)
					.mul(W.wetness(wp)),
				nA = texture(W.assets.noise, wp.xz.mul(0.011)).level(0).z,
				nB = texture(W.assets.noise, wp.xz.mul(0.067)).level(0).z,
				wetD = smoothstep(0.47, 0.6, nA.mul(0.7).add(nB.mul(0.34))).mul(smoothstep(0.12, 0.05, abs(wp.y))),
				k = mix(wetR, wetD, CM.dark).mul(step(z, 0.99999)).mul(CM.ssr).toVar();
			If(k.greaterThan(0.03), () => {
				const V = normalize(wp.sub(CM.eye)).toVar(),
					rn = texture(W.assets.waN, wp.xz.mul(0.42).add(vec2(U.time.mul(0.09), U.time.mul(-0.07))))
						.level(0)
						.xy.mul(2)
						.sub(1)
						.mul(U.rain.mul(0.05).add(0.022)),
					Nn = normalize(vec3(rn.x, 1, rn.y)),
					R = reflect(V, Nn).toVar(),
					F = float(1)
						.sub(max(dot(V.negate(), Nn), 0))
						.pow(5)
						.mul(0.9)
						.add(0.06),
					j = interleavedGradientNoise(screenCoordinate.xy.add(fract(U.time.mul(7.3)).mul(211).floor()));
				const t = CM.small.mul(0.3).mul(j.mul(0.3).add(1)).toVar(),
					was = float(0).toVar(),
					hit = float(0).toVar(),
					at = vec2(0).toVar();
				const probeAt = q => {
					const pv = CM.v.mul(vec4(wp.add(R.mul(q)), 1)).xyz.toVar(),
						s = getScreenPosition(pv, CM.p).toVar();
					at.assign(s);
					return getViewPosition(s, dep.sample(clamp(s, 0.001, 0.999)).r, CM.pi).z.sub(pv.z);
				};
				Loop(touch ? 11 : 18, () => {
					const gap = probeAt(t).toVar();
					If(at.x.lessThan(0).or(at.x.greaterThan(1)).or(at.y.lessThan(0)).or(at.y.greaterThan(1)), () => {
						Break();
					});
					If(
						gap.greaterThan(CM.small.mul(0.02)).and(gap.lessThan(t.mul(0.45).add(CM.small.mul(0.5)))),
						() => {
							hit.assign(1);
							Break();
						}
					);
					was.assign(t);
					t.mulAssign(touch ? 1.62 : 1.34);
				});
				If(hit.greaterThan(0.5), () => {
					const lo = was.toVar(),
						hi = t.toVar();
					Loop(4, () => {
						const m = lo.add(hi).mul(0.5).toVar();
						If(probeAt(m).greaterThan(CM.small.mul(0.02)), () => {
							hi.assign(m);
						}).Else(() => {
							lo.assign(m);
						});
					});
					probeAt(hi);
					const b = hi.mul(0.0011).add(0.0008),
						refl = col
							.sample(at)
							.rgb.mul(0.4)
							.add(col.sample(at.add(vec2(0, b))).rgb.mul(0.2))
							.add(col.sample(at.sub(vec2(0, b))).rgb.mul(0.2))
							.add(col.sample(at.add(vec2(b.mul(0.5), b.mul(2)))).rgb.mul(0.2))
							.min(vec3(4.5)),
						e = abs(at.sub(0.5)).mul(2);
					o.assign(
						mix(
							o,
							refl,
							k
								.mul(F)
								.mul(smoothstep(1, 0.86, e.x))
								.mul(smoothstep(1, 0.88, e.y))
								.mul(smoothstep(60, 30, hi))
								.clamp(0, 0.92)
						)
					);
				});
			});
			return vec4(o, 1);
		})();
	const made = {};
	look = () => {
		const L = LEVELS[level],
			b = L.blur && !calm,
			k = (b ? 2 : 0) + (L.ssr && !(__HOOKS__ && window.__nossr) ? 1 : 0);
		return (made[k] ??= grade(
			k & 1 ? mirror(b ? blurred() : col.sample(shift())) : b ? blurred() : col.sample(shift())
		));
	};
	pipe.outputNode = look();
}
let look;
function setLevel(n) {
	level = n;
	const o = look();
	if (pipe.outputNode !== o) {
		pipe.outputNode = o;
		pipe.needsUpdate = true;
	}
	size();
	G.lod = true;
}
function size() {
	const w = innerWidth,
		h = innerHeight;
	renderer.setPixelRatio(TEST ? (__HOOKS__ && window.__dpr) || 1 : Math.min(devicePixelRatio, LEVELS[level].dpr));
	renderer.setSize(w, h, false);
	cam.aspect = w / h;
	cam.updateProjectionMatrix();
	{
		const c = $('map'),
			q = Math.round(c.clientWidth * Math.min(2, devicePixelRatio)) || 200;
		c.width = c.height = q;
	}
}
const times = [];
let since = 0,
	still = 0,
	asked = false,
	nth = 0;
const regrade = to => {
	since = 0;
	times.length = 0;
	setLevel(to);
};
// how long the graphics chip needs for a frame, asked now and then. Frame rate alone cannot tell a slow phone from a capped one
function ask() {
	const q = renderer.backend.device?.queue;
	if (asked || !q || ++nth % 15) return;
	asked = true;
	const t = performance.now();
	q.onSubmittedWorkDone().then(
		() => {
			const v = performance.now() - t;
			G.gpu = G.gpu === undefined ? v : G.gpu * 0.8 + v * 0.2;
			asked = false;
		},
		() => 0
	);
}
// a sustained drop steps down at once; stepping back up has to be earned, and a level that failed is not tried again
function adapt(ms) {
	G.ms = (G.ms || ms) * 0.95 + ms * 0.05;
	// Safari holds an embedded page to 30 frames until the first tap, so on a phone the title screen says nothing about speed
	ask();
	if (touch) {
		if (G.state === 'title' || G.state === 'end' || (still += ms) < 500) {
			times.length = 0;
			since = 0;
			return;
		}
	}
	times.push(ms);
	if (times.length > 60) times.shift();
	// an even 30 with a chip that is hardly working is low power mode. Fewer pixels would not make it any faster
	if (touch && G.gpu < 11 && times.length > 11 && times.slice(-12).every(x => x > 29 && x < 38)) {
		times.length = 0;
		since = 0;
		return;
	}
	if (++since < (times.bad ? 45 : touch ? 60 : 120) || times.length < 45) return;
	// one long hitch is not a slow phone, so the worst handful of frames do not get a vote
	const fair = [...times].sort((x, y) => x - y).slice(0, -7),
		a = fair.reduce((x, y) => x + y) / fair.length;
	let to = level;
	if (a > 20.5 && level > 0) {
		to = level - (a > 38 && level > 1 ? 2 : 1);
		TOPL = Math.min(TOPL, Math.max(to, level - 1));
		if (touch) stow({ q: to, bad: level });
	} else if (
		!touch &&
		(a < 11 || (a < 17.8 && G.gpu < 6)) &&
		level < TOPL &&
		since > (a < 11 ? 420 : 200) &&
		devicePixelRatio > LEVELS[level].dpr
	)
		to = level + 1;
	if (to !== level) regrade(to);
}
// at the end of a run that never dropped a frame, the next one may start a step sharper
function earn() {
	if (!touch || tier || G.runq !== level || !(G.gpu < 7.5) || G.avg > 17.6 || level >= TOPL) return;
	const k = kept();
	if (level >= (k.bad ?? 9) - 1 && (k.good || 0) < 2) {
		stow({ ...k, good: (k.good || 0) + 1 });
		return;
	} /* a level that failed once gets another go after three clean runs below it */
	stow({ q: level + 1, good: 0 });
	G.up = level + 1;
}

// ---------- input ----------
const keys = {},
	downAt = {},
	inp = { steer: 0, gas: 0, brake: 0, drift: false, boost: false },
	tp = { id: null, x: 0, s: 0, boost: false, drift: false, brake: false };
const map = {
	ArrowLeft: 'l',
	KeyA: 'l',
	ArrowRight: 'r',
	KeyD: 'r',
	ArrowUp: 'g',
	KeyW: 'g',
	ArrowDown: 'b',
	KeyS: 'b',
	Space: 'd',
	ShiftLeft: 'n',
	ShiftRight: 'n',
};
const skip = () => {
	if (G.state === 'dark' && G.cs > 1.5 && G.cs < OUT) {
		G.cs = OUT;
		G.jumped = true;
	}
	if (G.state === 'open' && performance.now() - G.opAt > 400 && G.op < LOST) {
		G.op = LOST;
		G.opSkip = true;
		snd.shut();
	}
};
addEventListener('pointerdown', skip);
addEventListener('keydown', e => {
	if (e.target.tagName === 'INPUT') return;
	skip();
	if (map[e.code]) {
		keys[map[e.code]] = true;
		downAt[map[e.code]] = performance.now();
		if (G.state !== 'title' && G.state !== 'end') e.preventDefault();
	}
	if (e.repeat) return;
	if (G.state === 'replay') {
		if (e.code === 'Escape' || e.code === 'Space') {
			e.preventDefault();
			endReplay();
		}
		return;
	}
	if (__HOOKS__ && e.code === 'Digit0') stats();
	if (__HOOKS__ && e.code === 'Digit9' && fpsEl) {
		const on = (window.__bot = window.__bot ? 0 : 1);
		window.__qte = window.__clever = window.__pulse = on;
	}
	if (e.code === 'KeyE') zap();
	if (e.code === 'KeyC') nextCam();
	if (e.code === 'KeyB') G.back = true;
	if (e.code === 'KeyR' && G.state === 'run') respawn(true);
	if (e.code === 'KeyM') mute();
	if (e.code === 'KeyP' || e.code === 'Escape') hold();
});
addEventListener('keyup', e => {
	if (e.code === 'KeyB') G.back = false;
	const m = map[e.code];
	if (m) {
		const left = 60 - (performance.now() - (downAt[m] || 0)),
			n = downAt[m];
		if (left > 0)
			setTimeout(() => {
				if (downAt[m] === n) keys[m] = false;
			}, left);
		else keys[m] = false;
	}
}); /* a tap shorter than a frame still counts */
addEventListener('blur', () => {
	for (const q in keys) keys[q] = false;
	if (G.state === 'run') hold(true);
});
document.addEventListener('visibilitychange', () => {
	if (document.hidden && G.state === 'run') hold(true);
	snd.leave(document.hidden);
});
addEventListener('contextmenu', e => e.preventDefault());
// phones: the left part of the screen only steers and the right part only presses buttons
const SPLIT = 0.46;
// any tap or click answers a prompt, wherever it lands. It leaves the steering alone if a thumb is already on the wheel, or if it was aimed at the ring
addEventListener(
	'pointerdown',
	e => {
		if (!qte.on || G.state !== 'run' || e.target.closest?.('#iBack, #iCam, #iSnd, #iPause')) return;
		const r = $('qzone').getBoundingClientRect(),
			aimed = Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) < r.width / 2 + 30;
		if (!e.target.closest?.('.act') && (aimed || (tp.id !== null && e.clientX < innerWidth * SPLIT)))
			e.stopPropagation();
		qte.press('any');
	},
	true
);
let gpz = false;
const pad = $('pad'),
	stick = $('stick'),
	hands = new Map(),
	ACTS = [
		['bDrift', 'drift'],
		['bBoost', 'boost'],
		['bBrake', 'brake'],
		['bPulse', 'pulse'],
	].map(([id, q]) => ({ el: $(id), q }));
// distance from a touch to a button's rim, below zero when it is inside
const rim = (a, e) => {
	const r = a.el.getBoundingClientRect();
	return Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) - r.width / 2;
};
const held = () => {
	for (const a of ACTS) {
		const on = [...hands.values()].includes(a);
		if (a.q !== 'pulse') tp[a.q] = on;
		a.el.classList.toggle('on', on);
	}
};
pad.addEventListener('pointerdown', e => {
	if (e.clientX < innerWidth * SPLIT) {
		tp.s = 0;
		tp.id = e.pointerId;
		tp.x = e.clientX;
		const r = pad.getBoundingClientRect(),
			w = stick.offsetWidth / 2,
			h = stick.offsetHeight / 2;
		stick.style.cssText = `left:${T.clamp(e.clientX, w + 6, Math.max(w + 6, innerWidth * SPLIT - w)) - w}px;bottom:${T.clamp(r.bottom - e.clientY, h + 6, r.height - h) - h}px`;
		return;
	}
	// a near miss still counts: it goes to the closest button. The pulse is spent for good, so that one has to be hit
	const a = ACTS.map(a => [rim(a, e), a])
		.filter(([d, a]) => a.q !== 'pulse' || d < 8)
		.sort((x, y) => x[0] - y[0])[0];
	if (a[0] > 70) return;
	hands.set(e.pointerId, a[1]);
	held();
	if (a[1].q === 'pulse') zap();
});
addEventListener('pointermove', e => {
	if (e.pointerId === tp.id) {
		const d = e.clientX - tp.x;
		if (Math.abs(d) > 150) tp.x = e.clientX - Math.sign(d) * 150;
		const x =
			Math.sign(e.clientX - tp.x) *
			Math.max(
				0,
				Math.abs(e.clientX - tp.x) - 5
			); /* the centre stays where the thumb went down, so bringing it back there is straight ahead */ /* a thumb that lands by the edge still gets full lock */
		tp.s = T.clamp(x / (x < 0 ? T.clamp(tp.x - 13, 24, 58) : 58), -1, 1);
		return;
	}
	// roll the thumb between drift and boost without lifting it
	const a = hands.get(e.pointerId);
	if (a === ACTS[0] || a === ACTS[1]) {
		const b = a === ACTS[0] ? ACTS[1] : ACTS[0];
		if (rim(b, e) < 0) {
			hands.set(e.pointerId, b);
			held();
		}
	}
});
const up = e => {
	if (e.pointerId === tp.id) {
		tp.id = null;
		tp.s = 0;
		stick.style.cssText = '';
	}
	if (hands.delete(e.pointerId)) held();
};
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, up);
// a finger that lifts while the page is busy or covered can go unreported. Never leave the wheel turned or a button held because of it
const letGo = () => {
	tp.id = null;
	tp.s = 0;
	stick.style.cssText = '';
	hands.clear();
	held();
};
for (const n of ['touchend', 'touchcancel'])
	addEventListener(n, e => {
		if (!e.touches.length) letGo();
	});
addEventListener('blur', letGo);
document.addEventListener('visibilitychange', letGo);
function read() {
	const gp = navigator.getGamepads?.()[0],
		ax = gp ? gp.axes[0] : 0;
	const kx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0),
		tx = Math.sign(tp.s) * Math.abs(tp.s) ** 1.2;
	inp.steer = kx || tx || (Math.abs(ax) > 0.1 ? ax : 0);
	inp.brake = keys.b || tp.brake ? 1 : gp?.buttons[6]?.value || 0;
	if (touch && !gp && !inp.brake && !tp.drift && P.speed > ease() + (P.free > 0 ? 18 : 8)) inp.brake = 0.55;
	inp.gas =
		touch && !gp
			? inp.brake
				? 0
				: P.speed > ease() && !tp.drift
					? 0.15
					: 1
			: keys.g
				? 1
				: gp?.buttons[7]?.value || 0;
	inp.drift = !!(keys.d || tp.drift || gp?.buttons[0]?.pressed);
	{
		const z = gp?.buttons[2]?.pressed;
		if (z && !gpz) zap();
		gpz = z;
	}
	inp.boost = !!(keys.n || tp.boost || gp?.buttons[1]?.pressed);
	$('knob').style.transform = `translateX(${tp.s * 52}px)`;
}
// on a phone the car eases off by itself when a bend is tighter than the speed allows
const ease = () => {
	let v = 99;
	if (G.roam) return v; /* there are no bends out here */
	for (let q = 6; q < 110; q += 8) {
		const c = Math.abs(T.curve(P.d + q, 14, P.b));
		if (c > 0.003) v = Math.min(v, Math.sqrt(33 / c + 2 * 13 * q * T.widen(P.d, P.b)));
	}
	return v;
};
function bot() {
	const v = Math.max(P.speed, 8),
		D = P.d + 8 + v * 0.42,
		F = T.forkAt(D),
		B = F ? (Math.abs(T.apart(P.d)) > 14 ? P.b : __HOOKS__ && window.__lane ? 1 : 0) : 0,
		cap = B ? 2.9 : 5.8;
	let u = 0;
	if (!B) for (const g of T.GAPS) if (g.side && D > g.d - 60 && P.d < g.d + g.len + 3) u = -g.side * 3.8;
	for (const o of W.obstacles)
		if (!o.dead && (o.b || 0) === B && o.d > P.d + 3 && o.d < P.d + v * 1.1 + 12) {
			const ou = T.uOf(o.x, o.d, B);
			if (Math.abs(ou - u) < o.r + 1.5) u = ou > u ? ou - o.r - 1.8 : ou + o.r + 1.8;
		}
	for (const h of T.HOLES)
		if (h.live && h.d > P.d - 4 && h.d < P.d + v * 1.5 + 20 && Math.abs(h.u - u) < h.r + 2)
			u = h.u > 0 ? Math.min(u, h.u - h.r - 2.4) : Math.max(u, h.u + h.r + 2.4);
	u = T.clamp(u, -cap, cap);
	const e = Math.atan2(-(T.xOf(u, D, B) - P.x), -(-D - P.z)) - P.chi,
		w = Math.atan2(Math.sin(e), Math.cos(e)),
		vm = ease();
	inp.steer = T.clamp(-w * 3.4, -1, 1);
	inp.gas = v < vm ? 1 : 0;
	inp.brake = v > vm + 4 ? 1 : 0;
	inp.boost =
		(!(__HOOKS__ && window.__nb) && P.charge > 0.3 && vm > 90) ||
		(__HOOKS__ &&
			window.__clever &&
			P.charge > 0.12 &&
			(agents.a.some(a => a.on && a.kind === 1 && a.st === 'chase' && a.d > P.d && a.d < P.d + 26) ||
				(boss.st === 'stuck' && boss.sd - P.d < 60 && boss.sd > P.d - 3)));
	if (__HOOKS__ && window.__pulse && pulse.n && agents.close(P, G.pu, KILL - 1)) zap();
	inp.drift = false;
	if (__HOOKS__ && window.__shove) {
		const g = T.GAPS.find(g => g.side && g.d + g.len > P.d && g.d < P.d + 75),
			a = agents.a.find(a => a.on && a.st !== 'fall' && Math.abs(a.d - P.d) < 4 && Math.abs(a.u - G.pu) < 4.6);
		if (g && a && Math.sign(a.u - G.pu) === g.side && P.d < g.d + g.len - 6 && G.pu * g.side < 2.4)
			inp.steer = Math.sign(a.u - G.pu) * 0.8;
	}
}

// the same for open country: go for a crate, then turn on whoever is closest
function hbot() {
	const a = horde.near(P, 200),
		c = horde.crates
			.concat(P.charge < 0.3 ? horde.cells : [])
			.filter(c => c.on)
			.sort(
				(p, q) =>
					Math.hypot(p.x - P.x, p.z - P.z) *
						(1.6 - Math.cos(Math.atan2(-(p.x - P.x), -(p.z - P.z)) - P.chi)) -
					Math.hypot(q.x - P.x, q.z - P.z) * (1.6 - Math.cos(Math.atan2(-(q.x - P.x), -(q.z - P.z)) - P.chi))
			)[0],
		t = (horde.item && a) || c || { x: P.x, z: P.z - 50 },
		D = a ? Math.hypot(a.x - P.x, a.z - P.z) : 999,
		e = Math.atan2(-(t.x - P.x), -(t.z - P.z)) - P.chi,
		w = Math.atan2(Math.sin(e), Math.cos(e));
	inp.steer = T.clamp(-w * 2.2, -1, 1);
	inp.gas = Math.abs(w) > 1 && P.speed > 24 ? 0 : 1;
	inp.brake = Math.abs(w) > 1.2 && P.speed > 32 ? 1 : 0;
	inp.boost = !(__HOOKS__ && window.__nb) && P.charge > 0.25 && Math.abs(w) < 0.3;
	inp.drift = false;
	if (P.s < 1 && G.run > 3 && Math.random() < 0.02) {
		P.yaw = P.chi += 1.6;
		P.launch(9);
	}
	if (
		horde.item &&
		horde.cool <= 0 &&
		(horde.item === 'rocket'
			? D < 120 && Math.random() < 0.1
			: horde.item === 'wave' || horde.item === 'wall'
				? D < 14
				: horde.item === 'hole'
					? horde.a.some(
							q =>
								horde.here(q) &&
								Math.hypot(q.x - P.x, q.z - P.z) < 130 &&
								Math.hypot(q.x - P.x + Math.sin(P.chi) * 60, q.z - P.z + Math.cos(P.chi) * 60) < 45
						)
					: D < 45)
	)
		use();
}

// ---------- flow ----------
// one road. The daily run is the same valley laid out another way, so the road is only laid again when it really changes
const VALLEY = {};
const dayRoad = day => {
	const s = Bd.seedOf(day);
	return { mirror: T.rand(s * 31 + 7)() < 0.5 ? 1 : -1, seed: s };
};
const get = (k, d = 0) => {
		try {
			return +localStorage.getItem(k) || d;
		} catch {
			return d;
		}
	},
	put = (k, v) => {
		try {
			localStorage.setItem(k, String(v));
		} catch {}
	},
	TK = 'fetch-time-4-1';
let best = null,
	laid = '{}';
G.level = 1;
const records = () => {
	{
		const w = get('fetch-horde');
		$('hordeT').textContent = w ? `Your best is ${w} wave${w > 1 ? 's' : ''}` : 'You, Arlo and waves of agents';
	}
	best = G.day ? Bd.mine(G.day) : get(TK) || null;
	$('tTop').classList.toggle('new', !best && !top);
	$('bestT').textContent = best ? clockOf(best) : '';
	$('bestT').parentNode.hidden = !best;
	$('bestS').textContent = top.toLocaleString('en-GB');
	$('bestM').replaceChildren(...(Ga.medal() ? [Ga.pip(Ga.medal())] : []));
	$('garT').textContent = `${Ga.S.bits.toLocaleString('en-GB')} bits`;
	const d = Bd.mine(Bd.today());
	$('dayT').textContent = d ? clockOf(d) : 'New road today';
};
// lay another road, behind a card with its name on it
async function travel(opt, name) {
	const key = JSON.stringify(opt);
	if (key === laid) return;
	$('cardn').textContent = name;
	$('card').classList.add('on');
	await wait_(TEST ? 0 : 420);
	const rest = () => new Promise(r => setTimeout(r));
	laid = key;
	await W.relay(opt, rest);
	buildPlaces(touch ? 0.6 : 1);
	await rest();
	placeCores();
	placeBalls();
	placeCells();
	web.place();
	tiny.place();
	gate.position.copy(W.GATE);
	G.lod = true;
}
// the rain lifts. Someone new goes straight to the start line; anyone who has driven before gets the menu
window.__enter = () => {
	if (TEST) return;
	if (!get('fetch-seen') && G.state === 'title') start();
	else {
		try {
			snd.start();
			snd.music(1);
			snd.wall();
		} catch (e) {
			console.error(e);
		}
		if (!touch) $('go').focus({ preventScroll: true });
	}
};
const wait_ = ms => new Promise(r => setTimeout(r, ms));
const tall_ = () => innerWidth < innerHeight;
const tail = d => T.pathLen(T.END) - T.pathLen(d),
	clockOf = t => `${(t / 60) | 0}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function reset() {
	G.roam = false;
	$('word').classList.remove('on');
	if (car) car.root.visible = true;
	document.body.classList.remove('roam');
	P.reset(12);
	C.pull.value = PU.pull.value = 0;
	PU.snap.value = 9;
	G.ex = 0;
	U.whole.value = 0;
	Object.assign(G, { link: 0, linkT: -9, slBad: false, kick: 0, bolt: 5, crack: -1 });
	C.heal(1);
	Object.assign(G, {
		run: 0,
		moved: false,
		seen: 0,
		quake: 0,
		front: -150,
		gap: 150,
		close: 999,
		shake: 0,
		note: 0,
		fade: 0,
		fell: 0,
		falls: 0,
		go: 0,
		arch: 0,
		integ: 0,
		eaten: 0,
		hit: 0,
		dmg: 0,
		slow: 1,
		cine: 0,
		vu: 0,
		pu: 0,
		told: false,
		del: false,
		qa: null,
		cs: 0,
		tr: 0,
		cap: 0,
	});
	agents.reset();
	front.children[0].visible = front.children[1].visible = true;
	const pk = (G.perk = Ga.perks(G.day));
	P.drain = pk.drain;
	pulse.reset(G.level, pk.core);
	her.reset();
	haunt?.reset(G.level, undefined, !!get('fetch-lunge'));
	guide?.reset();
	felt?.reset();
	bits?.reset();
	web?.reset();
	tiny?.reset();
	SC.k = 1;
	G.lag = 0;
	G.howl = 0;
	if (howl) howl.t = 9;
	G.dim = 0;
	qte.cancel();
	Object.assign(G, {
		qc: 3,
		mc: 6,
		bt: 0,
		sl: 0,
		slx: 1,
		slEnd: 0,
		bonus: 0,
		side: 1,
		rush: 0,
		roll: 0,
		rollT: 9,
		rollD: 1,
		leapt: 0,
		jumpT: 0,
		trick: null,
		brk: 0,
		tease: 0,
		has: 0,
		grab: 0,
		stopd: false,
		foe: 0,
		fpan: 0,
		fl: 0,
	});
	C.dmg.value = C.mat.value = C.portal.value = C.eat.value = C.gone.value = 0;
	boss.reset(G.level);
	wx.reset(G.level);
	rep.reset();
	P.grav = 17;
	P.grip = P.wet = 1;
	P.burn = G.fury = G.teach = G.burst = G.fan0 = G.sway = 0;
	P.park = 0;
	car?.door.set(0, false);
	car?.shine(0);
	$('hint').classList.remove('two');
	Object.assign(G, { score: 0, mult: 1, chain: 0, shown: 0, tally: {}, slT: 0 });
	$('boss').classList.remove('on');
	popT = 0;
	$('pop').classList.remove('on');
	$('cap').classList.remove('on');
	document.body.classList.remove('film');
	U.gateOpen.value = 1;
	CM.white.value = CM.glitch.value = 0;
	C.dirt.value = 0.02;
	U.eat.value.set(-1, 0, 0, 0);
	T.calmed();
	G.lanes = 0;
	G.forkN = 0;
	G.pb = 0;
	for (const o of W.obstacles) o.dead = o.near = o.it.dead = false;
	Object.assign(K, { x: 0, y: 0, z: 0, r: 0, vx: 0, vy: 0, vz: 0, vr: 0, f: 0, vf: 0 });
	G.stop = 0;
	G.joint = 0;
	fx.clear();
	world('dusk');
}
// which layer of the world is showing: day, dusk, or what is underneath
function world(w) {
	const out = (G.out = w === 'dark' || w === 'roam');
	if (boss) boss.g.visible = !out;
	if (wx && out) wx.reset(G.level);
	U.flash.value = 0;
	const dusk = w === 'dusk';
	G.world = w;
	snd.hush = out;
	if (out) {
		snd.shut();
		her?.reset();
	}
	for (const o of [
		terrain,
		water,
		trees,
		grass,
		rocks,
		extras,
		places,
		gate,
		front,
		agents.grp,
		fx.pollen,
		fx.data,
		fx.skid.mesh,
		pulse.g,
		felt?.g,
		bits?.g,
		web?.g,
		wreck,
	])
		if (o) o.visible = !out;
	haunt?.away();
	dark.visible = w === 'dark';
	if (plain) plain.visible = w === 'roam';
	if (w === 'roam') {
		fx.skid.mesh.visible = true;
		U.rain.value = U.night.value = U.wet.value = U.lift.value = 0;
	}
	if (out && her) her.sheet.quad.visible = boss.hand.userData.sheet.quad.visible = false;
	sky.material = sky.userData[w === 'roam' ? 'dark' : w];
	look3(out ? 2 : 0);
	scene.environmentIntensity = out ? 0.92 : dusk ? 0.95 : 0.8;
	U.out.value = out ? 1 : 0;
	U.dusk.value = dusk ? 1 : 0;
	sun.color.set(out ? 0xffd9a0 : dusk ? 0xffb273 : 0xfff0d6);
	sun.intensity = out ? 4.8 : dusk ? 5.2 : 4.4;
	hemi.intensity = out ? 0.46 : dusk ? 0.32 : 0.5;
	car.glow.scale.setScalar(w === 'dark' || dusk ? 1 : 0.001);
	car.spot.intensity = out ? 0 : dusk ? 260 : 0;
	C.beam.value = out ? 0.3 : dusk ? 0.9 : 0.32;
	renderer.toneMappingExposure = out ? 1.02 : dusk ? 1.18 : 0.92;
	CM.dark.value = 0;
	U.whole.value = out ? 1 : 0;
}
let going = false;
async function start(day, from) {
	if (going) return;
	day = typeof day === 'string' ? day : null;
	going = true;
	try {
		try {
			snd.start();
			snd.music(G.state === 'title'); /* from the menu the song carries on: the same bar, with the wall gone */
		} catch (e) {
			console.error(e);
		}
		if (day !== null || G.won || G.state === 'title') G.day = day;
		G.won = false;
		G.level = G.day ? 2 : 1;
		await travel(G.day ? dayRoad(G.day) : VALLEY, G.day ? 'Daily run' : 'The valley');
		go_(from);
	} finally {
		going = false;
		$('card').classList.remove('on');
	}
}
// the last arch before she turns up is a checkpoint. Lose after it and you can go straight back to the fight, on the same clock
const SAVE = 2888;
function checkpoint() {
	if (G.day || (__HOOKS__ && window.__nosave)) return;
	G.save = {
		run: G.run,
		score: G.score,
		tally: { ...G.tally },
		dmg: Math.min(G.dmg, 35),
		kills: agents.kills,
		used: G.save?.used || 0,
	};
	snd.arch();
	flash('Checkpoint');
}
let flashT = 0;
function flash(t) {
	const e = $('flash');
	clearTimeout(flashT);
	e.textContent = t;
	e.classList.add('on');
	flashT = setTimeout(() => e.classList.remove('on'), 1500);
}
function resume(k) {
	P.reset(SAVE);
	P.launch(38);
	P.y = P.gy = T.groundAt(P.x, SAVE, st());
	P.cell = true;
	P.charge = 1;
	Object.assign(G, {
		seen: SAVE,
		front: SAVE - 135,
		gap: 135,
		run: k.run,
		score: k.score,
		shown: k.score,
		tally: { ...k.tally },
		dmg: k.dmg,
		arch: 3,
		integ: 2,
		tease: 4,
		told: true,
		brk: T.GAPS.filter(g => g.d - 165 < SAVE).length,
		leapt: 0,
		pu: 0,
		qc: 4,
		mc: 9,
		go: 1.6,
		go0: 0,
		moved: true,
		save: { ...k, used: k.used + 1 },
	});
	haunt.eyes = [];
	for (const p of haunt.pairs) p.st = 5;
	haunt.lunge = 0;
	for (const b of balls) if (b.d < SAVE) b.dead = true;
	agents.kills = k.kills;
	agents.met = 7;
	agents.wait = 3;
	wx.i = wx.plan.length;
	pulse.n = 2;
	C.wound('f', k.dmg * 0.4);
	C.wound('l', k.dmg * 0.3);
	C.settle();
	G.note = T.NOTES.findIndex(n => n.d > SAVE);
	if (G.note < 0) G.note = T.NOTES.length;
	G.cut = G.lod = true;
}
function go_(from) {
	const menu = G.state === 'title',
		k = from && G.save;
	letGo();
	put('fetch-seen', 1);
	if (G.up) {
		regrade(G.up);
		G.up = 0;
	}
	still = 0;
	times.length = 0;
	since = 0;
	G.runq = level;
	G.avg = 0;
	try {
		snd.mood(0.5, 19000, 1, 0.05);
	} catch (e) {
		console.error(e);
	}
	document.body.classList.toggle('intro', !calm && !k);
	reset();
	G.state = 'ready';
	G.go = G.go0 = calm ? 2.4 : 3.9;
	if (k) resume(k);
	else {
		G.save = null;
		Sc.begin(G.day || 'run');
	}
	$('over').hidden = true;
	$('title').querySelector('h1').textContent = 'Fetch';
	$('title').classList.add('off');
	$('title').classList.remove('paused');
	document.querySelectorAll('.sheet').forEach(e => e.classList.remove('on'));
	$('end').classList.add('off');
	$('hud').classList.remove('off');
	document.activeElement?.blur();
	snd.shut();
	if (k) return;
	if (!calm) snd.wall(0.1);
	if ((menu || !G.met) && !(__HOOKS__ && window.__noopen)) {
		G.met = true; /* every time you set off from the menu, whichever road it is */
		stageOpen();
		snd.wall(0.05); /* still behind the wall. It comes through when the car is let go */
		document.body.classList.add('intro', 'film');
		return;
	}
	first_();
}
// her first words, as the clock starts
const first_ = fresh => {
	/* straight after the opening, she cannot believe it */ talk(
		fresh && !G.day
			? 'came'
			: G.day
				? Math.random() < 0.5
					? 'again2'
					: 'again'
				: get('fetch-lost') && Math.random() < 0.6
					? 'wait'
					: Math.random() < 0.5 && get('fetch-heard')
						? 'start'
						: 'hear',
		0.15
	);
	put('fetch-heard', 1);
};
$('go').onclick = () => {
	if (G.state === 'pause') hold();
	else {
		G.day = null;
		start();
	}
};
$('again').onclick = () => (G.won ? home() : G.roam ? enter() : start(G.day || undefined, !G.won && G.save));
$('over').onclick = () => {
	G.save = null;
	G.won = false;
	start(G.day || undefined);
};
$('menu').onclick = home;
$('iCam').onclick = nextCam;
$('iSnd').onclick = mute;
$('iPause').onclick = () => hold();
{
	const b = $('iBack');
	b.addEventListener('pointerdown', () => (G.back = true));
	for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => (G.back = false));
}
// back to the front page, where today's road or Horde can be picked
function home() {
	if (G.state !== 'end') return;
	if (snd.song?.currentTime > 60) snd.next();
	G.won = false;
	G.day = null;
	reset();
	toTitle();
}
function toTitle() {
	G.state = 'title';
	$('end').classList.add('off');
	$('title').classList.remove('off', 'paused');
	$('title').querySelector('h1').textContent = 'Fetch';
	$('title').querySelector('.lede').textContent =
		'Everything that gets lost ends up here. Arlo did too. Go and get him.';
	goText('Drive');
	G.cut = true;
	$('again').textContent = 'Drive again';
	snd.wall();
	records();
}
function nextCam() {
	G.cam = G.cam ? 0 : 2;
	G.cut = true;
}
function mute() {
	snd.toggle();
	heard();
}
function heard() {
	const on = snd.on;
	$('sw').setAttribute('d', on ? 'M17 9a4 4 0 0 1 0 6' : 'M17 9l5 6M22 9l-5 6');
}
{
	// how loud everything is. You hear each change as you make it
	const e = $('sSnd'),
		all = [...e.querySelectorAll('input')],
		open = $('tSnd').onclick,
		shut = e.querySelector('.shut'),
		close = shut.onclick,
		say = () => {
			const v = snd.vol,
				q = Object.values(v).map(x => Math.round(x * 100));
			$('sndT').textContent = !snd.on || !Math.max(...q) ? 'Off' : 'Volume';
		};
	const show = i => {
		const v = +i.value;
		i.style.setProperty('--p', v + '%');
		i.setAttribute('aria-valuetext', v ? v + '%' : 'Off');
		i.nextElementSibling.textContent = v || 'Off';
	};
	window.__tune.said = () => {
		$('tune').textContent = window.__tune.name();
	};
	window.__tune.said();
	$('skip').onclick = () => snd.next();
	for (const i of all) {
		i.value = Math.round(snd.vol[i.name] * 100);
		show(i);
		i.oninput = () => {
			if (!snd.on) {
				snd.on = true;
				heard();
			}
			snd.volume(i.name, i.value / 100);
			show(i);
			say();
		};
		i.onchange = () => snd.sample(i.name);
	}
	say();
	$('tSnd').onclick = () => {
		const p = G.state === 'pause';
		open();
		all[0].focus({ preventScroll: true });
		try {
			if (!snd.c) {
				snd.start();
				snd.music(1);
			}
			snd.trial(true, p);
			if (!p) snd.mood(0.5, 19000, 1, 0.15);
		} catch (q) {
			console.error(q);
		}
	};
	shut.onclick = () => {
		if (!e.classList.contains('on')) return;
		close();
		say();
		const p = G.state === 'pause';
		snd.trial(false, p);
		if (!p) snd.wall(0.3);
	};
	e.addEventListener('keydown', q => {
		q.stopPropagation();
		if (q.code === 'Escape') shut.onclick();
	});
}
// Horde: open country and waves of agents. The land is built the first time someone asks for it
let Roam = null,
	plain = null,
	horde = null;
const say_ = async (p, t) => {
	const n = Math.round(p * 100);
	$('cardb').style.transform = `scaleX(${p})`;
	$('cardp').textContent = n + '%';
	$('cardl').setAttribute('aria-valuenow', n);
	if (t) $('cardt').textContent = t;
	await wait_(TEST ? 0 : 16);
};
async function enter() {
	if (going) return;
	going = true;
	try {
		snd.start();
		snd.music(G.state === 'title');
	} catch (e) {
		console.error(e);
	}
	try {
		if (!plain) {
			$('cardn').textContent = 'Horde';
			$('card').classList.add('on', 'load');
			say_(0.02, 'Building the hills');
			await wait_(TEST ? 0 : 420);
			[Roam] = await Promise.all([import('./roam.js'), loadProps()]);
			await say_(0.06);
			const g = await Roam.buildRoam(touch ? 0.5 : 1, grass, !!window.__phone, (p, t) =>
				say_(0.06 + p * 0.34, t)
			);
			await say_(0.4, 'Warming up');
			scene.add(g);
			g.visible = true;
			horde = new Horde(g, {
				agents,
				fx,
				snd,
				ground: Roam.height,
				trunks: g.userData.trunk,
				blocks: g.userData.break_,
				off: Roam.offTar,
				phone: touch,
			});
			g.traverse(o => {
				for (const m of [].concat(o.material || []))
					if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
			});
			// draw each part once behind the card, a few at a time, so nothing stutters on the way in
			if (!TEST) {
				const all = [];
				g.traverse(o => {
					if (o.isMesh) all.push(o);
				});
				const was = all.map(o => o.visible),
					rest = scene.children.filter(o => o !== g && !o.isLight && o.visible);
				for (const o of all) o.visible = false;
				for (const o of rest) o.visible = false;
				for (let i = 0; i < all.length; i += touch ? 2 : 6) {
					const now = all.slice(i, i + (touch ? 2 : 6));
					for (const o of now) {
						o.visible = true;
						if (o.isInstancedMesh && !o.count) o.count = 1;
					}
					pipe.render();
					await settle();
					for (const o of now) o.visible = false;
					await say_(0.4 + 0.58 * Math.min(1, (i + now.length) / all.length));
				}
				all.forEach((o, i) => (o.visible = was[i]));
				for (const o of rest) o.visible = true;
			}
			plain = g;
		}
		letGo();
		reset();
		G.save = null;
		G.roam = true;
		world('roam');
		setDown(Roam.at.x - 6, Roam.at.z - 46, Math.PI);
		agents.grp.visible = pulse.g.visible = true;
		pulse.n = 0;
		horde.reset();
		horde.start(P);
		Sc.begin('horde');
		car.door.set(0, true);
		slotOf();
		G.run = 0;
		G.won = false;
		G.tally = {};
		G.held = 0;
		G.fresh = 1.5;
		G.state = 'run';
		document.body.classList.add('roam');
		document.body.classList.remove('intro');
		$('title').classList.add('off');
		$('title').classList.remove('paused');
		$('end').classList.add('off');
		$('hud').classList.remove('off');
		document.querySelectorAll('.sheet').forEach(e => e.classList.remove('on'));
		document.activeElement?.blur();
		snd.shut();
		snd.mood(0.5, 19000, 1, 0.2);
		last = 0;
	} catch (e) {
		console.error(e);
		if (G.roam) {
			reset();
			G.state = 'title';
		}
	} finally {
		going = false;
		$('card').classList.remove('on');
		setTimeout(() => $('card').classList.remove('load'), 400);
	}
}
function setDown(x, z, a) {
	P.reset(0);
	P.x = x;
	P.z = z;
	P.d = -z;
	P.yaw = P.chi = a;
	Roam.tick(G.time, calm);
	P.y = P.gy = Roam.height(x, z);
	P.launch(0);
	G.front = -1e6;
	G.gap = 999;
	G.seen = 0;
	G.cut = true;
	G.fade = 0.8;
	G.fell = 0;
	cy = a;
	plain.userData.stir();
}
// what happens when the car meets something out there
function bump(n, o, dx, dz) {
	if (n === 'block') {
		for (const b of o) fx.shatter(b.wx, b.g + b.y - 0.4, b.wz, P.vx * 0.7, P.vz * 0.7);
		snd.smash();
		snd.thud(0.5, 80);
		P.s *= 1 - Math.min(0.1, 0.02 * o.length);
		G.shake = Math.max(G.shake, 0.4);
		jolt(0, 0.4, -2, 0, 0);
		pts(50 * o.length, 'Smash', o.length > 2 ? 1 : 0);
		return;
	}
	const v = P.speed;
	if (n === 'tree') {
		const s = Math.sin(P.yaw) * dx + Math.cos(P.yaw) * dz;
		P.x -= dx * 0.25;
		P.z -= dz * 0.25;
		P.s = s < 0 ? -Math.min(9, v * 0.28) : Math.min(9, v * 0.28);
	} else P.s *= -0.28;
	P.D = 0;
	if (v > 4) {
		G.shake = Math.max(G.shake, Math.min(1, v / 40));
		snd.crash(Math.min(1, v / 35));
		jolt(0, 0.8, -4 * Math.min(1, v / 30), 0, -20);
		fx.sparks(P.x, P.y + 0.6, P.z, 14, 0, 0);
	}
}
function roaming(dt) {
	Roam.tick(G.time, calm);
	{
		const k = LEVELS[level].grass * (touch ? 0.8 : 1);
		for (const m of plain.userData.grass) {
			m.userData.n ??= m.geometry.instanceCount;
			m.geometry.instanceCount = Math.max(1, (m.userData.n * k) | 0);
		}
	}
	if (G.state !== 'run') {
		if (G.state === 'lost') horde.update(dt, { P, live: false, boost: false, ev: () => 0 });
		return;
	} /* the first moments still carry the cost of loading, so they do not count against this device */
	if (G.fresh > 0) {
		G.fresh -= dt;
		G.gpu = undefined;
		times.length = 0;
		since = 0;
	}
	const j = Roam.inJelly(P.x, P.z);
	P.grav =
		17 +
		(P.air && P.vy > 2.5 ? 0 : 9 * j) +
		(P.air ? T.clamp((P.y - P.gy - 7) * 1.6, 0, 14) : 0); /* big air, but back down before you lose the fight */
	pulse.update(dt, P, 1e3, G.time);
	pulse.n = 0;
	plain.userData.touch(P, 0, bump);
	horde.update(dt, {
		P,
		live: G.moved && !G.fell,
		boost: P.boosting,
		ev: hordeEv,
		half: Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect),
	});
	if (horde.queue && horde.rise > 0.55) {
		horde.queue = 0;
		use();
	}
	G.foe = horde.foe;
	G.fpan = horde.fpan;
	G.fl = horde.fl;
	G.hard = T.clamp((horde.wave - 1) / 13);
	if (G.noteT > 0 && (G.noteT -= dt) <= 0) $('note').classList.remove('on');
	if (P.air) G.flyT = (G.flyT || 0) + dt;
	else {
		if (G.flyT > 0.55) pts(100 + Math.round(G.flyT * 20) * 10, 'Jump', 1);
		G.flyT = 0;
	}
	G.chain -= dt;
	if (G.chain <= 0 && G.mult > 1) {
		G.mult--;
		G.chain = 2.5;
	}
}
// ---------- horde ----------
const HOW = {
		pulse: ['Shockwave', 400],
		rocket: ['Rockets', 500],
		bomb: ['Glitch bombs', 500],
		hole: ['404', 600],
		wall: ['Firewall', 400],
		boost: ['Straight through', 600],
		slam: ['Slammed', 500],
		crash: ['Crashed', 700],
	},
	farOff = a => T.clamp(1.15 - Math.hypot(a.x - P.x, a.z - P.z) / 95, 0.12, 1),
	panOf = a => T.clamp(((a.x - P.x) * Math.cos(P.chi) - (a.z - P.z) * Math.sin(P.chi)) / 22, -1, 1),
	big_ = (t, s = 1.7) => {
		$('nt').textContent = t;
		$('note').classList.add('on');
		G.noteT = s;
	};
function hordeEv(n, a, b, nx, nz) {
	if (n === 'wave') {
		big_(`Wave ${a}`);
		snd.play('wave', 0.8);
		G.hit = Math.max(G.hit, 0.35);
	}
	if (n === 'clear') {
		G.held = a;
		pts(500 * a, 'Waves', 1);
		mend(32);
		snd.arch();
		snd.woof('woof2', 0.9, -0.2);
		arlo.bark();
		put_('fetch-horde', a);
	}
	if (n === 'spawn') {
		if (G.time - (G.siren || -9) > 2.5) {
			G.siren = G.time;
			snd.agent();
		}
	}
	if (n === 'crate') {
		snd.play('crate', 0.8) || snd.smash();
		for (let i = 0; i < 18; i++)
			fx.fire.emit({
				x: a.x,
				y: P.y + 1,
				z: a.z,
				vx: P.vx * 0.8 + (Math.random() - 0.5) * 12,
				vy: Math.random() * 7,
				vz: P.vz * 0.8 + (Math.random() - 0.5) * 12,
				g: 12,
				life: 0.4 + Math.random() * 0.4,
				s: 0.07 + Math.random() * 0.1,
				col: [1.4, 3, 9],
			});
		pts(50, 'Crates');
		if (horde.roll <= 0) {
			if (P.cell) P.charge = Math.min(1, P.charge + 0.15);
		}
		slotOf();
	}
	if (n === 'item') {
		snd.beep(880, 0.07, 0.12);
		snd.beep(1320, 0.14, 0.1);
		slotOf(true);
		if (a === 'rocket') {
			snd.woof('woof', 1, -0.1);
			arlo.bark();
		}
	}
	if (n === 'cell') powered();
	if (n === 'wind') {
		snd.play('wind', 0.5, 1, panOf(a));
		if (Math.random() < 0.5) snd.woof('woof2', 0.9, panOf(a) * 0.8);
	}
	if (n === 'slam') {
		snd.crash(T.clamp(b / 45, 0.4, 1));
		jolt(0, 0.6, -3, 0, -14);
		G.shake = Math.max(G.shake, 0.4);
		P.s *= 0.93;
	}
	if (n === 'rammed') {
		const f = nx * -Math.sin(P.yaw) + nz * -Math.cos(P.yaw),
			s = nx * Math.cos(P.yaw) - nz * Math.sin(P.yaw),
			dir = Math.abs(f) > 0.72 ? (f < 0 ? 'f' : 'b') : s > 0 ? 'l' : 'r',
			k = T.clamp(b / 60, 0.12, 1);
		jolt(s * 4.2 * k, 0.7, f > 0 ? 4 * k : -3 * k, -s * 0.6 * k);
		G.shake = Math.max(G.shake, 0.25 + 0.45 * k);
		snd.crash(0.35 + k * 0.6);
		G.px = (G.px || 0) + nx * 9 * k;
		G.pz = (G.pz || 0) + nz * 9 * k;
		if (f < 0) P.s *= 1 - 0.3 * k;
		if (k > 0.3) G.hit = Math.max(G.hit, 0.6);
		hurt(T.mix(3, 15, k) * T.mix(0.45, 1.0, G.hard) * (a.giant ? 1.5 : 1), dir);
	}
	if (n === 'miss') {
		snd.play('swipe', 0.8, 0.9, T.clamp(-b / 5, -1, 1));
		G.shake = Math.max(G.shake, 0.3);
		pts(150, 'Near misses');
		if (P.cell) P.charge = Math.min(1, P.charge + 0.06);
	}
	if (n === 'hurt') {
		snd.play('swipe', 0.4 * farOff(a), 1.1, panOf(a));
	}
	if (n === 'clash') {
		snd.crash(0.4 * farOff(a));
		fx.sparks(a.x, a.y + 0.6, a.z, 10, 0, 0);
	}
	if (n === 'kill') {
		const h = HOW[b] || HOW.slam,
			k = farOff(a);
		if (k > 0.5) snd.kill();
		else snd.play('dissolve', k);
		G.shake = Math.max(G.shake, 0.4 * k);
		mend(a.giant ? 20 : 3);
		if (P.cell) P.charge = Math.min(1, P.charge + 0.15);
		pts(h[1] * (a.giant ? 5 : 1), h[0], 1);
		G.kick = Math.max(G.kick, 0.5);
	}
	if (n === 'trap') {
		G.hit = 1;
		P.s *= 0.5;
		hurt(8, 'f');
		snd.play('dissolve', 1, 1.2);
		snd.crash(0.5);
		jolt(0, -2, -5, 0, -20);
	}
	if (n === 'drop') snd.beep(150, 0.16, 0.08 * farOff(a));
	if (n === 'boom') {
		const k = farOff(a);
		snd.play('blast', k, 1, panOf(a)) || snd.boom(k);
		G.shake = Math.max(G.shake, 0.75 * k);
		if (k > 0.5) jolt(0, 1.2 * k, 0, 0, 8);
	}
	if (n === 'glitch') {
		const k = farOff(a);
		snd.play('glitch', k, 1, panOf(a));
		G.hit = Math.max(G.hit, 0.7 * k);
		G.shake = Math.max(G.shake, 0.4 * k);
	}
}
const put_ = (k, v) => {
	if (!(get(k) >= v) && (!(__HOOKS__ && window.__bot) || TEST)) put(k, v);
};
// what you are holding, on the button that fires it
function slotOf(fresh) {
	const k = horde.item,
		e = $('slot'),
		b = $('bPulse');
	e.classList.toggle('none', !k && horde.roll <= 0);
	e.classList.toggle('roll', horde.roll > 0);
	b.classList.toggle('has', !!k || horde.roll > 0);
	if (k) {
		const pips = ITEMS[k].n > 1 ? '<i></i>'.repeat(horde.n) : '';
		$('slotI').innerHTML = $('bUse').innerHTML = ITEMS[k].icon;
		$('slotN').innerHTML = $('bUseN').innerHTML = pips;
		$('slotT').textContent = ITEMS[k].name;
	}
	if (fresh) {
		e.classList.remove('new');
		void e.offsetWidth;
		e.classList.add('new');
	}
}
function use() {
	if (G.state !== 'run' || G.fell || !horde) return;
	const had = horde.item,
		k = horde.fire(P, hordeEv);
	if (!k) {
		if (!had && horde.roll <= 0) snd.beep(180, 0.09, 0.1);
		return;
	}
	slotOf();
	if (k === 'rocket') {
		snd.play('rocket', 1);
		snd.woof('woof', 1, 0, 0.8, 1.06);
		arlo.bark();
		jolt(0, -0.8, 1.5, 0, 10);
		G.shake = Math.max(G.shake, 0.3);
	}
	if (k === 'wave') {
		pulse.n = 1;
		pulse.fire();
		pulse.n = 0;
		plain.userData.touch(P, 17, bump);
		snd.play('slam', 0.9, 0.8) || snd.boom(0.8);
		snd.play('boost', 0.5, 0.7);
		snd.thud(1, 38);
		G.shake = Math.max(G.shake, 0.8);
		G.hit = Math.max(G.hit, 0.4);
	}
	if (k === 'bomb') snd.play('swipe', 0.6, 1.3);
	if (k === 'hole') {
		snd.play('break', 0.8, 1.1);
		snd.thud(0.6, 50);
	}
	if (k === 'wall') {
		snd.play('boost', 0.7, 1.3);
		snd.beep(330, 0.3, 0.08);
		snd.beep(495, 0.4, 0.07);
	}
	if (k === 'lag') {
		snd.play('slow', 0.8);
		snd.play('glitch', 0.5, 0.7);
		G.hit = Math.max(G.hit, 0.8);
	}
}
// Arlo rides with you the whole way: head out of the passenger window, or up through the roof when there is something to aim
const LAP = new THREE.Vector3(),
	SPUN = new THREE.Quaternion();
function rider(dt) {
	const A = arlo,
		k = T.smooth(0.0, 1, horde.rise),
		up = horde.rise > 0.3,
		d = G.lt > 0 ? Math.min(1, G.lt * 0.7) : 0;
	A.g.visible = d < 1;
	A.g.scale.setScalar(1);
	A.u.rim.value.set(1.55, 1.12, 0.66);
	A.u.fill.value = 0.12;
	A.u.gone.value = d;
	A.u.false_.value = 0;
	A.smile = 1;
	A.mood = 0.6;
	A.gust = T.clamp(P.speed / 26);
	A.u.wind.value = 0.5 + A.gust;
	A.mesh.castShadow = up;
	A.look = up ? 0 : -0.35;
	A.lod(G.cam === 2 ? 2 : 6.5);
	A.update(dt);
	horde.gun.visible = up && k > 0.3 && !d;
	horde.gun.userData.ball.visible = horde.item === 'rocket' && horde.cool < 0.12;
}
// where he sits. Worked out once the car has been put in its place for this frame, and fixed to its body, so he squats, leans and climbs with it
const LOCAL = new THREE.Quaternion(),
	CARQ = new THREE.Quaternion();
function strap() {
	const A = arlo,
		up = horde.rise > 0.3,
		x = up ? -0.27 : SEAT[0],
		z = up ? 0.1 : SEAT[2],
		y = up
			? T.mix(0.52, 1.0, T.smooth(0.3, 1, horde.rise)) - horde.kick * 0.05
			: SEAT[1] - 0.3 * T.smooth(0, 0.3, horde.rise),
		b = car.body,
		aim = horde.aim - P.yaw;
	b.updateWorldMatrix(true, false);
	b.getWorldQuaternion(CARQ);
	A.g.position.set(x, y, z).applyMatrix4(b.matrixWorld);
	A.g.quaternion
		.copy(CARQ)
		.multiply(LOCAL.setFromEuler(up ? E3.set(-horde.kick * 0.22, aim, 0, 'YXZ') : E3.set(0.24, -2.25, 0, 'YXZ')));
	A.u.up.value.set(0, 1, 0).applyQuaternion(CARQ);
	A.u.cut.value = LAP.set(x, up ? 1.335 : 1.005, z)
		.applyMatrix4(b.matrixWorld)
		.dot(A.u.up.value);
	const g = horde.gun;
	SPUN.copy(CARQ).multiply(LOCAL.setFromEuler(E3.set(-0.05 - horde.kick * 0.16, aim, 0, 'YXZ')));
	g.quaternion.copy(SPUN);
	g.position
		.set(-0.2, 0.505, 0.1 - horde.kick * 0.16)
		.applyQuaternion(SPUN)
		.add(A.g.position);
	(horde.muzzle ||= new THREE.Vector3()).set(0, 0, 0.75).applyQuaternion(SPUN).add(g.position);
}
// too many of them
function lose() {
	if (G.state !== 'run') return;
	G.state = 'lost';
	G.lt = 0;
	G.tr = 0;
	G.slow = 0.35;
	G.cut = true;
	horde.item = null;
	horde.wall = 0;
	$('note').classList.remove('on');
	$('hud').classList.add('off');
	document.body.classList.add('film');
	snd.mood(0.42, 900, 0.62, 0.5);
	snd.boom(1);
	snd.play('blast', 0.8);
	G.hit = 1;
	G.shake = 1;
	jolt(0, 2, 0);
}
function losing(dt) {
	G.lt += dt;
	G.tr += dt;
	G.slow = Math.min(1, G.slow + dt * 0.5);
	P.s *= Math.exp(-dt * 1.6);
	C.eat.value = 1;
	C.dmg.value = Math.max(C.dmg.value, Math.min(1, G.lt));
	if (G.lt > 0.7) {
		C.gone.value = Math.min(1, C.gone.value + dt * 0.6);
		if (Math.random() < dt * 40) fx.shatter(P.x, P.y + 0.3, P.z, 0, 0);
	}
	if (C.gone.value >= 1) {
		snd.boom(0.7);
		snd.mood(0.3, 1400, 0.85, 1);
		overrun();
	}
}
function overrun() {
	car.root.visible = false;
	const w = G.held || 0,
		was = get('fetch-horde-score'),
		rec = G.score > was;
	G.state = 'end';
	G.slow = 1;
	G.won = false;
	document.body.classList.remove('film');
	if (rec) put_('fetch-horde-score', G.score);
	put_('fetch-horde', w);
	$('eh').textContent = 'Overrun';
	$('ep').textContent =
		`You and Arlo held off ${w === 1 ? 'one wave' : `${w || 'no'} waves`} and deleted ${horde.kills} agent${horde.kills === 1 ? '' : 's'}.`;
	$('final').textContent = G.score.toLocaleString('en-GB');
	$('rec').textContent = rec ? 'Your best score' : `Your best is ${was.toLocaleString('en-GB')}`;
	const got = !(__HOOKS__ && window.__bot) || TEST ? Ga.bank(G.score, 0, 0).got : 0;
	$('medal').replaceChildren(
		Object.assign(document.createElement('span'), {
			textContent: got ? `${got.toLocaleString('en-GB')} bits earned.` : '',
		})
	);
	$('tally').replaceChildren(
		...Object.entries(G.tally)
			.filter(q => q[1])
			.sort((a, b) => b[1] - a[1])
			.slice(0, 6)
			.map(([a, b]) => {
				const d = document.createElement('div'),
					x = document.createElement('dt'),
					y = document.createElement('dd');
				x.textContent = a;
				y.textContent = b.toLocaleString('en-GB');
				d.append(x, y);
				return d;
			})
	);
	$('menu').hidden = false;
	$('again').textContent = 'Go again';
	$('watch').hidden = $('over').hidden = true;
	$('eb').textContent =
		get('fetch-horde') > w
			? `Your best is ${get('fetch-horde')} wave${get('fetch-horde') > 1 ? 's' : ''}.`
			: 'Every wave you clear repairs the car.';
	$('end').classList.remove('day', 'won');
	Sc.offer('horde', G.score, G.run);
	$('hud').classList.add('off');
	setTimeout(() => $('end').classList.remove('off'), TEST ? 0 : 250);
}
// leave the drive for the front page, from the pause screen
function quit() {
	if (G.state !== 'pause') return;
	snd.c?.resume();
	snd.hold(false);
	G.won = false;
	G.day = null;
	reset();
	toTitle();
}
$('tRoam').onclick = enter;
$('tQuit').onclick = quit;
function hold(force) {
	if (G.state === 'run') {
		G.state = 'pause';
		goText('Carry on');
		$('title').classList.add('paused');
		$('title').querySelector('h1').textContent = 'Paused';
		$('title').querySelector('.lede').textContent = G.roam
			? horde.wave
				? horde.left <= 0
					? `Wave ${horde.wave} cleared.`
					: `Wave ${horde.wave}. ${horde.left} agent${horde.left === 1 ? '' : 's'} left.`
				: 'Horde'
			: `${Math.round(G.gap)} metres ahead, ${(tail(P.d) / 1000).toFixed(1)} km to the exit.`;
		$('hud').classList.add('off');
		$('title').classList.remove('off');
		snd.hold(true);
		snd.c?.suspend();
	} else if (G.state === 'pause' && !force) {
		G.state = 'run';
		$('title').classList.add('off');
		$('hud').classList.remove('off');
		last = 0;
		snd.c?.resume();
		snd.hold(false);
		document.activeElement?.blur();
	}
}
// your last few daily runs, drawn as a short table
function ranks(el, day) {
	const days = Bd.recent().slice(0, 5),
		name = d =>
			d === Bd.today()
				? 'Today'
				: new Date(d + 'T12:00').toLocaleDateString('en-GB', {
						weekday: 'short',
						day: 'numeric',
						month: 'short',
					});
	el.replaceChildren(
		...days.map(([d, t]) => {
			const r = document.createElement('div');
			r.className = d === day ? 'me' : '';
			for (const v of [name(d), clockOf(t)]) {
				const s = document.createElement('span');
				s.textContent = v;
				r.append(s);
			}
			return r;
		})
	);
}
$('tGar').addEventListener('click', () =>
	Ga.draw($('gar'), clockOf, () => {
		dress(car, Ga.wrapNow());
		records();
	})
);
// today's road: how everyone did, or your own last few days when the board is out of reach
$('tDay').addEventListener('click', async () => {
	if (!(await Sc.board($('dayL'), Bd.today(), 5))) ranks($('dayL'), Bd.today());
});
Sc.setup(clockOf, Bd.today);
$('dayGo').onclick = () => start(Bd.today());
$('share').onclick = async () => {
	const t = Bd.mine(G.day),
		b = $('share');
	if (!t) return;
	const text = `Fetch, ${new Date(G.day + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}: I escaped in ${clockOf(t)}. Same road for everyone today.`;
	try {
		await navigator.clipboard.writeText(text);
		b.textContent = 'Copied';
	} catch {
		b.textContent = 'Could not copy';
	}
	setTimeout(() => (b.textContent = 'Copy result'), 1800);
};
function finish(win, why) {
	const newC = G.fetch && !(__HOOKS__ && window.__bot) ? Ga.fetched(G.fetch) : [];
	G.fetch = 0;
	G.state = 'end';
	G.slow = 1;
	G.won = win;
	earn();
	let rec = false;
	if (win && !(__HOOKS__ && window.__bot)) {
		if (G.day) {
			rec = Bd.finish(G.day, G.run);
		} else {
			best = get(TK) || null;
			if (!best || G.run < best) {
				rec = true;
				put(TK, G.run.toFixed(2));
			}
		}
	}
	best = G.day ? Bd.mine(G.day) : get(TK) || null;
	const m = tail(P.d),
		k = agents.kills,
		ag = k ? ` ${k} agent${k > 1 ? 's' : ''} deleted.` : '';
	$('eh').textContent = win ? 'Found.' : 'Deleted';
	$('ep').textContent = win
		? `Arlo waited ${clockOf(G.run)}${rec ? ', the shortest yet' : ''}. You came back with ${Math.round(G.dmg)}% damage.${ag}`
		: `${why === 'damage' ? 'Too damaged to leave. The simulation kept you' : 'The collapse caught you'} ${m < 1000 ? Math.round(m / 10) * 10 + ' metres' : (m / 1000).toFixed(1) + ' kilometres'} from home. Arlo is still waiting.${ag}`;
	const saved = !win && G.save && P.d > SAVE - 5;
	if (!saved && !win) G.save = null; /* getting home always leads back to the menu, where every way to play is */
	$('over').hidden = !saved && !win;
	$('over').textContent = win ? 'Drive again' : 'From the start';
	$('menu').hidden = win;
	$('again').textContent = win ? 'Main menu' : G.day ? 'Try again' : saved ? 'Retry the fight' : 'Drive again';
	$('end').classList.toggle('day', !!G.day);
	if (G.day) ranks($('dayE'), G.day);
	tallyUp(win);
	Sc.offer(G.day || 'run', !G.day ? G.score : win ? Math.round(G.run * 100) : 0, G.run);
	$('watch').hidden = rep.n < 130;
	$('eb').textContent = newC.length
		? `New collar for Arlo: ${newC[newC.length - 1].name.toLowerCase()}. It is in the garage.`
		: G.day
			? 'A new road every day.'
			: win
				? ''
				: best
					? `Fastest escape: ${clockOf(best)}.`
					: 'Every agent you delete repairs you.';
	$('hud').classList.add('off');
	$('cap').classList.remove('on');
	document.body.classList.remove('film');
	$('end').classList.toggle('won', win);
	setTimeout(() => $('end').classList.remove('off'), TEST ? 0 : 250);
}
// damage, and the point of no return
// numbers in cells of one width
const digits = (el, s) => {
	if (el.firstChild?.nodeType === 3) el.textContent = '';
	while (el.children.length > s.length) el.lastChild.remove();
	for (let i = 0; i < s.length; i++) {
		const c = el.children[i] || el.appendChild(document.createElement('u')),
			d = s[i] >= '0' && s[i] <= '9';
		if (c.textContent !== s[i]) {
			c.textContent = s[i] === ' ' ? '\u00a0' : s[i];
			c.className = d ? 'dg' : '';
		}
	}
};
const DMG = 100;
function hurt(a, dir = 'f') {
	if (G.state !== 'run') return;
	C.wound(dir, a);
	const was = G.dmg;
	G.dmg = Math.min(
		DMG,
		G.dmg + a * Math.min(1.12, 0.93 + 0.05 * G.level) * (G.dmg > 60 ? 0.8 : 1) * (G.perk?.shell ?? 1)
	);
	$('dmg').classList.remove('bump');
	void $('dmg').offsetWidth;
	$('dmg').classList.add('bump');
	if (was < 70 && G.dmg >= 70 && G.dmg < DMG) {
		snd.line('apart');
	}
	if (G.dmg >= DMG) trap('damage');
}
const mend = a => {
	C.heal(Math.min(1, a / Math.max(12, G.dmg)));
	G.dmg = Math.max(0, G.dmg - a);
};
function trap(why) {
	if (G.state !== 'run') return;
	if (G.roam) {
		lose();
		return;
	}
	put('fetch-lost', 1);
	haunt.lt = -1;
	haunt.lunge = 0;
	haunt.away();
	haunt.ran = -1;
	G.state = 'trapped';
	G.slow = 1;
	G.trick = null;
	G.why = why;
	G.tr = 0;
	boss.on = false;
	boss.hand.visible = false;
	$('boss').classList.remove('on');
	rep.mark('end', 6);
	G.cut = true;
	G.hit = 1;
	document.body.classList.add('film');
	$('hud').classList.add('off');
	snd.mood(0.42, 900, 0.62, 0.5);
	snd.boom(0.9);
	front.children[1].visible = false;
	qte.cancel();
	snd.line(why === 'damage' ? 'his' : 'good');
	her.show('wave', 0, 1);
}
function respawn(manual) {
	if (G.roam) {
		const c = P.cell,
			q = P.charge;
		setDown(P.x, P.z, P.chi);
		P.cell = c;
		P.charge = q;
		return;
	}
	qte.cancel();
	G.trick = null;
	G.rollT = 9;
	if (!manual) snd.line(['down', 'bottom']);
	let d = P.safe;
	const g = T.GAPS.find(g => !g.last && d > g.d - 45 && d < g.d + g.len + 6);
	if (g) d = g.d + g.len + 9;
	const cut = P.b && T.CUTS.find(g => d > g.d - 40 && d < g.d + g.len + 6);
	if (cut) d = cut.d + cut.len + 8;
	for (const h of T.HOLES) if (h.live && Math.abs(d + 6 - h.d) < h.r + 12) d = h.d + h.r + 9;
	d = Math.min(d, 4470);
	P.reset(d, P.b);
	P.launch(manual ? 14 : 34);
	if (!manual) hurt(14, 'b');
	G.pu = 0;
	P.y = T.groundAt(P.x, d, st()) + 0.3;
	P.gy = P.y;
	G.fell = 0;
	G.fade = manual ? 0.6 : 1;
	G.cut = true;
	G.front = Math.min(G.front, d - 55);
	G.note = T.NOTES.findIndex(n => n.d > d);
	if (G.note < 0) G.note = T.NOTES.length;
}

// the camera hangs on a spring. x is to the right, y up, z back towards you. A big hit also stops time for a heartbeat
const K = { x: 0, y: 0, z: 0, r: 0, vx: 0, vy: 0, vz: 0, vr: 0, f: 0, vf: 0 },
	jolt = (x = 0, y = 0, z = 0, r = 0, f = 0) => {
		if (calm) return;
		K.vx += x;
		K.vy += y;
		K.vz += z;
		K.vr += r;
		K.vf += f;
	},
	freeze = () => 0; // hits no longer stop the clock: it read as a stutter
const spring = dt => {
	for (let n = Math.ceil(dt / 0.008), h = dt / n; n--; )
		for (const [q, w, d] of [
			['x', 260, 17],
			['y', 300, 17],
			['z', 150, 15],
			['r', 240, 15],
			['f', 90, 11],
		]) {
			K['v' + q] += (-w * K[q] - d * K['v' + q]) * h;
			K[q] += K['v' + q] * h;
		}
};
const vd = () => -P.vz * (tiny ? tiny.k : 1),
	FREE = { height: (x, d) => Roam.height(x, -d), off: (x, z) => Roam.offTar(x, z) },
	st = () => ({
		time: G.time - (G.lag || 0),
		quake: G.quake,
		seen: G.seen,
		ground: G.roam ? FREE.height : G.out ? () => 0 : null,
		off: G.roam ? FREE.off : null,
	});
// how high the ground is, whichever world is showing
const floor_ = (x, d) => (G.roam ? Roam.height(x, -d) + T.jelly(x, d) : T.groundAt(x, d, st()));
// the ground takes the blow and passes it on
const boing = k => T.boing(P.x, P.z, calm ? k * 0.35 : k, P.speed);
const ev = (n, a, x, z) => {
	if (n === 'hit') {
		G.shake = Math.max(G.shake, a * 0.9);
		snd.crash(a);
		jolt(0, 1.2 * a, -5 * a, (Math.random() - 0.5) * a);
		if (a > 0.5) freeze(0.05);
	}
	if (n === 'scrape') {
		G.shake = Math.max(G.shake, a * 0.3);
		snd.crash(a * 0.5);
		fx.sparks(x, P.y + 0.6, z, 12, P.vx, P.vz);
		if (a > 0.45) hurt(a * 2.2, x > P.x ? 'r' : 'l');
	}
	if (n === 'land') {
		/* the higher you come from, the bigger the wave. A hop makes none at all */ const f = Math.max(0, P.fall),
			big = T.clamp((f - 1.7) / 6.8);
		a = Math.min(a, 0.25 + big * 0.75);
		if (f > 1.9 && !tiny.on) boing(0.14 + 1.95 * big ** 1.05);
		G.shake = Math.max(G.shake, 0.08 + big * 0.45);
		jolt(0, -1.4 - 3.4 * big, 0, 0, 12 + 30 * big);
		snd.play('land', 0.35 + big * 0.75, 1.08 - big * 0.2) || snd.thud(0.4 + a * 0.6);
		for (let i = 0; i < 10; i++)
			fx.dust(P.x + (Math.random() - 0.5) * 2, P.y + 0.2, P.z + (Math.random() - 0.5) * 3, {
				vx: P.vx * 0.3 + (Math.random() - 0.5) * 8,
				vz: P.vz * 0.3 + (Math.random() - 0.5) * 4,
				gs: 4,
				a: 0.3,
			});
	}
	if (n === 'fell' && !G.fell) {
		G.fell = 0.01;
		G.falls++;
	}
};
// while you are small
const tinyEv = (n, a) => {
	const burst = (p, N, w, v) => {
		for (let i = 0; i < N; i++) {
			const q = Math.random() * 6.283,
				s = Math.random() ** 0.5;
			fx.fire.emit({
				raw: 1,
				x: p.x + Math.cos(q) * s * w * tiny.k,
				y: p.y + (0.2 + Math.random() * 0.6) * tiny.k,
				z: p.z + Math.sin(q) * s * w * tiny.k,
				vx: Math.cos(q) * v * s,
				vy: 4 + Math.random() * v,
				vz: Math.sin(q) * v * s + P.vz * 0.4,
				g: 15,
				life: 0.5 + Math.random() * 0.7,
				s: 0.16 + Math.random() * 0.3,
				col: i % 3 ? [13, 4.4, 1.2] : [1.4, 4.6, 12],
				drag: 0.6,
			});
			if (i % 3 === 0)
				fx.smoke.emit({
					raw: 1,
					x: p.x + Math.cos(q) * w * 0.6 * tiny.k,
					y: p.y + 0.3 * tiny.k,
					z: p.z + Math.sin(q) * w * 0.6 * tiny.k,
					vx: Math.cos(q) * v * 0.5,
					vy: 2 + Math.random() * 5,
					vz: Math.sin(q) * v * 0.5,
					drag: 1.6,
					s: 1.4,
					gs: 7,
					life: 1 + Math.random(),
					a: 0.4,
					col: [0.3, 0.3, 0.33],
				});
		}
	};
	if (n === 'grab') {
		talk('shrunk', 0, 1);
		snd.play('click', 1, 0.7);
		qte.cancel();
		if (G.qa) {
			G.qa = null;
			slowOut();
		}
	}
	if (n === 'shrink') {
		snd.play('shrink', 1);
		G.hit = Math.max(G.hit, 0.7);
		jolt(0, -1, -3, 0, 40);
		G.shake = Math.max(G.shake, 0.5);
	}
	if (n === 'boss') {
		snd.play('crawl', 0.9, 1.2);
		setTimeout(() => {
			if (tiny.small && G.state === 'run') snd.line('smol', 0);
		}, 4100);
	}
	if (n === 'step') {
		const near = T.smooth(150, 25, a.d);
		G.shake = Math.max(G.shake, 0.14 + 0.34 * near);
		jolt(0, 0.5 + 1.3 * near, 0);
		snd.thud(0.35 + 0.6 * near, 38);
		for (let i = 0; i < 5; i++) {
			const q = Math.random() * 6.283;
			fx.smoke.emit({
				raw: 1,
				x: a.x + Math.cos(q) * 0.05,
				y: a.y + 0.01,
				z: a.z + Math.sin(q) * 0.05,
				vx: Math.cos(q) * 16,
				vy: 3 + Math.random() * 6,
				vz: Math.sin(q) * 16,
				drag: 1.5,
				s: 3,
				gs: 14,
				life: 1.1 + Math.random() * 0.6,
				a: 0.3,
				col: [0.42, 0.4, 0.38],
			});
		}
	}
	if (n === 'charge') {
		const b = snd.buf.charge;
		snd.play('charge', 0.55, b ? T.clamp(b.duration / a, 0.5, 1.6) : 1);
	}
	if (n === 'lock') {
		snd.beep(980, 0.07, 0.16);
		setTimeout(() => snd.beep(980, 0.07, 0.16), 120);
	}
	if (n === 'blast') {
		snd.play('beam', a.hit ? 1.1 : 0.9) || snd.boom(0.8);
		burst(a, touch ? 34 : 60, 5.5, 13);
		G.shake = Math.max(G.shake, a.hit ? 1 : T.clamp(1.1 - a.d / 34, 0.2, 0.8));
		if (a.hit) {
			G.hit = 1;
			jolt((Math.random() - 0.5) * 5, 5, 3, 0.5, 20);
			P.s *= 0.62;
			P.vy += 5;
			hurt(T.mix(7, 11, G.hard));
			snd.line(['got', 'slow', 'sting']);
		} else if (a.d < 34) {
			pts(200, 'Dodged', 1);
			jolt(0, 1.6, 0, 0, 8);
		}
	}
	if (n === 'toy') {
		snd.crash(0.4 + a * 0.5);
		snd.thud(0.6, 60);
		G.shake = Math.max(G.shake, 0.3 + a * 0.5);
		G.hit = Math.max(G.hit, a * 0.6);
		jolt(0, 0.5, -4 * a, 0);
		fx.sparks(P.x, P.y + 0.6, P.z - 1.6, 22, P.vx * 0.3, P.vz * 0.3);
		hurt(1 + a * 3);
	}
	if (n === 'gone') {
		fx.shatter(a.x, a.y + 0.7, a.z, 0, P.vz * 0.5);
		snd.play('glitch', 0.5, 1.2);
	}
	if (n === 'stun') {
		snd.play('scream', 0.4, 1.5);
		G.shake = Math.max(G.shake, 0.4);
		pts(300, 'Knocked back', 1);
	}
	if (n === 'stone') {
		snd.thud(0.4, 90);
		snd.play('break', 0.22, 1.7);
		G.shake = Math.max(G.shake, 0.16);
		for (let i = 0; i < 9; i++)
			fx.smoke.emit({
				raw: 1,
				x: a.x,
				y: a.y + a.s * 0.4 * tiny.k,
				z: a.z,
				vx: P.vx * 0.7 + (Math.random() - 0.5) * 14,
				vy: 2 + Math.random() * 7,
				vz: P.vz * 0.7 + (Math.random() - 0.5) * 10,
				g: 16,
				s: 0.12 + Math.random() * 0.25 * Math.min(2, a.s),
				gs: 0,
				life: 0.7,
				a: 2.4,
				drag: 0.4,
				vr: 7,
				col: [0.13, 0.125, 0.12],
			});
	}
	if (n === 'grow') {
		snd.line('regrow');
		snd.play('click', 1.2, 0.8);
		snd.play('grow', 1);
		P.charge = 1;
		jolt(0, 0.5, 5, 0, 45);
	}
	if (n === 'squash') {
		pts(2500, 'Squashed', 1);
		snd.play('slam', 1, 0.8) || snd.boom(1);
		snd.play('break', 0.8, 1.3);
		G.shake = Math.max(G.shake, 1);
		jolt(0, 3.4, -1, 0.2);
		mend(18);
		for (let i = 0; i < 3; i++) fx.shatter(a.x, a.y + 0.2, a.z, P.vx * 0.7, P.vz * 0.7);
	}
	if (n === 'big') {
		G.lod = true;
		P.charge = 1;
		P.free = 1.3; /* and it goes, straight at the jump */
		snd.play('launch', 0.8);
		G.kick = 1;
		snd.thud(0.9, 40);
		for (let i = 0; i < 14; i++) {
			const q = (i / 14) * 6.283;
			fx.dust(P.x + Math.cos(q) * 2, P.gy + 0.2, P.z + Math.sin(q) * 2, {
				vx: P.vx * 0.5 + Math.cos(q) * 12,
				vz: P.vz * 0.5 + Math.sin(q) * 12,
				gs: 5,
				a: 0.25,
			});
		}
	}
};
const agentEv = (n, a, j = 0) => {
	const x = (T.xOf(a.u, a.d, a.b) + P.x) / 2,
		z = (-a.d + P.z) / 2;
	if (n === 'check') {
		snd.play('wind', 0.6, 1.2);
		return;
	}
	if (n === 'drop') {
		T.punch(a.d, a.u, 3.1, 0.5, 1);
		snd.beep(150, 0.18, 0.1);
		return;
	}
	if (n === 'spawn') {
		snd.agent();
		if (a.first) {
			if (a.kind) snd.line(a.kind === 1 ? 'block' : 'step');
			else if (!G.told) {
				G.told = true;
				talk('agents');
			}
		} else if (Math.random() < 0.55) snd.line(['fetch', 'bring', 'stopcar', 'runoff'], 9);
	}
	if (n === 'wind') {
		snd.play('wind', 0.55, 1, T.clamp((a.u - G.pu) / 5, -1, 1));
		ram(a);
	}
	if (n === 'shove') {
		jolt((a.u > G.pu ? -1 : 1) * (1.4 + j * 0.12), 0.5, 0, (a.u > G.pu ? 1 : -1) * 0.35);
		G.shake = Math.max(G.shake, 0.25 + j * 0.03);
		snd.crash(0.35 + j * 0.04);
		fx.sparks(x, P.y + 0.6, z, 16 + j * 2, P.vx, P.vz);
		hurt(j * 0.22, a.u > G.pu ? 'r' : 'l');
	}
	if (n === 'rammed') {
		jolt(
			(a.u > G.pu ? -1 : 1) * (2.6 + j * 0.16),
			0.8,
			Math.abs(a.d - P.d) > 3 ? -3 : 0,
			(a.u > G.pu ? 1 : -1) * 0.7
		);
		freeze(0.045);
		G.shake = Math.max(G.shake, 0.4 + j * 0.04);
		G.hit = Math.max(G.hit, 0.7);
		snd.crash(0.6 + j * 0.03);
		fx.sparks(x, P.y + 0.6, z, 26, P.vx, P.vz);
		hurt(
			T.mix(4.5, 8, G.hard) + j * 0.3,
			Math.abs(a.d - P.d) > 3 ? (a.d > P.d ? 'f' : 'b') : a.u > G.pu ? 'r' : 'l'
		);
	}
	if (n === 'kill') {
		freeze(a.how === 'boost' ? 0.085 : 0.06);
		jolt(0, 0.8, a.how === 'boost' ? -5 : 1.5, 0, -30);
		snd.kill();
		G.shake = Math.max(G.shake, 0.5);
		P.charge = Math.min(1, P.charge + 0.4);
		mend(14);
		{
			const w = { pulse: ['Shockwave', 800, 'pulse', 5], boost: ['Straight through', 1000, 'boost', 7] }[
				a.how
			] || ['Down the hole', 1200, 'hole', 7.5];
			pts(w[1], w[0], 1);
			rep.mark(w[2], w[3]);
		}
		snd.line(['fav', 'pay', 'more']);
		for (let i = 0; i < 3; i++) fx.shatter(T.xOf(a.u, a.d, a.b), a.y + 1, -a.d, P.vx, P.vz);
	}
	if (n === 'lost') snd.boom(0.35);
};
// she calls the road out loud. Nothing is written on the screen
const note = n => {
	const s = { L: 'l' + n.grade, R: 'r' + n.grade, jump: 'jmp', gate: '', keepL: 'kl' }[n.type] ?? 'kr';
	G.noteEnd = 0;
	if (!s || n.grade > 2 || G.time - (G.told_ || -9) < 7) return;
	G.told_ = G.time;
	snd.line(s);
};

// she says it to your face
const talk = (k, wait = 0, rage = 0) => {
	const l = snd.line(k); /* mostly she is only a voice. She shows herself when she is angry */
	if (l && rage >= 1 && !G.out && G.state !== 'title' && !boss.on && !boss.won) her.show('sky', l.len + wait, rage);
};
function zap() {
	if (G.roam) {
		use();
		return;
	}
	if (G.state !== 'run' || G.fell) return;
	if (!pulse.fire()) {
		snd.beep(180, 0.09, 0.1);
		return;
	}
	let hitN = agents.pulse(P, G.pu, KILL + (G.perk?.reach || 0), agentEv) + (tiny.on ? tiny.pulse() : 0);
	if (boss.on && boss.cutAt(P, G.pu, 20)) {
		boss.cut = true;
		hitN++;
		G.howl = 0.62;
		howl.fire(P, () =>
			her.place ? [her.place[0], her.place[1] + 4, her.place[2] + 30] : [P.x, P.y + 40, P.z - 200]
		);
		snd.woof('roarf', 1, 0, 1.3);
		jolt(0, 1.2, 5, 0, 26);
	}
	snd.play('slam', 0.9, 0.8) || snd.boom(0.8);
	snd.play('boost', 0.5, 0.7);
	snd.thud(1, 38);
	G.shake = Math.max(G.shake, 0.8);
	G.hit = Math.max(G.hit, 0.55);
	if (qte.on && G.qa) {
		qte.cancel();
		G.qa = null;
	}
	for (let i = 0; i < 26; i++) {
		const a = (i / 26) * 6.283;
		fx.dust(P.x + Math.cos(a) * 2.4, P.y + 0.2, P.z + Math.sin(a) * 2.4, {
			vx: P.vx * 0.8 + Math.cos(a) * 22,
			vz: P.vz * 0.8 + Math.sin(a) * 22,
			drag: 2.4,
			gs: 4,
			a: 0.22,
			life: 0.9,
		});
	}
}
const slowIn = () => {
		snd.play('slow', 0.6);
		snd.mood(0.42, 1300, 0.93, 0.05);
	},
	slowOut = () => snd.mood(0.5, 19000, 1, 0.18);
// an agent winds up to hit you: answer it and it is the one that gets hit
function ram(a) {
	let near = 1e9,
		gap = null;
	if (!a.b)
		for (const g of T.GAPS)
			if (g.side && a.d < g.d + g.len && g.d - a.d < near) {
				near = g.d - a.d;
				gap = g;
			}
	const lure = gap && near < 95 && a.u * gap.side > 0;
	if (qte.on || G.trick || G.fell || P.boosting || G.qc > (lure ? 3 : 0) || P.speed < 22) return;
	const side = a.u < G.pu ? 'l' : 'r',
		s = side === 'l' ? -1 : 1;
	a.qte = true;
	G.qa = a;
	slowIn();
	guide.watch(s);
	if (Math.random() < 0.6) snd.line(['brace', 'behind', 'still']);
	qte.start({
		side,
		time: T.mix(1.25, 0.8, G.hard),
		open: T.mix(0.56, 0.66, G.hard),
		slow: 0.46,
		hit() {
			G.qa = null;
			G.qc = T.mix(5, 3.2, G.hard);
			slowOut();
			freeze(0.09);
			jolt(s * 3.4, 0.6, 0, -s * 0.9, -20);
			agents.slam(a, s, P);
			P.charge = Math.min(1, P.charge + 0.3);
			snd.play('slam', 1) || snd.crash(1);
			pts(300, 'Slammed', 1);
			rep.mark('slam', 4);
			G.shake = Math.max(G.shake, 0.75);
			G.hit = Math.max(G.hit, 0.3);
			const x = (T.xOf(a.u, a.d, a.b) + P.x) / 2;
			fx.sparks(x, P.y + 0.6, (-a.d + P.z) / 2, 44, P.vx, P.vz);
			snd.line(['clever', 'imposs', 'no']);
		},
		miss() {
			G.qa = null;
			G.qc = T.mix(5, 3.5, G.hard);
			slowOut();
			agents.release(a);
			snd.play('fail', 0.5);
			snd.line(['got', 'slow', 'sting']);
		},
	});
}
// how long until the car is back on something solid
const flight = (vy = P.vy) => {
	const S = st();
	let t = 0,
		y = P.y,
		d = P.d;
	const v = -P.vz;
	while (t < 3) {
		t += 0.02;
		vy -= P.grav * 0.02;
		y += vy * 0.02;
		d += v * 0.02;
		const g = T.groundAt(T.xOf(P.u, d, P.b), d, S);
		if (y <= g) return { t, ok: true };
		if (y < T.baseH(d) - 1) break;
	}
	return { t, ok: false };
};
// a jump is a jump: drive off the lip and fly. If you arrive a little slow it still carries you over
function stunts(dt) {
	if (P.air && !G.jumpT && !G.fell)
		for (const g of P.b ? T.CUTS : T.GAPS) {
			if (g.side || g.last || g.d <= G.leapt || P.d > g.d + g.len) continue;
			if (P.d < g.d - 9) break;
			G.leapt = g.d;
			P.guide = true;
			P.falling = false;
			if (P.speed > 17) {
				let up = P.vy,
					f = flight(up);
				while (!f.ok && up < 11) f = flight((up += 0.3));
				P.vy = up;
			}
			G.jumpT = 0.001;
			rep.mark('jump', 4.5);
			snd.line('jump', 20);
			break;
		}
	if (P.air && !G.jumpT && !G.fell)
		for (const h of T.HUMPS)
			if (P.d > h - 4 && P.d < h + 16) {
				P.guide = true;
				G.jumpT = 0.001;
				rep.mark('jump', 4.5);
			}
	if (!G.jumpT) return;
	if (P.air && !G.fell) {
		G.jumpT += dt;
		return;
	}
	if (!G.fell && G.jumpT > 0.25) pts(200 + Math.round(G.jumpT * 30) * 10, 'Jump', 1);
	G.jumpT = 0;
	P.guide = false;
}
// the collapse catches your back wheels: fight it off
function grabbed(dt) {
	G.mc -= dt;
	if (qte.q?.mash) {
		G.has = 1 - qte.q.n / qte.q.mash;
		return;
	}
	G.has = Math.max(0, G.has - dt * 3);
	if (G.gap > 24 || G.mc > 0 || qte.on || boss.on || G.trick || P.air || G.fell) return;
	G.mc = 18;
	slowIn();
	snd.line('have');
	qte.start({
		side: 'l',
		mash: 6 + Math.min(4, G.level),
		time: 2.4,
		slow: 0.6,
		hit() {
			slowOut();
			G.front -= 42;
			P.s += 10;
			P.charge = Math.min(1, P.charge + 0.4);
			G.shake = Math.max(G.shake, 0.7);
			snd.play('slam', 0.8, 1.1);
			snd.line(['no', 'imposs']);
			for (let i = 0; i < 3; i++) fx.shatter(P.x, P.y + 0.3, P.z + 2, P.vx * 0.5, P.vz * 0.5);
		},
		miss() {
			slowOut();
			G.mc = 11;
			hurt(9, 'b');
			G.hit = 1;
			snd.play('fail', 0.6);
			snd.line(['got', 'slow']);
		},
	});
}
// time runs at the pace of whatever is happening
const wheel = () => {
	const ax = navigator.getGamepads?.()[0]?.axes[0] || 0;
	return (keys.r ? 1 : 0) - (keys.l ? 1 : 0) || ax;
};
function pace(dt) {
	qte.update(dt, wheel());
	if (G.state !== 'run') return;
	if (G.stop > 0) {
		G.stop -= dt;
		G.slow = 0.05;
		return;
	}
	const w =
		haunt.slow && !qte.on
			? haunt.slow
			: qte.on
				? calm
					? Math.max(0.5, qte.slow)
					: qte.slow
				: G.trick?.st === 'roll'
					? 0.5
					: 1;
	G.slow += (w - G.slow) * (1 - Math.exp(-dt * (w < G.slow ? 9 : 5)));
}

// ---------- score ----------
let popT = 0;
function pts(n, label, up = 0) {
	const v = Math.round(n * G.mult);
	G.score += v;
	G.tally[label] = (G.tally[label] || 0) + v;
	G.chain = 7;
	if (up && G.mult < 5) G.mult++;
	popT = 1.6;
	$('pop').textContent = `+${v.toLocaleString('en-GB')}`;
	$('pop').classList.remove('on');
	void $('pop').offsetWidth;
	$('pop').classList.add('on');
}
let top = 0;
try {
	top = +localStorage.getItem('fetch-score-2') || 0;
} catch {}
function tallyUp(win) {
	const t = G.tally,
		sum = (...k) => k.reduce((s, q) => s + (t[q] || 0), 0),
		rows = [
			['Slides', sum('Slide')],
			['Jumps', sum('Jump')],
			['Close calls', sum('Close')],
			['Arlo found', sum('Arlo')],
			['Tennis balls', sum('Ball')],
			['Agents', sum('Slammed', 'Shockwave', 'Straight through', 'Down the hole')],
			['Her', sum('Knocked back', 'Hit her', 'She let go', 'Dodged', 'Squashed')],
		];
	if (win) {
		rows.push(
			['Time left', Math.max(0, Math.round((170 - G.run) * 60))],
			['Undamaged', Math.round((100 - G.dmg) * 40)]
		);
		G.score += rows[rows.length - 2][1] + rows[rows.length - 1][1];
	}
	const rec = G.score > top && (!(__HOOKS__ && window.__bot) || TEST);
	if (rec) {
		top = G.score;
		try {
			localStorage.setItem('fetch-score-2', String(top));
		} catch {}
	}
	const el = $('tally');
	el.replaceChildren(
		...rows
			.filter(r => r[1])
			.map(([a, b]) => {
				const d = document.createElement('div'),
					x = document.createElement('dt'),
					y = document.createElement('dd');
				x.textContent = a;
				y.textContent = b.toLocaleString('en-GB');
				d.append(x, y);
				return d;
			})
	);
	$('final').textContent = G.score.toLocaleString('en-GB');
	{
		const e = $('medal');
		e.replaceChildren();
		if (!(__HOOKS__ && window.__bot) || TEST) {
			const m = win && !G.day ? Math.min(G.save?.used ? 2 : 3, Ga.medalFor(G.run)) : 0,
				b = Ga.bank(G.score, m),
				have = Ga.medal(),
				t = document.createElement('span');
			if (win && !G.day) {
				e.append(Ga.pip(m));
				const s = document.createElement('b');
				s.textContent = b.fresh ? `New ${Ga.NAMES[m].toLowerCase()} medal` : `${Ga.NAMES[m]} medal`;
				e.append(s);
			}
			t.textContent = `${b.got.toLocaleString('en-GB')} bits earned${win && !G.day && have < 3 ? `. ${Ga.NAMES[have + 1]} is under ${clockOf(Ga.TIMES[have - 1])}${G.save?.used && m === 2 ? ' without a retry' : ''}` : ''}.`;
			e.append(t);
		}
	}
	$('rec').textContent = rec
		? 'Your best score'
		: top
			? `Your best is ${top.toLocaleString('en-GB')}`
			: 'Slide, jump and fight back to score';
}
// ---------- her, in the road ----------
let bctx = null;
function bossEv(n, a) {
	if (n === 'raise') {
		guide.come(-boss.side);
		snd.play('wind', 0.8, 0.7);
		if (Math.random() < 0.6) snd.line('noroad', 6);
	}
	if (n === 'slam') {
		jolt(0, 5.5, 2, (Math.random() - 0.5) * 1.2);
		snd.play('slam', 1, 0.7) || snd.boom(1);
		snd.play('break', 0.9, 0.8);
		snd.thud(1, 34);
		G.shake = Math.max(G.shake, 1);
	}
	if (n === 'grab') {
		snd.play('break', 0.8, 0.7);
		snd.line('catch', 5);
	}
	if (n === 'throw') {
		snd.play('swipe', 0.9, 0.7);
		if (qte.on || G.trick || P.air || G.fell) return;
		const side = a.u0 > G.pu ? 'r' : 'l';
		slowIn();
		qte.start({
			side,
			boss: true,
			time: T.mix(1.35, 0.95, G.hard),
			open: T.mix(0.58, 0.66, G.hard),
			slow: 0.58,
			hit() {
				slowOut();
				boss.knock(P);
				P.sv += side === 'r' ? 4 : -4;
				P.charge = Math.min(1, P.charge + 0.35);
				pts(400, 'Knocked back', 1);
				snd.play('slam', 1);
				snd.crash(0.8);
				G.shake = Math.max(G.shake, 0.7);
				fx.sparks(P.x, P.y + 0.9, P.z - 2, 40, P.vx, P.vz);
			},
			miss() {
				slowOut();
				if (bctx) boss.land(bctx);
				if (G.dodged) {
					G.dodged = 0;
					qte.el.className = 'on hit';
				}
			},
		});
	}
	if (n === 'wreck') {
		G.hit = 1;
		G.shake = Math.max(G.shake, 0.9);
		snd.crash(1);
		snd.play('fail', 0.5);
		fx.sparks(P.x, P.y + 0.8, P.z - 1.5, 40, P.vx, P.vz);
		hurt(T.mix(9, 14, G.hard));
		snd.line(['sting', 'got', 'slow']);
	}
	if (n === 'dodge') {
		G.dodged = 1;
		pts(150, 'Dodged');
	}
	if (n === 'hit') {
		freeze(0.1);
		jolt(0, 1.5, -5, 0, -40);
		pts(a === 'bark' ? 2500 : 1500, 'Hit her', 1);
		rep.mark('hit', 8.5);
		G.front -= 22;
		snd.play('thunder', 0.8, 1.3);
		snd.play('dissolve', 0.9, 0.8);
		G.shake = Math.max(G.shake, 0.8);
		if (boss.hp > 0) {
			if (boss.hits % 2) snd.line('face');
			else snd.line(['imposs', 'no', 'pay']);
		}
	}
	if (n === 'won') {
		pts(5000, 'She let go', 1);
		rep.mark('won', 10);
		snd.line('nono');
		snd.boom(1);
		snd.arch();
		mend(40);
		P.charge = 1;
		P.free = 2.6;
		G.front -= 110;
		G.bonus = 110;
		pulse.n = 2;
		G.slow = 0.55;
		$('boss').classList.remove('on');
		$('clock').classList.remove('gain');
		void $('clock').offsetWidth;
		$('clock').classList.add('gain');
	}
	if (n === 'lost') {
		$('boss').classList.remove('on');
		G.front = Math.max(G.front, Math.min(P.d - 34, G.front + 30));
		snd.play('roar', 0.5);
		snd.line('laugh');
	}
}
function fight(dt) {
	if (G.howl > 0 && (G.howl -= dt) <= 0 && boss.on) {
		boss.flinch = 0;
		her.burst = 1.35;
		boss.hurt(bossEv, 'bark', 2);
		snd.play('break', 1, 1.2);
		G.shake = 1;
	}
	if (!boss.on && !boss.done && P.d > FROM && P.d < TO - 500 && !P.air && !qte.on) {
		boss.begin(P, her);
		for (const a of agents.a) if (a.on && a.st !== 'fall') a.st = 'leave';
		G.qa = null;
		pulse.n = 2;
		snd.line('enough');
		snd.play('thunder', 1, 0.8);
		const b = $('bossb');
		b.replaceChildren(...Array.from({ length: boss.max }, () => document.createElement('i')));
		$('boss').classList.add('on');
		G.dodged = 0;
	}
	if (!boss.on && !boss.bits.some(b => b.on) && !boss.hand.visible && !T.HOLES.some(h => h.live)) return;
	bctx = {
		P,
		u: G.pu,
		vd: vd(),
		ev: bossEv,
		her,
		live: !qte.on && !G.trick && !G.fell,
		hard: G.hard,
		time: qte.q?.boss ? qte.q.k || 0 : null,
	};
	boss.update(dt, bctx);
	if (boss.on) [...$('bossb').children].forEach((e, i) => e.classList.toggle('off', i >= boss.hp));
}
// ten seconds of something going wrong
function glitches(dt, run) {
	const e = wx.update(dt, P.d, run && !boss.on);
	if (e && e !== 'clear') {
		if (KINDS[e].say) snd.line(KINDS[e].say);
		snd.play('dissolve', 0.6, 0.7);
		G.hit = Math.max(G.hit, 0.9);
		CM.white.value = calm ? 0 : 0.06;
		if (e === 'night') pulse.n = 2;
		if (e === 'rain') snd.play('thunder', 0.8);
	}
	if (e === 'clear') {
		G.hit = Math.max(G.hit, 0.6);
		snd.play('slow', 0.4, 1.4);
	}
	if (!tiny.on) {
		const f = wx.k.float,
			high = Math.max(0, P.y - Math.max(P.gy, T.baseH(P.d)) - 5);
		if (f > 0.3 && P.air && !G.trick && P.vy > 8) P.vy = 8;
		P.grav = 17 - 9 * f + f * Math.min(14, high * 2.2);
	} // floats, but never out of reach of the road
	P.grip = 1 - 0.2 * wx.k.rain;
	// lightning: two quick flashes, then the sound catches up
	P.wet = wx.k.rain > 0.3 ? 2 : 1;
}
const LOST = 17.0,
	TORN = 8.5,
	TAKEN = 13.25,
	WHEEL = 4.5,
	TAIL = 3.4,
	HOLDS = 1.15,
	LIT = 5.2,
	BLAST = 1.7; // how long the opening lasts, when the portal tears open with him inside it, and when it is ripped away
const STOP = 4.3,
	PAN = 5.1,
	OPEN = 8.9,
	UP = 9.45,
	HOP = 11.62,
	IN = 11.95,
	AWAY = 16.3,
	OUT = 19.4,
	PUP = [-1.15, -6.4],
	strike = (t, a) =>
		t < a || t > a + 1.1 ? 0 : Math.exp(-(t - a) * 4) * (Math.sin((t - a) * 47) > -0.3 ? 1 : 0.25) * 1.3;
const DAWNED = 12;
function stageOpen() {
	G.state = 'open';
	G.op = 0;
	G.opSkip = false;
	G.opAt = performance.now();
	P.reset(DAWNED);
	P.y = P.gy = T.groundAt(P.x, DAWNED, st());
	G.seen = DAWNED;
	G.front = DAWNED - 2600;
	G.pu = 0;
	G.cut = G.lod = true;
	U.whole.value = 1;
	for (const b of [...balls, ...cells]) b.dead = true;
	for (const q of web.pops) q.dead = true;
}
// how it starts. He is sitting in the road in front of the car, pleased with himself. Then the world forgets how to draw him
function opening(dt) {
	const was = G.op,
		t = (G.op += dt),
		at = q => !G.opSkip && was < q && t >= q,
		d = P.d + 6.2,
		x = T.xOf(0, d),
		y = T.groundAt(x, d, st()),
		A = arlo;
	A.g.visible = t < 5.25;
	A.g.position.set(x, y, -d);
	A.g.rotation.y = P.chi + 0.22;
	A.g.scale.setScalar(1);
	A.lod(2.6);
	A.look = 0;
	if (was === 0) {
		A.sm = A.smile = 0;
		A.t = 0;
		A.amp = 0;
	}
	A.smile = t > 0.75 && t < 3.15 ? 1 : 0;
	A.mood = t > 0.9 && t < 3.1 ? 1 : 0;
	A.nod = T.smooth(3.1, 3.5, t) * 0.22;
	if (at(1.0)) {
		A.want = 0.3;
		A.next = 1.3;
	}
	if (at(3.1)) {
		A.want = 0;
		A.next = 9;
	}
	A.u.wind.value = 0.4;
	A.u.rim.value.set(1.5, 1.05, 0.62);
	A.u.fill.value = 0.34;
	const j = (a, w) => (t > a && t < a + w ? 1 : 0);
	A.u.false_.value = calm ? 0 : j(2.95, 0.1) * 0.62 + j(3.32, 0.14) * 0.8;
	A.u.gone.value = T.smooth(3.45, 5.15, t);
	A.update(dt);
	if (at(0.5)) snd.play('pant', 0.55);
	if (at(1.95)) {
		snd.woof('woof', 1, 0, 1);
		A.bark();
	}
	if (at(2.95) || at(3.32)) {
		G.hit = 0.8;
		snd.play('dissolve', 0.5, 1.5);
	}
	if (at(3.05)) snd.mood((snd.wallAt[1] / 2.1) * 0.7, snd.wallAt[0] * 0.8, 0.82, 0.12, snd.wallAt[0]);
	if (at(3.4)) {
		snd.play('whine', 0.9);
		snd.play('dissolve', 1, 0.75);
	}
	if (at(5.2)) snd.boom(0.35);
	if (t > 3.5 && t < 5.1 && Math.random() < dt * 34) {
		const k = A.u.gone.value;
		fx.fire.emit({
			x: x + (Math.random() - 0.5) * 0.5,
			y: y + k * 0.75 + Math.random() * 0.15,
			z: -d + (Math.random() - 0.5) * 0.5,
			vx: (Math.random() - 0.5) * 1.4 - Math.sin(P.chi) * 9 * T.smooth(3.9, 5, t),
			vy: 0.8 + Math.random() * 2.6 + 2 * T.smooth(3.9, 5, t),
			vz: (Math.random() - 0.5) * 1.4 - Math.cos(P.chi) * 9 * T.smooth(3.9, 5, t),
			g: -1.5,
			life: 0.5 + Math.random() * 0.7,
			s: 0.035 + Math.random() * 0.05,
			col: [0.9, 3.4, 8],
		});
	}
	// the way out tears open up the road, and there he is, on the other side of it. Then it is dragged away, with him inside
	if (at(TORN)) {
		snd.play('pull', 0.8, 1.25);
		snd.thud(0.9, 46);
		G.shake = Math.max(G.shake, 0.6);
	}
	if (at(TORN + 1.0)) snd.play('pant', 0.3);
	for (const [q, k, v] of [
		[TORN + 0.75, 'woof', 0.5],
		[TORN + 3.2, 'woof2', 0.5],
		[TAKEN - 0.35, 'woof', 0.55],
	])
		if (at(q)) {
			snd.woof(k, v, 0, 0.8, 0.94);
			gate.userData.yap = 0.3;
		}
	// she is the one who has him. She keeps whatever gets lost, and nobody has ever come back for any of it
	if (at(2.3)) snd.line('lost');
	if (at(5.35)) snd.line('ends');
	if (at(TORN + 1.0)) snd.line('keep');
	if (at(TAKEN - 1.55)) snd.line('good', 0);
	// her pointer drops in, clicks him twice, and he is deleted. Later it takes hold of the portal and drags that away as well
	{
		const cq = cam.quaternion,
			rt = tmp.set(1, 0, 0).applyQuaternion(cq),
			up_ = hs.set(0, 1, 0).applyQuaternion(cq),
			bk = cv.set(0, 0, 1).applyQuaternion(cq),
			tap = (t > 2.95 && t < 3.07) || (t > 3.32 && t < 3.44) ? 1 : 0;
		if (at(2.95) || at(3.32)) {
			snd.play('click', 1.1, 0.8);
			snd.thud(0.35, 60);
		}
		if (t > 2.05 && t < 4.7) {
			const k = 1 - (1 - T.clamp((t - 2.05) / 0.8)) ** 3,
				go = T.smooth(3.75, 4.6, t),
				a = (1 - k) * 2.6 + go * 2.4,
				b = (1 - k) * 1.7 + go * 2.0;
			web.aim(
				2,
				x + rt.x * (0.04 + a) + up_.x * b + bk.x * 0.75,
				y + 0.6 + rt.y * a + up_.y * b + bk.y * 0.75,
				-d + rt.z * (0.04 + a) + up_.z * b + bk.z * 0.75,
				(tall_() ? 0.42 : 0.5) * (tap ? 0.84 : 1),
				cq
			);
			web.bk.value =
				t > 2.95 ? (1 - T.smooth(3.9, 4.5, t)) * (t < 3.15 ? 0.6 + 0.4 * Math.sign(Math.sin(t * 90)) : 1) : 0;
			const q = T.smooth(2.95, 3.12, t);
			web.bs.value.set(0.7 * q + 0.01, 0.84 * q + 0.01);
			web.box.position.set(
				x + rt.x * (0.31 - 0.35 * q) + bk.x * 0.32,
				y + 0.82 - 0.39 * q + bk.y * 0.32,
				-d + rt.z * (0.31 - 0.35 * q) + bk.z * 0.32
			);
			web.box.quaternion.copy(cq);
			web.box.scale.set(0.7 * q + 0.01, 0.84 * q + 0.01, 1);
		} else if (t > TAKEN - 0.95 && t < TAKEN + 0.62) {
			const F = gate.userData.at || cam.position,
				k = 1 - (1 - T.clamp((t - TAKEN + 0.95) / 0.7)) ** 3,
				tp = t > TAKEN - 0.2 && t < TAKEN - 0.06;
			if (at(TAKEN - 0.2)) snd.play('click', 1.2, 0.5);
			web.aim(
				2,
				F.x + rt.x * (4 + (1 - k) * 50) + up_.x * (1 - k) * 34 + bk.x * 6,
				F.y - 5 + up_.y * (1 - k) * 34,
				F.z + rt.z * (4 + (1 - k) * 50) + bk.z * 6,
				21 * (tp ? 0.84 : 1),
				cq
			);
			web.bk.value = 0;
		} else {
			web.lift(2);
			web.bk.value = 0;
		}
		if (t > 3.6)
			web.parade(t - 4.2, dt, {
				x,
				y,
				z: -d,
				chi: P.chi,
				tall: tall_(),
				pull: T.clamp((t - TAKEN) / 0.8),
				to: gate.userData.at || cam.position,
			});
		if (at(5.0)) snd.play('embers', 0.4);
	}
	if (at(TAKEN)) {
		snd.play('snap', 1);
		snd.play('whine', 0.8);
		G.shake = 1;
		G.hit = 0.8;
	}
	if (at(TAKEN + 0.25)) {
		snd.play('roarf', 0.5, 0.7);
		gate.userData.yap = 0.5;
	}
	// and she tells you so, to your face. The next thing on the screen is what you think of that
	if (at(TAKEN + 0.25)) {
		const l = snd.line('never_', 0);
		her.show('sky', l ? l.len : 4, 1);
	}
	if (at(TAKEN + 0.9)) snd.wall(1.2);
	// a quiet evening until he goes. Then everything behind the car goes with him
	if (t < 3.4) G.front = P.d - 2600;
	else if (at(3.4)) {
		G.front = P.d - 230;
		G.shake = 1;
		G.hit = 1;
		snd.boom(1);
		snd.play('roar', 0.8);
	} else G.front = Math.min(P.d - 90, G.front + dt * 60);
	U.whole.value = 1 - T.smooth(3.38, 4.9, t);
	if (t > 3.3 && t < 5) G.lod = true;
	G.gap = P.d - G.front;
	if (t >= LOST) {
		web.still();
		reset();
		haunt.away();
		A.mood = 0;
		A.nod = 0;
		G.state = 'ready'; /* the same spot, the same moment: he was taken from right here */
		G.go = G.go0 = calm ? 2.4 : G.opSkip ? 3.9 : 5.5;
		G.cut = true;
		snd.wall(0.2);
		if (calm) {
			document.body.classList.remove('film');
			snd.mood(0.62, 19000, 1, 0.04);
		}
	}
}
// They took him. The car is held on its front brakes with the back wheels spinning: smoke, then the tail swinging from side to side, wider and wider, until it is let go
function fury(dt) {
	const e = G.go0 - G.go,
		g = G.go,
		full = G.go0 > 3,
		k = T.smooth(full && G.go0 > 5 ? 0.75 : 0, full && G.go0 > 5 ? 1.5 : 0.7, e) * (calm ? 0.5 : 1),
		up = T.smooth(Math.min(G.go0, WHEEL), 0.2, g),
		was = g + dt,
		at = q => was > q && g <= q,
		q = G.time;
	G.fury = k * (0.45 + 0.55 * up);
	if (G.chi0 === undefined || !G.fan0) {
		G.fan0 = 1;
		G.chi0 = P.chi;
		G.x0_ = P.x;
		G.z0_ = P.z;
		G.sway = 0;
		G.pend = 0;
	}
	// the tail: a pendulum on the front axle, driven harder and harder, and pulled straight just before it goes
	if (full && !calm) {
		const amp = T.smooth(TAIL + 0.5, 1.9, g) * T.smooth(0.1, 0.5, g);
		G.pend += dt * (5.4 + 2.0 * up);
		const a = Math.sin(G.pend) * 0.34 * amp;
		G.sway = a;
		P.chi = P.yaw = G.chi0 + a;
		P.beta = 0;
		const f = 1.48;
		P.x = G.x0_ - Math.sin(G.chi0) * f + Math.sin(P.chi) * f;
		P.z = G.z0_ - Math.cos(G.chi0) * f + Math.cos(P.chi) * f;
		P.d = -P.z;
		P.park = -a * 1.5;
	}
	const s = Math.sin(P.yaw),
		c = Math.cos(P.yaw);
	P.burn = ((P.burn || 0) + dt * (24 + 90 * up) * k) % 628.318;
	C.brake.value = 1;
	if (!calm) {
		P.bpv += dt * (Math.sin(q * 71) * 1.1 + Math.sin(q * 43) * 0.8 - 1.2 * up) * k;
		P.brv += dt * (Math.sin(q * 57 + 1) * 1.6 + (G.sway || 0) * 26) * k;
		P.bhv += dt * Math.sin(q * 83) * 1.6 * k;
		G.shake = Math.max(G.shake, (0.08 + 0.3 * up * up) * k);
	}
	if (at(LIT)) {
		snd.thud(1, 44);
		snd.play('whine', 0.9, 0.7);
		G.shake = Math.max(G.shake, 0.35);
	}
	if (at(full ? Math.min(G.go0 - 0.02, WHEEL + 0.35) : G.go0 - 0.02)) {
		const b = snd.buf.burn;
		snd.play('burn', 0.85, b && full ? T.clamp(b.duration / Math.min(G.go0, WHEEL + 0.35), 0.8, 1.3) : 1);
		snd.play('scream', 0.22, 0.62);
	}
	if (full)
		for (const t of [1.6, 1.05, 0.62, 0.3])
			if (at(t)) {
				snd.thud(0.5 + (1.6 - t) * 0.5, 46);
				G.kick = 1;
				G.shake = Math.max(G.shake, 0.4);
				for (let i = 0; i < 12; i++) spit(s, c, 1.6);
			}
	const sm =
		(touch ? 40 : 74) *
		(0.7 + 0.9 * up) *
		k *
		(full && g < HOLDS + 0.55 ? 0.3 : 1) /* thinner at the end, so the car is there to be seen when it goes */;
	fx.acc += dt * sm;
	while (fx.acc > 1) {
		fx.acc--;
		const d = Math.random() < 0.5 ? 1 : -1,
			out = Math.random(),
			red = Math.random() < 0.3;
		fx.smoke.emit({
			x: P.x + s * 1.62 + c * d * 0.92,
			y: P.gy + 0.16,
			z: P.z + c * 1.62 - s * d * 0.92,
			gy: P.gy,
			vx: s * (2.2 + out * 4.5) + c * d * (0.8 + Math.random() * 3.4),
			vz: c * (2.2 + out * 4.5) - s * d * (0.8 + Math.random() * 3.4),
			vy: 0.5 + Math.random() * (1.5 + up),
			drag: 1.1,
			s: 0.5,
			gs: 4.6 + Math.random() * 3.2,
			life: 1.5 + Math.random() * 1.4,
			a: 0.4,
			wind: 0.5,
			col: red ? [1.15, 0.72, 0.66] : [0.95, 0.95, 0.98],
		});
	}
	if (Math.random() < dt * (40 + 50 * up) * k) spit(s, c, 1);
	// two black arcs under it, where the tyres have been
	if (full && k > 0.3)
		for (const w of [0, 1]) {
			const u = w ? 1 : -1,
				x = P.x + s * 1.43 + c * u * 0.85,
				z = P.z + c * 1.43 - s * u * 0.85;
			fx.skid.mark(w, x, floor_(x, -z) + 0.035, z, s, c, 0.8);
		}
}
const spit = (s, c, v) => {
	const d = Math.random() < 0.5 ? 1 : -1;
	fx.fire.emit({
		x: P.x + s * 1.5 + c * d * 0.88,
		y: P.gy + 0.05,
		z: P.z + c * 1.5 - s * d * 0.88,
		vx: (s * (4 + Math.random() * 9) + (Math.random() - 0.5) * 3) * v,
		vz: (c * (4 + Math.random() * 9) + (Math.random() - 0.5) * 3) * v,
		vy: (0.6 + Math.random() * 2.6) * v,
		g: 9,
		life: 0.3 + Math.random() * 0.4,
		s: 0.035 + Math.random() * 0.04,
		col: [14, 5, 1.2],
	});
};
// straight through one of her pop-ups. It costs nothing and gives a little back. The same place answers for her pointer
function shut_(hit) {
	if (web.pop > 0) {
		snd.beep(620, 0.05, 0.1 * web.pop);
		snd.beep(930, 0.09, 0.08 * web.pop);
		web.pop = 0;
	}
	if (web.clicked > 0) {
		snd.play('click', 1.1 * web.clicked, 0.62);
		snd.thud(0.5 * web.clicked, 50);
		web.clicked = 0;
	}
	if (web.near > 0) {
		snd.play('crawl', 0.75 * web.near, 0.9);
		web.near = 0;
	}
	if (!hit) return;
	pts(150, 'Pop-up', 1);
	P.charge = Math.min(1, P.charge + (P.cell ? 0.08 : 0));
	snd.play('popup', 0.8) || snd.smash();
	G.kick = Math.max(G.kick, 0.7);
	G.shake = Math.max(G.shake, 0.22);
	jolt(0, 0, 1.4, 0, 12);
	fx.shatter(hit.x, hit.y + 0.5, hit.z, P.vx, P.vz);
	fx.shatter(hit.x, hit.y + 1.2, hit.z, P.vx * 0.9, P.vz * 0.9);
}
// a piece of the portal's light. The first one switches boost on
function powered() {
	const first = !P.cell;
	P.cell = true;
	P.charge = G.roam ? Math.min(1, P.charge + (first ? 0.7 : 0.5)) : 1;
	G.kick = 1;
	pts(200, 'Boost', 1);
	snd.play('cell', 0.8, 1 + Math.min(0.25, bits.got * 0.02)) || snd.arch();
	jolt(0, 0.25, 1.5, 0, 14);
	$('dial').classList.remove('fill');
	void $('dial').offsetWidth;
	$('dial').classList.add('fill');
	if (first && !touch && !get('fetch-boosted')) {
		G.teach = 3.2;
		$('hint').classList.add('two');
	}
	const s = Math.sin(P.yaw),
		c = Math.cos(P.yaw);
	for (let i = 0; i < 16; i++) {
		const a = (i / 16) * 6.283;
		fx.fire.emit({
			x: P.x - s * 2.6 + c * Math.cos(a) * 0.9,
			y: P.y + 0.8 + Math.sin(a) * 0.8,
			z: P.z - c * 2.6 - s * Math.cos(a) * 0.9,
			vx: P.vx * 0.82 + c * Math.cos(a) * 5,
			vy: Math.sin(a) * 5 + 1.5,
			vz: P.vz * 0.82 - s * Math.cos(a) * 5,
			g: 4,
			life: 0.35 + Math.random() * 0.3,
			s: 0.07,
			col: [13, 6.2, 1.6],
		});
	}
}
// and let go
function unleash() {
	const big = !calm && G.go0 > 3,
		s = Math.sin(P.yaw),
		c = Math.cos(P.yaw);
	G.fury = 0;
	P.park = 0;
	G.kick = 1;
	if (G.fan0) {
		P.chi = P.yaw = G.chi0;
		P.x = G.x0_;
		P.z = G.z0_;
		P.d = -P.z;
		G.fan0 = 0;
		G.sway = 0;
	}
	for (let i = 0; i < (big ? (touch ? 34 : 70) : touch ? 14 : 26); i++) {
		const d = i % 2 ? 1 : -1,
			f = big ? 2.1 : 1;
		fx.smoke.emit({
			x: P.x + s * 1.7 + c * d * 0.9,
			y: P.gy + 0.2,
			z: P.z + c * 1.7 - s * d * 0.9,
			gy: P.gy,
			vx: (s * (3 + Math.random() * 7) + c * d * Math.random() * 3) * f,
			vz: (c * (3 + Math.random() * 7) - s * d * Math.random() * 3) * f,
			vy: (0.6 + Math.random() * 1.8) * f,
			drag: 1,
			s: 0.7,
			gs: 7 * (big ? 1.4 : 1),
			life: 1.4 + Math.random(),
			a: 0.4,
			wind: 0.5,
			col: [0.95, 0.95, 0.98],
		});
	}
	if (!touch && !G.roam && !get('fetch-boosted')) {
		G.teach = 6 + (big ? BLAST : 0);
		$('hint').classList.add('two');
	}
	if (!big) {
		P.s = Math.max(P.s, 13);
		P.free = calm ? 0.5 : 1.0; /* a short burst of its own */
		snd.play('boost', 0.9);
		snd.boom(0.6);
		jolt(0, 0.4, 7, 0, 60);
		G.shake = Math.max(G.shake, calm ? 0.15 : 0.6);
		return;
	}
	// everything it has been holding back, all at once
	G.burst = BLAST;
	P.free = BLAST;
	P.s = Math.max(P.s, 26);
	document.body.classList.remove('film');
	snd.play('launch', 1.25) || snd.boom(1);
	snd.play('boost', 1);
	snd.boom(1);
	snd.mood(0.66, 19000, 1, 0.015);
	pulse.t = 0;
	G.shake = 1.5;
	G.hit = 0.8;
	CM.white.value = Math.max(CM.white.value, 0.34);
	jolt(0, 1.2, 11, 0, 95);
	U.beat.value = 1;
	const x = P.x + s * 2.2,
		y = P.gy,
		z = P.z + c * 2.2;
	for (let i = 0; i < (touch ? 60 : 130); i++) {
		const a = Math.random() * 6.283,
			v = 6 + Math.random() * 26,
			up = Math.random();
		fx.fire.emit({
			x,
			y: y + 0.3 + Math.random() * 0.6,
			z,
			vx: Math.cos(a) * v * 0.8 + s * 14,
			vy: 2 + up * 15,
			vz: Math.sin(a) * v * 0.8 + c * 14,
			g: 13,
			drag: 0.8,
			life: 0.5 + Math.random() * 1.0,
			s: 0.07 + Math.random() * 0.26,
			col: i % 4 ? [15, 5.4, 1.2] : [3, 6, 15],
		});
	}
	for (let i = 0; i < (touch ? 22 : 44); i++) {
		const a = (i / (touch ? 22 : 44)) * 6.283;
		fx.dust(P.x + Math.cos(a) * 1.8, y + 0.2, P.z + Math.sin(a) * 1.8, {
			vx: Math.cos(a) * 30,
			vz: Math.sin(a) * 30,
			vy: 0.8,
			drag: 2.0,
			gs: 7,
			a: 0.34,
			life: 1.3,
		});
	}
}
// the first second and a half belongs to the car. It leaves flat out, burning two lines into the road, and hands itself over bit by bit
function burst(dt) {
	if (!(G.burst > 0)) return;
	const t = BLAST - G.burst;
	G.burst -= dt;
	P.s = Math.max(P.s, 26 + 66 * (1 - Math.exp(-t * 5.2))) * (t > 1.2 ? 1 - dt * 0.1 : 1);
	G.shake = Math.max(G.shake, 0.55 * Math.exp(-t * 1.6));
	P.bpv += dt * 2.4 * Math.exp(-t * 3);
	const mine = { ...inp };
	bot();
	const w = T.smooth(BLAST * 0.55, BLAST, t);
	inp.steer = T.mix(inp.steer, mine.steer, w);
	inp.gas = 1;
	inp.brake = 0;
	inp.drift = false;
	inp.boost = w > 0.9 && mine.boost;
	const s = Math.sin(P.yaw),
		c = Math.cos(P.yaw),
		n = dt * (touch ? 90 : 190) * (1 - T.smooth(0.8, BLAST, t));
	G.lick = (G.lick || 0) + n;
	while (G.lick > 1) {
		G.lick--;
		const u = Math.random() < 0.5 ? 1 : -1,
			q = Math.random() * P.s * dt;
		fx.fire.emit({
			x: P.x + s * (1.5 + q) + c * u * 0.86 + (Math.random() - 0.5) * 0.2,
			y: P.gy + 0.06,
			z: P.z + c * (1.5 + q) - s * u * 0.86 + (Math.random() - 0.5) * 0.2,
			vx: 0,
			vy: 0.8 + Math.random() * 2,
			vz: 0,
			g: -2,
			life: 0.5 + Math.random() * 0.7,
			s: 0.1 + Math.random() * 0.16,
			col: Math.random() < 0.25 ? [3, 6, 15] : [13, 4.6, 1.0],
		});
	}
}
// the last shots: how far the car has gone since he jumped in
const rolled = t => {
		const q = T.clamp(t - IN - 1.15, 0, 40);
		return q < 1 ? q * q * 3 : 3 + (q - 1) * 6 + (q - 1) ** 2 * 0.6;
	},
	rollV = t => (t < IN + 1.15 ? 0 : (rolled(t + 0.01) - rolled(t)) * 100),
	SEAT = [-0.66, 0.475, 0.12];
// his way in: up the road, wide round the open door, and across the sill
const WAY = new THREE.CatmullRomCurve3(
		[
			[PUP[0], PUP[1]],
			[-1.62, -4.6],
			[-2.62, -2.3],
			[-2.86, -0.75],
			[-2.42, 0.12],
			[-1.62, 0.1],
			[-0.95, 0.04],
		].map(([x, z]) => new THREE.Vector3(x, 0, z)),
		false,
		'centripetal'
	),
	way = new THREE.Vector3(),
	ways = new THREE.Vector3();
// the passenger door: how far open it is
const doorAt = t => {
	if (t < OPEN || t >= IN) return 0;
	const q = T.clamp((t - OPEN) / 0.95),
		e = 1 - (1 - q) ** 3;
	return e + Math.sin(q * Math.PI) * 0.05;
};
// ---------- the way out ----------
// It takes hold of the car, lifts it off the road, draws the front out towards the light and holds it there. Then the back lets go
const HOLD = 2.0,
	SNAP = 2.34,
	GONE = 3.06,
	AIM = new THREE.Vector3(W.GATE.x, W.GATE.y - 14.5, -T.END - 14);
function leave(dt) {
	const t = (G.ex += dt),
		was = t - dt,
		at = q => was < q && t >= q,
		o = G.x0,
		e1 = 1 - (1 - T.clamp(t / 0.95)) ** 2,
		go = T.clamp((t - HOLD) / 0.46),
		left = o.left + (27 - o.left) * e1 - 5 * T.smooth(0.9, HOLD, t) - 34 * go ** 2.6,
		grip = T.smooth(0.55, HOLD, t),
		d = T.END - left,
		sh = calm ? 0 : grip * (1 - go);
	P.d = d;
	P.z = -d;
	P.x =
		T.mix(
			T.mix(o.x, T.roadX(d) + (o.x - T.roadX(T.END - o.left)) * 0.5, e1),
			W.GATE.x,
			T.smooth(0.5, HOLD + 0.3, t)
		) +
		Math.sin(t * 47) * 0.035 * sh;
	P.gy = Math.max(T.groundAt(P.x, Math.min(d, T.END - 4), st()), W.GATE.y - 27);
	P.y =
		T.mix(P.gy + Math.max(0, o.h) * (1 - e1), W.GATE.y - 21.4, T.smooth(0.6, HOLD, t)) +
		(AIM.y - W.GATE.y + 21.4) * go ** 2 +
		Math.sin(t * 39 + 1) * 0.03 * sh;
	const up = Math.atan2(AIM.y - P.y, 14 + Math.max(0, left));
	P.yaw = P.chi = o.yaw * (1 - T.smooth(0, 1.1, t));
	P.q.setFromEuler(
		E3.set(up * 0.8 * grip + Math.sin(t * 31) * 0.012 * sh, P.yaw, Math.sin(t * 5.1) * 0.1 * grip + go * 1.1, 'YXZ')
	);
	P.speed = left > 0 ? Math.max(6, o.v * (1 - e1) + go * 90) : 0;
	P.s = P.vf = P.speed;
	P.vx = 0;
	P.vz = -P.speed;
	C.pull.value = calm
		? 0.5 * T.smooth(0.8, HOLD, t) + 0.5 * T.smooth(HOLD, HOLD + 0.3, t)
		: 0.8 * T.smooth(0.72, HOLD + 0.05, t) ** 1.25 + Math.sin(t * 27) * 0.018 * sh + 0.2 * go;
	C.tow.value.copy(AIM);
	PU.pull.value = T.smooth(0, 1.5, t);
	PU.to.value.copy(AIM);
	if (t < SNAP) PU.from.value.set(P.x, P.y + 0.7, P.z);
	else {
		PU.from.value.copy(cam.position);
		PU.from.value.z += 6;
		PU.to.value.z -= 40;
	}
	C.brake.value = t < HOLD ? 1 : 0;
	if (at(0.55)) snd.thud(0.7, 52);
	if (at(HOLD - 0.02)) snd.play('snap', 1.25);
	if (at(SNAP)) {
		PU.snap.value = 0;
		G.shake = Math.max(G.shake, calm ? 0.2 : 1.3);
		snd.boom(0.9);
		rep.mark('exit', 7.5);
		for (let i = 0; i < 46; i++) {
			const a = Math.random() * 6.283,
				v = 8 + Math.random() * 26;
			fx.fire.emit({
				x: AIM.x,
				y: AIM.y,
				z: -T.END + 0.5,
				vx: Math.cos(a) * v,
				vy: Math.sin(a) * v,
				vz: 6 + Math.random() * 16,
				g: 5,
				life: 0.5 + Math.random() * 0.7,
				s: 0.1 + Math.random() * 0.14,
				col: [12, 5.5, 1.5],
			});
		}
	}
	G.shake = Math.max(G.shake, sh * 0.42);
	if (t > 0.3 && t < SNAP && Math.random() < dt * 60) {
		const q = (Math.random() - 0.5) * 2;
		fx.fire.emit({
			x: P.x + q,
			y: P.y + 0.3 + Math.random(),
			z: P.z + (Math.random() - 0.5) * 4,
			vx: -q * 1.5,
			vy: 2 + Math.random() * 3,
			vz: -30 - Math.random() * 40,
			g: -2,
			life: 0.45,
			s: 0.07,
			col: [10, 4.6, 1.2],
		});
	}
	CM.white.value = T.smooth(2.8, 3.0, t);
	G.xr = calm ? 0 : T.smooth(0.5, HOLD, t) * 0.55 + T.smooth(SNAP, 2.9, t) * 0.9;
}
// ---------- a frame of play ----------
let acc = 0,
	last = 0;
const H = 1 / 120;
function play(dt) {
	G.time += dt;
	G.seen = Math.max(G.seen, P.d);
	const S = st(),
		run = G.state === 'run',
		race = run && !G.roam;
	if (G.roam) {
		roaming(dt);
		if (G.state === 'lost') losing(dt);
		if (G.roam && G.state !== 'pause') rider(dt);
		{
			const k = Math.exp(-dt * 4);
			P.x += (G.px || 0) * dt;
			P.z += (G.pz || 0) * dt;
			G.px = (G.px || 0) * k;
			G.pz = (G.pz || 0) * k;
		}
	}
	if (!touch) {
		if (G.teach > 0) {
			G.teach -= dt;
			if (P.boosting && P.free <= 0) {
				G.teach = 0;
				put('fetch-boosted', 1);
			}
		}
		const two = run && G.teach > 0 && !(G.burst > 0);
		$('hint').classList.toggle(
			'on',
			two ||
				(!G.moved &&
					!(__HOOKS__ && window.__bot) &&
					((run && !(G.burst > 0)) || (G.state === 'ready' && G.go < 2.4 && G.go0 < 3)))
		);
		if (!two && $('hint').classList.contains('two') && G.moved) $('hint').classList.remove('two');
	}
	if (G.state === 'ready') {
		const b = Math.ceil(G.go / 0.8);
		G.go -= dt;
		const plain = G.go0 < 3; /* the full version needs no numbers: you can see and hear when it is going to go */
		if (plain && Math.ceil(G.go / 0.8) < b && G.go > 0 && G.go < 2.4) snd.beep(520);
		$('note').classList.toggle('on', plain && G.go <= 2.4);
		document.body.classList.toggle('intro', (!plain && G.go > 0) || G.go > 2.35);
		$('nt').textContent = G.go > 0 ? Math.ceil(G.go / 0.8) : 'Go';
		fury(dt);
		if (G.go <= 0) {
			G.state = 'run';
			unleash();
			if (G.go0 < 3) snd.beep(1040, 0.4);
			G.noteEnd = 30;
		}
	}
	if (G.state === 'open') opening(dt);
	// nothing chases you until you have touched a key, so someone who has never played can look at the controls first
	if (run) {
		if (__HOOKS__ && window.__bot) G.roam ? hbot() : tiny.k < 0.9 ? tiny.bot(P, inp) : bot();
		else read();
		burst(dt);
		if (!G.moved && (touch || (__HOOKS__ && window.__bot) || inp.gas > 0.1 || inp.boost || P.speed > 6))
			G.moved = true;
		if (G.burst > 0) G.moved = true;
		if (G.moved) G.run += dt;
	} else Object.assign(inp, { steer: 0, gas: G.state === 'exit' ? 1 : 0, brake: 0, drift: false, boost: false });
	const pr = T.clamp(P.d / T.END),
		lv = G.level - 1;
	G.hard = Math.min(1, pr * 0.85 + lv * 0.22);
	// the collapse: quicker as the run goes on, never far behind, and it breathes when it is right on you
	if (!G.out) {
		const pace = (T.par(G.front + 8) / T.widen(G.front)) * T.mix(0.66, 0.93, pr ** 1.1) * (1 + lv * 0.05),
			mx = (G.bonus || 0) + T.mix(145, 60, pr) * (1 - Math.min(0.55, lv * 0.22));
		G.bonus = Math.max(0, (G.bonus || 0) - dt * 3.5);
		let v =
			G.state === 'title' || G.state === 'open' || (run && !G.moved)
				? 0
				: G.state === 'ready'
					? touch
						? 14
						: 5
					: pace;
		if (run) {
			if (G.gap > mx) v = Math.max(v, -P.vz + (G.gap - mx) * 0.6);
			if (G.gap < 50) v *= T.mix(0.66, 1, T.clamp(G.gap / 50));
		} else if (G.state === 'trapped') v = T.clamp((G.gap - 3) * 1.7, G.tr > 1.6 ? 7 : 5, 90);
		else if (G.state === 'exit') v = 4;
		else if (G.state === 'end') v = 0;
		G.front += v * dt * tiny.k * (tiny.k < 0.5 ? 0.62 : 1);
		G.gap = (P.d - G.front) / tiny.k;
		if (run) G.close = Math.min(G.close, G.gap);
	}
	const danger = G.out ? 0 : T.smooth(110, 12, G.gap);
	G.danger = danger;
	fx.danger.value += (danger - fx.danger.value) * Math.min(1, dt * 3);
	if (run && G.gap < 2) trap('caught');
	// agents
	{
		const un = T.uOf(P.x, P.d, P.b);
		if (P.b !== G.pb) {
			G.pb = P.b;
			G.pu = un;
		}
		const dv = T.clamp((un - (G.pu || un)) / Math.max(dt, 0.001), -30, 30);
		G.pu = un;
		G.vu += (dv - G.vu) * Math.min(1, dt * 14);
		if (!G.out) {
			const S0 = S,
				max =
					tiny.on ||
					P.d > T.TINY.a - 135 /* none of them from her last throw to the way out */ ||
					haunt.quiet ||
					haunt.choosing
						? 0
						: boss.on || (P.d > FROM - 60 && !boss.done && P.d < TO)
							? lv > 0
								? 1
								: 0
							: P.d < 500
								? Math.min(1, lv)
								: Math.min(3, 1 + (P.d > 1250) + (P.d > 2600) + (lv > 1));
			G.qc -= dt;
			agents.update(dt, {
				eaten: U.eat.value.x >= 0 ? U.eat.value.y : 0,
				boost: P.boosting,
				P,
				uP: un,
				vuP: G.vu,
				vd: vd(),
				front: G.front,
				hard: G.hard,
				max: run ? max : 0,
				S: S0,
				ev: agentEv,
			});
			if (G.qa && (!G.qa.on || G.qa.st === 'fall' || Math.abs(G.qa.d - P.d) > 12)) {
				G.qa.qte = false;
				G.qa = null;
				if (qte.on) {
					qte.cancel();
					slowOut();
				}
			}
			tiny.update(dt, { P, G, cam, S0: S, live: run && !G.fell, ev: tinyEv, said: e => ev(...e), agents });
			SC.k = tiny.k;
			SC.P = P;
			web.calm = T.mix(1, 0.12, T.clamp((1 - tiny.k) / 0.95));
			G.lag = (G.lag || 0) + dt * (1 - web.calm);
			if (tiny.on) {
				if (tiny.k < 0.5) G.quake *= tiny.k;
			}
			let f = 0,
				fp = 0,
				fl = 0;
			for (const a of agents.a)
				if (a.on && a.st !== 'fall') {
					const q = T.smooth(70, 4, Math.abs(a.d - P.d));
					if (q > f) {
						f = q;
						fp = T.clamp((a.u - un) / 6, -1, 1);
						fl = a.flare;
					}
				}
			G.foe = f;
			G.fpan = fp;
			G.fl = fl;
			T.holes(dt, G.front - 30);
			glitches(dt, run);
			if (run || G.state === 'exit') fight(dt);
			if (run) {
				G.chain -= dt;
				if (G.chain <= 0 && G.mult > 1) {
					G.mult--;
					G.chain = 2.5;
				}
				stunts(dt);
				grabbed(dt);
				if (pulse.update(dt, P, un, G.time)) {
					snd.arch();
					G.hit = Math.max(G.hit, 0.15);
				}
				if (bits.update(dt, P, !G.fell, G.time)) powered();
				shut_(web.update(dt, P, !G.fell && !P.air, G.time));
				if (felt.update(dt, P, !G.fell, G.time)) {
					G.fetch = (G.fetch || 0) + 1;
					P.charge = Math.min(1, P.charge + 0.1);
					pts(150, 'Ball', 1);
					snd.beep(880, 0.07, 0.12);
					snd.beep(1320, 0.16, 0.1);
					G.kick = Math.max(G.kick, 0.6);
				}
				guide.update(dt, {
					P,
					u: un,
					on: !G.fell,
					busy: qte.on || !!haunt.choosing || haunt.ran >= 0 || haunt.quiet,
					boss: boss.on,
				});
			} else {
				pulse.update(dt, P, 99, G.time);
				felt.update(dt, P, false, G.time);
				bits.update(dt, P, false, G.time);
				web.update(dt, P, false, G.time);
				web.pop = web.clicked = 0;
			}
			howl.update(dt, P);
		}
	}
	// slides: hold one and it charges boost faster and faster. Let go of it cleanly and it throws you out of the bend; link the next bend and it throws you harder
	if (run) {
		const on = P.D > 0.4 && Math.abs(P.beta) > 0.16 && !P.air && P.speed > 14;
		G.kick = Math.max(0, G.kick - dt * 1.6);
		if (on) {
			if (!G.sl) {
				G.slc = P.charge;
				G.slBad = false;
				G.slHit = G.dmg;
			}
			G.sl = (G.sl || 0) + dt;
			G.slEnd = 1.1;
			if (P.off > 0.55 || P.rail > 0 || G.dmg > G.slHit + 0.5) G.slBad = true;
			P.chain = 1 + Math.min(3, (G.sl / 0.8) | 0);
			G.slT += dt * 120 * P.chain;
			G.chain = Math.max(G.chain, 1.5);
			if (P.chain > (G.slx || 1)) snd.beep(520 + P.chain * 130, 0.09, 0.07);
			G.slx = P.chain;
			// the sparks tell you it is ready, and how big it will be
			if (G.sl > 0.7 && !G.slBad && Math.random() < dt * 70) {
				const s2 = Math.sin(P.yaw),
					c2 = Math.cos(P.yaw),
					q = Math.random() < 0.5 ? 1 : -1,
					n = Math.min(3, (G.time - G.linkT < 4.5 ? G.link : 0) + (G.sl > 1.5 ? 1 : 0));
				fx.fire.emit({
					x: P.x + s2 * 1.5 + c2 * q * 0.86,
					y: P.gy + 0.12,
					z: P.z + c2 * 1.5 - s2 * q * 0.86,
					vx: P.vx * 0.55 + (Math.random() - 0.5) * 4,
					vy: 1.5 + Math.random() * 3.5,
					vz: P.vz * 0.55 + (Math.random() - 0.5) * 4,
					g: 12,
					life: 0.32 + Math.random() * 0.25,
					s: 0.1 + n * 0.02,
					col: [
						[1.2, 4.5, 11],
						[4.5, 2.4, 12],
						[11, 1.6, 6],
						[11, 10, 9],
					][n],
				});
			}
		} else {
			if (G.sl) {
				if (G.slT > 60) pts(G.slT, 'Slide', G.sl > 1.4 ? 1 : 0);
				if (G.sl > 1.1) rep.mark('slide', 2 + Math.min(2, G.sl));
				const e = G.roam ? 0 : Math.atan(-T.roadSlope(P.d + 6, P.b)) - P.chi,
					straight = Math.abs(Math.atan2(Math.sin(e), Math.cos(e))) < 0.42;
				if (G.sl > 0.7 && !G.slBad && straight && !P.air && !P.boosting) {
					G.link = G.time - G.linkT < 4.5 ? Math.min(4, G.link + 1) : 1;
					G.linkT = G.time;
					const n = G.link,
						k = 0.65 + 0.35 * Math.min(1, (G.sl - 0.7) / 1.1);
					P.s = Math.min(Math.max(P.s, 90), P.s + (5 + n * 2.4) * k);
					P.free = Math.max(P.free, (0.42 + n * 0.26) * k);
					G.kick = 1;
					G.shake = Math.max(G.shake, 0.18 + n * 0.05);
					snd.play('boost', 0.55 + n * 0.12, 0.95 + n * 0.09);
					snd.beep(523 * [1, 1.26, 1.5, 2][n - 1], 0.16, 0.09);
					pts(100 * n, 'Slide', 1);
				} else if (G.slBad) G.link = 0;
				G.slT = 0;
				G.sl = 0;
			}
			P.chain = 1;
			G.slEnd = Math.max(0, (G.slEnd || 0) - dt);
			if (!G.slEnd) G.slx = 1;
		}
	}
	// boost: the low camera and the blur belong to it
	if (P.boosting && run) {
		if (!G.bt) {
			G.side = -(G.side || 1);
			snd.play('boost', 0.75);
			jolt(0, 0.3, 6.5, 0, 70);
			G.shake = Math.max(G.shake, 0.22);
		}
		G.bt += dt;
	} else G.bt = 0;
	G.rush =
		(G.rush || 0) + ((P.boosting && run ? 1 : 0) - (G.rush || 0)) * (1 - Math.exp(-dt * (P.boosting ? 5 : 3.5)));
	if (race) {
		while (G.brk < T.GAPS.length && G.seen > T.GAPS[G.brk].d - 165) {
			if (!T.GAPS[G.brk].last) snd.play('break', 0.5, 0.9);
			G.brk++;
		}
		const tz = [
				[215, 'built'],
				[590, 'finders'],
				[1660, 'looking'],
				[2700, 'only'],
				[3620, 'rather'],
			][G.tease],
			busy_ =
				(snd.now && performance.now() / 1000 < snd.now.end) ||
				qte.on; /* she never cuts herself short: a line waits its turn, and is dropped if it is too late */
		if (tz && P.d > tz[0] && (!busy_ || P.d > tz[0] + 260)) {
			G.tease++;
			if ((boss.won && tz[0] < 3600) || busy_);
			else if (tz[0] === 215 && G.level > 1) snd.line('gentle');
			else talk(tz[1], 0.2, tz[1] === 'rather' && !boss.on ? 1 : 0);
		}
		if (G.gap < 36) snd.line(['closer', 'right', 'look'], 16);
	}
	if (race) {
		for (const o of W.obstacles)
			if (!o.dead && !o.near && o.d < P.d - 0.5 && o.d > P.d - 9 && (o.b || 0) === P.b) {
				o.near = true;
				const gap = Math.abs(T.uOf(o.x, o.d, P.b) - G.pu) * T.widen(o.d, P.b) - o.r - 0.95;
				if (gap < 1.15 && P.speed > 28 && !P.air) {
					snd.whip(0.9, Math.sign(o.x - P.x));
					pts(120, 'Close', 0);
					G.kick = Math.max(G.kick, 0.5);
					P.charge = Math.min(1, P.charge + 0.06);
				}
			}
		for (const a of agents.a)
			if (a.on) {
				const dd = a.d - P.d;
				if (
					a.was !== undefined &&
					Math.sign(dd) !== Math.sign(a.was) &&
					Math.abs(vd() - a.vd) > 7 &&
					Math.abs(a.u - G.pu) < 6
				)
					snd.whip(Math.min(1, Math.abs(vd() - a.vd) / 26), T.clamp((a.u - G.pu) / 4, -1, 1));
				a.was = dd;
			} else a.was = undefined;
		if (P.d > T.DAM[0] && P.d < T.DAM[1] && !P.air) {
			const j = Math.floor(P.d / 9.5);
			if (j !== G.joint) {
				if (G.joint) {
					snd.thud(0.1 + P.speed * 0.0016, 74);
					K.vy -= 0.25;
				}
				G.joint = j;
			}
		} else G.joint = 0;
	}
	// the car shows its damage as code
	C.dmg.value +=
		((G.out && !G.roam ? C.base || 0 : Math.max(G.dmg / DMG, G.has * 0.75, C.base || 0)) - C.dmg.value) *
		Math.min(1, dt * 5); /* out of there, nothing that happened to it is left */
	if (run && G.dmg > 72 && Math.random() < dt * 14)
		fx.fire.emit({
			x: P.x,
			y: P.y + 0.8,
			z: P.z,
			vx: P.vx * 0.8 + (Math.random() - 0.5) * 5,
			vy: 3 * Math.random(),
			vz: P.vz * 0.8 + (Math.random() - 0.5) * 5,
			g: 6,
			life: 0.6,
			s: 0.12,
			col: [0.8, 3.4, 9],
		});
	// trapped: the car dies, the wave arrives and takes it apart
	if (G.state === 'trapped') {
		G.tr += dt;
		if (G.gap < 9) front.children[0].visible = false;
		P.s *= Math.exp(-dt * 1.5);
		C.eat.value = 1;
		C.dmg.value = Math.max(C.dmg.value, Math.min(1, G.tr * 0.5));
		if (G.gap < 1.5) {
			C.gone.value = Math.min(1, C.gone.value + dt * 0.55);
			G.eaten = Math.min(0.55, G.eaten + dt * 0.4);
			if (Math.random() < dt * 40) fx.shatter(P.x, P.y + 0.3, P.z, 0, -9);
		}
		if (C.gone.value > 0.25 && !G.del) {
			G.del = true;
			snd.line('stay');
		}
		if (C.gone.value >= 1) {
			snd.boom(0.7);
			snd.mood(0.3, 1400, 0.85, 1);
			finish(false, G.why);
		}
	}
	// once the two are well apart, the one you did not choose is deleted alongside you
	{
		const E_ = U.eat.value,
			i = T.FORKS.findIndex(f => P.d > f.a && P.d < f.b);
		if (run && i >= 0 && E_.x < 0 && P.d < T.FORKS[i].a + 200 && Math.abs(T.apart(P.d)) > 21) {
			const f = T.FORKS[i];
			E_.set(P.b ? 0 : 1, P.d - 45, f.a, f.b);
			G.forkN = i;
			if (P.b) {
				G.lanes++;
				mend(6);
			}
			snd.play('break', 0.7, 0.8);
			snd.play('dissolve', 0.5, 0.8);
			G.shake = Math.max(G.shake, 0.3);
			G.lod = true;
		} else if (E_.x >= 0) {
			E_.y = Math.max(E_.y + dt * 30, Math.min(E_.w + 200, P.d + 26));
			if (P.d > E_.w + 260) E_.x = -1;
		}
	}
	G.hit = Math.max(0, G.hit - dt * 2.4);
	CM.glitch.value = calm
		? 0
		: Math.min(1, danger ** 2 * 0.42 + G.hit * 0.8 + (G.eaten || 0) * 0.8) *
			(G.state === 'trapped' || G.state === 'end' ? 0.35 : 1);
	G.quake = danger * danger * 0.16 * tiny.k;
	{
		const it = 100 * (1 - W.ruinAt(P.d)),
			at = [50, 25][G.integ];
		if (race && it <= at && !(snd.now && performance.now() / 1000 < snd.now.end && snd.now.pri > 2)) {
			G.integ++;
			talk(at === 50 ? 'half' : 'p25', 0, G.integ > 1 ? 1 : 0.4);
		}
	}
	acc = Math.min(acc + dt, 0.1);
	while (acc >= H) {
		T.ringing(H);
		if (G.state === 'exit');
		else if (!G.fell) {
			if (tiny.k < 1) {
				let n = 0;
				while (acc >= H) {
					n++;
					acc -= H;
				}
				tiny.drive(P, S, (q, e) => {
					while (n--) P.step(H, inp, q, e);
				});
				break;
			}
			P.step(H, inp, S, ev);
		} else P.y -= 24 * H;
		acc -= H;
	}
	if (G.fell) {
		G.fell += dt;
		G.fade = Math.min(1, G.fell * 3.2);
		if (G.fell > 0.45) {
			if (G.state === 'run') respawn();
			else G.fade = 1;
		}
	} else G.fade = Math.max(0, G.fade - dt * 3);
	if (race)
		for (const o of W.obstacles)
			if (!o.dead && Math.abs(o.z - P.z) < 5) {
				const a = [1.5, 0, -1.5].some(
					q => Math.hypot(P.x - Math.sin(P.yaw) * q - o.x, P.z - Math.cos(P.yaw) * q - o.z) < o.r + 0.95
				);
				if (a && P.y - P.gy < 1.2) {
					o.dead = o.it.dead = true;
					G.lod = true;
					P.s *= 0.84;
					G.hit = 1;
					hurt(8);
					G.shake = Math.max(G.shake, 0.55);
					snd.smash();
					snd.thud(0.6, 70);
					fx.shatter(o.x, P.y + 0.1, o.z, P.vx, P.vz);
				}
			}
	if (race && G.arch < W.ARCHES.length && P.d > W.ARCHES[G.arch]) {
		G.arch++;
		P.charge = Math.min(1, P.charge + 0.5);
		mend(16);
		snd.arch();
		if (G.arch === 3 && !G.save) checkpoint();
		if (G.arch === W.ARCHES.length) {
			G.hit = 1;
			CM.white.value = 0.2;
			snd.noise(0.5, 5200, 0.5, 'bandpass');
			talk('truth', 0.2, 1);
		}
	}
	// through the exit: time stretches, and the car comes apart into code nose first
	if (race && P.d > T.END - 60) {
		G.state = 'exit';
		G.slow = 1;
		G.ex = 0;
		G.x0 = { left: T.END - P.d, x: P.x, yaw: P.chi, h: P.y - P.gy, v: P.speed };
		G.cut = true;
		G.front = Math.min(G.front, P.d - 48);
		G.lod = true;
		P.boosting = false;
		C.portal.value = 1;
		document.body.classList.add('film');
		$('hud').classList.add('off');
		snd.mood(0.42, 900, 0.5, 0.25);
		snd.play('pull', 1.1) || snd.through();
		qte.cancel();
		her.hide();
		snd.line('forme');
	}
	if (G.state === 'exit') {
		leave(dt);
		if (G.ex > GONE) {
			G.slow = 1;
			world('dark');
			fx.clear();
			P.reset(0);
			P.x = DK.at.x;
			P.z = DK.at.z;
			P.y = P.gy = 0;
			P.yaw = P.chi = 0;
			P.q.identity();
			P.n.set(0, 1, 0);
			C.portal.value = 0;
			PU.pull.value = 0;
			C.mat.value = 1;
			C.dirt.value = 0;
			C.dmg.value = 0;
			C.heal(1);
			C.drop = C.hang.value = C.glass.value = 0;
			C.wet.value = 0;
			G.state = 'dark';
			G.lit = G.lit2 = false;
			G.cs = 0;
			G.cut = true;
			G.hit = 0;
			snd.mood(0.14, 420, 1, 0.3);
		}
	} else if (G.world !== 'dark') CM.white.value *= Math.exp(-dt * 5);
	else {
		CM.white.value = calm
			? 0
			: 1 - T.smooth(0, 0.62, G.cs); /* it comes out still stretched, and springs back into shape */
		const q = Math.max(0, G.cs - 0.15) / 1.15;
		C.tow.value.set(DK.at.x, 4.4, DK.at.z + 90);
		C.pull.value = calm || q > 2.4 ? 0 : q < 1 ? 0.62 * (1 - q) ** 2.2 : 0;
	}
	// home. Out of the light into a summer evening. The car stops, something barks, and the view goes round to see who it is. Nothing is said
	if (G.world === 'dark') {
		const t = (G.cs += dt),
			was = t - dt,
			at = q => was < q && t >= q,
			run_ = T.clamp((t - 0.35) / (STOP - 0.35)),
			left = (1 - run_) ** 2.1 * 74,
			sp = run_ < 1 ? ((2.1 * 74) / (STOP - 0.35)) * (1 - run_) ** 1.1 : 0;
		U.whole.value = 1;
		U.rain.value = U.night.value = U.wet.value = 0;
		{
			const s = rolled(t) - left;
			P.z = DK.at.z - s;
			P.x = DK.at.x + roadX(s);
			P.y = P.gy = roadY(s);
			P.yaw = P.chi = bearing(s);
			P.q.setFromEuler(E3.set(slope(s), P.yaw, 0, 'YXZ'));
		}
		P.speed = P.vf = Math.max(sp, rollV(t));
		P.vz = -P.speed;
		P.spin -= (P.speed / 0.396) * dt;
		const dip =
			t < STOP ? T.smooth(STOP - 1.5, STOP - 0.2, t) : Math.exp(-(t - STOP) * 3.2) * Math.cos((t - STOP) * 8.5);
		P.bp = -0.03 * dip;
		P.bh = -0.012 * dip;
		if (t > IN) {
			const q = t - IN,
				g = q - 1.15;
			P.bh = -0.03 * Math.exp(-q * 3.4) * Math.cos(q * 10);
			P.bp = g > 0 ? 0.016 * T.smooth(0, 0.4, g) * Math.exp(-g * 0.8) : 0;
			P.br = -0.012 * Math.exp(-q * 3) * Math.cos(q * 9);
		}
		car.door.set(doorAt(t), true);
		car.shine(t < IN ? T.smooth(OPEN + 0.1, OPEN + 0.8, t) : 0);
		C.brake.value = t > STOP - 1.6 && t < IN + 1.0 ? 1 : 0;
		P.park = -T.smooth(STOP - 0.6, STOP + 0.8, t) * 0.2;
		C.mat.value = 1 - T.smooth(0.05, 0.75, t);
		C.dirt.value = 0;
		C.beam.value = 0.5 * (1 - T.smooth(PAN, PAN + 1, t));
		DK.gate.value = 1 - T.smooth(1.3, 3.0, t);
		G.fade = 0;
		if (sp > 6 && Math.random() < dt * 70)
			for (const q of [-1, 1])
				fx.smoke.emit({
					x: P.x + q * 0.9,
					y: 0.12,
					z: P.z + 1.4,
					vx: q * (0.6 + Math.random() * 1.6),
					vy: 0.8 + Math.random() * 1.8,
					vz: 1 + Math.random() * 2 - sp * 0.3,
					gy: -0.6,
					g: 5,
					life: 0.4 + Math.random() * 0.4,
					s: 0.24,
					gs: 2.4,
					a: 0.07,
					drag: 1,
					vr: 4,
					col: [0.78, 0.7, 0.56],
				});
		if (at(STOP - 1.5)) snd.play('tyre', 0.4);
		if (at(STOP + 0.12)) snd.thud(0.35, 60);
		// Arlo. He hears the car, he sees who it is, and then nothing is going to stop him
		{
			const A = arlo,
				R = runner,
				rim = v => v.set(1.55, 1.12, 0.66),
				X = DK.at.x,
				Z = DK.at.z,
				car_ = t > IN;
			A.u.false_.value = A.u.gone.value = R.u.gone.value = 0;
			rim(A.u.rim.value);
			rim(R.u.rim.value);
			R.u.fill.value = 0.12;
			A.u.fill.value = car_ ? 0.1 : 0.1;
			A.g.scale.setScalar(1);
			R.g.scale.setScalar(1);
			A.g.visible = (t > PAN - 0.3 && t < UP) || car_;
			if (A.g.visible) {
				if (car_) {
					A.g.position
						.copy(
							tmp
								.set(SEAT[0], SEAT[1] + P.bh - 0.2 * (1 - T.smooth(IN - 0.1, IN + 0.42, t)), SEAT[2])
								.applyQuaternion(P.q)
						)
						.add(tmp.set(P.x, P.y, P.z));
					A.g.rotation.set(0.24, -2.25 + P.yaw, 0, 'YXZ');
					A.u.up.value.set(0, 1, 0);
					A.u.cut.value = P.y + 1.005 + P.bh;
					A.mood = 0.6;
					A.smile = 1;
					A.gust = T.smooth(IN + 1.4, IN + 3.0, t);
					A.u.wind.value = 1.3;
					A.look = t > IN + 0.35 && t < IN + 2.3 ? 0.1 : -0.5;
					A.lod(t < AWAY ? 3 : 4 + (t - AWAY) * 6);
				} else {
					A.g.position.set(X + PUP[0], 0, Z + PUP[1]);
					A.g.rotation.set(0, Math.atan2(-PUP[0] * 0.8 - 0.5, -PUP[1] - 2), 0);
					A.u.cut.value = -1e4;
					A.gust = 0;
					A.look = 0;
					A.mood = T.smooth(PAN + 2.2, PAN + 3.2, t);
					A.smile = t > PAN + 2.3 ? 1 : 0;
					A.u.wind.value = 0.35;
					A.lod(7);
				}
				A.update(dt);
			}
			R.g.visible = t >= UP && !car_;
			if (R.g.visible) {
				const q = T.clamp((t - UP - 0.28) / (IN - UP - 0.28)),
					k = q * 0.72 + q ** 2 * 0.28,
					l = T.clamp((t - HOP) / (IN - HOP));
				WAY.getPointAt(k, way);
				WAY.getTangentAt(Math.min(1, k + 0.03), ways);
				const face = Math.atan2(ways.x, ways.z);
				R.g.position.set(X + way.x, Math.sin(l * Math.PI * 0.5) * 0.34, Z + way.z);
				R.g.rotation.y = T.mix(0.095, face, T.smooth(0, 0.12, q));
				R.lod(3);
				R.update(dt, {
					rise: T.smooth(UP - 0.12, UP + 0.3, t),
					go: T.smooth(0.02, 0.2, q),
					fast: 2.5 + q * 0.5,
					leap: l * 0.42,
					up: 0.15,
				});
			}
		}
		if (at(STOP + 0.35)) snd.play('whine', 0.7);
		if (at(PAN + 0.6)) {
			snd.woof('woof', 0.75);
			arlo.bark();
		}
		if (at(PAN + 3.0)) {
			snd.woof('woof', 1);
			arlo.bark();
		}
		if (at(PAN + 3.65)) {
			snd.woof('woof2', 1);
			arlo.bark();
		}
		if (at(OPEN)) snd.play('dooro', 0.9);
		if (at(UP + 0.35)) snd.play('paws', 0.9, 1.15);
		if (at(IN)) {
			snd.play('doorc', 0.8) || snd.thud(0.6, 70);
			snd.mood(0.52, 19000, 1, 0.5);
		}
		if (at(IN + 0.35)) snd.play('pant', 0.6);
		if (at(IN + 1.35)) {
			snd.woof('woof', 0.95, -0.2);
			arlo.bark();
		}
		if (at(AWAY + 1.3)) snd.woof('woof2', 0.45, 0);
		if (at(PAN + 1)) snd.mood(0.42, 19000, 1, 2.6);
		if (at(OUT - 2.3)) {
			/* the last word, on its own, before anything else comes up */ $('word').classList.add('on');
		}
		if (G.state === 'dark' && t > OUT) {
			finish(true);
			$('word').classList.remove('on');
		}
	}
	if (!P.air && !G.fell && (!G.out || G.roam) && P.speed > 7) {
		const s2 = Math.sin(P.yaw),
			c2 = Math.cos(P.yaw),
			sl = P.slip,
			tar = P.off < 0.4 && sl > 3,
			rate = P.off * 34 + Math.min(85, Math.max(0, sl - 2.4) * 11);
		fx.acc += rate * dt;
		while (fx.acc > 1) {
			fx.acc--;
			const s = Math.random() < 0.5 ? 1 : -1;
			fx.dust(P.x + s2 * 1.45 + c2 * s * 0.88, P.gy + 0.18, P.z + c2 * 1.45 - s2 * s * 0.88, {
				vx: P.vx * 0.24 + (Math.random() - 0.5) * 2,
				vz: P.vz * 0.24 + (Math.random() - 0.5) * 2,
				s: tar ? 0.7 : 0.4,
				gs: tar ? 5.5 : 3,
				life: tar ? 1.7 : 1,
				a: tar ? 0.24 : 0.18,
				col: tar ? [0.95, 0.95, 0.97] : [0.42, 0.44, 0.22],
			});
		}
		const ink = P.off < 0.4 ? Math.min(0.75, Math.max(0, sl - 2.6) * 0.1 + (inp.brake > 0.5 ? 0.35 : 0)) : 0;
		for (const k of [0, 1]) {
			const q = k ? 1 : -1,
				wx = P.x + s2 * 1.43 + c2 * q * 0.85,
				wz = P.z + c2 * 1.43 - s2 * q * 0.85;
			fx.skid.mark(k, wx, ink > 0.02 ? floor_(wx, -wz) - T.jelly(wx, -wz) + 0.035 : 0, wz, c2, -s2, ink);
		}
		C.dirt.value = Math.min(0.35, C.dirt.value + dt * (0.001 + P.off * 0.02));
	} else fx.skid.w[0] = fx.skid.w[1] = null;
	// what the back wheels throw up: turf and soil off the road, spray while it rains, sparks from a dragging bumper
	if (!P.air && !G.fell && (!G.out || G.roam) && P.speed > 9) {
		const s2 = Math.sin(P.yaw),
			c2 = Math.cos(P.yaw),
			at = (k, o) => {
				const q = Math.random() < 0.5 ? 1 : -1;
				return { x: P.x + s2 * 1.5 + c2 * q * 0.86, y: P.gy + 0.1, z: P.z + c2 * 1.5 - s2 * q * 0.86, ...o };
			};
		G.clod = (G.clod || 0) + (P.off > 0.4 ? Math.min(60, P.speed * 1.5) * P.off * dt : 0);
		while (G.clod > 1) {
			G.clod--;
			const turf = Math.random() < 0.55;
			fx.smoke.emit(
				at(0, {
					vx: P.vx * 0.42 + (Math.random() - 0.5) * 5,
					vy: 2.5 + Math.random() * 5,
					vz: P.vz * 0.42 + (Math.random() - 0.5) * 5,
					g: 17,
					life: 0.5 + Math.random() * 0.5,
					s: 0.1 + Math.random() * 0.16,
					gs: 0,
					a: 2.4,
					drag: 0.4,
					vr: 6,
					col: turf ? [0.1, 0.17, 0.025] : [0.13, 0.085, 0.05],
				})
			);
		}
		G.spray =
			(G.spray || 0) +
			(U.wet.value > 0.25 && wx.k.rain > 0.2 && P.off < 0.6
				? Math.min(touch ? 60 : 130, P.speed * 2.4) * U.wet.value * dt
				: 0);
		while (G.spray > 1) {
			G.spray--;
			fx.smoke.emit(
				at(0, {
					gy: P.gy - 0.6,
					vx: P.vx * 0.5 + (Math.random() - 0.5) * 3,
					vy: 0.6 + Math.random() * 2.4,
					vz: P.vz * 0.62 + (Math.random() - 0.5) * 4,
					g: 5,
					life: 0.28 + Math.random() * 0.3,
					s: 0.22 + Math.random() * 0.2,
					gs: 1.5,
					a: 0.075,
					drag: 0.8,
					vr: 4,
					col: [0.72, 0.78, 0.84],
				})
			);
		}
		if (C.hang.value > 0.6 && P.speed > 18 && Math.random() < dt * 34)
			fx.fire.emit({
				x: P.x + s2 * 2.35 - c2 * 0.75,
				y: P.gy + 0.06,
				z: P.z + c2 * 2.35 + s2 * 0.75,
				vx: P.vx * 0.5 + (Math.random() - 0.5) * 3,
				vy: 0.6 + Math.random() * 2,
				vz: P.vz * 0.5 + (Math.random() - 0.5) * 3,
				g: 13,
				life: 0.3 + Math.random() * 0.3,
				s: 0.06,
				col: [14, 7, 2.2],
			});
	}
	flock.mesh.visible = !G.out;
	if (flock.mesh.visible) flock.update(dt, P, U.ruin.value, st());
	// what she does when she is not fighting you
	if (!G.roam) haunt.S = st();
	haunt.busy = boss.on || (boss.done && boss.hand.userData.show.value > 0.02 && !haunt.held);
	if (race || haunt.held) {
		haunt.update(dt, {
			P,
			G,
			u: G.pu,
			her,
			snd,
			on: G.state === 'run' && !boss.on && !qte.on && !G.fell && P.d < T.END - 340,
			calm,
			talk: k => snd.line(k),
			jolt,
			freeze,
		});
		if (haunt.pop) {
			const [x, y, z] = haunt.pop;
			haunt.pop = null;
			for (let i = 0; i < 9; i++)
				fx.shatter(x + (Math.random() - 0.5), y + 0.3 + Math.random() * 1.1, z, P.vx * 0.2, P.vz * 0.2);
			CM.glitch.value = 0.7;
			snd.play('dissolve', 0.8);
		}
		if (haunt.got) {
			const w = haunt.got;
			haunt.got = null;
			if (w === 'gift') {
				P.cell = true;
				P.charge = 1;
				P.free = Math.max(P.free, 1.5);
				G.kick = 1;
				snd.play('boost', 0.9);
			} else if (w === 'real') {
				G.front -= 36;
				G.bonus = Math.max(G.bonus || 0, 36);
				mend(10);
				pts(800, 'Arlo', 1);
				snd.arch();
				rep.mark('arlo', 6);
			} else if (w === 'fake') {
				G.front = Math.max(G.front, Math.min(P.d - 24, G.front + 46));
				hurt(6);
				G.hit = 1;
				P.s *= 0.8;
				CM.glitch.value = 1;
				jolt(0, 1, -4, 0.4, -20);
				snd.play('scream', 0.5, 0.8);
				snd.line('nothim');
			}
		}
		if (haunt.boom) {
			haunt.boom = 0;
			CM.glitch.value = 1;
			put('fetch-lunge', 1);
		}
	}
	G.dim =
		(G.dim || 0) +
		((race ? (haunt.quiet ? 1 : haunt.scare ? 0.72 : 0) : 0) - (G.dim || 0)) *
			Math.min(1, dt * (haunt.quiet ? 3.2 : haunt.scare ? 14 : 7));
	if (!G.out) renderer.toneMappingExposure = (G.world === 'dusk' ? 1.18 : 0.92) * (1 - G.dim * 0.74);
	if (G.state === 'ready' || (inp.brake && P.vf > 8)) C.brake.value = 1;
	else C.brake.value *= Math.exp(-dt * 14);
	fx.update(dt);
	if (run && !G.out) {
		const n = T.NOTES[G.note];
		if (n && P.d > n.d - Math.max(60, P.speed * 2)) {
			if (!P.b) note(n);
			G.note++;
		}
		if (P.d > (G.noteEnd || 0) + 6) $('note').classList.remove('on');
	} else if (G.state === 'end') $('note').classList.remove('on');
	U.beat.value = snd.on && !calm ? snd.beat : 0;
	const fu = G.state === 'ready' ? G.fury || 0 : 0;
	snd.update({
		vf: fu ? 14 + 34 * fu + Math.sin(G.time * 5) * 3 : P.vf,
		gas: fu ? 1 : inp.gas,
		boost: P.boosting,
		air: P.air,
		slip: fu ? 6 + fu * 8 : P.slip,
		off: P.off,
		danger,
		run: G.state !== 'title' && (!G.out || G.roam),
		calm: G.out && !G.roam,
		dark: G.out,
		quiet: G.out || P.d > 1500,
		rain: wx.k.rain,
		foe: run ? G.foe : 0,
		fpan: G.fpan,
		flare: G.fl,
		gate: G.out ? 0 : T.clamp(1 - (T.END - P.d) / 900),
	});
}

// ---------- camera ----------
// seen from a tenth of the height: the same shot, pulled in towards the car by as much as the car has shrunk
let near_ = 0.25;
function shrunk() {
	const k = tiny.k,
		n = k < 1 ? Math.max(0.011, 0.3 * k) : 0.25;
	if (n !== near_) {
		cam.near = near_ = n;
		const c = sun.shadow.camera,
			w = Math.max(4.2, 72 * k),
			q = k < 1,
			z = Math.max(26, 110 * k);
		c.left = c.bottom = -w;
		c.right = c.top = w;
		c.near = q ? 220 - z : 10;
		c.far = q ? 220 + Math.max(9, z * 0.7) : 420;
		sun.shadow.bias = q ? -Math.max(0.00004, 0.0009 * k) : -0.0005;
		sun.shadow.normalBias = 0.06 * T.clamp(k * 1.5, 0.03, 1);
		c.updateProjectionMatrix();
	}
	if (k >= 1) {
		tiny.raw.set(0, 0, 0);
		return;
	}
	tiny.raw.copy(cam.position);
	const y0 = P.gy + (P.y - P.gy);
	cam.position.set(
		P.x + (cam.position.x - P.x) * k,
		y0 + (cam.position.y - y0) * k,
		P.z + (cam.position.z - P.z) * k
	);
	{
		const l = T.clamp((1 - k) / 0.95);
		cam.fov += 13 * l;
		if (!calm || 1) cam.rotateX(0.055 * l);
	} /* wide, and looking up at it all */
	const g = tiny.floor(cam.position.x, -cam.position.z, st()) + 0.5 * k;
	if (cam.position.y < g) cam.position.y = g;
}
const hs = new THREE.Vector3(),
	DAWN = new THREE.Vector3(-0.42, 0.26, -1).normalize(),
	cp = new THREE.Vector3(),
	ct = new THREE.Vector3(),
	cv = new THREE.Vector3(),
	tmp = new THREE.Vector3(),
	prevView = new THREE.Matrix4();
let cy = 0,
	roll = 0,
	fov = 58,
	lag = 0,
	sway_ = 0;
function camera(dt, snap) {
	if (G.state === 'replay') {
		rep.camera(cam, st());
		cy = P.chi;
		cam.updateProjectionMatrix();
		cam.updateMatrixWorld();
		return;
	}
	if (tiny.raw.lengthSq() && !G.cut) cam.position.copy(tiny.raw);
	const tall = cam.aspect < 1,
		f = tmp.set(0, 0, -1).applyQuaternion(P.q);
	let yaw = Math.atan2(-f.x, -f.z);
	if (G.state === 'title' || (G.state === 'pause' && 0)) {
		const a = 0.6 + Math.sin(G.time * 0.13) * 0.32,
			r = tall ? 11 : 7.6,
			h = 0.95 + Math.sin(G.time * 0.07) * 0.25;
		const x = P.x - Math.sin(yaw + a) * -r * -1,
			z = P.z - Math.cos(yaw + a) * r;
		cam.position.set(x, P.y + h, z);
		ct.set(P.x, P.y + (tall ? 0.75 : 0.62), P.z);
		if (!tall) {
			const rx = Math.cos(yaw + a),
				rz = -Math.sin(yaw + a);
			ct.x += rx * 1.25;
			ct.z += rz * 1.25;
		}
		cam.up.set(0, 1, 0);
		cam.lookAt(ct);
		fov = tall ? 50 : 40;
		cy = yaw;
		G.cut = true;
	} else if (G.state === 'open') {
		// low, by the nose of the car, looking down the road at him with the sun behind
		const A = arlo.g.position,
			t = G.op,
			k = T.smooth(0, 5.2, t),
			l = 0,
			rx = Math.cos(P.chi),
			rz = -Math.sin(P.chi),
			fx_ = -Math.sin(P.chi),
			fz_ = -Math.cos(P.chi),
			f0 = T.mix(tall ? 2.0 : 1.5, tall ? 2.2 : 3.1, k),
			s0 = tall ? 1.25 : T.mix(1.75, 1.35, k);
		cp.set(P.x + fx_ * f0 + rx * s0, A.y + T.mix(0.6, 0.56, k), P.z + fz_ * f0 + rz * s0);
		cp.y = Math.max(cp.y, T.groundAt(cp.x, -cp.z, st()) + 0.35);
		const side = tall ? 0 : T.mix(-0.55, -0.3, k);
		ct.set(A.x + rx * side, A.y + T.mix(tall ? 0.56 : 0.5, 0.95, l), A.z + rz * side);
		cam.position.copy(cp);
		cam.up.set(0, 1, 0);
		cam.lookAt(ct);
		fov = T.mix(tall ? 36 : 23, tall ? 27 : 18, T.smooth(0, 3, t)) + l * 14;
		cy = P.chi;
		G.cut = true;
		// he is gone. Wider and higher, down the road, as everything else anybody ever lost goes by
		{
			const w = T.smooth(4.7, 6.5, t);
			if (w > 0) {
				const e = T.smooth(5, TORN, t),
					b = tall ? 2.6 : 0.9,
					s1 = tall ? 0.7 : 1.75;
				cp.set(P.x + fx_ * b + rx * s1, P.y + T.mix(1.05, 1.35, e), P.z + fz_ * b + rz * s1);
				cam.position.lerp(cp, w);
				tmp.set(
					P.x + fx_ * 24 + rx * (tall ? 0.3 : 0.9),
					P.y + (tall ? 3.4 : 2.8) + e * 0.5,
					P.z + fz_ * 24 + rz * (tall ? 0.3 : 0.9)
				);
				ct.lerp(tmp, w);
				cam.lookAt(ct);
				fov = T.mix(fov, tall ? 58 : 40, w);
			}
		}
		// back past the car and up, to take in the portal
		{
			const w = T.smooth(TORN - 0.15, TORN + 1.0, t);
			if (w > 0) {
				const e = T.smooth(TORN + 0.6, TAKEN, t),
					b = tall ? -8.2 : -6.6,
					s1 = tall ? 0.9 : 1.9;
				cp.set(P.x + fx_ * (b + e * 0.8) + rx * s1, P.y + 1.25 + e * 0.1, P.z + fz_ * (b + e * 0.8) + rz * s1);
				cam.position.lerp(cp, w);
				const F = gate.userData.at;
				tmp.set(F.x, F.y - 5, F.z);
				if (t > TAKEN) tmp.lerp(ct.clone().setY(ct.y + 2), T.smooth(TAKEN, TAKEN + 0.7, t) * 0.35);
				ct.lerp(tmp, w);
				cam.lookAt(ct);
				fov = T.mix(fov, (tall ? 62 : 44) - e * 3 + T.smooth(TAKEN, TAKEN + 0.3, t) * 9, w);
			}
		}
	} else if (G.state === 'exit') {
		// behind it as it is caught, then out to the side to see how far it stretches, then in after it
		const t = G.ex,
			k = T.smooth(0.35, 1.75, t),
			a = P.chi - T.mix(0.16, tall ? 0.62 : 1.24, k),
			r = T.mix(tall ? 9.5 : 6.6, tall ? 13.5 : 12, k);
		cp.set(P.x + Math.sin(a) * r, P.y + T.mix(1.0, 0.6, k), P.z + Math.cos(a) * r);
		if (t < SNAP - 0.1) {
			G.xc = (G.xc || new THREE.Vector3()).copy(cp);
			if (t > HOLD) {
				cp.copy(G.xh);
				G.xc.copy(cp);
			} else G.xh = (G.xh || new THREE.Vector3()).copy(cp);
		} else cp.copy(G.xc);
		ct.set(P.x, P.y + T.mix(1.6, 1.2, k), P.z - T.mix(8, tall ? 6 : 7.5, k));
		if (t > HOLD) {
			ct.set(G.xt.x, G.xt.y, G.xt.z);
			ct.lerp(AIM, T.smooth(HOLD, SNAP, t) * 0.85);
		} else G.xt = (G.xt || new THREE.Vector3()).copy(ct);
		const q = T.clamp((t - SNAP) / (3.0 - SNAP)),
			z = q ** 2.6;
		cv.set(AIM.x, AIM.y + 2, -T.END + 1.5);
		cp.lerp(cv, z);
		ct.lerp(tmp.set(AIM.x, AIM.y + 1, AIM.z - 60), T.smooth(0, 0.7, q));
		cam.position.copy(cp);
		cam.up.set(calm ? 0 : Math.sin(z * 1.5) * 0.8 - Math.sin(k * 3.14) * 0.07, 1, 0).normalize();
		cam.lookAt(ct);
		fov = T.mix(T.mix(tall ? 64 : 54, tall ? 74 : 64, k), calm ? 70 : 112, z);
		cy = P.chi;
		G.cut = true;
	} else if (G.state === 'trapped' || G.state === 'lost' || (G.state === 'end' && (!G.out || G.roam))) {
		const t = G.tr,
			a = P.chi + 2.62 - t * 0.05,
			up = T.smooth(0.3, 1.8, t),
			r = (tall ? 10.4 : 7.4) + up * (tall ? 0.6 : 1.5),
			gy = floor_(P.x + Math.sin(a) * r, -(P.z + Math.cos(a) * r));
		cam.position.set(P.x + Math.sin(a) * r, Math.max(P.y + 0.95, gy + 0.6), P.z + Math.cos(a) * r);
		cam.up.set(0, 1, 0);
		cam.lookAt(P.x, P.y + (tall ? 1.5 + up * 1.6 : 1.25 + up * 1.55), P.z);
		fov = tall ? 60 : 46;
		cy = P.chi;
		G.cut = true;
	} else if (G.out && !G.roam) {
		if (G.cs > IN) {
			// he is in. First beside the window with him, then left behind to watch the two of them go
			const t = G.cs,
				q = t - IN,
				l = T.smooth(OUT, OUT + 1.8, t);
			cam.up.set(0, 1, 0);
			if (t < AWAY) {
				const a = T.smooth(0, 4.2, q);
				cp.set(P.x - T.mix(2.75, 3.15, a), P.y + T.mix(1.12, 1.24, a), P.z - T.mix(1.75, 1.15, a));
				ct.set(P.x - 0.95, 1.1, P.z - 0.12);
				cam.position.copy(cp);
				cam.lookAt(ct);
				if (!calm) cam.rotateZ(Math.sin(q * 2.1) * 0.006);
				fov = tall ? 46 : 33;
			} else {
				const z0 = DK.at.z - rolled(AWAY);
				cam.position.set(DK.at.x - (tall ? 1.5 : 2.7), 0.92 + (t - AWAY) * 0.02, z0 + (tall ? 6.8 : 6.2));
				{
					const f = T.smooth(AWAY + 1, AWAY + 9, t);
					ct.set(T.mix(P.x - 0.2, DK.at.x + 6, f * 0.55), P.y + T.mix(0.95, 3.5, f), P.z);
				}
				cam.lookAt(ct);
				if (!tall) cam.rotateY(l * 0.17);
				else cam.rotateX(l * 0.125);
				fov = T.mix(tall ? 44 : 32, tall ? 36 : 25, T.smooth(AWAY, AWAY + 7, t));
			}
			cy = 0;
			G.cut = true;
		} else {
			// on the ground ahead of the car while it drives up to you, then round its side to the back, then slowly in past the wing towards him
			const t = G.cs,
				k = T.smooth(PAN, PAN + 3.5, t),
				p = 1 - Math.exp(-Math.max(0, t - PAN - 3.1) * 0.42),
				l = T.smooth(OUT, OUT + 1.6, t),
				X = DK.at.x,
				Z = DK.at.z,
				r0 = tall ? 8.4 : 7.0,
				a = Math.PI + 0.12 + (1 - T.smooth(0, STOP, t)) * -0.1 + k * (Math.PI - 0.42),
				r = T.mix(r0, tall ? 6.4 : 5.6, k),
				h = T.mix(0.4, 1.32, T.smooth(0.15, 0.9, k));
			cp.set(X + Math.sin(a) * r, h, Z + Math.cos(a) * r);
			ct.set(
				X + T.mix(0, PUP[0], T.smooth(0.45, 1, k)),
				T.mix(0.72, 0.5, k),
				T.mix(P.z, Z + PUP[1], T.smooth(0.42, 1, k))
			);
			cv.set(X - (tall ? 1.75 : 2.15), T.mix(1.0, 0.92, l), Z + (tall ? 1.2 : 0.5));
			cp.lerp(cv, p * T.smooth(0.9, 1, k));
			if (!tall) ct.x -= l * 0.62;
			else ct.y += l * 0.3;
			cam.position.copy(cp);
			cam.up.set(0, 1, 0);
			cam.lookAt(ct);
			if (!calm) cam.rotateZ(Math.sin(t * 0.7) * 0.004);
			fov = T.mix(tall ? 40 : 30, tall ? 32 : 22, p);
			{
				const g = T.smooth(OPEN - 0.15, OPEN + 1.15, t);
				if (g > 0) {
					/* back and wide, so the door has room to swing and he has room to come round it */ const n =
						T.smooth(UP + 1.0, IN, t);
					cam.position.lerp(cv.set(X - (tall ? 3.5 : 4.15), 0.82, Z + (tall ? 4.4 : 2.75) - n * 0.35), g);
					const R = runner.g.position,
						he = t < UP ? tmp.set(X + PUP[0], 0.5, Z + PUP[1]) : tmp.set(R.x, 0.5, R.z);
					he.lerp(hs.set(X - 1.35, 0.62, Z - 0.45), T.mix(tall ? 0.74 : 0.42, tall ? 0.8 : 0.72, n));
					ct.lerp(he, g);
					cam.up.set(0, 1, 0);
					cam.lookAt(ct);
					fov = T.mix(fov, tall ? 62 : 42, g);
				}
			}
			cy = 0;
			G.cut = true;
		}
	} else {
		// follow the course, not the nose, so a slide swings across the screen instead of dragging the view with it
		const goal = G.state === 'ready' && G.fan0 ? G.chi0 : P.chi + P.beta * 0.24;
		let e = goal - cy;
		e = Math.atan2(Math.sin(e), Math.cos(e));
		if (G.cut || snap) e *= 1;
		cy += e * (G.cut || snap ? 1 : 1 - Math.exp(-dt * 8.5));
		const v = P.speed,
			mode = G.cam,
			back_ = G.back,
			vy = cy + (back_ ? Math.PI : 0);
		if (mode === 2 && !back_) {
			cam.position.set(0, 1.26, -0.98).applyQuaternion(P.q).add(car.root.position);
			cam.up.set(0, 1, 0).applyQuaternion(P.q);
			ct.set(-P.om * 3, 0.7, -30)
				.applyQuaternion(P.q)
				.add(car.root.position);
			cam.lookAt(ct);
			fov += ((tall ? 84 : 66) + v * 0.12 - fov) * Math.min(1, dt * 5);
			G.cut = true;
		} else {
			lag += (T.clamp(P.acc * 0.042, -0.65, 0.85) - lag) * Math.min(1, dt * 3.4);
			sway_ += (T.clamp(P.lat * 0.01, -0.34, 0.34) - sway_) * Math.min(1, dt * 3);
			const wide = G.roam ? 1 : 0,
				dist =
					(tall ? 6.4 + wide * 4.4 : 5.05 + wide * 2.75) +
					Math.min(1, v / 75) * 0.8 +
					lag +
					(G.rush || 0) * 0.9 +
					(G.burst > 0 ? (tall ? 44 : 58) * (BLAST - G.burst) * Math.exp((G.burst - BLAST) * 3.1) : 0),
				hi = tall ? 2.08 + wide * 2.1 : 1.52 + wide * 1.0;
			cp.set(
				P.x + Math.sin(vy) * dist + Math.cos(vy) * sway_,
				P.y + hi - (calm ? 0 : P.bh * 1.1),
				P.z + Math.cos(vy) * dist - Math.sin(vy) * sway_
			);
			if ((!G.out || G.roam) && !P.falling) {
				const gd = floor_(cp.x, -cp.z);
				if (cp.y < gd + 0.62 && gd < P.y + 6) cp.y = gd + 0.62;
			}
			const flip = back_ !== G.was;
			G.was = back_;
			if (G.cut || snap || flip) {
				cam.position.copy(cp);
				cv.y = 0;
				G.cut = false;
				G.jump = true;
			}
			const ky = 1 - Math.exp(-dt * 10);
			cam.position.x = cp.x;
			cam.position.z = cp.z;
			cam.position.y += (cp.y - cam.position.y) * (G.fell ? 0 : ky);
			const la = 9 + v * 0.1,
				tn = back_ ? 0 : P.om * -0.55;
			ct.set(P.x - Math.sin(vy) * la + Math.cos(vy) * tn, 0, P.z - Math.cos(vy) * la - Math.sin(vy) * tn);
			ct.y = P.y + 1.05 + f.y * la * (back_ ? -0.5 : 0.5);
			cv.y = cv.y ? cv.y + (ct.y - cv.y) * ky : ct.y;
			ct.y = Math.abs(cv.y - ct.y) > 8 ? (cv.y = ct.y) : cv.y;
			if (G.state === 'ready' && G.go0 > 3) {
				const sx = Math.sin(cy),
					cx = Math.cos(cy),
					put = (v, f, l, h) => v.set(P.x - sx * f + cx * l, P.y + h, P.z - cx * f - sx * l),
					g = G.go;
				cv.y = 0;
				G.cut = true;
				if (g > WHEEL) {
					const e = G.go0 - g;
					put(cam.position, (tall ? 8.2 : 5.4) - e * 0.75, tall ? 0.7 : 0.75, 0.42);
					put(ct, 0, tall ? 0 : -0.1, tall ? 1.05 : 0.7);
					fov = tall ? 42 : 32;
				} // face to face, as the lights come on
				else if (g > TAIL) {
					const e = WHEEL - g;
					put(cam.position, -2.75 - e * 0.25, -2.35 + e * 0.3, 0.38);
					put(ct, -1.35, -0.8, 0.44);
					fov = tall ? 48 : 36;
				} // the back wheel, close, as it lets go of the road
				else if (g > HOLDS) {
					const e = T.smooth(TAIL, HOLDS, g);
					put(
						cam.position,
						T.mix(tall ? 9.2 : 6.4, tall ? 7.8 : 5.2, e),
						T.mix(tall ? 2.4 : 3.1, tall ? 1.7 : 2.2, e),
						T.mix(0.95, 0.55, e)
					);
					put(ct, -0.35, tall ? 0 : 0.1, tall ? 0.95 : 0.72);
					fov = tall ? 50 : 40;
				} // from the front, with the smoke going up behind it and the tail swinging through it
				else {
					const q = 1 - g / HOLDS,
						r = dist + (1 - q) * 0.5 - 0.55 * T.smooth(0.45, 0.75, q),
						a = (1 - q) * 0.1;
					cam.position.set(G.x0_ + Math.sin(vy + a) * r, P.y + hi + 0.1, G.z0_ + Math.cos(vy + a) * r);
					fov = tall ? 68 : 50;
				}
			} // and behind the wheel again, just before it goes
			roll += (T.clamp(P.lat * 0.0011, -0.034, 0.034) - roll) * Math.min(1, dt * 4);
			cam.up.set(-Math.cos(cy) * roll, 1, Math.sin(cy) * roll);
			cam.lookAt(ct);
			{
				const z = G.state === 'run' && !G.roam ? haunt.lean : 0;
				fov +=
					(T.mix(
						(tall ? 68 + wide * 12 : 50 + wide * 13) +
							v * (tall ? 0.2 : 0.25) +
							(P.boosting ? 13 - wide * 4 : 0) +
							(G.burst > 0 ? 16 * Math.exp((G.burst - BLAST) * 1.6) : 0),
						tall ? 46 : 38,
						z
					) -
						fov) *
					Math.min(1, dt * (z ? 5 : 3.5));
			}
		}
	}
	if (!calm) {
		const s =
				G.shake * 0.5 +
				(G.out && !G.roam ? 0 : G.quake * 0.5 + Math.min(1, P.speed / 80) * 0.01 * (P.off * 3 + 1)),
			t = G.time * 31;
		if (G.state !== 'title' && (!G.out || G.roam)) {
			cam.position.y += (Math.sin(t) + Math.sin(t * 1.73)) * 0.06 * s;
			cam.rotateZ(Math.sin(t * 0.83 + 2) * 0.022 * s);
			cam.rotateX(Math.sin(t * 1.13 + 1) * 0.018 * s);
			cam.rotateY(Math.sin(t * 0.97) * 0.014 * s);
		} else 0;
	}
	if (!calm && (!G.out || G.roam) && G.state !== 'title' && G.state !== 'trapped') {
		spring(Math.min(0.05, dt / Math.max(0.05, G.slow || 1)));
		const L = 1.6;
		cam.translateX(T.clamp(K.x, -L, L));
		cam.translateY(T.clamp(K.y, -0.7, L));
		cam.translateZ(T.clamp(K.z, -1.4, 1.8));
		cam.rotateZ(T.clamp(K.r, -0.1, 0.1));
	}
	G.shake *= Math.exp(-dt * 3.6);
	cam.fov = fov + (G.state === 'run' ? T.clamp(K.f, -7, 9) : 0);
	if (__HOOKS__ && window.__cam) {
		const c = __HOOKS__ && window.__cam;
		cam.position.set(...c.p);
		cam.up.set(0, 1, 0);
		cam.lookAt(...c.t);
		cam.fov = c.f;
	} else shrunk();
	cam.updateProjectionMatrix();
	cam.updateMatrixWorld();
}

const E3 = new THREE.Euler();
const sv = new THREE.Vector3(),
	rq = new THREE.Quaternion(),
	rz = new THREE.Vector3(0, 0, 1),
	rv = new THREE.Vector3(),
	ry = new THREE.Vector3(0, 0.66, 0),
	box = new THREE.Vector3(),
	inv = new THREE.Matrix4(),
	sd = new THREE.Vector3();
function frame(dt, snap) {
	const re = G.state === 'replay';
	if (!re) P.apply(car);
	car.root.scale.setScalar(re ? 1 : tiny.k);
	if (G.roam && G.state !== 'pause') strap();
	if (!re && G.rollT < G.rollD) {
		G.rollT += dt;
		const k = T.clamp(G.rollT / G.rollD),
			a = G.roll * 6.28318 * (k * k * (3 - 2 * k));
		rq.setFromAxisAngle(rz, a);
		rv.set(0, 0.66, 0).applyQuaternion(rq).multiplyScalar(-1).add(ry).applyQuaternion(P.q);
		car.root.quaternion.multiply(rq);
		car.root.position.add(rv);
	}
	car.root.updateMatrixWorld(true);
	prevView.copy(cam.matrixWorldInverse);
	G.jump = false;
	const c0 = G.cut || snap;
	camera(dt, snap);
	const cut = c0 || G.jump;
	U.time.value = G.time - (G.lag || 0);
	C.wet.value = G.out ? 0 : 0.95 * wx.k.rain;
	{
		const w = G.state === 'exit' ? T.smooth(0, 0.6, G.ex) : U.whole.value;
		C.sun.value.set(1, 1 - 0.24 * w, 1 - 0.05 * w);
		G.dim = G.state === 'exit' ? 1 - 0.5 * w : 1;
		C.haze.value = 1 - 0.7 * w;
	}
	U.quake.value = G.quake;
	T.RING.forEach((q, i) => {
		U[i ? 'rb' : 'ra'].value.set(q.x, q.z, q.t, q.k);
		U.rc.value.setComponent(i, q.c);
	});
	U.hit.value.x = car.root.position.x + (tiny.k < 0.5 ? 5e3 : 0);
	U.hit.value.y = car.root.position.z;
	U.seen.value = G.seen;
	U.front.value = G.front - (tiny.k < 1 ? 20 * (1 - tiny.k) * T.smooth(15, 50, G.gap) : 0);
	U.tn.value = tiny.k < 0.12 ? 11 : tiny.k < 0.4 ? 4 : 1;
	U.haze.value = 0.03 * T.smooth(0.5, 0.04, tiny.k);
	{
		const r = G.out ? 0 : T.smooth(-900, 4100, P.d);
		U.ruin.value = r;
		U.decay.value = Math.max(T.clamp(G.front / T.END) ** 0.8, r ** 0.85 * 1.42);
		if (!G.out) look3(U.decay.value > 1.08 ? 1 : 0);
		if (!G.out) {
			const dk = G.world === 'dusk';
			scene.environmentIntensity = (dk ? 0.95 : 0.8) * (1 - r * 0.45) * G.dim;
			sun.intensity = (dk ? 5.2 : 4.4) * (1 - r * 0.42) * G.dim;
			hemi.intensity = (dk ? 0.32 : 0.5) * (1 - r * 0.5) * G.dim;
			wreck.visible = r > 0;
			const n = U.night.value,
				w = U.rain.value;
			scene.environmentIntensity *= (1 - n * 0.9) * (1 - w * 0.3);
			{
				const l = tiny.k < 1 && !re ? (1 - tiny.k) / 0.95 : 0;
				hemi.intensity *= 1 + 2.3 * l;
				scene.environmentIntensity *= 1 + 0.35 * l;
				sun.intensity *= 1 + 0.25 * l;
			}
			sun.intensity *= (1 - n * 0.955) * (1 - w * 0.74);
			hemi.intensity *= (1 - n * 0.88) * (1 + w * 0.6);
			{
				const f = U.flash.value;
				hemi.intensity += f * 2.6;
				scene.environmentIntensity += f * 0.5;
			}
			car.spot.intensity = G.state === 'open' ? 14 : (dk ? 260 : 0) + n * 1500;
			C.beam.value = (dk ? 0.9 : 0.32) + n * 0.9;
			car.spot.intensity *= tiny.k ** 2;
			if (G.state === 'ready' && G.go0 > 3) {
				const e = LIT - G.go;
				car.spot.intensity *= e < 0 ? 0 : G.go > WHEEL ? 0.1 : G.go > HOLDS ? 0.22 : 1;
				C.beam.value = e < 0 ? 0.04 : 0.9 + 2.4 * Math.exp(-e * 3.4) * (e > 0.09 && e < 0.16 ? 0.1 : 1);
			}
			car.glow.scale.setScalar(dk || n > 0.2 ? 1 : 0.001);
			const Lg = LEVELS[level].grass * (touch ? 0.8 : 1) * (1 - r * 0.72);
			for (const m of grass.children) {
				m.userData.n ??= m.geometry.instanceCount;
				m.geometry.instanceCount = Math.max(1, (m.userData.n * Lg) | 0);
			}
		}
	}
	U.lead.value = T.mix(90, 640, T.clamp((P.d - 120) / 800));
	if (!G.out) {
		W.updateLods(
			cam.position.x,
			cam.position.z,
			G.state === 'title' ? 130 : re || G.back || G.state === 'trapped' || G.state === 'end' ? 260 : 60,
			LEVELS[level].lod * (touch ? 0.85 : 1),
			cut || G.lod
		);
		G.lod = false;
		cullPlaces(cam.position.z, re || G.back ? 200 : 40, touch ? 700 : 1100);
	} else if (G.roam) {
		horde.draw(dt, cam, P);
		horde.gun.visible &&= arlo.g.visible;
		plain.userData.update(cam, LEVELS[level].lod * (touch ? 0.85 : 1), dt);
	} else dark.userData.update(cam, LEVELS[level].lod * (touch ? 0.85 : 1));
	sky.position.copy(cam.position);
	water.position.set(cam.position.x, 0, cam.position.z);
	cam.getWorldDirection(sd);
	U.grass.value.set(cam.position.x + sd.x * 22, cam.position.z + sd.z * 22);
	C.at.value.copy(car.root.position).y += 0.7;
	if (re) {
		C.tow.value.copy(AIM);
		PU.pull.value = C.pull.value;
		PU.to.value.copy(AIM);
		PU.from.value.copy(C.at.value);
	}
	PU.snap.value += dt;
	gate.userData.update(dt);
	const dg = T.END - P.d,
		s = 1 + Math.max(0, dg - 300) / 1500;
	gate.scale.setScalar(s);
	gate.position.set(W.GATE.x, W.GATE.y + (s - 1) * W.GATE_R * 0.8, W.GATE.z);
	gate.rotation.y = 0;
	gate.visible = true;
	PU.dog.value = G.out ? 0 : T.smooth(260, 520, dg);
	if (G.state === 'open') {
		const t = G.op,
			D = 88,
			sz = 0.56,
			o = T.smooth(TORN, TORN + 0.75, t) * (1 + 0.16 * Math.sin(T.clamp((t - TORN) / 0.75) * Math.PI)),
			q = T.clamp((t - TAKEN) / 0.95) ** 2.6,
			F = (gate.userData.at ??= new THREE.Vector3()),
			nx = P.x - Math.sin(P.chi) * D,
			nz = P.z - Math.cos(P.chi) * D,
			ny = P.y + W.GATE_R * sz * 0.8;
		if (t < TORN) {
			gate.visible = false;
			F.set(nx, ny, nz);
		} else if (t < TAKEN + 0.95) {
			F.set(T.mix(nx, gate.position.x, q), T.mix(ny, gate.position.y, q), T.mix(nz, gate.position.z, q));
			gate.scale.setScalar(Math.max(0.001, T.mix(sz * o, s, q)));
			gate.position.copy(F);
			gate.rotation.y = P.chi * (1 - q);
		}
		PU.dog.value = T.smooth(TORN + 0.55, TORN + 1.15, t);
	}
	sd.copy(
		G.out
			? homeSun
			: G.state === 'exit'
				? hs
						.copy(U.dawn.value)
						.lerp(tmp.set(0.25, 0.3, -0.9), T.smooth(0, 1, G.ex))
						.normalize()
				: G.world === 'dusk'
					? U.dawn.value
					: U.sun.value
	);
	const ahead = re
			? 4
			: (G.out && !G.roam) || G.state === 'trapped'
				? 4
				: G.state === 'title'
					? 6
					: G.back
						? -36
						: 42 * Math.max(0.06, tiny.k),
		tx = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x,
		px = P.x - Math.sin(cy) * ahead,
		pz = P.z - Math.cos(cy) * ahead;
	sun.target.position.set(Math.round(px / tx / 8) * tx * 8, P.y, Math.round(pz / tx / 8) * tx * 8);
	sun.position.copy(sun.target.position).addScaledVector(sd, 220);
	CM.small.value = tiny.k;
	CM.ssr.value = G.out ? 0 : G.state === 'ready' && G.go0 > 3 ? 0 : 1;
	{
		// what the lens is set to. Only the staged shots have a shallow focus, so the road is always sharp while you drive
		const d2 = (x, y, z) => Math.hypot(cam.position.x - x, cam.position.y - y, cam.position.z - z);
		let want = 0,
			at = d2(P.x, P.y + 0.6, P.z);
		if (G.state === 'title') want = 0.85;
		else if (G.state === 'open') {
			const go = T.smooth(4.6, 5.8, G.op);
			want = T.mix(T.mix(1, 0.16, go), 0.05, T.smooth(TORN + 0.1, TORN + 0.8, G.op));
			at = T.mix(
				T.mix(d2(arlo.g.position.x, arlo.g.position.y + 0.6, arlo.g.position.z), 11, go),
				60,
				T.smooth(TORN, TORN + 0.8, G.op)
			);
		} else if (G.state === 'ready' && G.go0 > 3) want = G.go > TAIL ? 1 : G.go > HOLDS ? 0.3 : 0;
		else if (G.out && !G.roam) {
			const k = T.smooth(PAN + 1.6, PAN + 3.2, G.cs);
			want = G.cs > AWAY ? 0.5 : G.cs > OPEN && G.cs < IN ? 1 - 0.72 * T.smooth(OPEN, OPEN + 0.5, G.cs) : 1;
			at =
				G.cs > AWAY
					? at
					: G.cs > IN
						? d2(arlo.g.position.x, 1.1, arlo.g.position.z)
						: G.cs > UP
							? d2(runner.g.position.x, 0.5, runner.g.position.z)
							: T.mix(at, d2(DK.at.x + PUP[0], 0.5, DK.at.z + PUP[1]), k);
		} else if (G.state === 'trapped') want = 0.6;
		CM.dof.value = want;
		CM.focus.value += (at - CM.focus.value) * (cut && (!G.out || G.roam) ? 1 : Math.min(1, dt * 5) || 1);
		CM.lens.value =
			calm || (G.state !== 'run' && G.state !== 'ready') ? 0 : Math.max(0, wx.k.rain) * (P.boosting ? 0.5 : 1);
	}
	film_(cut ? 1 : Math.min(1, dt * 2));
	CM.w.value.copy(cam.matrixWorld);
	CM.v.value.copy(cam.matrixWorldInverse);
	CM.eye.value.copy(cam.position);
	CM.pi.value.copy(cam.projectionMatrixInverse);
	CM.p.value.copy(cam.projectionMatrix);
	CM.pv.value.copy(cut ? cam.matrixWorldInverse : prevView);
	CM.car.value.copy(inv.copy(car.root.matrixWorld).invert());
	CM.tall.value = G.roam && horde && horde.rise > 0.3 ? 2.45 : 0;
	{
		const r = G.state === 'exit' ? G.xr || 0 : (G.state === 'run' || re) && !cut ? G.rush : 0;
		CM.amt.value =
			G.state === 'title' || (G.out && !G.roam)
				? 0
				: T.clamp(0.55 / 60 / Math.max(dt, 0.004), 0.2, 1) * (1 + r * 1.3);
		CM.rush.value = G.cam === 2 ? r * 0.7 : r;
		CM.cap.value = 0.045 + r * 0.055;
		CM.ca.value = calm ? 0 : r * 0.7;
		CM.asp.value = cam.aspect;
		const j = jets.k;
		jets.bend.value += (T.clamp(P.om * 1.6 - P.beta * 3, -3, 3) - jets.bend.value) * Math.min(1, dt * 6);
		j.value +=
			((P.boosting && (G.state === 'run' || re)
				? 0.82 + Math.random() * 0.18
				: G.state === 'ready' && G.go0 > 3 && G.go < 1.6
					? (Math.random() < 0.5 ? 0.5 : 0.08) * T.smooth(1.7, 0.2, G.go)
					: 0) -
				j.value) *
			Math.min(1, dt * 14);
		jets.g.visible = j.value > 0.02;
		if (G.state === 'exit') sv.set(W.GATE.x, W.GATE.y - 8, -T.END).project(cam);
		else if (G.roam) sv.copy(homeSun).multiplyScalar(4000).add(cam.position).project(cam);
		else
			sv.copy(G.world === 'dusk' ? U.dawn.value : U.sun.value)
				.multiplyScalar(4000)
				.add(cam.position)
				.project(cam);
		const on = (!G.out || G.roam) && sv.z < 1 && Math.abs(sv.x) < 1.15 && Math.abs(sv.y) < 1.15;
		CM.sun.value.set(
			sv.x * 0.5 + 0.5,
			0.5 - sv.y * 0.5,
			on && !calm
				? T.smooth(1.15, 0.85, Math.max(Math.abs(sv.x), Math.abs(sv.y))) *
						(G.state === 'exit' ? 0.16 : G.world === 'dusk' ? 1 : G.roam ? 0.07 : 0.6)
				: 0
		);
	}
	if (!re) her.update(dt, { P, G, cam, voice: snd.voice(), gone: C.gone.value });
	if (!G.out) {
		her.paint(renderer, cam);
		boss.hand.userData.paint(renderer, cam);
	}
	{
		let a = 9,
			b = 9,
			c = -9,
			d = -9;
		for (const x of [-1.1, 1.1])
			for (const y of [0.02, 1.42])
				for (const q of [-2.5, 2.5]) {
					box.set(x, y, q).applyMatrix4(car.root.matrixWorld).project(cam);
					a = Math.min(a, box.x);
					c = Math.max(c, box.x);
					b = Math.min(b, box.y);
					d = Math.max(d, box.y);
				}
		CM.rect.value.set(a * 0.5 + 0.5, 0.5 - d * 0.5, c * 0.5 + 0.5, 0.5 - b * 0.5);
	}
	if (re) return;
	hud(dt);
	if (!G.roam && (G.state === 'run' || G.state === 'exit' || G.state === 'trapped') && !tiny.on) rep.write(dt);
	else rep.live = false;
}
const mx_ = $('map').getContext('2d'),
	arcOf = v => `${(T.clamp(v) * 100).toFixed(1)} 200`;
let hf = 0;
function hud(dt) {
	$('fade').style.opacity = G.fade;
	if (++hf % 2) return;
	if (G.roam) {
		digits($('t'), horde.wave ? 'Wave ' + horde.wave : '');
		$('gapb').style.setProperty('--k', (horde.left / Math.max(1, horde.total)).toFixed(3));
		$('clock').classList.remove('late');
		$('gapb').style.visibility = horde.wave ? '' : 'hidden';
		$('slotW').style.transform = `scaleX(${horde.wall > 0 ? horde.wall / 8 : horde.lag / 6})`;
	} else {
		digits($('t'), Math.max(0, Math.round(G.gap)) + ' m');
		$('gapb').style.setProperty('--k', T.clamp(G.gap / 150).toFixed(3));
		$('gapb').style.visibility = '';
		$('clock').classList.toggle('late', G.gap < 40);
	}
	const kph = Math.round(P.speed * 3.6);
	digits($('kph'), String(kph));
	$('spd').setAttribute('stroke-dasharray', arcOf(kph / 350));
	$('charge').setAttribute('stroke-dasharray', arcOf(P.charge));
	$('dial').classList.toggle('go2', P.boosting || G.kick > 0.3);
	$('pips').dataset.n = $('bPulse').dataset.n = pulse.n;
	$('bBoost').classList.toggle('dry', P.charge < 0.03 && !P.boosting);
	$('dial').classList.toggle('dry', !P.cell);
	{
		const s = G.score + Math.round(G.slT * G.mult);
		G.shown += (s - G.shown) * 0.3;
		if (s - G.shown < 2) G.shown = s;
		const t = Math.round(G.shown).toLocaleString('en-GB');
		if (t !== G.st) {
			G.st = t;
			digits($('pts'), t === '0' ? '' : t);
		}
		$('mult').textContent = G.mult > 1 ? '×' + G.mult : '';
		if (popT > 0 && (popT -= dt * 2) <= 0) $('pop').classList.remove('on');
	}
	{
		const h = !G.roam && pulse.n > 0 && agents.close(P, G.pu, KILL);
		$('pips').classList.toggle('hot', h);
		$('bPulse').classList.toggle('hot', h);
	}
	$('dmgn').textContent = Math.round(G.dmg) + '%';
	$('dmgb').style.transform = `scaleX(${G.dmg / 100})`;
	$('dmg').classList.toggle('bad', G.dmg >= 70);
	$('dmg').classList.toggle('none', G.dmg < 0.5);
	{
		let L = G.roam ? horde.L : 0,
			R = G.roam ? horde.R : 0;
		if (!G.roam)
			for (const a of agents.a)
				if (a.on && a.st !== 'fall' && a.st !== 'leave') {
					const dd = a.d - P.d,
						k = T.smooth(34, 5, Math.abs(dd)) * (dd > 9 ? 0 : 1);
					if (a.u < G.pu) L = Math.max(L, k);
					else R = Math.max(R, k);
				}
		$('thL').style.opacity = L;
		$('thR').style.opacity = R;
	}
	if (!(hf % 4)) G.roam ? radar() : chart();
}
// everything round you, with the way you are going at the top. Whatever is out of range waits on the rim
function radar() {
	const c = mx_,
		W = c.canvas.width,
		h = W / 2,
		v = W / 200,
		k = W / 400,
		s = Math.sin(cy),
		o = Math.cos(cy),
		at = (x, z) => {
			let X = x - P.x,
				Z = z - P.z,
				a = (X * o - Z * s) * k,
				b = (X * s + Z * o) * k;
			const L = Math.hypot(a, b),
				m = h - 9 * v;
			if (L > m) {
				a *= m / L;
				b *= m / L;
			}
			return [h + a, h + b, L > m];
		};
	c.clearRect(0, 0, W, W);
	c.save();
	c.beginPath();
	c.arc(h, h, h - 1, 0, 7);
	c.fillStyle = 'rgba(8,14,26,.62)';
	c.fill();
	c.clip();
	c.strokeStyle = 'rgba(244,247,250,.13)';
	c.lineWidth = 1.5 * v;
	for (const q of [0.33, 0.66]) {
		c.beginPath();
		c.arc(h, h, h * q, 0, 7);
		c.stroke();
	}
	for (const q of horde.cells)
		if (q.on) {
			const [x, y, f] = at(q.x, q.z);
			if (f) continue;
			c.fillStyle = '#ffb020';
			c.beginPath();
			c.moveTo(x, y - 6 * v);
			c.lineTo(x + 5 * v, y + 4 * v);
			c.lineTo(x - 5 * v, y + 4 * v);
			c.fill();
		}
	for (const q of horde.crates)
		if (q.on) {
			const [x, y, f] = at(q.x, q.z);
			if (f) continue;
			c.fillStyle = '#b0c4ff';
			c.fillRect(x - 4.5 * v, y - 4.5 * v, 9 * v, 9 * v);
		}
	for (const q of horde.holes)
		if (q.on) {
			const [x, y, f] = at(q.x, q.z);
			if (f) continue;
			c.lineWidth = 2.5 * v;
			c.strokeStyle = q.foe ? '#ff5fc4' : '#1653ff';
			c.beginPath();
			c.arc(x, y, 5 * v, 0, 7);
			c.stroke();
		}
	for (const a of horde.a)
		if (horde.here(a)) {
			const [x, y] = at(a.x, a.z);
			c.beginPath();
			c.arc(x, y, (a.giant ? 10 : 6.5) * v, 0, 7);
			c.fillStyle = ['#ff4a3d', '#ffb020', '#ff5fc4'][a.kind];
			c.fill();
			if (a.st !== 'hunt' && a.st !== 'by') {
				c.lineWidth = 3 * v;
				c.strokeStyle = '#fff';
				c.stroke();
			}
		}
	c.translate(h, h);
	c.rotate(-(P.yaw - cy));
	c.beginPath();
	c.moveTo(0, -12 * v);
	c.lineTo(8 * v, 8 * v);
	c.lineTo(0, 4 * v);
	c.lineTo(-8 * v, 8 * v);
	c.closePath();
	c.fillStyle = '#fff';
	c.fill();
	c.restore();
	c.beginPath();
	c.arc(h, h, h - 1.5 * v, 0, 7);
	c.lineWidth = 2 * v;
	c.strokeStyle = 'rgba(244,247,250,.5)';
	c.stroke();
}
// the road ahead, turned to face the way you are going. Blue behind you is already gone
function chart() {
	const c = mx_,
		W = c.canvas.width,
		h = W / 2,
		k = W / 300,
		s = Math.sin(cy),
		o = Math.cos(cy),
		at = (x, z) => {
			const X = x - P.x,
				Z = z - P.z;
			return [h + (X * o - Z * s) * k, h * 1.36 + (X * s + Z * o) * k];
		};
	c.clearRect(0, 0, W, W);
	c.save();
	c.beginPath();
	c.arc(h, h, h - 1, 0, 7);
	c.fillStyle = 'rgba(8,14,26,.62)';
	c.fill();
	c.clip();
	c.lineCap = 'butt';
	c.lineJoin = 'round';
	const line = (a, b, w, col, l = 0) => {
			if (b <= a) return;
			c.beginPath();
			for (let d = a; ; d = Math.min(b, d + 7)) {
				const q = at(T.roadX(d, l), -d);
				d === a ? c.moveTo(...q) : c.lineTo(...q);
				if (d >= b) break;
			}
			c.lineWidth = (w * W) / 200;
			c.strokeStyle = col;
			c.stroke();
		},
		a = P.d - 130,
		b = Math.min(T.END, P.d + 260),
		f = T.clamp(G.front, a, b);
	const E_ = U.eat.value;
	for (const k of T.FORKS)
		if (k.b > a && k.a < b) {
			const p = Math.max(a, k.a),
				q = Math.min(b, k.b);
			line(p, q, 9, 'rgba(255,176,32,.95)', 1);
			line(p, Math.min(q, f), 9, '#1b7dff', 1);
			if (E_.x === 1 && E_.z === k.a) line(p, T.clamp(E_.y, p, q), 9, '#1b7dff', 1);
			for (const g of T.CUTS) if (g.d > a && g.d < b) line(g.d, g.d + g.len, 10, 'rgba(8,14,26,.9)', 1);
		}
	line(a, b, 15, 'rgba(244,247,250,.92)');
	line(a, f, 15, '#1b7dff');
	if (E_.x === 0 && E_.w > a && E_.z < b)
		line(Math.max(a, E_.z + 60), T.clamp(E_.y, a, Math.min(b, E_.w - 60)), 15, '#1b7dff');
	for (const g of T.GAPS)
		if (!g.side && !g.last && g.d > a && g.d < b) line(g.d, g.d + g.len, 16, 'rgba(8,14,26,.9)');
	const dot = (x, z, r, col) => {
		const q = at(x, z);
		c.beginPath();
		c.arc(q[0], q[1], (r * W) / 200, 0, 7);
		c.fillStyle = col;
		c.fill();
	};
	for (const e of agents.a)
		if (e.on && e.st !== 'fall')
			dot(T.xOf(e.u, e.d, e.b), -e.d, 6, ['#ff4a3d', '#ffb020', '#ff5fc4'][e.kind] || '#ff4a3d');
	if (P.d > T.END - 260) dot(T.roadX(T.END), -T.END, 11, '#36dcff');
	const v = W / 200;
	c.translate(h, h * 1.36);
	c.rotate(-(P.yaw - cy));
	c.beginPath();
	c.moveTo(0, -13 * v);
	c.lineTo(9 * v, 9 * v);
	c.lineTo(0, 4 * v);
	c.lineTo(-9 * v, 9 * v);
	c.closePath();
	c.fillStyle = '#ff2f6d';
	c.fill();
	c.lineWidth = 2.5 * v;
	c.strokeStyle = '#fff';
	c.stroke();
	c.restore();
	c.beginPath();
	c.arc(h, h, h - 1.5 * v, 0, 7);
	c.lineWidth = 2 * v;
	c.strokeStyle = 'rgba(244,247,250,.5)';
	c.stroke();
}
let slips = 0;
function loop(now) {
	try {
		turn(now);
	} catch (e) {
		console.error(e);
		if (++slips > 30) {
			renderer.setAnimationLoop(null);
			throw e;
		}
	}
}
function turn(now) {
	if (Ld && G.raised && !Ld.up) {
		last = 0;
		return;
	} /* ready and waiting behind the 404: draw nothing until Play */
	const ms = now - (last || now - 16);
	last = now;
	const dt = Math.min(0.05, ms / 1000);
	if (touch) {
		if (ms < 4000) G.worst = Math.max(G.worst || 0, ms);
		if (G.state === 'run') G.avg = G.avg ? G.avg * 0.998 + ms * 0.002 : 16.7;
	}
	if (G.state === 'replay') {
		reel(dt);
		return;
	}
	if (G.state !== 'pause') {
		pace(dt);
		play(dt * G.slow);
		frame(dt * G.slow);
	}
	pipe.render();
	if (ms < 200) adapt(ms);
	if (fpsEl && !(hf % 20))
		fpsEl.textContent = `${(1000 / (G.ms || 16)).toFixed(0)} fps, quality ${level + 1} of ${LEVELS.length}, ${renderer.domElement.width}×${renderer.domElement.height}, chip ${G.gpu === undefined ? '-' : G.gpu.toFixed(1)} ms, first check ${(G.probe || 0).toFixed(1)} ms`;
}
let fpsEl = null;
function stats() {
	if (fpsEl) {
		fpsEl.remove();
		fpsEl = null;
	} else {
		fpsEl = document.createElement('div');
		fpsEl.id = 'fps';
		document.body.append(fpsEl);
	}
}

// ---------- the clip ----------
let keep = null;
function startReplay() {
	if (!rep.n) return;
	arlo.g.visible = false;
	keep = {
		P: { ...P, q: P.q.clone(), n: P.n.clone() },
		G: { ...G },
		C: Object.fromEntries(Object.entries(C).map(([k, u]) => [k, u.value?.clone?.() ?? u.value])),
		eat: U.eat.value.clone(),
		wake: 0,
	};
	snd.line && snd.shut();
	$('end').classList.add('off');
	$('reel').classList.remove('off', 'done');
	G.hit = 0;
	CM.glitch.value = CM.white.value = 0;
	$('fade').style.opacity = 0;
	front.children[0].visible = front.children[1].visible = true;
	if (!rep.begin()) {
		endReplay();
		return;
	}
	G.state = 'replay';
	film.size(innerWidth < innerHeight);
	snd.start();
	if (snd.song) snd.song.currentTime = Math.min(48, (snd.song.duration || 60) * 0.3);
	snd.mood(0.5, 19000, 1, 0.05);
	film.open(snd);
	$('reelp').style.transform = 'scaleX(0)';
}
function reel(dt) {
	rep.fresh = false;
	const more = rep.step(dt);
	if (rep.c) {
		if (rep.fresh) G.cut = true;
		frame(rep.dtr || dt);
		G.cut = false;
		pipe.render();
		film.draw(renderer.domElement, { score: Math.round(G.shown || 0), label: rep.label(), card: null });
		snd.update({
			vf: P.speed,
			gas: 1,
			boost: P.boosting,
			air: false,
			slip: 0,
			off: 0,
			danger: 0.15,
			run: true,
			calm: false,
			dark: false,
			quiet: true,
			foe: 0,
			gate: 0,
			rain: U.rain.value,
		});
	} else
		film.draw(renderer.domElement, {
			card: rep.card,
			final: keep.G.score,
			sub: keep.G.won
				? `Out in ${clockOf(keep.G.run)}`
				: `Deleted ${(tail(keep.P.d) / 1000).toFixed(1)} km from the exit`,
		});
	$('reelp').style.transform = `scaleX(${Math.min(1, rep.run / rep.total)})`;
	if (!more) wrapReel();
}
function back() {
	if (!keep) return;
	const k = keep;
	keep = null;
	PU.pull.value = 0;
	Object.assign(P, k.P);
	P.q = k.P.q;
	P.n = k.P.n;
	const w = k.G.world;
	boss.reset(k.G.level);
	her.reset();
	wx.reset(k.G.level);
	U.eat.value.copy(k.eat);
	fx.clear();
	world(w);
	Object.assign(G, k.G, { state: 'end', cut: true });
	for (const n in k.C) C[n].value = k.C[n];
	agents.rec.fill(0);
	agents.put(agents.rec, 0);
	pulse.t = 9;
	snd.mood(0.42, 19000, 1, 0.6);
	P.boosting = false;
	G.rush = 0;
}
async function wrapReel() {
	back();
	const b = await film.close();
	$('reel').classList.add('done');
	$('save').hidden = !b;
	$('reelm').textContent = b ? '' : 'This browser cannot record a clip, but you can watch it again.';
	(b && !$('save').hidden ? $('save') : $('rewatch')).focus({ preventScroll: true });
}
function endReplay() {
	if (G.state === 'replay') {
		film.close();
		back();
	}
	$('reel').classList.add('off');
	$('end').classList.remove('off');
	last = 0;
}
$('watch').onclick = $('rewatch').onclick = startReplay;
$('shut').onclick = $('skipr').onclick = endReplay;
$('save').onclick = () => {
	if (!film.blob) return;
	const a = document.createElement('a');
	a.href = URL.createObjectURL(film.blob);
	a.download = `fetch-${G.score}.${film.type === 'video/mp4' ? 'mp4' : 'webm'}`;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
	$('reelm').textContent = 'Saved.';
};
if (__HOOKS__) import('./lips.js').then(m => (window.__lips = m.lips));
if (__HOOKS__)
	Object.assign(window, {
		web_: () => web,
		tiny_: () => tiny,
		hold,
		fx_: () => fx,
		horde_: () => horde,
		hurt,
		use,
		rider,
		CM,
		snd,
		G,
		P,
		T,
		U,
		C,
		W,
		THREE,
		cam,
		scene,
		renderer,
		car: () => car,
		inp,
		pipeR: () => pipe.render(),
		pace,
		play,
		sim: (s, dt = 1 / 60) => {
			for (let t = 0; t < s; t += dt) {
				pace(dt);
				play(dt * G.slow);
				frame(dt * G.slow);
			}
		},
		draw: async () => {
			frame(0);
			await window.__grab(() => pipe.render());
		},
		start: () => go_(),
		begin: start,
		travel,
		dayRoad,
		home,
		frameX: frame,
		keys_: (k, v) => {
			keys[k] = !!v;
		},
		ROAM: () => Roam,
		qte,
		zap,
		stunts,
		boss: () => boss,
		wx: () => wx,
		rep: () => rep,
		film: () => film,
		startReplay,
		reel,
		endReplay,
		setLevel,
		adapt,
		quality: () => [level, TOPL].join('/'),
		finish,
		her: () => her,
		arlo_: () => arlo,
		runner_: () => runner,
		stageOpen_: stageOpen,
		felt_: () => felt,
		balls,
		howl_: () => howl,
		haunt_: () => haunt,
		flock_: () => flock,
		pulse: () => pulse,
		agents: () => agents,
		sunL: () => sun,
		objs: () => ({
			car: car.root,
			places,
			wreck,
			fx,
			trees,
			grass,
			rocks,
			extras,
			terrain,
			water,
			gate,
			front,
			dark,
			sun,
			sky,
			agents: agents.grp,
		}),
		DK,
		world,
		hurt,
		trap,
		goTo: (d, v = 60, gap = 90) => {
			P.reset(d);
			P.launch(v);
			P.y = T.groundAt(P.x, d, st());
			P.gy = P.y;
			G.seen = d;
			G.front = d - gap;
			G.pu = 0;
			G.cut = true;
			if (d > 3860) world('dusk');
			G.note = T.NOTES.findIndex(n => n.d > d - 20);
		},
	});
boot().catch(e => {
	console.error(e);
	const net = /load|fetch|network/i.test(e?.message || e?.type || '');
	goText('Could not start');
	Ld?.fail(
		net
			? 'Part of the game did not load. Check your connection and try again.'
			: 'This needs a browser with WebGPU or WebGL 2. Try the latest Safari, Chrome or Edge. (' +
					(e.message || e) +
					')'
	);
});
