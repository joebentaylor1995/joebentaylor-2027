// What she keeps. Everything that goes missing online washes up beside this road: dead pages, things people lost, loaders that never finished. And what looks after it:
// crawlers that walk the horizon, pop-ups that spring up in the way, and the pointer she deletes things with
import * as THREE from 'three/webgpu';
import {
	uniform,
	texture,
	attribute,
	varying,
	float,
	vec2,
	vec3,
	mix,
	sin,
	pow,
	abs,
	max,
	min,
	dot,
	normalize,
	normalWorld,
	cameraPosition,
	positionWorld,
	positionLocal,
	positionGeometry,
	normalGeometry,
	length,
	fract,
	floor,
	step,
	select,
	uv,
	atan,
	mod,
	instanceIndex,
} from 'three/tsl';
import * as T from './track.js';
import * as W from './world.js';
import { U, smoothstep, simulate, shaken, fall, h3, Lod } from './world.js';
import { kit } from './files.js';
import { mould } from './horde.js';
import { layTiny } from './tiny.js';
let lost = null;
export const loadLost = async () => (lost ??= await kit('lost'));
const TOYS = ['bear', 'crt', 'tape', 'tin', 'kite', 'keys'],
	TALL = [10, 8.6, 9.5, 12, 9.5, 10],
	Z = new THREE.Matrix4().makeScale(0, 0, 0),
	M = new THREE.Matrix4(),
	Q = new THREE.Quaternion(),
	Q2 = new THREE.Quaternion(),
	E = new THREE.Euler(),
	V = new THREE.Vector3(),
	V2 = new THREE.Vector3(),
	S = new THREE.Vector3(),
	N = new THREE.Vector3(),
	DOWN = new THREE.Vector3(0, -1, 0),
	X = new THREE.Vector3(),
	K = new THREE.Vector3();
const LEGS = 8,
	POPS = 12,
	TAU = Math.PI * 2;

// ---------- the pages: eight windows on one sheet. Shapes, never words ----------
function sheet() {
	const c = document.createElement('canvas'),
		w = 512,
		h = 360;
	c.width = w * 4;
	c.height = h * 2;
	const g = c.getContext('2d'),
		P = Math.PI;
	const rr = (x, y, a, b, r, f) => {
			g.beginPath();
			g.roundRect(x, y, a, b, r);
			if (f) {
				g.fillStyle = f;
				g.fill();
			}
		},
		bars = (x, y, list, col, t = 14, gap = 28) => list.forEach((l, i) => rr(x, y + i * gap, l, t, t / 2, col)),
		pen = (col, t) => {
			g.strokeStyle = col;
			g.lineWidth = t;
			g.lineCap = g.lineJoin = 'round';
		};
	const shell = (bar, body) => {
		g.fillStyle = body;
		g.fillRect(0, 0, w, h);
		g.fillStyle = bar;
		g.fillRect(0, 0, w, 50);
		for (const [i, f] of ['#ff6257', '#ffbd2e', '#29c940'].entries()) {
			g.fillStyle = f;
			g.beginPath();
			g.arc(30 + i * 28, 25, 8.5, 0, P * 2);
			g.fill();
		}
		rr(128, 11, 340, 28, 14, 'rgba(255,255,255,.55)');
		pen('rgba(18,30,60,.5)', 4);
		g.beginPath();
		g.arc(146, 24, 6, 0, P * 2);
		g.moveTo(151, 29);
		g.lineTo(156, 34);
		g.stroke();
	};
	const art = [
		() => {
			shell('#cfd6e4', '#f4f6fb');
			rr(66, 92, 380, 224, 10, '#e2e7f1');
			pen('#9aa7c0', 9);
			g.setLineDash([22, 18]);
			g.strokeRect(78, 104, 356, 200);
			g.setLineDash([]);
			pen('#7d8cab', 12);
			g.beginPath();
			g.moveTo(130, 270);
			g.lineTo(206, 178);
			g.lineTo(246, 226);
			g.lineTo(284, 190);
			g.lineTo(380, 270);
			g.closePath();
			g.stroke();
			g.beginPath();
			g.arc(330, 152, 20, 0, P * 2);
			g.stroke();
			pen('#f4f6fb', 20);
			g.beginPath();
			g.moveTo(288, 92);
			g.lineTo(244, 168);
			g.lineTo(286, 220);
			g.lineTo(236, 316);
			g.stroke();
		}, // a picture that never came
		() => {
			shell('#1b2a52', '#1653ff');
			pen('#fff', 26);
			for (const s of [-1, 1]) {
				g.save();
				g.translate(256 + s * 74, 205 + s * 12);
				g.rotate(-0.55);
				g.beginPath();
				g.roundRect(-58, -30, 116, 60, 30);
				g.stroke();
				g.restore();
			}
			g.fillStyle = '#1653ff';
			g.save();
			g.translate(256, 205);
			g.rotate(-0.25);
			g.fillRect(-20, -90, 40, 180);
			g.restore();
			pen('#fff', 11);
			for (const a of [-1, -0.55, 0.55, 1]) {
				const s = Math.sign(a),
					t = Math.abs(a);
				g.beginPath();
				g.moveTo(256 + s * 8 * t, 205 - s * 48);
				g.lineTo(256 + s * (t > 0.8 ? 34 : -4), 205 - s * 84);
				g.stroke();
			}
		}, // a dead link
		() => {
			shell('#d9d9de', '#ffffff');
			g.fillStyle = '#121212';
			g.font = '700 190px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
			g.textAlign = 'center';
			g.textBaseline = 'middle';
			g.fillText('404', 256, 200);
			bars(166, 296, [180], '#b9bdc9');
		}, // his own page
		() => {
			shell('#26304a', '#0c1222');
			rr(96, 184, 320, 40, 20, '#22304f');
			rr(102, 190, 214, 28, 14, '#4d8dff');
			bars(176, 250, [160], '#3b4a70');
			pen('#4d8dff', 10);
			g.globalAlpha = 0.9;
			for (let i = 0; i < 8; i++) {
				g.globalAlpha = 0.15 + i * 0.1;
				const a = (i / 8) * P * 2;
				g.beginPath();
				g.moveTo(256 + Math.cos(a) * 16, 128 + Math.sin(a) * 16);
				g.lineTo(256 + Math.cos(a) * 32, 128 + Math.sin(a) * 32);
				g.stroke();
			}
			g.globalAlpha = 1;
		}, // stuck at two thirds
		() => {
			shell('#e3d9c4', '#fffaf0');
			rr(36, 78, 440, 86, 8, '#f0b84a');
			g.fillStyle = '#d9743a';
			g.beginPath();
			g.arc(410, 122, 28, 0, P * 2);
			g.fill();
			bars(36, 190, [280, 300, 250, 292, 130], '#bfb49c', 12, 26);
			rr(356, 190, 120, 116, 8, '#d8ccb2');
		}, // somebody's old home page
		() => {
			shell('#c8cfdd', '#ffffff');
			for (let y = 0; y < 8; y++)
				for (let x = 0; x < 13; x++)
					if ((x + y) % 2) {
						g.fillStyle = '#d5dbe8';
						g.fillRect(x * 40, 50 + y * 40, 40, 40);
					}
			pen('#ff4a3d', 26);
			g.beginPath();
			g.moveTo(196, 145);
			g.lineTo(316, 265);
			g.moveTo(316, 145);
			g.lineTo(196, 265);
			g.stroke();
		}, // deleted
		() => {
			shell('#ffb020', '#fff6dd');
			g.fillStyle = '#ffb020';
			g.beginPath();
			g.moveTo(256, 88);
			g.lineTo(366, 278);
			g.lineTo(146, 278);
			g.closePath();
			g.lineJoin = 'round';
			g.lineWidth = 22;
			g.strokeStyle = '#ffb020';
			g.stroke();
			g.fill();
			rr(244, 146, 24, 74, 12, '#121212');
			g.beginPath();
			g.arc(256, 250, 14, 0, P * 2);
			g.fill();
			rr(130, 304, 118, 32, 16, '#121212');
			rr(266, 304, 118, 32, 16, '#d9c68e');
		}, // pop-ups
		() => {
			shell('#ff5fc4', '#fff0fa');
			rr(176, 158, 160, 116, 10, '#ff5fc4');
			rr(162, 132, 188, 40, 8, '#e0379f');
			rr(244, 132, 24, 142, 2, '#fff0fa');
			pen('#e0379f', 14);
			g.beginPath();
			g.ellipse(224, 108, 32, 18, 0.5, 0, P * 2);
			g.ellipse(288, 108, 32, 18, -0.5, 0, P * 2);
			g.stroke();
			rr(176, 298, 160, 34, 17, '#e0379f');
		},
	];
	art.forEach((f, i) => {
		g.save();
		g.translate((i % 4) * w, (i >> 2) * h);
		g.beginPath();
		g.rect(0, 0, w, h);
		g.clip();
		f();
		g.restore();
	});
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	t.anisotropy = 8;
	t.generateMipmaps = true;
	t.minFilter = THREE.LinearMipmapLinearFilter;
	return t;
}
const slab = () => {
	const g = new THREE.BoxGeometry(1.42, 1, 0.028);
	return g;
};
// tile and how much of it has been eaten away both come from the seed
function paper(map, pop) {
	const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.42, metalness: 0, side: THREE.FrontSide }),
		sd = varying(attribute('seed', 'float')),
		tile = floor(sd.mul(pop ? 2 : 6))
			.add(pop ? 6 : 0)
			.toVar(),
		q = uv(),
		face = step(0.5, abs(varying(normalGeometry.z))),
		px = vec2(26, 18);
	const at = vec2(
			q.x.mul(0.992).add(0.004).add(mod(tile, 4)).div(4),
			q.y
				.mul(0.988)
				.add(0.006)
				.add(float(1).sub(floor(tile.div(4))))
				.div(2)
		),
		id = floor(q.mul(px)),
		e = fract(sd.mul(37.7))
			.mul(0.34)
			.add(pop ? 0 : 0.06),
		n = h3(vec3(id, floor(sd.mul(97))));
	// blocks go from one corner inwards. Those about to go have turned to code
	const cor = select(fract(sd.mul(11.3)).greaterThan(0.5), q.x, q.x.oneMinus()),
		k = cor.mul(0.62).add(q.y.mul(0.5)).add(n.mul(0.34)),
		gone = pop ? float(0) : step(float(1.38).sub(e), k),
		hot = pop ? float(0) : step(float(1.38).sub(e).sub(0.07), k).mul(gone.oneMinus());
	const c = mix(vec3(0.03, 0.035, 0.05), texture(map, at).rgb, face),
		tear = pop
			? float(1)
			: step(0.985, h3(vec3(floor(q.y.mul(40)), floor(U.time.mul(5)), floor(sd.mul(50)))))
					.mul(0.5)
					.oneMinus();
	simulate(m, {
		color: c.mul(hot.oneMinus()).mul(pop ? 0.8 : 0.56),
		emissive: c
			.mul(face)
			.mul(pop ? 0.62 : 0.26)
			.mul(tear)
			.add(vec3(0.1, 0.62, 2.6).mul(hot).mul(1.2)),
	});
	if (!pop) {
		const was = m.maskNode;
		m.maskNode = was.and(gone.lessThan(0.5));
	}
	return m;
}
// one skin for everything that came out of Blender: colour, shade, roughness, metal and glow ride on every point
function skin(sim, lit = 0, rim = 0) {
	const m = new THREE.MeshStandardNodeMaterial(),
		t = varying(attribute('tint', 'vec4')),
		k = varying(attribute('kind', 'vec4')),
		c = t.xyz.mul(t.xyz),
		glow = c
			.mul(
				k.z
					.mul(3.2)
					.add(
						lit ? pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))), 1.2).mul(lit) : 0
					)
			)
			.add(
				rim
					? vec3(0.1, 0.42, 1.5)
							.mul(
								pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))).oneMinus(), 2.2)
							)
							.mul(rim)
					: 0
			);
	m.side = THREE.DoubleSide;
	m.roughnessNode = k.x;
	m.metalnessNode = k.y;
	m.aoNode = t.w;
	if (sim) {
		simulate(m, { color: c, emissive: glow });
		m.positionNode = shaken;
	} else {
		m.colorNode = c;
		m.emissiveNode = glow;
	}
	return m;
}

export class Web {
	constructor(scene, phone) {
		this.phone = phone;
		const far = { x: 0, y: -999, z: 9999, s: 1 };
		this.g = new THREE.Group();
		this.g.name = 'web';
		scene.add(this.g);
		this.map = sheet();
		this.k = 0;
		this.nC = phone ? 2 : 4;
		const inst = (g, m, n, { cast = false, order = 0 } = {}) => {
			const i = new THREE.InstancedMesh(g, m, n);
			i.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
			i.frustumCulled = false;
			i.castShadow = cast;
			i.renderOrder = order;
			for (let k = 0; k < n; k++) i.setMatrixAt(k, Z);
			this.g.add(i);
			return i;
		};
		const seeds = (g, f, n) => {
			const a = new THREE.InstancedBufferAttribute(
				Float32Array.from({ length: n }, (_, i) => f(i)),
				1
			);
			g.setAttribute('seed', a);
			return g;
		};
		// standing in the verges, and hanging in the air
		const pm = paper(this.map);
		{
			const p = positionLocal,
				sd = attribute('seed', 'float'),
				t = U.time,
				fly = step(36, p.y);
			pm.positionNode = p.add(fall(p)).add(
				vec3(
					0,
					sin(t.mul(0.35).add(sd.mul(40)))
						.mul(1.6)
						.mul(fly),
					0
				)
			);
		}
		this.pages = new Lod(this.g, Array(110).fill(far), [
			{ to: phone ? 460 : 720, max: 160, parts: [{ g: slab(), mat: pm, cast: true }] },
		]);
		const hull = skin(true, 0.1);
		this.geo = Object.fromEntries(Object.keys(lost).map(k => [k, mould(lost[k])]));
		this.toys = TOYS.map(
			k =>
				new Lod(this.g, Array(16).fill(far), [
					{ to: phone ? 300 : 460, max: 30, parts: [{ g: this.geo[k].clone(), mat: hull, cast: true }] },
				])
		);
		// the ones that drift past in the opening
		const loose = skin(false, 0.55);
		this.drift = [
			...TOYS.map((k, i) => ({
				me: inst(this.geo[k].clone(), loose, 2, { cast: true }),
				n: 2,
				s: [1.9, 1.8, 1.7, 2.1, 1.7, 1.9][i],
			})),
			{
				me: inst(
					seeds(slab(), i => (((i * 5) % 6) + 0.02 + ((i * 0.37) % 1) * 0.9) / 6, 8),
					paper(this.map),
					8,
					{ cast: true }
				),
				n: 8,
				s: 1.35,
				page: true,
			},
		];
		this.flock = [];
		{
			const r = T.rand(29);
			let j = 0;
			for (let i = 0; i < 20; i++) {
				const o = this.drift[i < 12 ? i % 6 : 6],
					k = i < 12 ? (i / 6) | 0 : i - 12;
				this.flock.push({
					o,
					k,
					t0: ((j++ * 0.618) % 1) * 3.3 - 0.7,
					x: r() * 2 - 1,
					y: r(),
					v: 0.8 + r() * 0.5,
					r: [r() * 6, r() * 6, r() * 6],
					w: [r() - 0.5, r() - 0.5, r() - 0.5],
					s: o.s * (o.page ? 0.7 + r() * 0.7 : 0.85 + r() * 0.4),
				});
			}
		}
		// pop-ups
		this.pops = Array.from({ length: POPS }, () => ({ d: -1e4, k: 0, v: 0, dead: true }));
		this.mP = inst(
			seeds(slab(), i => (i % 2) * 0.5 + 0.25, POPS),
			paper(this.map, true),
			POPS,
			{ cast: true }
		);
		// crawlers
		const cr = skin(false, 0.5, 0.9);
		this.mB = inst(this.geo.body, cr, this.nC + 1, { cast: true });
		this.mF = inst(this.geo.femur, cr, (this.nC + 1) * LEGS, { cast: true });
		this.mT = inst(this.geo.tibia, cr, (this.nC + 1) * LEGS, {
			cast: true,
		}); /* one spare, for the one that waits for you when you are small */
		{
			const g = new THREE.CylinderGeometry(0.05, 1, 1, 24, 1, true);
			g.translate(0, -0.5, 0);
			const m = new THREE.MeshBasicNodeMaterial({
					transparent: true,
					depthWrite: false,
					blending: THREE.AdditiveBlending,
					side: THREE.DoubleSide,
					fog: false,
				}),
				y = positionGeometry.y.negate(),
				rim = pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))), 1.6);
			m.colorNode = vec3(0.1, 0.42, 1.5)
				.mul(rim)
				.mul(y.oneMinus().mul(0.55).add(0.1))
				.mul(
					step(0.35, fract(y.mul(26).sub(U.time.mul(2.4))))
						.mul(0.35)
						.add(0.65)
				)
				.mul(0.5);
			this.mS = inst(g, m, this.nC, { order: 6 });
		}
		this.c = Array.from({ length: this.nC }, (_, i) => ({
			i,
			on: false,
			feet: Array.from({ length: LEGS }, () => ({
				p: new THREE.Vector3(),
				a: new THREE.Vector3(),
				b: new THREE.Vector3(),
				t: 1,
			})),
		}));
		// her pointer, and the box it draws round what it is about to delete
		const cm = skin(false);
		this.mC = inst(this.geo.cursor, cm, 3);
		this.ptr = [{}, {}];
		{
			const g = new THREE.PlaneGeometry(1, 1),
				m = new THREE.MeshBasicNodeMaterial({
					transparent: true,
					depthWrite: false,
					side: THREE.DoubleSide,
					fog: false,
				}),
				s = uniform(new THREE.Vector2(1, 1)),
				q = uv().mul(s),
				e = min(min(q.x, s.x.sub(q.x)), min(q.y, s.y.sub(q.y))),
				run = select(min(q.x, s.x.sub(q.x)).lessThan(min(q.y, s.y.sub(q.y))), q.y, q.x),
				dash = step(0.5, fract(run.mul(9).add(U.time.mul(2.2)))),
				line = step(e, 0.014),
				near = (a, b) => max(abs(q.x.sub(a)), abs(q.y.sub(b))),
				hd = step(
					min(
						min(
							min(near(0.022, 0.022), near(s.x.sub(0.022), 0.022)),
							min(near(0.022, s.y.sub(0.022)), near(s.x.sub(0.022), s.y.sub(0.022)))
						),
						min(
							min(near(s.x.div(2), 0.022), near(s.x.div(2), s.y.sub(0.022))),
							min(near(0.022, s.y.div(2)), near(s.x.sub(0.022), s.y.div(2)))
						)
					),
					0.024
				);
			this.bk = uniform(0);
			this.bs = s;
			m.colorNode = mix(mix(vec3(0.05, 0.28, 1.2), vec3(1.6, 2.0, 2.8), line.mul(dash)), vec3(2.6), hd);
			m.opacityNode = max(max(line.mul(dash), hd), 0.2).mul(this.bk);
			this.box = new THREE.Mesh(g, m);
			this.box.frustumCulled = false;
			this.box.renderOrder = 9;
			this.g.add(this.box);
		}
		// loaders that never finished, turning over the hills
		{
			const g = new THREE.PlaneGeometry(2, 2),
				m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
				p = uv().sub(0.5).mul(2),
				r = length(p),
				a = atan(p.x, p.y).div(TAU).add(0.5),
				n = 12,
				seg = floor(a.mul(n)),
				f = fract(a.mul(n)).sub(0.5),
				t = floor(U.time.mul(9).add(mod(float(instanceIndex), 5).mul(3))),
				stuck = step(0.55, fract(U.time.mul(0.11).add(float(instanceIndex).mul(0.37)))),
				head = mod(select(stuck.greaterThan(0.5), float(7), t), n),
				age = mod(head.sub(seg).add(n), n).div(n),
				wide = abs(f)
					.mul(r)
					.mul(TAU / 12),
				bar = smoothstep(0.075, 0.06, wide)
					.mul(smoothstep(0.52, 0.54, r))
					.mul(smoothstep(0.95, 0.93, r));
			m.colorNode = mix(vec3(1.5, 1.7, 2.0), vec3(0.35, 0.75, 2.2), age);
			m.opacityNode = bar.mul(age.oneMinus().pow(1.4).mul(0.85).add(0.1));
			this.mL = inst(g, m, 9, { order: 1 });
		}
		this.place();
		this.reset();
	}
	// where it all lies. Runs again whenever the road changes
	place() {
		const r = T.rand(311 + T.NOW.seed),
			pg = [],
			ty = TOYS.map(() => []),
			R = (a, b) => a + r() * (b - a),
			dam = d => d > T.DAM[0] - 50 && d < T.DAM[1] + 50,
			free = (d, u, w) => {
				const x = T.xOf(u, d);
				return !(T.forkAt(d) || T.forkAt(d - 30) || T.forkAt(d + 30)) || Math.abs(T.uOf(x, d, 1)) > w + 7;
			},
			ground = (d, u) => Math.max(-5.2, T.terrain(d, u, T.xOf(u, d)));
		let side = 1,
			k = 0;
		for (let d = 90; d < 4460; d += R(24, 54) * (this.phone ? 1.4 : 1)) {
			side = r() < 0.7 ? -side : side;
			const s = R(5, 9.5) * (r() < 0.16 ? 1.7 : 1),
				u = side * R(12.5 + s * 0.5, 25 + s);
			if (dam(d) || T.tinyAt(d, -20) || d < 118 || !free(d, u, s))
				continue; /* the opening is set here, and he needs a clear road */
			const face = Math.atan(-T.roadSlope(d)),
				x = T.xOf(u, d),
				y = ground(d, u);
			if (k++ % 3 === 1) {
				const j = ((k / 3) | 0) % 6,
					h = TALL[j] * R(0.85, 1.25);
				ty[j].push({
					x,
					y: y + h * [0.33, 0.3, 0.16, 0.06, 0.3, 0.22][j],
					z: -d,
					s: h,
					ry: face + side * -R(0.1, 0.7),
					rx: [R(-0.25, 0.05), R(-0.15, 0.3), R(-0.5, 0.3), R(-0.3, 0.2), R(-0.5, 0.1), R(-0.4, 0.4)][j],
					rz: [R(-0.25, 0.25), R(-0.45, 0.45), R(-0.9, 0.9), R(-0.5, 0.5), R(-0.7, 0.7), R(-0.6, 0.6)][j],
				});
				continue;
			}
			pg.push({
				x,
				y: y + s * R(0.18, 0.4),
				z: -d,
				s,
				ry: face - side * R(0.1, 0.75),
				rx: R(-0.35, 0.22),
				rz: R(-0.42, 0.42),
				seed: r() * 0.999,
			});
		}
		for (let d = 260; d < 4500; d += R(70, 150)) {
			side = -side;
			const s = R(14, 34),
				u = side * R(46, 170);
			pg.push({
				x: T.xOf(u, d),
				y: T.baseH(d) + R(36, 104),
				z: -d,
				s,
				ry: Math.atan(-T.roadSlope(d)) - side * R(0.1, 0.8),
				rx: R(-0.2, 0.35),
				rz: R(-0.3, 0.3),
				seed: r() * 0.999,
			});
		}
		{
			const q = layTiny();
			pg.push(...q.pages);
			for (const o of q.toys) ty[o.j].push(o);
		}
		this.pages.fill(pg);
		this.toys.forEach((l, i) => l.fill(ty[i]));
		this.n = [pg.length, ty.map(q => q.length)];
		for (let i = 0; i < 9; i++) {
			const d = 520 + i * 470 + R(-60, 60),
				s = R(16, 30),
				u = (i % 2 ? -1 : 1) * R(70, 190);
			this.mL.setMatrixAt(
				i,
				M.compose(
					V.set(T.xOf(u, d), T.baseH(d) + R(70, 130), -d),
					Q.setFromEuler(E.set(0.12, Math.atan(-T.roadSlope(d)) - Math.sign(u) * 0.35, 0, 'YXZ')),
					S.setScalar(s)
				)
			);
		}
		this.mL.instanceMatrix.needsUpdate = true;
		// pop-ups go where the road is plain, off the line you would take
		const busy = d =>
			T.GAPS.some(g => d > g.d - 75 && d < g.d + g.len + 60) ||
			T.FORKS.some(f => d > f.a - 40 && d < f.b + 40) ||
			W.ARCHES.some(a => Math.abs(a - d) < 30) ||
			W.obstacles.some(o => Math.abs(o.d - d) < 9) ||
			(d > T.DAM[0] - 20 && d < T.DAM[1] + 20) ||
			T.tinyAt(d);
		let n = 0;
		for (const q of this.pops) {
			q.d = -1e4;
			q.dead = true;
		}
		for (let d = 330; d < 4380 && n < POPS; ) {
			if (busy(d)) {
				d += 5;
				continue;
			}
			const u = (r() < 0.5 ? -1 : 1) * R(0.6, 3.6);
			Object.assign(this.pops[n++], { d, u, x: T.xOf(u, d), y: T.roadH(d), ry: Math.atan(-T.roadSlope(d)) });
			d += R(120, 250);
		}
	}
	reset() {
		for (const q of this.pops) Object.assign(q, { k: 0, v: 0, dead: q.d < 0 });
		for (const c of this.c) c.on = false;
		for (const p of this.ptr) p.h = null;
		this.bk.value = 0;
		this.cur = null;
		for (const m of [this.mB, this.mF, this.mT, this.mS, this.mC, this.mP, ...this.drift.map(o => o.me)]) {
			for (let i = 0; i < m.count; i++) m.setMatrixAt(i, Z);
			m.instanceMatrix.needsUpdate = true;
		}
	}
	// the pointer in one of its three places. tip: what it is touching, s: how tall, face: which way it looks, down: 1 when it stabs at the ground
	point(i, x, y, z, s, face, roll = 0, tilt = 0) {
		this.mC.setMatrixAt(
			i,
			M.compose(V.set(x, y, z), Q.setFromEuler(E.set(tilt, face, roll, 'YXZ')), S.setScalar(s))
		);
		this.mC.instanceMatrix.needsUpdate = true;
	}
	aim(i, x, y, z, s, q) {
		this.mC.setMatrixAt(i, M.compose(V.set(x, y, z), q, S.setScalar(s)));
		this.mC.instanceMatrix.needsUpdate = true;
	}
	lift(i) {
		this.mC.setMatrixAt(i, Z);
		this.mC.instanceMatrix.needsUpdate = true;
	}

	// things people lost, going by. x, y, z: where Arlo was, f: which way the road runs. pull: 0 they drift, 1 they go into the portal with him
	parade(t, dt, { x, y, z, chi, tall, pull = 0, to }) {
		const s = Math.sin(chi),
			c = Math.cos(chi);
		for (const q of this.flock) {
			const a = t - q.t0,
				me = q.o.me;
			if (a < 0 || pull >= 1) {
				me.setMatrixAt(q.k, Z);
				me.instanceMatrix.needsUpdate = true;
				continue;
			}
			// up out of the road, then away along it
			const rise = T.smooth(0, 2.6, a),
				far = 1.5 + a * a * 0.5 * q.v + a * 1.5 * q.v,
				w = (tall ? 1.1 : 2.3) + far * (tall ? 0.16 : 0.3),
				px = q.x * w,
				up = -0.9 + rise * (1.1 + q.y * (tall ? 2.6 : 1.7) + far * 0.1) + Math.sin(a * 1.1 + q.x * 9) * 0.06;
			V.set(x + c * px - s * far, y + up, z - s * px - c * far);
			if (pull > 0) V.lerp(to, pull ** 1.6);
			const sp = 1 + pull * 5;
			Q.setFromEuler(
				E.set(
					q.r[0] * 0.25 + a * q.w[0] * 0.9 * sp,
					chi + (q.o.page ? 0 : 0) + (q.r[1] - 3) * 0.35 + a * q.w[1] * 1.1 * sp,
					(q.r[2] - 3) * 0.2 + a * q.w[2] * 0.8 * sp,
					'YXZ'
				)
			);
			const g = q.s * T.smooth(0, 0.5, a) * (1 - 0.8 * pull);
			me.setMatrixAt(q.k, M.compose(V, Q, S.set(g, g, g * (1 + pull * 4))));
			me.instanceMatrix.needsUpdate = true;
		}
	}
	still() {
		for (const o of this.drift) {
			for (let i = 0; i < o.n; i++) o.me.setMatrixAt(i, Z);
			o.me.instanceMatrix.needsUpdate = true;
		}
		this.bk.value = 0;
		this.lift(2);
	}

	// returns the pop-up on the frame you go through it
	update(dt, P, live, time, face) {
		let got = null;
		const pr = T.clamp(P.d / T.END);
		for (let i = 0; i < POPS; i++) {
			const q = this.pops[i],
				ah = q.d - P.d;
			if (q.dead || ah > 135 || ah < -30 || q.d < U.front.value + 3) {
				this.mP.setMatrixAt(i, Z);
				if (ah > 135) q.k = q.v = 0;
				continue;
			}
			const want = ah < 118 ? 1 : 0;
			q.v += ((want - q.k) * 210 - q.v * 15) * dt;
			q.k += q.v * dt;
			if (want && !q.said) {
				q.said = 1;
				this.pop = Math.max(0, 1 - ah / 170);
			}
			if (!want) q.said = 0;
			const y = q.y + T.jelly(q.x, q.d);
			if (live && P.b === 0 && Math.abs(ah) < 2.6 && Math.abs(q.x - P.x) < 2.9 * T.widen(q.d) && P.y - y < 2.6) {
				q.dead = true;
				got = { x: q.x, y, z: -q.d };
				this.mP.setMatrixAt(i, Z);
				continue;
			}
			this.mP.setMatrixAt(
				i,
				M.compose(
					V.set(q.x, y + 0.25 + 1.55 * Math.max(0.02, q.k), -q.d),
					Q.setFromEuler(
						E.set(
							-0.06,
							q.ry + Math.sin(time * 1.7 + i) * 0.07,
							Math.sin(time * 2.3 + i * 2) * 0.035,
							'YXZ'
						)
					),
					S.set(3.2 * (0.4 + 0.6 * q.k), 3.2 * Math.max(0.02, q.k), 3.2)
				)
			);
		}
		this.mP.instanceMatrix.needsUpdate = true;
		// where a hole is about to open, she is pointing at it
		for (let i = 0; i < 2; i++) {
			const p = this.ptr[i];
			if (p.h && (!p.h.live || p.d !== p.h.d)) p.h = null;
			if (!p.h) {
				const h = T.HOLES.find(
					h => h.live && h.wait > 0.05 && h.wait < 90 && h.kind === 0 && !this.ptr.some(o => o.h === h)
				);
				if (h) {
					p.h = h;
					p.d = h.d;
					p.t = 0;
					p.o = 0;
				} else {
					this.lift(i);
					continue;
				}
			}
			const h = p.h;
			p.t += dt;
			if (h.wait <= 0) p.o += dt;
			if (p.o > 0.7) {
				this.lift(i);
				continue;
			}
			const k = h.wait > 0 ? T.smooth(0, 1, 1 - h.wait / Math.max(0.2, h.warn)) : 1,
				hit = h.wait < 0.13 && p.o < 0.12 ? 1 : 0,
				y = T.roadH(h.d) + T.mix(17, 2.2, k) - hit * 1.5 + T.smooth(0.15, 0.7, p.o) * 34,
				sc = 7.5 * T.smooth(0, 0.25, p.t) * (hit ? 0.86 : 1);
			if (hit && !p.hit) {
				p.hit = 1;
				this.clicked = Math.max(0, 1 - Math.abs(h.d - P.d) / 190);
			}
			if (!hit) p.hit = 0;
			this.point(i, h.x, y, -h.d, sc, Math.atan(-T.roadSlope(h.d)), 2.72, 0.12);
		}
		this.crawl(dt * (this.calm ?? 1), P, pr, time);
		return got;
	}
	// ---------- eight legs each. A foot stays where it was put until the body has left it behind ----------
	crawl(dt, P, pr, time) {
		const height = (d, u) => Math.max(-5, T.terrain(d, u, T.xOf(u, d)));
		this.c.forEach((c, i) => {
			if (P.d < 150 && !c.on) return this.hide(i);
			const near = T.mix(150, 74, T.smooth(0.1, 0.9, pr));
			if (!c.on || c.d < P.d - 60) {
				if (c.on && P.d > T.END - 420) return;
				c.on = true;
				c.fresh = true;
				c.side = i % 2 ? 1 : -1;
				c.d = Math.min(T.END - 60 + i * 30, P.d + 250 + i * 95 + ((c.n = (c.n || 0) + 1) % 3) * 50);
				c.u = c.side * (near + (i >> 1) * 62);
				c.v = 9 + i * 2.3;
				c.s = T.mix(11, 17, pr) * (1 + (i % 3) * 0.22);
				c.y = height(c.d, c.u);
				c.look = 0;
				if (P.d > 200) this.near = Math.max(this.near || 0, 0.6);
			}
			const s = c.s,
				H = s * 1.45,
				v = c.d > T.END - 70 ? 0 : c.v;
			c.d += v * dt;
			c.u += Math.sin(time * 0.13 + i * 2) * dt * 1.4;
			const x = T.xOf(c.u, c.d),
				chi = Math.atan(-T.roadSlope(c.d));
			const bob = Math.sin(time * 1.9 + i) * s * 0.035,
				to = Math.atan2(-(P.x - x), -(-P.d + c.d)); // the head turns to watch the car
			c.look +=
				(T.clamp(Math.atan2(Math.sin(to - chi), Math.cos(to - chi)), -0.9, 0.9) *
					T.smooth(420, 160, Math.abs(c.d - P.d)) -
					c.look) *
				Math.min(1, dt * 1.5);
			const yaw = chi + c.look,
				sn = Math.sin(chi),
				cs = Math.cos(chi);
			V.set(x, c.y + H + bob, -c.d);
			K.copy(V);
			this.mB.setMatrixAt(
				i,
				M.compose(
					V,
					Q.setFromEuler(
						E.set(-0.1 + Math.sin(time * 0.9 + i) * 0.04, yaw, Math.sin(time * 0.95 + i * 2) * 0.05, 'YXZ')
					),
					S.setScalar(s)
				)
			);
			const my = this.legs(c, i, {
				s,
				sn,
				cs,
				yaw,
				dt,
				step: 0.55,
				mx: -sn * v * 0.42,
				mz: -cs * v * 0.42,
				g: (x, d) => Math.max(-5, T.terrain(d, T.uOf(x, d), x)),
			});
			c.fresh = false;
			c.y += (my / LEGS - c.y) * Math.min(1, dt * 1.6);
			const sweep = Math.sin(time * 0.7 + i * 1.7),
				bl = H * 1.35;
			this.mS.setMatrixAt(
				i,
				M.compose(
					V.set(K.x + Math.sin(yaw) * -0.36 * s, K.y - s * 0.5, K.z + Math.cos(yaw) * -0.36 * s),
					Q.setFromEuler(E.set(sweep * 0.32, yaw, sweep * 0.12, 'YXZ')),
					S.set(s * 0.55, bl, s * 0.55)
				)
			);
		});
		for (const m of [this.mB, this.mF, this.mT, this.mS]) m.instanceMatrix.needsUpdate = true;
	}
	// where all eight feet are. sn, cs: which way it stands, mx, mz: how far ahead of itself it reaches
	legs(c, i, { s, sn, cs, yaw, dt, step, mx, mz, g }) {
		let my = 0;
		const L1 = s * 1.62,
			L2 = s * 2.25;
		for (let l = 0; l < LEGS; l++) {
			const f = c.feet[l],
				sd = l < 4 ? -1 : 1,
				j = l % 4,
				fw = [1.75, 0.72, -0.42, -1.55][j] * s,
				out = [1.55, 2.15, 2.2, 1.7][j] * s * sd,
				hx = K.x + cs * out - sn * fw,
				hz = K.z - sn * out - cs * fw,
				hd = -hz;
			const ideal = () => {
				const q = N.set(hx + mx, 0, hz + mz);
				q.y = g(q.x, -q.z);
				return q;
			};
			if (c.fresh) {
				f.p.copy(ideal());
				f.t = 1;
			}
			const off = Math.hypot(hx - f.p.x, hz - f.p.z),
				grp = (l + (l >> 2)) % 2;
			if (f.t >= 1 && off > s * (0.55 + grp * 0.22 + j * 0.04)) {
				f.a.copy(f.p);
				f.b.copy(ideal());
				f.t = 0;
			}
			if (f.t < 1) {
				f.t = Math.min(1, f.t + dt / step);
				const e = T.smooth(0, 1, f.t);
				f.p.lerpVectors(f.a, f.b, e);
				f.p.y += Math.sin(e * Math.PI) * s * 0.75;
			}
			my += f.p.y;
			// two bones: from the hip out to a high knee, and down to the foot
			const hf = [0.17, 0.04, -0.09, -0.2][j] * s,
				ho = 0.32 * s * sd,
				sy = Math.sin(yaw),
				cy = Math.cos(yaw),
				hip = V.set(K.x + cy * ho - sy * hf, K.y - 0.05 * s, K.z - sy * ho - cy * hf),
				D = V2.copy(f.p).sub(hip);
			let len = D.length();
			const far = (L1 + L2) * 0.995;
			if (len > far) {
				D.multiplyScalar(far / len);
				len = far;
			}
			D.multiplyScalar(1 / len);
			const a = T.clamp((L1 * L1 + len * len - L2 * L2) / (2 * L1 * len), -1, 1),
				ang = Math.acos(a);
			X.set(cs * sd, 1.2, -sn * sd);
			X.addScaledVector(D, -X.dot(D)).normalize();
			const knee = S.copy(hip)
					.addScaledVector(D, Math.cos(ang) * L1)
					.addScaledVector(X, Math.sin(ang) * L1),
				foot = N.copy(hip).addScaledVector(D, len),
				n = i * LEGS + l;
			this.bone(this.mF, n, hip, knee, L1, s * 1.5);
			this.bone(this.mT, n, knee, foot, L2, s * 1.7);
		}
		return my;
	}
	// stand one of them somewhere, whatever its size
	pose(c, i, { x, y, z, yaw, tilt, s, flat, mx, mz, lead, step, dt, g }) {
		K.set(x, y, z);
		this.mB.setMatrixAt(i, M.compose(K, Q.setFromEuler(E.set(tilt, yaw, 0, 'YXZ')), S.set(s, s * flat, s)));
		this.legs(c, i, {
			s: s * (0.4 + 0.6 * flat),
			sn: Math.sin(yaw),
			cs: Math.cos(yaw),
			yaw,
			dt,
			step,
			mx: mx * lead,
			mz: mz * lead,
			g,
		});
		c.fresh = false;
		for (const m of [this.mB, this.mF, this.mT]) m.instanceMatrix.needsUpdate = true;
	}
	free(i) {
		this.mB.setMatrixAt(i, Z);
		for (let l = 0; l < LEGS; l++) {
			this.mF.setMatrixAt(i * LEGS + l, Z);
			this.mT.setMatrixAt(i * LEGS + l, Z);
		}
		for (const m of [this.mB, this.mF, this.mT]) m.instanceMatrix.needsUpdate = true;
	}
	bone(me, n, a, b, len, w) {
		const d = Bd.copy(b).sub(a).normalize();
		BQ.setFromUnitVectors(DOWN, d);
		me.setMatrixAt(n, M.compose(a, BQ, BS.set(w, len, w)));
	}
	hide(i) {
		this.mB.setMatrixAt(i, Z);
		this.mS.setMatrixAt(i, Z);
		for (let l = 0; l < LEGS; l++) {
			this.mF.setMatrixAt(i * LEGS + l, Z);
			this.mT.setMatrixAt(i * LEGS + l, Z);
		}
	}
}
const Bd = new THREE.Vector3(),
	BQ = new THREE.Quaternion(),
	BS = new THREE.Vector3();
