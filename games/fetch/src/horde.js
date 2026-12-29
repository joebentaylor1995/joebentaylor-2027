// Horde. Open country, you and Arlo, and waves of agents coming for the two of you. Smash the crates, use what falls out.
//  rocket  Arlo comes up through the roof with a launcher. Three rounds, each one finds the nearest car
//  wave    everything close is deleted
//  bomb    thrown at the thickest of them. Whatever it catches freezes, then falls apart
//  hole    two missing pieces of ground, thrown down in front of you, in their way
//  wall    eight seconds in which anything that touches you is deleted
//  lag     their connection drops: for six seconds they move in jerks and barely get anywhere
import * as THREE from 'three/webgpu';
import {
	uniform,
	uv,
	attribute,
	varying,
	vec3,
	float,
	abs,
	pow,
	dot,
	max,
	min,
	mix,
	step,
	fract,
	floor,
	length,
	atan,
	normalize,
	normalWorld,
	positionWorld,
	positionGeometry,
	cameraPosition,
	instanceIndex,
} from 'three/tsl';
import * as T from './track.js';
import { U, smoothstep, glyphs, h3 } from './world.js';
import { kit } from './files.js';
import { arrows, glowing } from './cells.js';
import { CAP } from './agents.js';

const line = d =>
	`<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ITEMS = {
		rocket: {
			name: 'RocketRetriever',
			n: 3,
			w: 27,
			icon: line(
				'<path d="M9 39l8-3 17-17c4-4 5-9 5-11-2 0-7 1-11 5L11 30z"/><circle cx="31" cy="17" r="2.6" fill="currentColor"/><path d="M21 15l-9 1-4 6 8 2M33 27l-1 9-6 4-2-8M9 39l-2 3"/>'
			),
		},
		wave: {
			name: 'Shockwave',
			n: 1,
			w: 15,
			icon: line(
				'<circle cx="24" cy="24" r="4" fill="currentColor"/><circle cx="24" cy="24" r="11"/><path d="M8 13a20 20 0 0 0 0 22M40 13a20 20 0 0 1 0 22"/>'
			),
		},
		bomb: {
			name: 'Glitch bomb',
			n: 1,
			w: 18,
			icon: line('<path d="M12 20h20v20H12zM12 20l8-8h20v20l-8 8M32 20l8-8M18 27h4M24 33h4"/>'),
		},
		hole: {
			name: '404',
			n: 2,
			w: 14,
			icon: line(
				'<path d="M5 31c0-6 8-11 19-11s19 5 19 11-8 11-19 11S5 37 5 31z"/><path d="M13 31c0-3 5-6 11-6s11 3 11 6M24 5v9M20 11l4 4 4-4"/>'
			),
		},
		wall: {
			name: 'Firewall',
			n: 1,
			w: 13,
			icon: line(
				'<path d="M24 5l16 6v12c0 10-7 17-16 20C15 40 8 33 8 23V11z"/><path d="M8 20h32M24 5v15M16 20v12M32 20v12M11 32h26"/>'
			),
		},
		lag: {
			name: 'Lag spike',
			n: 1,
			w: 13,
			icon: line('<circle cx="24" cy="24" r="18" stroke-dasharray="9 6"/><path d="M24 13v11l7 5"/>'),
		},
	},
	KEYS = Object.keys(ITEMS);
// the launcher, its rounds and the frame of a crate were modelled in Blender. Every point carries its own colour, shade, roughness, metal and glow, so one material draws all three
let props = null;
export const loadProps = async () => (props ??= await kit('props'));
export const mould = ({ n, s, lists: [P, N, C, Q], index }) => {
	const g = new THREE.BufferGeometry();
	g.setAttribute(
		'position',
		new THREE.BufferAttribute(
			Float32Array.from(P, v => (v / 32767) * s),
			3
		)
	);
	g.setAttribute(
		'normal',
		new THREE.BufferAttribute(
			Float32Array.from({ length: n * 3 }, (_, j) => N[((j / 3) | 0) * 4 + (j % 3)] / 127),
			3
		)
	);
	g.setAttribute('tint', new THREE.BufferAttribute(C, 4, true));
	g.setAttribute('kind', new THREE.BufferAttribute(Q, 4, true));
	g.setIndex(new THREE.BufferAttribute(index, 1));
	return g;
};
const shape = k => mould(props[k]);
const skin = () => {
	const m = new THREE.MeshStandardNodeMaterial(),
		t = varying(attribute('tint', 'vec4')),
		k = varying(attribute('kind', 'vec4')),
		c = t.xyz.mul(t.xyz);
	m.side = THREE.DoubleSide;
	m.colorNode = c;
	m.roughnessNode = k.x;
	m.metalnessNode = k.y;
	m.aoNode = t.w;
	m.emissiveNode = c.mul(k.z).mul(2.6);
	return m;
};
const M = new THREE.Matrix4(),
	M2 = new THREE.Matrix4(),
	Q = new THREE.Quaternion(),
	Q2 = new THREE.Quaternion(),
	E = new THREE.Euler(),
	V = new THREE.Vector3(),
	V2 = new THREE.Vector3(),
	S = new THREE.Vector3(),
	Z = new THREE.Matrix4().makeScale(0, 0, 0),
	UP = new THREE.Vector3(0, 1, 0),
	wrapA = a => Math.atan2(Math.sin(a), Math.cos(a)),
	R = (a, b) => a + Math.random() * (b - a);
const NC = 8,
	NB = 5,
	NR = 6,
	NH = 6,
	NG = 3,
	RAM = 0,
	BLOCK = 1,
	DROP = 2;
const HP = [2, 3, 2],
	HUE = [new THREE.Color(1.8, 0.2, 0.13), new THREE.Color(1.6, 0.95, 0.2), new THREE.Color(1.6, 0.3, 1.1)];

export class Horde {
	constructor(land, { agents, fx, snd, ground, trunks, blocks, off, phone }) {
		Object.assign(this, { land, agents, fx, snd, ground, trunks, blocks, off });
		this.cap = phone ? 6 : CAP;
		this.g = new THREE.Group();
		land.add(this.g);
		this.rec = new Float32Array(CAP * 20);
		this.a = Array.from({ length: CAP }, (_, i) => ({ i, on: false }));
		this.crates = Array.from({ length: NC }, () => ({}));
		this.cells = Array.from({ length: NB }, () => ({}));
		this.rk = Array.from({ length: NR }, () => ({ on: false }));
		this.holes = Array.from({ length: NH }, () => ({ on: false }));
		this.bombs = Array.from({ length: NG }, () => ({ on: false }));
		const glow = o =>
				new THREE.MeshBasicNodeMaterial({
					transparent: true,
					depthWrite: false,
					blending: THREE.AdditiveBlending,
					side: THREE.DoubleSide,
					fog: false,
					...o,
				}),
			inst = (g, m, n, order = 5) => {
				const i = new THREE.InstancedMesh(g, m, n);
				i.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
				i.frustumCulled = false;
				i.renderOrder = order;
				for (let k = 0; k < n; k++) i.setMatrixAt(k, Z);
				this.g.add(i);
				return i;
			},
			l = length(uv().sub(0.5).mul(2)),
			flat = s => {
				const g = new THREE.PlaneGeometry(s, s);
				g.rotateX(-Math.PI / 2);
				return g;
			};
		// crates: blocks of live code with bright edges
		const hull = skin();
		{
			const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.25, metalness: 0.2 }),
				f = pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))).oneMinus(), 2);
			m.colorNode = vec3(0.004, 0.016, 0.075);
			m.emissiveNode = vec3(0.16, 0.62, 2.2)
				.mul(glyphs(uv().mul(4), 5))
				.mul(2.6)
				.add(vec3(0.05, 0.22, 0.9).mul(f));
			const beam = glow();
			beam.colorNode = vec3(0.28, 0.55, 1.6)
				.mul(pow(uv().y.oneMinus(), 2.2))
				.mul(smoothstep(0.5, 0.08, abs(uv().x.sub(0.5))))
				.mul(0.75);
			const disc = glow();
			disc.colorNode = vec3(0.3, 0.62, 1.8).mul(
				smoothstep(1, 0.8, l)
					.mul(smoothstep(0.62, 0.84, l))
					.add(smoothstep(0.7, 0, l).mul(0.25))
			);
			const bg = new THREE.PlaneGeometry(1.5, 13);
			bg.translate(0, 6.5, 0);
			this.mC = [
				inst(new THREE.BoxGeometry(0.9, 0.9, 0.9), m, NC, 0),
				inst(bg, beam, NC),
				inst(flat(3.4), disc, NC),
				inst(shape('crate'), hull, NC, 0),
			];
			this.mC[3].castShadow = true;
		}
		// boost: the same gold arrows as on the road
		{
			const disc = glow();
			disc.colorNode = vec3(2.0, 0.95, 0.22).mul(
				smoothstep(1, 0.78, l)
					.mul(smoothstep(0.58, 0.82, l))
					.add(smoothstep(0.7, 0, l).mul(0.3))
			);
			this.mB = [inst(arrows(), glowing(), NB * 2), inst(flat(3), disc, NB)];
		}
		// rounds: a dark tube, three fins, and one of his tennis balls on the end
		this.mR = [inst(shape('round'), hull, NR, 0)];
		// a missing piece of ground. Blue is yours, pink is theirs
		{
			const m = new THREE.MeshBasicNodeMaterial({
					transparent: true,
					depthWrite: false,
					side: THREE.DoubleSide,
					fog: false,
					polygonOffset: true,
					polygonOffsetFactor: -4,
					polygonOffsetUnits: -4,
				}),
				q = uv().sub(0.5).mul(2),
				c = floor(q.mul(9)).add(0.5).div(9),
				d = max(abs(c.x), abs(c.y)).mul(0.45).add(length(c).mul(0.55)),
				n = h3(vec3(floor(q.mul(9)), 3)),
				on = step(d, n.mul(0.16).add(0.76)),
				rim = on.mul(step(n.mul(0.16).add(0.6), d)),
				k = step(NH / 2 - 0.5, float(instanceIndex)),
				hue = mix(vec3(0.16, 0.7, 2.6), vec3(3.0, 0.16, 1.5), k);
			m.colorNode = hue
				.mul(
					rim
						.mul(1.3)
						.add(glyphs(q.mul(4.5), 9).mul(0.55))
						.add(
							smoothstep(
								0.05,
								0,
								abs(fract(q.x.mul(4.5)).sub(0.5)).min(abs(fract(q.y.mul(4.5)).sub(0.5)))
							).mul(0.12)
						)
				)
				.add(vec3(0.001, 0.002, 0.006));
			m.opacityNode = on;
			this.mH = inst(flat(2), m, NH, 2);
		}
		// the bomb, and the box of static it leaves
		{
			const m = new THREE.MeshBasicNodeMaterial({ fog: false });
			m.colorNode = mix(
				vec3(0.02, 0.1, 0.5),
				vec3(2.4, 3.6, 5),
				step(0.55, h3(floor(positionGeometry.mul(9)).add(floor(U.time.mul(16)))))
			);
			this.mG = inst(new THREE.BoxGeometry(0.62, 0.62, 0.62), m, NG, 0);
			this.bk = uniform(0);
			this.bs = uniform(1);
			const b = glow(),
				p = positionGeometry,
				cell = floor(p.mul(11)),
				t = floor(U.time.mul(18)),
				n = h3(cell.add(t)),
				g = max(
					smoothstep(0.44, 0.5, abs(fract(p.y.mul(11)).sub(0.5))),
					smoothstep(0.44, 0.5, abs(fract(p.x.add(p.z).mul(11)).sub(0.5)))
				);
			b.colorNode = vec3(0.3, 1.0, 3.4)
				.mul(step(0.62, n).mul(0.34).add(g.mul(0.22)))
				.mul(this.bk)
				.mul(smoothstep(1.02, 0.1, p.y));
			this.field = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), b);
			this.field.frustumCulled = false;
			this.field.renderOrder = 6;
			this.g.add(this.field);
		}
		// the firewall round the car
		{
			const m = glow(),
				p = positionGeometry,
				rim = pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))).oneMinus(), 2.6),
				a = atan(p.x, p.z).div(6.2832).mul(26),
				row = p.y.mul(9),
				br = fract(a.add(floor(row).mul(0.5))),
				wall = max(smoothstep(0.42, 0.48, abs(br.sub(0.5))), smoothstep(0.4, 0.47, abs(fract(row).sub(0.5)))),
				fl = h3(vec3(floor(a.add(floor(row).mul(0.5))), floor(row), floor(U.time.mul(7))));
			this.wk = uniform(0);
			m.colorNode = vec3(3.4, 0.95, 0.18)
				.mul(rim.mul(0.6).add(wall.mul(0.11)).add(step(0.9, fl).mul(wall.oneMinus()).mul(0.14)))
				.mul(this.wk)
				.mul(
					smoothstep(1.2, 7, length(positionWorld.sub(cameraPosition)))
						.mul(0.8)
						.add(0.04)
				);
			this.shell = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m);
			this.shell.frustumCulled = false;
			this.shell.renderOrder = 6;
			this.g.add(this.shell);
		}
		// headlights: what you see first, long before you can make out the car
		{
			const m = glow(),
				d = length(uv().sub(0.5).mul(2));
			m.colorNode = vec3(1).mul(
				pow(max(float(1).sub(d), 0), 3)
					.mul(1.0)
					.add(smoothstep(0.2, 0.06, d).mul(1.6))
			);
			this.eyes = inst(new THREE.PlaneGeometry(1, 1), m, CAP * 2, 7);
			for (let i = 0; i < CAP * 2; i++) this.eyes.setColorAt(i, new THREE.Color(1, 1, 1));
			// and a column of light over each one while it is still a long way off: blue marks what helps you, these mark what does not
			const b = new THREE.MeshBasicNodeMaterial({
				transparent: true,
				depthWrite: false,
				side: THREE.DoubleSide,
				fog: false,
			}); /* laid over the sky, not added to it, or a bright day washes it out */
			b.colorNode = vec3(1);
			b.opacityNode = pow(uv().y.oneMinus(), 1.3)
				.mul(smoothstep(0.5, 0.12, abs(uv().x.sub(0.5))))
				.mul(0.86);
			const bg = new THREE.PlaneGeometry(2.2, 22);
			bg.translate(0, 11, 0);
			this.mark = inst(bg, b, CAP, 7);
			for (let i = 0; i < CAP; i++) this.mark.setColorAt(i, new THREE.Color(1, 1, 1));
		}
		// what Arlo is aiming at
		{
			const m = glow({ depthTest: false }),
				q = abs(uv().sub(0.5)).mul(2),
				b = max(q.x, q.y),
				c = min(q.x, q.y);
			m.colorNode = vec3(0.9, 1.4, 3.2)
				.mul(step(0.86, b).mul(step(b, 0.97)).mul(step(0.52, c)))
				.add(vec3(2.2, 2.6, 3.4).mul(smoothstep(0.09, 0.05, length(uv().sub(0.5).mul(2)))));
			this.lock = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
			this.lock.frustumCulled = false;
			this.lock.renderOrder = 9;
			this.g.add(this.lock);
		}
		this.gun = new THREE.Group();
		{
			const g = new THREE.Mesh(shape('gun'), hull),
				b = new THREE.Mesh(shape('round'), hull);
			g.castShadow = true;
			b.scale.setScalar(0.8);
			b.position.z = 0.3;
			this.gun.add(g, b);
			this.gun.userData.ball = b;
		}
		this.g.add(this.gun);
		this.reset();
	}
	reset() {
		for (const a of this.a) a.on = false;
		for (const q of [this.rk, this.holes, this.bombs]) for (const o of q) o.on = false;
		for (const q of [this.crates, this.cells])
			for (const c of q) {
				c.on = false;
				c.t = 0;
			}
		Object.assign(this, {
			wave: 0,
			left: 0,
			total: 0,
			rest: 2.6,
			next: 0,
			kills: 0,
			item: null,
			n: 0,
			roll: 0,
			face: 0,
			wall: 0,
			lag: 0,
			jerk: 0,
			cool: 0,
			up: 0,
			rise: 0,
			aim: 0,
			kick: 0,
			tgt: null,
			ft: 9,
			foe: 0,
			fpan: 0,
			fl: 0,
			L: 0,
			R: 0,
			got: 0,
			hue: 0,
			first: true,
			armed: 0,
			t: 0,
		});
		this.draw(0);
	}
	// somewhere worth driving to: ahead of you rather than behind, and never inside a tree
	spot(c, P, near, far, wide = 1.25) {
		for (let k = 0; k < 14; k++) {
			const a = P.chi + (Math.random() + Math.random() - 1) * wide * (k > 8 ? 2 : 1),
				d = R(near, far),
				x = P.x - Math.sin(a) * d,
				z = P.z - Math.cos(a) * d;
			if (this.trunks(x, z, 5)) continue;
			if ([...this.crates, ...this.cells].some(o => o !== c && o.on && Math.hypot(o.x - x, o.z - z) < 16))
				continue;
			c.x = x;
			c.z = z;
			c.on = true;
			c.age = 0;
			return true;
		}
		return false;
	}
	start(P) {
		this.crates.forEach((c, i) => this.spot(c, P, 34 + i * 12, 60 + i * 14, 0.8));
		this.cells.forEach((c, i) => this.spot(c, P, 26 + i * 20, 46 + i * 24, i ? 1.1 : 0.25));
		for (const c of [...this.crates, ...this.cells]) c.age = 1; /* already there when you arrive */
	}
	alive(a) {
		return a.on && a.st !== 'fall' && a.st !== 'burst';
	}
	here(a) {
		return this.alive(a) && a.st !== 'gone';
	}
	get up_() {
		return this.a.filter(a => this.alive(a)).length;
	}
	// ---------- the waves ----------
	call(P, ev) {
		const w = ++this.wave;
		this.big = w % 5 === 0;
		this.total = this.left = Math.min(26, 2 + Math.round(w * 1.6)) + (this.big ? 1 : 0);
		this.next = 0.2;
		ev('wave', w);
	}
	spawn(P, giant) {
		const a = this.a.find(a => !a.on && a.i < this.cap);
		if (!a) return null;
		const w = this.wave,
			has = k => this.a.some(b => this.alive(b) && b.kind === k),
			o = [RAM, RAM];
		if (w > 1 && !has(BLOCK)) o.push(BLOCK);
		if (w > 2 && !has(DROP)) o.push(DROP);
		const kind = giant ? RAM : o[(Math.random() * o.length) | 0];
		Object.assign(a, {
			on: true,
			kind,
			giant: !!giant,
			size: giant ? 1.75 : 1,
			hp: giant ? 9 + Math.floor(w / 5) * 3 : HP[kind],
			x: P.x,
			z: P.z,
			y: P.y,
			vy: 0,
			air: false,
			s: 0,
			yaw: 0,
			kx: 0,
			kz: 0,
			spin: 0,
			om: 0,
			st: 'charge',
			t: 0,
			cool: R(0.6, 2.2),
			slot: R(-1, 1) * 2.4,
			code: 1,
			flare: 0,
			stun: 0,
			hit: 0,
			ice: 0,
			roll: Math.random() * 6,
			life: 0,
			passes: 0,
			p2: undefined,
			r2: undefined,
			sx: null,
			pit: 0,
			bank: 0,
			drop: R(2, 4),
			jx: 0,
			jz: 0,
		});
		this.far(a, P);
		return a;
	}
	// far ahead of you, pointed at where you are going to be. Every pass starts here, so you always see them coming
	far(a, P) {
		let an, x, z;
		const d = a.kind === DROP ? R(60, 80) : R(130, 165) + P.speed * 0.9;
		for (let k = 0; k < 10; k++) {
			an =
				P.chi +
				(Math.random() + Math.random() - 1) * Math.min(0.5, (this.half || 0.72) * 0.72) * (1 + k * 0.05);
			x = P.x - Math.sin(an) * d;
			z = P.z - Math.cos(an) * d;
			if (!this.trunks(x, z, 6) && !this.a.some(b => b !== a && this.here(b) && Math.hypot(b.x - x, b.z - z) < 9))
				break;
		}
		const run = a.kind === DROP;
		Object.assign(a, {
			x,
			z,
			y: this.ground(x, z),
			vy: 0,
			air: false,
			kx: 0,
			kz: 0,
			stun: 0,
			om: 0,
			spin: 0,
			bank: 0,
			code: 1,
			hid: false,
			un: 0,
			see: true,
			hold: false,
			near: 999,
			broad: 0,
			told: false,
			t: 0,
			st: run ? 'hunt' : 'charge',
			s: run ? P.speed : 42,
			yaw: run ? P.chi : Math.atan2(P.x - x, P.z - z) + Math.PI,
			p2: undefined,
			r2: undefined,
			sx: null,
		});
		this.fx.shatter(x, a.y + 0.6, z, 0, 0);
	}
	leave(a) {
		if (a.st === 'gone') return;
		a.st = 'gone';
		a.t = 0;
		a.wait = this.left < 3 ? 0.25 : R(0.5, 1.5);
		a.passes = (a.passes || 0) + 1;
		if (this.left < 3 && a.passes > 4) a.hp = 1 /* the last of a wave gets weaker, so it never drags on */;
		if (this.left < 3 && a.passes > 8 && !a.giant) {
			a.on = false;
			this.left--;
		}
	}
	kill(a, how, ev, P) {
		if (!this.alive(a)) return;
		a.st = how === 'hole' ? 'fall' : 'burst';
		a.t = 0;
		a.vy = 0;
		this.left--;
		this.kills++;
		ev('kill', a, how);
		if (a.st === 'burst')
			for (let i = 0; i < (a.giant ? 5 : 2); i++)
				this.fx.shatter(
					a.x,
					a.y + 0.5 + i * 0.3,
					a.z,
					a.kx + -Math.sin(a.yaw) * a.s * 0.5,
					a.kz - Math.cos(a.yaw) * a.s * 0.5
				);
	}
	harm(a, n, how, ev, P) {
		if (!this.alive(a)) return;
		a.hp -= n;
		a.flare = 1;
		if (a.hp <= 0) this.kill(a, how, ev, P);
		else ev('hurt', a, how);
	}
	shove(a, dx, dz, v, stun = 1) {
		if (!this.alive(a)) return;
		const L = Math.hypot(dx, dz) || 1,
			k = a.giant ? 0.45 : 1;
		a.kx += (dx / L) * v * k;
		a.kz += (dz / L) * v * k;
		a.stun = Math.max(a.stun, stun * k);
		a.om = R(-1, 1) * 5 * k;
		if (a.st !== 'hunt' && a.st !== 'gone') {
			a.st = 'hunt';
			a.t = 0;
		}
		a.near = 0;
		a.cool = Math.max(a.cool, 1.4);
	}
	// ---------- one step ----------
	update(dt, c) {
		// c: P, live, ev, boost, steer
		const { P, live, ev } = c;
		this.t += dt;
		this.cool -= dt;
		this.ft += dt;
		if (live) {
			this.wall = Math.max(0, this.wall - dt);
			this.lag = Math.max(0, this.lag - dt);
			if (this.left <= 0 && this.up_ === 0) {
				if (this.wave && this.rest <= 0) {
					this.rest = 4.5;
					ev('clear', this.wave);
				}
				this.rest -= dt;
				if (this.rest <= 0) this.call(P, ev);
			} else if ((this.next -= dt) <= 0) {
				const on = this.up_,
					room = Math.min(this.cap, 2 + Math.ceil(this.wave * 0.6)),
					wait = this.left - on;
				if (wait > 0 && on < room) {
					const giant = this.big && !this.a.some(a => a.on && a.giant) && !this.bigDone;
					if (this.spawn(P, giant)) {
						if (giant) this.bigDone = true;
						this.next = T.mix(1.6, 0.5, T.clamp(this.wave / 12));
						ev('spawn');
					}
				}
			}
			if (this.rest > 0) this.bigDone = false;
			this.pick(dt, c);
			if (this.roll > 0 && (this.roll -= dt) <= 0) {
				const list = this.first ? ['rocket'] : KEYS,
					sum = list.reduce((s, k) => s + ITEMS[k].w * (k === this.last ? 0.3 : 1), 0);
				let r = Math.random() * sum;
				for (const k of list) {
					r -= ITEMS[k].w * (k === this.last ? 0.3 : 1);
					if (r <= 0) {
						this.item = k;
						break;
					}
				}
				this.item ??= list[0];
				this.last = this.item;
				this.first = false;
				this.n = ITEMS[this.item].n;
				ev('item', this.item);
			}
		}
		const lagging = this.lag > 0;
		this.jerk -= dt;
		const tick = this.jerk <= 0;
		if (tick) this.jerk = 0.3;
		// nothing you cannot see is allowed to hurt you. Anything that ends up beside or behind you lets go, and comes again from in front
		const half = (this.half = c.half || 0.72),
			bx = P.x + Math.sin(P.chi) * 7.8,
			bz = P.z + Math.cos(P.chi) * 7.8;
		this.safe = Math.max(0, (this.safe || 0) - dt);
		for (const a of this.a)
			if (this.alive(a)) {
				const x = a.x - bx,
					z = a.z - bz,
					D = Math.hypot(x, z) || 1;
				a.see = Math.abs(wrapA(Math.atan2(-x, -z) - P.chi)) < half + Math.min(0.3, (1.6 * a.size) / D);
				a.un = a.see ? 0 : (a.un || 0) + dt;
				a.D = Math.hypot(a.x - P.x, a.z - P.z);
			}
		// and only so many come at you at once. The rest hang back up the road until it is their turn
		{
			const q = this.a.filter(a => this.here(a) && a.st === 'charge').sort((a, b) => a.D - b.D),
				n = 1 + (this.wave > 1) + (this.wave > 4) + (this.wave > 8);
			q.forEach((a, i) => (a.hold = i >= n && a.D > 105));
		}
		let foe = 0,
			pan = 0,
			fl = 0,
			L = 0,
			Rr = 0;
		const busy = this.a.filter(a => this.here(a) && (a.st === 'wind' || a.st === 'ram')).length,
			room = 1 + (this.wave > 1) + (this.wave > 4) + (this.wave > 8),
			rx = Math.cos(P.chi),
			rz = -Math.sin(P.chi);
		for (const a of this.a) {
			if (!a.on) continue;
			this.drive(a, dt * (lagging && this.alive(a) ? 0.3 : 1), c, busy < room);
			if (lagging && this.alive(a)) {
				if (tick) {
					a.sx = a.x;
					a.sy = a.y;
					a.sz = a.z;
					a.sw = a.yaw;
				}
			} else a.sx = null;
			if (!this.here(a)) continue;
			const dx = a.x - P.x,
				dz = a.z - P.z,
				D = Math.hypot(dx, dz),
				q = T.smooth(70, 5, D),
				side = dx * rx + dz * rz,
				ahead = -(dx * Math.sin(P.chi) + dz * Math.cos(P.chi));
			if (q > foe) {
				foe = q;
				pan = T.clamp(side / 7, -1, 1);
				fl = a.flare;
			}
			if (ahead < 8 && D < 34 && a.st !== 'charge' && a.st !== 'by') {
				const k = T.smooth(34, 7, D) * (a.st === 'hunt' ? 0.45 : 1);
				if (side < 0) L = Math.max(L, k);
				else Rr = Math.max(Rr, k);
			}
		}
		this.foe = foe;
		this.fpan = pan;
		this.fl = fl;
		this.L = L;
		this.R = Rr;
		// with nobody left to hide behind, the ones that lay holes turn round and fight
		if (this.up_ >= this.left && !this.a.some(a => this.alive(a) && a.kind !== DROP))
			for (const a of this.a)
				if (this.alive(a)) {
					a.kind = RAM;
					this.leave(a);
				}
		// they do not drive through each other
		for (let i = 0; i < CAP; i++)
			for (let j = i + 1; j < CAP; j++) {
				const a = this.a[i],
					b = this.a[j];
				if (!this.here(a) || !this.here(b)) continue;
				const dx = a.x - b.x,
					dz = a.z - b.z,
					D = Math.hypot(dx, dz) || 0.01,
					w = 1.75 * (a.size + b.size);
				if (D < w) {
					const k = ((w - D) * 0.5) / D;
					a.x += dx * k;
					a.z += dz * k;
					b.x -= dx * k;
					b.z -= dz * k;
					if (a.stun > 0.4 && b.stun <= 0 && Math.hypot(a.kx, a.kz) > 8) {
						this.shove(b, -dx, -dz, 9, 0.8);
						ev('clash', b);
					} else if (b.stun > 0.4 && a.stun <= 0 && Math.hypot(b.kx, b.kz) > 8) {
						this.shove(a, dx, dz, 9, 0.8);
						ev('clash', a);
					}
				}
			}
		if (live) this.touch(P, c);
		this.fly(dt, P, ev);
		this.arlo(dt, P);
	}
	drive(a, dt, c, turn) {
		const { P, live, ev } = c;
		a.t += dt;
		a.life += dt;
		a.hit -= dt;
		a.roll = (a.roll - (a.s / 0.369 / a.size) * dt) % 6.28318;
		a.flare *= Math.exp(-dt * (a.st === 'wind' ? 0 : 5));
		if (a.st === 'burst') {
			a.code = Math.min(1, a.code + dt * 3.2);
			a.y += dt * 3;
			a.spin += dt * 3;
			a.x += a.kx * dt;
			a.z += a.kz * dt;
			if (a.t > 0.42) a.on = false;
			return;
		}
		if (a.st === 'fall') {
			a.vy -= 20 * dt;
			a.y += a.vy * dt;
			a.spin += dt * 2.4;
			a.x += (a.px - a.x) * Math.min(1, dt * 4);
			a.z += (a.pz - a.z) * Math.min(1, dt * 4);
			a.code = Math.min(1, a.code + dt * 1.1);
			if (a.t > 1.0) a.on = false;
			return;
		}
		if (a.ice > 0) {
			a.ice -= dt;
			a.s *= Math.exp(-dt * 6);
			a.code = T.clamp(0.35 + (1.5 - a.ice) * 0.3 + Math.random() * 0.3);
			a.jx = R(-0.25, 0.25);
			a.jz = R(-0.25, 0.25);
			if (a.ice <= 0) {
				a.jx = a.jz = 0;
				this.harm(a, 5, 'bomb', ev, P);
			}
			return;
		}
		a.code = Math.max(this.lag > 0 ? 0.28 + Math.random() * 0.12 : 0, a.code - dt * 1.3);
		a.stun -= dt;
		const dx = P.x - a.x,
			dz = P.z - a.z,
			D = Math.hypot(dx, dz) || 1,
			v = P.speed,
			hard = T.clamp((this.wave - 1) / 10),
			topv = (52 + 17 * hard) * (a.giant ? 0.86 : 1);
		let tx, tz, want;
		if (a.st === 'gone') {
			a.code = Math.min(1, a.code + dt * 2.6);
			a.x += -Math.sin(a.yaw) * a.s * dt;
			a.z += -Math.cos(a.yaw) * a.s * dt;
			a.y = this.ground(a.x, a.z);
			if (a.code >= 1) a.hid = true;
			if (a.hid && live && a.t > a.wait) this.far(a, P);
			return;
		}
		a.near = Math.min(a.near, D);
		const nose = a.broad ? a.y0 : a.yaw,
			past = dx * Math.sin(nose) + dz * Math.cos(nose) > 0; /* you are behind it now */
		if (live && a.un > (D < 75 ? 0.22 : 1.1) && a.stun <= 0 && a.kind !== DROP && !(a.st === 'charge' && D > 210)) {
			this.leave(a);
			a.wait = 0.3;
			return;
		}
		if (a.st === 'charge' && past && D > 7) {
			if (a.near < 5.5 && a.near > 0 && a.stun <= 0) ev('miss', a, dx * Math.cos(P.chi) - dz * Math.sin(P.chi));
			a.near = 0;
			a.st = 'by';
			a.t = 0;
		}
		if (
			(a.st === 'by' && (D > 34 || a.t > 1.1)) ||
			(a.kind !== DROP && a.st === 'hunt' && a.stun <= 0 && a.t > 1.2 && live) ||
			(a.st === 'charge' && (a.t > 8 || D > 380 || (a.broad && a.t > 2 && past && D > 12))) ||
			(a.kind === DROP && (D > 150 || a.t > 14))
		) {
			this.leave(a);
			return;
		}
		if (false) {
			const s = R(-1, 1) * 1.6,
				d = R(70, 100),
				x = P.x - Math.sin(P.chi + s) * d,
				z = P.z - Math.cos(P.chi + s) * d;
			if (!this.trunks(x, z, 5)) {
				a.x = x;
				a.z = z;
				a.y = this.ground(x, z);
				a.vy = 0;
				a.code = 1;
				a.yaw = Math.atan2(P.x - x, P.z - z) + Math.PI;
				a.s = v * 0.6 + 10;
			}
		}
		const lead = Math.min(1.0, D / (a.s + 24)),
			px = P.x + P.vx * lead,
			pz = P.z + P.vz * lead;
		if (a.st === 'hunt') {
			const s = P.chi + a.slot,
				r = 11;
			if (a.kind === BLOCK && !a.giant) {
				tx = px - Math.sin(P.chi) * 17;
				tz = pz - Math.cos(P.chi) * 17;
			} else if (a.kind === DROP) {
				tx = px - Math.sin(P.chi + a.slot * 0.1) * 30;
				tz = pz - Math.cos(P.chi + a.slot * 0.1) * 30;
			} else {
				tx = px + Math.sin(s) * r * (D > 40 ? 0 : 1);
				tz = pz + Math.cos(s) * r * (D > 40 ? 0 : 1);
			}
			const gd = Math.hypot(tx - a.x, tz - a.z);
			want = T.clamp(v * 0.96 + (gd - 5) * 1.1, 18, D > 95 ? 86 : topv);
			a.cool -= dt;
			if (a.kind === DROP && D < 70 && live && (a.drop -= dt) < 0) {
				a.drop = T.mix(4.6, 2.8, hard);
				const h = this.holes.slice(NH / 2).find(h => !h.on) || this.holes[NH / 2];
				Object.assign(h, {
					on: true,
					x: a.x + Math.sin(a.yaw) * 4,
					z: a.z + Math.cos(a.yaw) * 4,
					r: 2.9,
					t: 0,
					life: 13,
					foe: true,
				});
				ev('drop', a);
			}
			if (
				live &&
				turn &&
				a.see &&
				a.cool <= 0 &&
				a.stun <= 0 &&
				a.kind !== DROP &&
				D < (a.giant ? 36 : 30) &&
				a.code < 0.3
			) {
				a.st = 'wind';
				a.t = 0;
				a.flare = 1;
				ev('wind', a);
			}
		} else if (a.st === 'charge') {
			// straight at the point where the two of you meet. Close in, it can no longer turn hard enough to follow a swerve
			const meet = D / (a.s + Math.max(12, v)),
				w = T.clamp(P.om * meet, -5, 5),
				k0 = Math.abs(w) < 0.05 ? 1 : Math.sin(w) / w,
				k1 =
					Math.abs(w) < 0.05
						? 0
						: (1 - Math.cos(w)) /
							w; /* they follow the bend you are on, so going round in circles does not throw them off */
			tx = P.x + (P.vx * k0 + P.vz * k1) * meet;
			tz = P.z + (P.vz * k0 - P.vx * k1) * meet;
			want = a.hold ? 24 : (46 + 24 * hard) * (a.giant ? 0.8 : 1);
			if (D < 105 && a.flare < 0.5) {
				if (!a.told) ev('wind', a);
				a.told = true;
			}
			if (D < 105) a.flare = 1;
			else a.told = false;
			if (a.kind === BLOCK) {
				/* this one throws itself sideways across your path */ if (D < 42 + v * 0.85 && !a.broad) {
					a.broad = Math.random() < 0.5 ? 1 : -1;
					a.y0 = a.yaw;
				}
				if (a.broad) {
					want = 0;
					a.s *= Math.exp(-dt * 2.4);
					a.yaw += (a.y0 + a.broad * 1.45 - a.yaw) * Math.min(1, dt * 5);
				}
			}
		} else if (a.st === 'by') {
			tx = a.x - Math.sin(a.yaw) * 40;
			tz = a.z - Math.cos(a.yaw) * 40;
			want = 40;
		} else if (a.st === 'wind') {
			tx = px;
			tz = pz;
			want = Math.min(topv, v * 0.9 + 6);
			a.flare = 1;
			if (a.t > T.mix(0.62, 0.4, hard)) {
				a.st = 'ram';
				a.t = 0;
			}
		} else {
			tx = px;
			tz = pz;
			want = Math.max(topv + 8, Math.min(v + 14, 84));
			if (a.t > 1.5) {
				a.st = 'hunt';
				a.t = 0;
				a.cool = T.mix(3.2, 1.5, hard) * R(0.7, 1.3);
				a.slot = R(-1, 1) * 2.6;
			}
		}
		if (c.boost && a.st !== 'charge') want = Math.min(want, 70); /* nothing keeps up with boost */
		if (!live) want = 9;
		// round the trees, unless it is too busy looking at you
		const fx_ = -Math.sin(a.yaw),
			fz = -Math.cos(a.yaw);
		let dodge = 0;
		if (a.stun <= 0) {
			const t = this.trunks(a.x + fx_ * (6 + a.s * 0.22), a.z + fz * (6 + a.s * 0.22), 5.5);
			if (t) dodge = Math.sign((t[0] - a.x) * fz * -1 + (t[1] - a.z) * fx_) || 1;
		}
		if (a.stun > 0) {
			a.yaw += a.om * dt;
			a.om *= Math.exp(-dt * 1.6);
			a.s *= Math.exp(-dt * 1.4);
		} else if (a.broad && a.st === 'charge') a.bank *= 0.9;
		else {
			const e = wrapA(Math.atan2(-(tx - a.x), -(tz - a.z)) - a.yaw),
				rate =
					a.st === 'charge'
						? T.mix(0.34 + Math.min(0.8, Math.abs(P.om) * 0.7), 1.3, T.smooth(30, 95, D)) *
							T.mix(0.55, 1.3, hard)
						: Math.min(a.giant ? 1.6 : 2.6, 58 / Math.max(10, a.s)) * (a.st === 'ram' ? 0.85 : 1),
				om = dodge ? dodge * 2.2 : T.clamp(e * 3.2, -rate, rate);
			a.yaw += om * dt;
			a.bank += (om * a.s * 0.0022 - a.bank) * Math.min(1, dt * 7);
			if (a.st !== 'charge') {
				/* no faster than the bend it has to make to reach you */ const reach =
					Math.hypot(tx - a.x, tz - a.z) /
					(2 * Math.max(0.06, Math.abs(Math.sin(Math.min(1.57, Math.abs(e))))));
				want = Math.min(want, Math.max(19, Math.sqrt(58 * reach) * 1.08));
			}
			a.s += T.clamp(want - a.s, -46 * dt, (a.st === 'ram' ? 46 : 27) * dt);
		}
		const k = Math.exp(-dt * 2.6);
		a.x += (fx_ * a.s + a.kx) * dt;
		a.z += (fz * a.s + a.kz) * dt;
		a.kx *= k;
		a.kz *= k;
		const g = this.ground(a.x, a.z);
		if (!a.air && g > a.y + 1.1) {
			/* the tall end of a ramp */ a.x -= fx_ * a.s * dt * 2;
			a.z -= fz * a.s * dt * 2;
			if (a.s > 24) this.harm(a, 2, 'crash', ev, P);
			a.s *= -0.2;
			a.stun = 1;
			a.om = 3;
		} else {
			a.vy -= 20 * dt;
			const y0 = a.y;
			a.y += a.vy * dt;
			if (a.y <= g) {
				a.vy = T.clamp((g - y0) / Math.max(dt, 0.004), -14, 10);
				a.y = g;
				a.air = false;
			} else a.air = a.y > g + 0.12;
		}
		const t = !a.air && this.trunks(a.x, a.z, 1.5 * a.size);
		if (t) {
			const v0 = Math.hypot(fx_ * a.s + a.kx, fz * a.s + a.kz);
			a.x -= (t[0] - a.x) * 0.4;
			a.z -= (t[1] - a.z) * 0.4;
			if (v0 > 22) {
				this.fx.sparks(a.x, a.y + 0.6, a.z, 14, 0, 0);
				this.harm(a, a.stun > 0 || a.st === 'ram' ? 3 : 1, 'crash', ev, P);
			}
			a.s *= -0.25;
			a.stun = Math.max(a.stun, 0.7);
			a.om = R(-3, 3);
			a.kx *= 0.2;
			a.kz *= 0.2;
		}
		this.blocks(a.x, a.y, a.z, 1.9 * a.size, b =>
			this.fx.shatter(b.wx, b.g + b.y - 0.4, b.wz, fx_ * a.s * 0.6, fz * a.s * 0.6)
		);
		// a missing piece of ground does not care whose side you are on, but they know where their own are
		for (const h of this.holes)
			if (h.on && !h.foe && h.t > 0.15 && !a.air && Math.hypot(a.x - h.x, a.z - h.z) < h.r * 0.86) {
				if (a.giant) {
					h.on = false;
					this.harm(a, 4, 'hole', ev, P);
					a.stun = 1.4;
					a.s *= 0.2;
				} else {
					a.px = h.x;
					a.pz = h.z;
					this.kill(a, 'hole', ev, P);
				}
			}
		if (a.kind === BLOCK && a.st === 'hunt' && !a.giant && live) {
			const ah = -((a.x - P.x) * Math.sin(P.chi) + (a.z - P.z) * Math.cos(P.chi));
			if (ah > 4 && ah < 24 && !c.boost) a.s = Math.max(v * 0.6, a.s - 30 * dt);
		}
	}
	// metal on metal. Whoever is going faster into the other one comes off better
	touch(P, { ev, boost }) {
		const pf = [-Math.sin(P.yaw), -Math.cos(P.yaw)];
		for (const a of this.a) {
			if (!this.here(a) || Math.abs(a.y - P.y) > 2.2 * a.size) continue;
			const af = [-Math.sin(a.yaw), -Math.cos(a.yaw)],
				w = this.wall > 0 ? 0.9 : 0;
			let best = 0,
				nx = 0,
				nz = 0;
			if (Math.hypot(a.x - P.x, a.z - P.z) > 4.6 + 3 * a.size) continue;
			for (const i of [-1.25, 1.25])
				for (const j of [-1.25, 1.25]) {
					const dx = P.x + pf[0] * i - a.x - af[0] * j * a.size,
						dz = P.z + pf[1] * i - a.z - af[1] * j * a.size,
						D = Math.hypot(dx, dz) || 0.01,
						o = 1.02 * (1 + a.size) + w - D;
					if (o > best) {
						best = o;
						nx = dx / D;
						nz = dz / D;
					}
				}
			if (!best) continue;
			const avx = af[0] * a.s + a.kx,
				avz = af[1] * a.s + a.kz,
				ca = avx * nx + avz * nz,
				cp = -(P.vx * nx + P.vz * nz),
				push = a.giant ? 0.8 : 0.35;
			a.x -= nx * best * (1 - push);
			a.z -= nz * best * (1 - push);
			if (!w) {
				P.x += nx * best * push;
				P.z += nz * best * push;
			}
			if (a.hit > 0) continue;
			a.hit = 0.55;
			const vr = ca + cp;
			if (w) {
				this.harm(a, 4, 'wall', ev, P);
				this.shove(a, -nx, -nz, 16, 1);
				continue;
			}
			if (vr < 1.5) {
				a.hit = 0.1;
				continue;
			}
			const mx = (P.x + a.x) / 2,
				mz = (P.z + a.z) / 2;
			this.fx.sparks(mx, P.y + 0.6, mz, 14 + Math.min(20, vr), P.vx, P.vz);
			if (boost && cp > 16) {
				this.harm(a, a.giant ? 3 : 4, 'boost', ev, P);
				if (this.alive(a)) this.shove(a, -nx, -nz, 20, 1.1);
				continue;
			}
			if (cp > 13 && ((cp > ca + 5 && a.st !== 'ram' && a.st !== 'charge') || a.stun > 0)) {
				this.shove(a, -nx, -nz, 7 + cp * 0.45, 1.2);
				this.harm(a, cp > 26 ? 2 : 1, 'slam', ev, P);
				ev('slam', a, cp);
			} else if (this.safe > 0 || a.un > 0.1 || a.st === 'hunt')
				this.shove(a, -nx, -nz, 12, 0.8); /* you have only just been hit, or never had a chance to see it */
			else {
				const head = a.st === 'charge';
				this.safe = 1;
				ev('rammed', a, vr * (head || a.st === 'ram' || a.giant ? 1 : 0.55), nx, nz);
				this.shove(a, -nx, -nz, head ? 16 : 7, head ? 1.2 : 0.5);
				if (head) {
					a.s *= 0.25;
					this.harm(a, 1, 'slam', ev, P);
				}
			}
		}
		for (const h of this.holes)
			if (h.on && h.foe && h.t > 0.5 && !P.air && Math.hypot(P.x - h.x, P.z - h.z) < h.r + 0.5) {
				h.on = false;
				ev('trap', h);
			}
	}
	pick(dt, { P, ev }) {
		for (const c of this.crates) {
			if (!c.on) {
				if ((c.t -= dt) <= 0) this.spot(c, P, 55, 135);
				continue;
			}
			c.age += dt;
			const D = Math.hypot(c.x - P.x, c.z - P.z);
			if (D > 175 || (D > 80 && (c.x - P.x) * Math.sin(P.chi) + (c.z - P.z) * Math.cos(P.chi) > 60)) {
				/* left behind, so it turns up again in front */ this.spot(c, P, 60, 140);
				continue;
			}
			if (D < 2.9 && P.y - this.ground(c.x, c.z) < 3) {
				c.on = false;
				c.t = 2.5;
				this.got++;
				if (!this.item && this.roll <= 0) this.roll = 0.75;
				ev('crate', c);
			}
		}
		for (const c of this.cells) {
			if (!c.on) {
				if ((c.t -= dt) <= 0) this.spot(c, P, 60, 140);
				continue;
			}
			c.age += dt;
			const D = Math.hypot(c.x - P.x, c.z - P.z);
			if (D > 175 || (D > 80 && (c.x - P.x) * Math.sin(P.chi) + (c.z - P.z) * Math.cos(P.chi) > 60)) {
				/* left behind, so it turns up again in front */ this.spot(c, P, 60, 140);
				continue;
			}
			if (D < 2.9 && P.y - this.ground(c.x, c.z) < 3) {
				c.on = false;
				c.t = 4;
				ev('cell', c);
			}
		}
	}
	// the closest one, with a preference for what is in front of you and nothing already on its way to it
	near(P, reach, skip) {
		let b = null,
			s = 1e9;
		for (const a of this.a) {
			if (!this.here(a)) continue;
			const dx = a.x - P.x,
				dz = a.z - P.z,
				D = Math.hypot(dx, dz);
			if (D > reach) continue;
			const ah = -(dx * Math.sin(P.chi) + dz * Math.cos(P.chi)) / (D || 1),
				q =
					D * (1.15 - 0.25 * ah) +
					(skip && this.rk.some(r => r.on && r.a === a) && a.hp <= 3 ? 70 : 0) +
					(a.ice > 0 ? 60 : 0);
			if (q < s) {
				s = q;
				b = a;
			}
		}
		return b;
	}
	// use what you are holding. Returns its name, or null when there is nothing to use
	fire(P, ev) {
		const k = this.item;
		if (!k || this.cool > 0) return null;
		this.cool = k === 'rocket' ? 0.34 : 0.2;
		if (k === 'rocket') {
			if (this.rise < 0.55) {
				this.cool = 0;
				this.queue = 1;
				return null;
			}
			const r = this.rk.find(r => !r.on);
			if (!r) return null;
			const a = this.near(P, 230, true),
				m = this.muzzle;
			V.set(Math.sin(this.aim), 0.12, Math.cos(this.aim)).normalize();
			Object.assign(r, {
				on: true,
				a,
				t: 0,
				x: m.x,
				y: m.y,
				z: m.z,
				dx: V.x,
				dy: V.y,
				dz: V.z,
				v: 46 + P.speed,
				puff: 0,
			});
			this.kick = 1;
			for (let i = 0; i < 5; i++)
				this.fx.smoke.emit({
					x: m.x - V.x * 1.3,
					y: m.y,
					z: m.z - V.z * 1.3,
					gy: m.y - 2,
					vx: P.vx * 0.8 - V.x * R(4, 12),
					vy: R(-0.5, 1.5),
					vz: P.vz * 0.8 - V.z * R(4, 12),
					drag: 1.6,
					s: 0.2,
					gs: 1.5,
					life: R(0.25, 0.5),
					a: 0.26,
					col: [0.95, 0.95, 0.98],
				});
		}
		if (k === 'wave') {
			for (const a of this.a)
				if (this.alive(a)) {
					const D = Math.hypot(a.x - P.x, a.z - P.z);
					if (D < 17 * Math.max(1, a.size * 0.8)) {
						this.harm(a, 5, 'pulse', ev, P);
						if (this.alive(a)) this.shove(a, a.x - P.x, a.z - P.z, 24, 1.4);
					} else if (D < 36) this.shove(a, a.x - P.x, a.z - P.z, 24, 1.3);
				}
			for (const h of this.holes) if (h.foe && Math.hypot(h.x - P.x, h.z - P.z) < 30) h.on = false;
		}
		if (k === 'bomb') {
			const b = this.bombs.find(b => !b.on) || this.bombs[0],
				a = this.near(P, 60),
				t = 0.62;
			let x = P.x + P.vx * t - Math.sin(P.chi) * 26,
				z = P.z + P.vz * t - Math.cos(P.chi) * 26;
			if (a) {
				x = a.x + (-Math.sin(a.yaw) * a.s + a.kx) * t;
				z = a.z + (-Math.cos(a.yaw) * a.s + a.kz) * t;
			}
			const y0 = P.y + 1.5,
				y1 = this.ground(x, z) + 0.4;
			Object.assign(b, { on: true, t: 0, T: t, x0: P.x, y0, z0: P.z, x, y: y1, z, up: 3.4 });
		}
		if (k === 'hole') {
			const h = this.holes.slice(0, NH / 2).find(h => !h.on) || this.holes[0];
			Object.assign(h, {
				on: true,
				x: P.x - Math.sin(P.chi) * (34 + P.speed * 0.7),
				z: P.z - Math.cos(P.chi) * (34 + P.speed * 0.7),
				r: 6.4,
				t: 0,
				life: 26,
				foe: false,
			});
		}
		if (k === 'wall') this.wall = 8;
		if (k === 'lag') {
			this.lag = 6;
			this.jerk = 0;
		}
		if (--this.n <= 0) this.item = null;
		return k;
	}
	boom(x, y, z, a, ev, P) {
		ev('boom', { x, y, z });
		for (let i = 0; i < 16; i++)
			this.fx.fire.emit({
				x,
				y,
				z,
				vx: R(-13, 13),
				vy: R(1, 13),
				vz: R(-13, 13),
				g: 13,
				drag: 0.8,
				life: R(0.35, 0.9),
				s: R(0.1, 0.3),
				col: i % 3 ? [13, 5.5, 1.3] : [5, 8, 0.8],
			});
		this.fx.fire.emit({ x, y: y + 0.4, z, life: 0.16, s: 5.5, a: 1.3, col: [7, 3.6, 1.3] });
		for (let i = 0; i < 7; i++)
			this.fx.smoke.emit({
				x: x + R(-1, 1),
				y,
				z: z + R(-1, 1),
				gy: y - 1,
				vx: R(-4, 4),
				vy: R(1, 5),
				vz: R(-4, 4),
				drag: 1.6,
				s: 1,
				gs: 4.2,
				life: R(0.8, 1.6),
				a: 0.42,
				col: [0.3, 0.3, 0.33],
				fire: 0.7,
			});
		for (const b of this.a)
			if (this.alive(b)) {
				const dx = b.x - x,
					dz = b.z - z,
					D = Math.hypot(dx, dz);
				if (b === a) {
					this.shove(b, dx, dz, 12, 1);
					this.harm(b, 3, 'rocket', ev, P);
				} else if (D < 7) {
					this.shove(b, dx, dz, 15, 1.1);
					this.harm(b, 1, 'rocket', ev, P);
				}
			}
	}
	fly(dt, P, ev) {
		for (const r of this.rk)
			if (r.on) {
				r.t += dt;
				const a = r.a;
				if (a && !this.alive(a)) r.a = this.near(P, 230, true);
				if (r.a) {
					const t = r.a,
						D = Math.hypot(t.x - r.x, t.z - r.z),
						l = Math.min(0.5, D / r.v);
					V.set(
						t.x + (-Math.sin(t.yaw) * t.s + t.kx) * l - r.x,
						t.y + 0.7 - r.y,
						t.z + (-Math.cos(t.yaw) * t.s + t.kz) * l - r.z
					).normalize();
					const k = 1 - Math.exp(-dt * (4 + r.t * 16));
					r.dx += (V.x - r.dx) * k;
					r.dy += (V.y - r.dy) * k;
					r.dz += (V.z - r.dz) * k;
					const q = Math.hypot(r.dx, r.dy, r.dz) || 1;
					r.dx /= q;
					r.dy /= q;
					r.dz /= q;
				}
				r.v = Math.min(150, r.v + dt * 90);
				const n = Math.ceil((r.v * dt) / 1.5);
				let done = r.t > 3;
				for (let i = 0; i < n && !done; i++) {
					const s = (r.v * dt) / n;
					r.x += r.dx * s;
					r.y += r.dy * s;
					r.z += r.dz * s;
					if (r.a && Math.hypot(r.a.x - r.x, r.a.y + 0.6 - r.y, r.a.z - r.z) < 1.9 * r.a.size) done = true;
					if (r.t > 0.12 && r.y < this.ground(r.x, r.z) + 0.1) {
						if (r.a && r.t < 2.4) {
							r.y = this.ground(r.x, r.z) + 0.35;
							r.dy = Math.max(r.dy, 0.05);
						} else done = true;
					}
				}
				r.puff += dt * 90;
				while (r.puff > 1) {
					r.puff--;
					const b = Math.random() * r.v * dt;
					this.fx.fire.emit({
						x: r.x - r.dx * (0.5 + b),
						y: r.y - r.dy * b,
						z: r.z - r.dz * (0.5 + b),
						life: 0.16,
						s: 0.22,
						col: [12, 6, 1.6],
					});
					if (Math.random() < 0.6)
						this.fx.smoke.emit({
							x: r.x - r.dx * (0.8 + b),
							y: r.y,
							z: r.z - r.dz * (0.8 + b),
							gy: r.y - 3,
							vx: R(-0.6, 0.6),
							vy: R(0, 0.8),
							vz: R(-0.6, 0.6),
							s: 0.22,
							gs: 1.5,
							life: R(0.5, 1),
							a: 0.34,
							col: [0.92, 0.92, 0.95],
						});
				}
				if (done) {
					r.on = false;
					this.boom(
						r.x,
						Math.max(r.y, this.ground(r.x, r.z) + 0.3),
						r.z,
						r.a && Math.hypot(r.a.x - r.x, r.a.z - r.z) < 5 ? r.a : null,
						ev,
						P
					);
				}
			}
		for (const b of this.bombs)
			if (b.on) {
				b.t += dt;
				if (b.t >= b.T) {
					b.on = false;
					this.fa = [b.x, this.ground(b.x, b.z), b.z];
					this.ft = 0;
					ev('glitch', b);
					for (const a of this.a)
						if (this.alive(a) && Math.hypot(a.x - b.x, a.z - b.z) < 15 && a.ice <= 0) {
							a.ice = R(1.1, 1.5);
							a.st = 'hunt';
							a.cool = 2;
						}
				}
			}
		for (const h of this.holes) if (h.on && (h.t += dt) > h.life) h.on = false;
	}
	// up through the roof when he has the launcher, back inside when it is empty
	arlo(dt, P) {
		const armed = this.item === 'rocket' && this.roll <= 0;
		this.armed = armed ? 0.55 : Math.max(0, this.armed - dt);
		this.rise += ((this.armed > 0 ? 1 : 0) - this.rise) * (1 - Math.exp(-dt * (this.armed > 0 ? 9 : 7)));
		this.kick *= Math.exp(-dt * 7);
		this.tgt = armed ? this.near(P, 230, true) : null;
		const to = this.tgt ? Math.atan2(this.tgt.x - P.x, this.tgt.z - P.z) : P.yaw + Math.PI;
		this.aim += wrapA(to - this.aim) * Math.min(1, dt * 11);
	}
	// ---------- drawing ----------
	draw(dt, cam, P, armed = true) {
		const time = this.t,
			r = this.rec;
		for (const a of this.a) {
			const o = a.i * 20;
			if (a.on) {
				const lagged = a.sx != null,
					x = (lagged ? a.sx : a.x) + (a.ice > 0 ? a.jx : 0),
					z = (lagged ? a.sz : a.z) + (a.ice > 0 ? a.jz : 0),
					y = lagged ? a.sy : a.y,
					w = lagged ? a.sw : a.yaw,
					s = Math.sin(w),
					c = Math.cos(w),
					q = 1.4 * a.size;
				let pit = 0,
					rol = 0;
				if (a.st === 'fall') pit = -a.t * 1.3;
				else if (a.st !== 'burst') {
					pit = a.air
						? T.clamp(a.vy * 0.02, -0.3, 0.3)
						: Math.atan2(this.ground(x - s * q, z - c * q) - this.ground(x + s * q, z + c * q), 2 * q);
					rol = a.air
						? 0
						: Math.atan2(
								this.ground(x + c * q * 0.6, z - s * q * 0.6) -
									this.ground(x - c * q * 0.6, z + s * q * 0.6),
								1.2 * q
							);
				}
				a.p2 = (a.p2 ?? pit) + (T.clamp(pit, -1.6, 0.8) - (a.p2 ?? pit)) * Math.min(1, dt * 14 + (dt ? 0 : 1));
				a.r2 = (a.r2 ?? rol) + (T.clamp(rol, -0.6, 0.6) - (a.r2 ?? rol)) * Math.min(1, dt * 14 + (dt ? 0 : 1));
				E.set(a.p2, w, a.r2 + a.bank + (a.st === 'burst' || a.st === 'fall' ? a.spin : 0), 'YXZ');
				M.compose(V.set(x, y, z), Q.setFromEuler(E), S.setScalar(a.size));
				M.toArray(r, o);
			}
			if (a.hid && a.on && a.st === 'gone') M.copy(Z).toArray(r, o);
			r[o + 15] = a.on && !(a.hid && a.st === 'gone') ? 1 : 0;
			r[o + 16] = a.roll || 0;
			r[o + 17] = a.on ? a.code : 1;
			r[o + 18] = a.flare || 0;
			r[o + 19] = a.kind || 0;
		}
		this.agents.put(r, 0, CAP);
		if (cam) {
			for (const a of this.a) {
				const D = Math.hypot(a.x - cam.position.x, a.z - cam.position.z),
					k = this.here(a) && a.st === 'charge' ? T.smooth(45, 120, D) : 0;
				if (k < 0.01) {
					this.mark.setMatrixAt(a.i, Z);
					continue;
				}
				this.mark.setMatrixAt(
					a.i,
					M.compose(
						V.set(a.x, a.y, a.z),
						Q.setFromEuler(E.set(0, Math.atan2(cam.position.x - a.x, cam.position.z - a.z), 0)),
						S.set(Math.max(0.8, D / 120) * k, 0.6 + 0.4 * k, 1)
					)
				);
				this.mark.setColorAt(a.i, HUE[a.kind].clone().multiplyScalar(1.15));
			}
			this.mark.instanceMatrix.needsUpdate = true;
			this.mark.instanceColor.needsUpdate = true;
		}
		if (cam) {
			for (const a of this.a)
				for (const s of [0, 1]) {
					const i = a.i * 2 + s;
					if (!this.here(a) || a.st === 'fall') {
						this.eyes.setMatrixAt(i, Z);
						continue;
					}
					const fx_ = -Math.sin(a.yaw),
						fz = -Math.cos(a.yaw),
						l = (s ? 0.74 : -0.74) * a.size,
						f = 2.2 * a.size;
					V.set(a.x + fx_ * f - fz * l, a.y + 0.72 * a.size, a.z + fz * f + fx_ * l);
					const dx = cam.position.x - V.x,
						dy = cam.position.y - V.y,
						dz = cam.position.z - V.z,
						D = Math.hypot(dx, dy, dz) || 1,
						face = T.smooth(0.15, 0.75, (dx * fx_ + dz * fz) / D) * (1 - a.code * 0.7);
					V.x += (dx / D) * 0.25;
					V.y += (dy / D) * 0.25;
					V.z += (dz / D) * 0.25;
					this.eyes.setMatrixAt(
						i,
						M.compose(
							V,
							cam.quaternion,
							S.setScalar(face < 0.01 ? 0 : Math.max(0.55, D * 0.034) * a.size * (1 + a.flare * 0.5))
						)
					);
					const k = face * T.mix(1.2, 7, T.smooth(12, 120, D)) * (1 + a.flare * 0.6);
					this.eyes.setColorAt(i, HUE[a.kind].clone().multiplyScalar(k));
				}
			this.eyes.instanceMatrix.needsUpdate = true;
			this.eyes.instanceColor.needsUpdate = true;
		}
		this.crates.forEach((c, i) => {
			if (!c.on) {
				for (const m of this.mC) m.setMatrixAt(i, Z);
				return;
			}
			const y = this.ground(c.x, c.z),
				k = Math.min(1, c.age * 2.5),
				w = Math.sin(time * 2.1 + i);
			this.mC[0].setMatrixAt(
				i,
				M.compose(
					V.set(c.x, y + 1.25 + w * 0.12, c.z),
					Q.setFromEuler(E.set(0.45, time * 1.2 + i, 0.35)),
					S.setScalar(1.35 * k)
				)
			);
			this.mC[3].setMatrixAt(i, M);
			const f = cam ? Math.atan2(cam.position.x - c.x, cam.position.z - c.z) : 0;
			this.mC[1].setMatrixAt(i, M.compose(V.set(c.x, y, c.z), Q.setFromEuler(E.set(0, f, 0)), S.set(k, k, k)));
			this.mC[2].setMatrixAt(i, M.compose(V.set(c.x, y + 0.12, c.z), Q.identity(), S.setScalar(k)));
		});
		this.cells.forEach((c, i) => {
			if (!c.on) {
				for (const k of [0, 1]) this.mB[0].setMatrixAt(i * 2 + k, Z);
				this.mB[1].setMatrixAt(i, Z);
				return;
			}
			const y = this.ground(c.x, c.z),
				f = P ? Math.atan2(P.x - c.x, P.z - c.z) : 0,
				g = Math.min(1, c.age * 2.5);
			Q.setFromEuler(E.set(-0.18, f, 0, 'YXZ'));
			for (const k of [0, 1]) {
				const w = Math.sin(time * 4.2 - k * 1.1 + i);
				this.mB[0].setMatrixAt(
					i * 2 + k,
					M.compose(V.set(c.x, y + 0.95 + k * 0.52 + w * 0.06, c.z), Q, S.setScalar(g * (1.1 + w * 0.05)))
				);
			}
			this.mB[1].setMatrixAt(i, M.compose(V.set(c.x, y + 0.1, c.z), Q.identity(), S.setScalar(g)));
		});
		this.rk.forEach((b, i) => {
			if (!b.on) {
				for (const m of this.mR) m.setMatrixAt(i, Z);
				return;
			}
			M.compose(
				V.set(b.x, b.y, b.z),
				Q.setFromUnitVectors(V2.set(0, 0, 1), S.set(b.dx, b.dy, b.dz).normalize()).multiply(
					Q2.setFromAxisAngle(V2.set(0, 0, 1), b.t * 14)
				),
				S.setScalar(1.35)
			);
			for (const m of this.mR) m.setMatrixAt(i, M);
		});
		this.holes.forEach((h, i) => {
			if (!h.on) {
				this.mH.setMatrixAt(i, Z);
				return;
			}
			const e = 1.2,
				G = this.ground,
				nx = G(h.x - e, h.z) - G(h.x + e, h.z),
				nz = G(h.x, h.z - e) - G(h.x, h.z + e),
				k = Math.min(1, h.t * 5) * Math.min(1, (h.life - h.t) * 2);
			this.mH.setMatrixAt(
				i,
				M.compose(
					V.set(h.x, G(h.x, h.z) + 0.1, h.z),
					Q.setFromUnitVectors(UP, V2.set(nx, 2 * e, nz).normalize()),
					S.set(h.r * 1.12 * k, 1, h.r * 1.12 * k)
				)
			);
		});
		this.bombs.forEach((b, i) => {
			if (!b.on) {
				this.mG.setMatrixAt(i, Z);
				return;
			}
			const k = b.t / b.T;
			this.mG.setMatrixAt(
				i,
				M.compose(
					V.set(T.mix(b.x0, b.x, k), T.mix(b.y0, b.y, k) + Math.sin(k * Math.PI) * b.up, T.mix(b.z0, b.z, k)),
					Q.setFromEuler(E.set(time * 9, time * 7, 0)),
					S.setScalar(1)
				)
			);
		});
		for (const m of [...this.mC, ...this.mB, ...this.mR, this.mH, this.mG]) m.instanceMatrix.needsUpdate = true;
		{
			const k = this.ft / 1.5,
				on = k < 1 && !!this.fa;
			this.field.visible = on;
			if (on) {
				this.field.position.set(...this.fa);
				this.field.scale.setScalar(15 * (1 - (1 - Math.min(1, k * 5)) ** 3));
				this.bk.value = Math.min(1, k * 12) * (1 - k) ** 0.7;
			}
		}
		{
			const on = this.wall > 0 && !!P;
			this.shell.visible = on;
			if (on) {
				this.shell.position.set(P.x, P.y + 0.55, P.z);
				this.shell.quaternion.copy(P.q);
				this.shell.scale.set(1.95, 1.7, 3.1);
				this.wk.value = this.wall < 2 ? 0.35 + 0.65 * (Math.sin(this.wall * 22) > 0 ? 1 : 0) : 1;
			}
		}
		{
			const a = this.tgt,
				on = !!a && this.here(a) && !!cam;
			this.lock.visible = on;
			if (on) {
				this.lock.position.set(a.x, a.y + 0.8 * a.size, a.z);
				this.lock.quaternion.copy(cam.quaternion);
				const D = this.lock.position.distanceTo(cam.position);
				this.lock.scale.setScalar(
					Math.max(Math.min(3.4 * a.size, D * 0.24), D * 0.075) * (1 + 0.06 * Math.sin(time * 9))
				);
			}
		}
		this.gun.visible = this.rise > 0.03 && !!P && armed;
	}
}
