// The stretch where she makes you small. The selection box closes round the car, she drags its corner in, and forty metres of road becomes more than a kilometre.
// The car really is the size of a matchbox here: it is driven in a space of its own, where one metre is three centimetres of the world, so it handles exactly as it always does
import * as THREE from 'three/webgpu';
import {
	uniform,
	attribute,
	varying,
	float,
	vec3,
	mix,
	sin,
	pow,
	abs,
	max,
	dot,
	normalize,
	normalWorld,
	cameraPosition,
	positionWorld,
	positionGeometry,
	length,
	fract,
	step,
	uv,
	atan,
} from 'three/tsl';
import * as T from './track.js';
import { U, smoothstep, simulate } from './world.js';
export const KS = 0.03,
	{ a: A, b: B } = T.TINY;
const Z = new THREE.Matrix4().makeScale(0, 0, 0),
	M = new THREE.Matrix4(),
	Q = new THREE.Quaternion(),
	E = new THREE.Euler(),
	V = new THREE.Vector3(),
	W = new THREE.Vector3(),
	S = new THREE.Vector3(),
	UP = new THREE.Vector3(0, 1, 0),
	DOWN = new THREE.Vector3(0, -1, 0),
	RT = new THREE.Vector3(),
	UPC = new THREE.Vector3(),
	BK = new THREE.Vector3();
const GRAB = 0.55,
	DRAG = 1.15,
	HIT = 4.4;
// bear, television, tape, robot, kite, keys: how tall they are in the file, how far their feet are below the middle, how wide, and how tall they stand here
const KIND = [
	[0.61, 0.26, 0.25, 2.2],
	[0.47, 0.24, 0.22, 1.5],
	[0.53, 0.4, 0.19, 1.7],
	[0.31, 0.1, 0.18, 1.4],
	[1.19, 0.8, 0.2, 2.6],
	[0.39, 0.17, 0.15, 1.9],
];
const yawAt = d => Math.atan(-T.roadSlope(d));

// what is lying in the way. The same toys as in the verges, only now they are as big as buildings
export const LOT = { toys: [], ramps: [] };
export function layTiny() {
	const r = T.rand(77 + T.NOW.seed),
		R = (a, b) => a + r() * (b - a);
	LOT.toys.length = LOT.ramps.length = 0;
	let side = r() < 0.5 ? -1 : 1,
		last = -1;
	const toy = (d, u, big) => {
		let j = (r() * 6) | 0;
		if (j === last) j = (j + 1 + ((r() * 4) | 0)) % 6;
		last = j;
		const [h, , w, H] = KIND[j],
			s = (H * big) / h;
		LOT.toys.push({
			d,
			u,
			j,
			s,
			r: s * w * 0.92,
			ry: yawAt(d) + (r() < 0.6 ? R(-0.7, 0.7) : R(-3, 3)),
			rx: j === 4 ? R(-0.35, -0.1) : j === 5 ? R(-0.5, -0.2) : R(-0.12, 0.12),
			rz: j === 2 ? R(-0.35, 0.35) : j > 3 ? R(-0.4, 0.4) : R(-0.16, 0.16),
		});
	};
	// things to steer round and pages to jump off, down the middle
	for (let d = A + 6.5, i = 0; d < B - 3; i++, d += R(3.0, 3.8)) {
		side = -side;
		if (i % 3 === 1) {
			const s = 0.92,
				a = R(0.15, 0.185);
			LOT.ramps.push({
				d,
				u: side * R(0.1, 0.5),
				w: 1.42 * s,
				len: s * Math.cos(a),
				h: s * Math.sin(a),
				s,
				a,
				seed: (((((i / 3) | 0) * 2) % 6) + 0.02) / 6,
			});
		} else toy(d, side * R(0.1, 0.75), R(0.2, 0.36));
	}
	// and the rest of it, heaped along both sides like a street
	for (const sd of [-1, 1]) {
		for (let d = A + 3 + (sd > 0 ? 0.7 : 0); d < B - 1; d += R(1.3, 2.1)) toy(d, sd * R(2.0, 2.9), R(0.62, 1.15));
		for (let d = A + 1; d < B + 6; d += R(2.6, 4)) toy(d, sd * R(4.4, 7.4), R(0.9, 1.4));
	}
	for (const q of LOT.toys) {
		q.x = T.xOf(q.u, q.d);
		q.y = T.roadH(q.d);
	}
	for (const q of LOT.ramps) {
		q.x = T.xOf(q.u, q.d);
		q.y = T.roadH(q.d);
	}
	return {
		toys: LOT.toys.map(q => ({
			j: q.j,
			x: q.x,
			y: q.y + q.s * KIND[q.j][1] * 0.93,
			z: -q.d,
			s: q.s,
			rx: q.rx,
			ry: q.ry,
			rz: q.rz,
			keep: 1,
		})),
		pages: LOT.ramps.map(q => ({
			x: q.x,
			y: q.y + q.h / 2 - 0.012,
			z: -q.d,
			s: q.s,
			rx: -(Math.PI / 2 - q.a),
			ry: yawAt(q.d),
			rz: 0,
			seed: q.seed,
			keep: 1,
		})),
	};
}
// the ramps, felt by anything with wheels
const ramp = (x, d) => {
	let y = 0;
	for (const q of LOT.ramps) {
		const e = d - q.d + q.len / 2;
		if (e < 0 || e > q.len) continue;
		if (Math.abs(T.uOf(x, d) - T.uOf(q.x, q.d)) * T.widen(d) < q.w / 2) y = Math.max(y, (q.h * e) / q.len);
	}
	return y;
};

export class Tiny {
	constructor(scene, web, phone) {
		this.web = web;
		this.phone = phone;
		this.g = new THREE.Group();
		this.g.name = 'tiny';
		scene.add(this.g);
		this.s = { x: 0, z: 0 };
		this.raw = new THREE.Vector3();
		// grit. At this size every bit of it is a boulder, and it is what tells your eye how small you are
		{
			const n = (this.nG = phone ? 380 : 760),
				g = new THREE.IcosahedronGeometry(1, 1),
				p = g.attributes.position,
				r = T.rand(5),
				by = new Map();
			for (let i = 0; i < p.count; i++) {
				const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join();
				if (!by.has(k)) by.set(k, 0.72 + r() * 0.5);
				const q = by.get(k);
				p.setXYZ(i, p.getX(i) * q, p.getY(i) * q * 0.72, p.getZ(i) * q);
			}
			g.computeVertexNormals();
			const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.86 }),
				t = varying(attribute('sh', 'float'));
			simulate(m, { color: mix(vec3(0.1, 0.1, 0.11), vec3(0.46, 0.43, 0.39), t), emissive: vec3(0) });
			g.setAttribute(
				'sh',
				new THREE.InstancedBufferAttribute(
					Float32Array.from({ length: n }, () => r()),
					1
				)
			);
			const me = (this.mG = new THREE.InstancedMesh(g, m, n));
			me.castShadow = me.receiveShadow = true;
			me.frustumCulled = false;
			this.g.add(me);
		}
		// weeds in the cracks: a dozen blades each, taller than the car
		{
			const n = (this.nW = phone ? 90 : 190),
				r = T.rand(8),
				N = 13,
				SEG = 5,
				p = [],
				q = [],
				h = [],
				ix = [];
			for (let b = 0; b < N; b++) {
				const a = r() * 6.283,
					l = 0.5 + r() * 0.5,
					w = 0.018 + r() * 0.016,
					bend = 0.15 + r() * 0.55,
					ox = (r() - 0.5) * 0.12,
					oz = (r() - 0.5) * 0.12,
					c = Math.cos(a),
					s = Math.sin(a);
				for (let k = 0; k <= SEG; k++) {
					const t = k / SEG,
						f = bend * t * t,
						y = l * t * (1 - bend * 0.3 * t),
						ww = w * (1 - t) ** 0.7 * (t < 0.1 ? 0.7 : 1);
					for (const e of [-1, 1]) {
						p.push(ox + c * f - s * ww * e, y, oz + s * f + c * ww * e);
						q.push(-c * 0.75, 0.65, -s * 0.75);
						h.push(t);
					}
					if (k < SEG) {
						const o = b * (SEG + 1) * 2 + k * 2;
						ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
					}
				}
			}
			const g = new THREE.BufferGeometry();
			g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
			g.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3));
			g.setAttribute('sh', new THREE.Float32BufferAttribute(h, 1));
			g.setIndex(ix);
			const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide }),
				t = varying(attribute('sh', 'float')),
				al = mix(vec3(0.035, 0.075, 0.012), vec3(0.3, 0.42, 0.09), t);
			simulate(m, { color: al, emissive: al.mul(t).mul(0.22) });
			const me = (this.mW = new THREE.InstancedMesh(g, m, n));
			me.castShadow = me.receiveShadow = true;
			me.frustumCulled = false;
			this.g.add(me);
		}
		// the bar across the road that puts you back: a window's own three buttons, and the green one makes things big again
		{
			const gs = [],
				put = (g, c, q, x, y, z) => {
					g.translate(x, y, z);
					const n = g.attributes.position.count;
					g.setAttribute(
						'hue',
						new THREE.BufferAttribute(
							Float32Array.from({ length: n * 4 }, (_, i) => [...c, q][i % 4]),
							4
						)
					);
					gs.push(g.toNonIndexed());
				},
				disc = () => {
					const g = new THREE.CylinderGeometry(0.4, 0.4, 0.16, 40);
					g.rotateX(Math.PI / 2);
					return g;
				};
			put(new THREE.BoxGeometry(18, 1.15, 0.1), [0.6, 0.66, 0.8], 0, 0, 1.45, 0);
			for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.42, 2.4, 0.1), [0.6, 0.66, 0.8], 0, s * 8.8, 1.1, 0);
			put(disc(), [1.0, 0.13, 0.09], 0, -1.15, 1.45, 0);
			put(disc(), [1.0, 0.5, 0.03], 0, 0, 1.45, 0);
			put(disc(), [0.02, 0.85, 0.1], 1, 1.15, 1.45, 0);
			const n = gs.reduce((s, g) => s + g.attributes.position.count, 0),
				g = new THREE.BufferGeometry();
			for (const [k, w] of [
				['position', 3],
				['normal', 3],
				['hue', 4],
			]) {
				const a = new Float32Array(n * w);
				let o = 0;
				for (const q of gs) {
					a.set(q.attributes[k].array, o);
					o += q.attributes[k].array.length;
				}
				g.setAttribute(k, new THREE.BufferAttribute(a, w));
			}
			const m = new THREE.MeshBasicNodeMaterial({ fog: false }),
				h = varying(attribute('hue', 'vec4')),
				l = max(normalWorld.y, 0).mul(0.4).add(abs(normalWorld.z).mul(0.6)).add(0.25);
			m.colorNode = h.xyz.mul(l).mul(h.w.mul(sin(U.time.mul(60)).mul(0.9).add(2.1)).add(1));
			this.bar = new THREE.Mesh(g, m);
			this.bar.frustumCulled = false;
			this.g.add(this.bar);
		}
		// where the next blast is going to land. Blue while it looks for you, red once it has made up its mind
		{
			const g = new THREE.PlaneGeometry(2, 2);
			g.rotateX(-Math.PI / 2);
			const m = new THREE.MeshBasicNodeMaterial({
					transparent: true,
					depthWrite: false,
					blending: THREE.AdditiveBlending,
					fog: false,
					side: THREE.DoubleSide,
				}),
				p = uv().sub(0.5).mul(2),
				r = length(p),
				a = atan(p.x, p.y).div(6.2832),
				lk = (this.lock = uniform(0)),
				ch = (this.fill = uniform(0)),
				on = (this.show = uniform(0)),
				ring = smoothstep(0.05, 0.02, abs(r.sub(0.82))),
				dash = mix(step(0.42, fract(a.mul(10).add(U.time.mul(2)))), float(1), lk),
				inn = smoothstep(0.045, 0.015, abs(r.sub(mix(float(0.8), float(0.05), ch)))),
				cross = max(step(abs(p.x), 0.02), step(abs(p.y), 0.02))
					.mul(step(0.6, r))
					.mul(step(r, 1)),
				body = step(r, 0.82).mul(mix(float(0.05), float(0.34), lk.mul(ch)));
			m.colorNode = mix(vec3(0.25, 0.9, 3.6), vec3(6.5, 0.75, 0.28), lk);
			m.opacityNode = max(max(ring.mul(dash), inn.mul(lk)), max(cross, body)).mul(on);
			this.mark = new THREE.Mesh(g, m);
			this.mark.frustumCulled = false;
			this.mark.renderOrder = 7;
			this.g.add(this.mark);
		}
		{
			const g = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
			g.translate(0, -0.5, 0);
			const m = new THREE.MeshBasicNodeMaterial({
					transparent: true,
					depthWrite: false,
					blending: THREE.AdditiveBlending,
					fog: false,
					side: THREE.DoubleSide,
				}),
				f = pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))), 1.5),
				h = (this.hot = uniform(0));
			m.colorNode = mix(vec3(0.3, 1.1, 4.2), vec3(11, 2.4, 1.0), h)
				.mul(f)
				.mul(
					fract(positionGeometry.y.mul(9).add(U.time.mul(30)))
						.mul(0.35)
						.add(0.75)
				);
			this.beam = new THREE.Mesh(g, m);
			this.beam.frustumCulled = false;
			this.beam.renderOrder = 8;
			this.g.add(this.beam);
		}
		// and a column of light standing on it: from this low down you would never see a ring on the road until you were in it
		{
			const g = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true);
			g.translate(0, 0.5, 0);
			const m = new THREE.MeshBasicNodeMaterial({
					transparent: true,
					depthWrite: false,
					blending: THREE.AdditiveBlending,
					fog: false,
					side: THREE.DoubleSide,
				}),
				y = positionGeometry.y,
				lk = this.lock;
			m.colorNode = mix(vec3(0.12, 0.5, 2.2), vec3(5.2, 0.55, 0.2), lk).mul(
				mix(float(1), sin(U.time.mul(150)).mul(0.25).add(1), lk)
			);
			m.opacityNode = pow(float(1).sub(y), 1.7)
				.mul(mix(float(0.26), float(0.62), lk))
				.mul(smoothstep(0, 0.02, y).mul(0.6).add(0.4))
				.mul(this.show);
			this.col = new THREE.Mesh(g, m);
			this.col.frustumCulled = false;
			this.col.renderOrder = 7;
			this.g.add(this.col);
		}
		this.place();
		this.reset();
	}
	// the grit and the weeds are laid once and handed on up the road as you pass them
	place() {
		const r = T.rand(19 + T.NOW.seed),
			L = (this.L = 7.5);
		this.grit = Array.from({ length: this.nG }, () => {
			const e = r() < 0.4;
			return {
				a: r() * L,
				u: e ? (r() < 0.5 ? -1 : 1) * (1.3 + r() * 2.4) : (r() * 2 - 1) * 1.6,
				s: 0.0035 + r() ** 4 * (e ? 0.085 : 0.026),
				q: [r() * 6, r() * 6, r() * 6],
				c: -1,
			};
		});
		this.weed = Array.from({ length: this.nW }, () => {
			const e = r() < 0.72;
			return {
				a: r() * L,
				u: e ? (r() < 0.5 ? -1 : 1) * (1.5 + r() * 2.3) : (r() * 2 - 1) * 1.5,
				s: (e ? 0.22 : 0.06) + r() ** 2 * (e ? 0.52 : 0.12),
				q: r() * 6,
				c: -1,
			};
		});
		this.bar.position.set(T.roadX(B), T.roadH(B), -B);
		this.bar.rotation.y = yawAt(B);
	}
	strew(d0) {
		const L = this.L,
			go = (list, me, f) => {
				let any = false;
				for (let i = 0; i < list.length; i++) {
					const o = list[i],
						c = Math.ceil((d0 - 0.8 - o.a) / L);
					if (c === o.c) continue;
					o.c = c;
					any = true;
					me.setMatrixAt(i, f(o, o.a + c * L));
				}
				if (any) me.instanceMatrix.needsUpdate = true;
			};
		go(this.grit, this.mG, (o, d) =>
			M.compose(V.set(T.xOf(o.u, d), T.roadH(d) + o.s * 0.3, -d), Q.setFromEuler(E.set(...o.q)), S.setScalar(o.s))
		);
		go(this.weed, this.mW, (o, d) =>
			M.compose(
				V.set(T.xOf(o.u, d), T.roadH(d) - 0.004, -d),
				Q.setFromAxisAngle(UP, o.q),
				S.set(o.s * 0.9, o.s, o.s * 0.9)
			)
		);
	}
	reset() {
		this.clock = 0;
		for (const q of LOT.toys) q.hit = -9;
		this.k = 1;
		this.st = 'off';
		this.t = 0;
		this.hits = 0;
		this.c = null;
		this.q = null;
		this.raw.set(0, 0, 0);
		this.had = false;
		this.hide();
		this.web.free(this.web.nC);
	}
	hide() {
		this.mG.visible = this.mW.visible = false;
		this.bar.scale.setScalar(0);
		this.mark.scale.setScalar(0);
		this.beam.scale.setScalar(0);
		this.col.scale.setScalar(0);
		this.show.value = 0;
	}
	get on() {
		return this.k < 0.999 || this.st === 'grab';
	}
	get small() {
		return this.st === 'small';
	}
	// where a point near the car really is, and how big things thrown up by it should be
	floor(x, d, S0) {
		return T.solidAt(x, d, S0) + ramp(x, d);
	}

	// drive one frame in the car's own space
	drive(P, S0, run) {
		const k = this.k,
			s = this.s,
			ax = P.x - k * s.x,
			az = P.z - k * s.z,
			ay = P.gy,
			sm = v => (v - ay) / k,
			big = v => ay + v * k,
			evs = [],
			b = P.charge;
		P.x = s.x;
		P.z = s.z;
		P.y = sm(P.y);
		P.gy = 0;
		P.peak = sm(P.peak);
		P.b = 0;
		const st = {
			ground: (x, d) => (this.floor(ax + k * x, k * d - az, S0) - ay) / k,
			off: (x, z) => {
				const wx = ax + k * x,
					d = -(az + k * z);
				return T.smooth(7.0, 7.7, Math.abs(T.uOf(wx, d)) * T.widen(d));
			},
			tiny: true,
		};
		run(st, (...e) => evs.push(e));
		s.x = P.x;
		s.z = P.z;
		P.x = ax + k * s.x;
		P.z = az + k * s.z;
		P.y = big(P.y);
		P.gy = big(P.gy);
		P.peak = big(P.peak);
		let d = (P.d = -P.z),
			u = T.uOf(P.x, d);
		// the verge is a jungle. It lets you in a little way and then turns you back
		if (Math.abs(u) > 8.1) {
			const sd = Math.sign(u);
			P.x = T.xOf(sd * 8.1, d);
			u = sd * 8.1;
			const e = yawAt(d) - P.chi,
				w = Math.atan2(Math.sin(e), Math.cos(e));
			P.chi += (w + sd * 0.1) * 0.1;
			P.s *= 0.985;
		}
		// whatever is lying about is solid now
		if (this.st === 'small')
			for (const q of LOT.toys) {
				const dx = P.x - q.x,
					dz = P.z + q.d,
					l = Math.hypot(dx, dz),
					m = q.r + 1.15 * k;
				if (l < m && P.y - q.y < q.s * 0.8) {
					P.x = q.x + (dx / l) * m;
					P.z = -q.d + (dz / l) * m;
					P.d = -P.z;
					const into = -(P.vx * dx + P.vz * dz) / l;
					if (into > 3 && this.bump <= 0 && !(this.clock - q.hit < 2.5)) {
						this.bump = 0.7;
						q.hit = this.clock;
						const away = Math.atan2(-dx, -dz),
							e = Math.atan2(
								Math.sin(yawAt(q.d) + (P.x > q.x ? -0.5 : 0.5) - P.chi),
								Math.cos(yawAt(q.d) + (P.x > q.x ? -0.5 : 0.5) - P.chi)
							);
						P.s *= Math.max(0.55, 1 - into * 0.009);
						P.chi += e * 0.7;
						this.ev('toy', Math.min(1, into / 45));
					} else P.chi += (P.x > q.x ? -1 : 1) * 0.03;
				}
			}
		P.u = T.uOf(P.x, P.d);
		P.safe = P.d;
		for (const e of evs) this.said(e);
	}
	// a stone your own size breaks up when you go through it
	crumbs(P) {
		const k = this.k;
		if ((P.y - P.gy) / k > 1.5) return;
		for (let i = 0; i < this.nG; i++) {
			const o = this.grit[i];
			if (o.s < 0.011 || o.c < 0 || o.gone === o.c) continue;
			const d = o.a + o.c * this.L;
			if (Math.abs(d - P.d) > 0.16) continue;
			const x = T.xOf(o.u, d);
			if (Math.hypot(x - P.x, d - P.d) < o.s * 0.8 + 1.5 * k) {
				o.gone = o.c;
				this.mG.setMatrixAt(i, Z);
				this.mG.instanceMatrix.needsUpdate = true;
				this.ev('stone', { x, y: P.gy, z: -d, s: o.s / k });
			}
		}
	}
	scale(P, k) {
		const f = k / this.k;
		P.y = P.gy + (P.y - P.gy) * f;
		P.peak = P.gy + (P.peak - P.gy) * f;
		this.k = k;
	}
	at(d, u) {
		return V.set(T.xOf(u, d), T.solidAt(T.xOf(u, d), d, this.S0), -d);
	}

	// c: P, G, cam, S0, live, ev(name, a), said(event), agents
	update(dt, c) {
		const { P, G, cam, web } = Object.assign(this, { S0: c.S0, ev: c.ev, said: c.said }) && c,
			w = this.web;
		this.bump = (this.bump || 0) - dt;
		this.clock = (this.clock || 0) + dt;
		if (this.on && (P.d < A - 130 || P.d > B + 90)) {
			const g = Math.min(G.gap, 150);
			this.reset();
			G.front = P.d - g;
			return;
		} // set down somewhere else
		if (this.st === 'off') {
			if (c.live && !this.had && P.d > A - Math.max(30, P.speed * 0.92) && P.d < A + 12) {
				/* sooner if you are going faster, so you always end up small in the same place */ this.st = 'grab';
				this.t = 0;
				this.had = true;
				this.clear(c.agents, G);
				this.mG.visible = this.mW.visible = true;
				for (const o of [...this.grit, ...this.weed]) o.c = -1;
				this.ev('grab');
			} else return;
		}
		this.t += dt;
		const t = this.t,
			k0 = this.k;
		this.strew(P.d);
		if (this.st === 'grab') {
			if (P.d > A + 1) this.t += dt * 2;
			else if (this.t > GRAB && A - P.d > P.speed * 0.5) this.t -= dt * 0.4;
			const q = T.clamp((t - GRAB) / DRAG),
				e = q * q * (3 - 2 * q),
				k = Math.exp(Math.log(KS) * e);
			if (t >= GRAB && t - dt < GRAB) {
				this.ev('shrink');
			}
			if (q > 0) this.scale(P, k);
			this.select(P, cam, t, q);
			if (q >= 1) {
				this.scale(P, KS);
				this.st = 'small';
				this.t = 0;
				this.raise(P);
			}
		} else if (this.st === 'small') {
			this.crumbs(P);
			w.bk.value = 0;
			if (t < 0.5) this.fly(P, cam, t);
			else w.lift(2);
			if (P.d > B) {
				this.st = 'grow';
				this.t = 0;
				this.ev('grow');
				this.mark.scale.setScalar(0);
				this.beam.scale.setScalar(0);
				this.col.scale.setScalar(0);
				this.q = null;
			}
		} else if (this.st === 'grow') {
			const q = T.clamp(t / 0.95),
				k = Math.exp(Math.log(KS) * (1 - T.smooth(0, 1, q))) * (1 + 0.05 * Math.sin(q * Math.PI) * q);
			this.scale(P, q >= 1 ? 1 : k);
			w.bk.value = (1 - q) * 0.9;
			this.boxed(P, cam, 1.12 + q * 0.5);
			if (q >= 1) {
				this.st = 'done';
				w.bk.value = 0;
				this.ev('big');
			}
		}
		if (k0 !== this.k) G.front = P.d - G.gap * this.k;
		this.bar.scale.setScalar(this.st === 'done' ? 0 : T.smooth(0.35, 0.06, this.k));
		if (this.st === 'grow') this.bar.scale.setScalar(T.smooth(0.8, 0.3, this.k));
		this.boss(dt, P, c);
		if (this.st === 'done' && !this.c) {
			this.hide();
			this.st = 'off';
		}
	}
	// ---------- her pointer and the box ----------
	frame_(cam) {
		RT.set(1, 0, 0).applyQuaternion(cam.quaternion);
		UPC.set(0, 1, 0).applyQuaternion(cam.quaternion);
		BK.set(0, 0, 1).applyQuaternion(cam.quaternion);
	}
	boxed(P, cam, z) {
		const w = this.web,
			k = this.k,
			a = 2.75 * k * z,
			b = 1.95 * k * z;
		this.frame_(cam);
		w.bs.value.set(2.75, 1.95);
		w.box.position.set(P.x, P.y + 0.72 * k, P.z).addScaledVector(BK, 2.7 * k);
		w.box.quaternion.copy(cam.quaternion);
		w.box.scale.set(a, b, 1);
		return [a, b];
	}
	select(P, cam, t, q) {
		const w = this.web,
			z = t < GRAB ? 1.0 + 1.5 * (1 - T.smooth(0, GRAB * 0.7, t)) : 1.0 + 0.3 * Math.sin(q * Math.PI),
			[a, b] = this.boxed(P, cam, z);
		w.bk.value = T.smooth(0, 0.2, t);
		const f = (1 - T.smooth(0, GRAB * 0.75, t)) * 7,
			s = this.k;
		V.copy(w.box.position)
			.addScaledVector(RT, a / 2 + f)
			.addScaledVector(UPC, b / 2 + f * 0.5);
		w.aim(2, V.x, V.y, V.z, (t > GRAB ? 0.92 : 1.1) * T.mix(1, s, 0.97), cam.quaternion);
	}
	fly(P, cam, t) {
		this.frame_(cam);
		const f = t * t * 9 * this.k * 10;
		V.set(P.x, P.y + 0.02, P.z)
			.addScaledVector(RT, 0.04 + f * 0.4)
			.addScaledVector(UPC, 0.03 + f * 0.5);
		this.web.aim(2, V.x, V.y, V.z, 0.09 + f * 0.4, cam.quaternion);
	}

	// ---------- the crawler that waits for you ----------
	raise(P) {
		this.c = {
			on: true,
			fresh: true,
			d: P.d + 10,
			u: 0,
			y: T.roadH(P.d + 10),
			s: 0.92,
			st: 'come',
			t: 0,
			n: 0,
			flat: 1,
			feet: Array.from({ length: 8 }, () => ({
				p: new THREE.Vector3(),
				a: new THREE.Vector3(),
				b: new THREE.Vector3(),
				t: 1,
			})),
			look: new THREE.Vector3(P.x, P.y, P.z),
			pt: new THREE.Vector3(),
		};
		this.ev('boss');
	}
	boss(dt, P, x) {
		const c = this.c;
		if (!c) return;
		c.t += dt;
		const k = this.k,
			w = this.web,
			tall = x.cam.aspect < 1,
			s = c.s,
			was = c.d;
		let v = 0;
		if (c.st === 'flat') {
			c.flat = Math.max(0.05, c.flat - dt * 9);
			if (c.t > 0.1) {
				this.c = null;
				w.free(w.nC);
				return;
			}
		} else if (this.st === 'grow') {
			c.u += (P.u - c.u) * Math.min(1, dt * 6);
			c.d += 1.4 * dt;
			if (P.d > c.d - 2.0 * k - 0.2) {
				c.st = 'flat';
				c.t = 0;
				this.ev('squash', { x: T.xOf(c.u, c.d), y: c.y, z: -c.d });
			}
		} else {
			const to = P.d + (tall ? 3.9 : 3.3) + Math.sin(c.t * 0.7) * 0.2;
			v = -P.vz * k;
			c.d += v * dt;
			c.d += (to - c.d) * Math.min(1, dt * (c.st === 'come' ? 1.7 : 2.4));
			const side = P.u + Math.sin(this.t * 0.8) * 0.45;
			c.u += (T.clamp(side, -1.2, 1.2) - c.u) * Math.min(1, dt * 1.1);
		}
		const X = T.xOf(c.u, c.d),
			chi = yawAt(c.d),
			mv = Math.max(0.1, (c.d - was) / Math.max(dt, 0.001)),
			jolt = (c.kick = (c.kick || 0) * Math.exp(-dt * 9));
		c.look.lerp(V.set(P.x, P.y, P.z), Math.min(1, dt * 8));
		const yaw = Math.atan2(-(c.look.x - X), -(c.look.z + c.d));
		c.y += (this.floor(X, c.d, this.S0) - c.y) * Math.min(1, dt * 9);
		const y = c.y + (s * 1.12 + Math.sin(c.t * 3) * 0.02 * s + jolt * 0.25) * c.flat;
		w.pose(c, w.nC, {
			x: X,
			y,
			z: -c.d,
			yaw,
			tilt: -0.16 - jolt * 0.5,
			s,
			flat: c.flat,
			mx: -Math.sin(chi) * mv,
			mz: -Math.cos(chi) * mv,
			lead: Math.min(0.4, (0.5 * s) / mv),
			step: this.st === 'grow' ? 0.09 : 0.2,
			dt,
			g: (a, b) => this.floor(a, b, this.S0),
		});
		for (const f of c.feet) {
			if (f.t >= 1 && f.was < 1 && this.st === 'small' && c.st !== 'flat')
				this.ev('step', { x: f.p.x, y: f.p.y, z: f.p.z, d: Math.hypot(f.p.x - P.x, f.p.z - P.z) / k });
			f.was = f.t;
		}
		this.eye = (this.eye || new THREE.Vector3()).set(
			X - Math.sin(yaw) * 0.4 * s,
			y - 0.16 * s,
			-c.d - Math.cos(yaw) * 0.4 * s
		);
		// look, lock, blast
		if (this.st !== 'small') return;
		const q = this.q,
			end = P.d > B - 150 * k;
		if (!q) {
			this.mark.scale.setScalar(0);
			this.beam.scale.setScalar(0);
			this.col.scale.setScalar(0);
			this.show.value = 0;
			if (c.t > (c.n ? 1.35 : 1.2) && !end && x.live) {
				this.q = {
					t: 0,
					st: 'aim',
					p: new THREE.Vector3(P.x, P.gy, P.z),
					lead: Math.max(1.35, 1.6 - c.n * 0.08),
					/* the car needs about .7 s of steering to get clear of it: the rest is for you to notice */ take: 1.0,
				};
				this.ev('charge', this.q.take + this.q.lead);
			}
			return;
		}
		q.t += dt;
		const h = q.st === 'aim' ? q.lead : Math.max(0, q.lead - q.t); // where you will be when it fires, if you do nothing
		if (q.st === 'aim') {
			const e = Math.min(1, dt * 9),
				px = P.x + P.vx * k * h,
				pz = P.z + P.vz * k * h;
			q.p.x += P.vx * k * dt;
			q.p.z += P.vz * k * dt;
			q.p.x += (px - q.p.x) * e;
			q.p.z += (pz - q.p.z) * e;
			this.lock.value = 0;
			this.fill.value = 0;
			if (q.t > q.take) {
				q.st = 'lock';
				q.t = 0;
				q.p.x = px;
				q.p.z = pz;
				this.ev('lock');
			}
		} else if (q.st === 'lock') {
			this.lock.value = 1;
			this.fill.value = q.t / q.lead;
			if (q.t >= q.lead) {
				q.st = 'fire';
				q.t = 0;
				c.n++;
				c.kick = 1;
				const d = Math.hypot(P.x - q.p.x, P.z - q.p.z) / k,
					hit = d < HIT && (P.y - P.gy) / k < 4;
				this.hits += hit;
				this.ev('blast', { x: q.p.x, y: q.p.y, z: q.p.z, d, hit });
			}
		} else if (q.t > 0.34) {
			this.q = null;
			c.t = 0;
			return;
		}
		q.p.y = this.floor(q.p.x, -q.p.z, this.S0);
		const f = q.st === 'fire' ? 1 - q.t / 0.34 : 0,
			sl = (T.roadH(-q.p.z + 0.3) - T.roadH(-q.p.z - 0.3)) / 0.6;
		this.mark.position.copy(q.p);
		this.mark.position.y += 0.1 * k;
		this.mark.rotation.set(Math.atan(sl), yawAt(-q.p.z), 0, 'YXZ');
		this.mark.scale.setScalar(
			((HIT * k) / 0.82) *
				(q.st === 'aim' ? 1 + 0.5 * (1 - T.smooth(0, 0.4, q.t)) : 1 + (q.st === 'fire' ? q.t * 2 : 0))
		);
		this.show.value = q.st === 'fire' ? f : T.smooth(0, 0.25, q.st === 'aim' ? q.t : 1);
		this.col.position.copy(q.p);
		{
			const e = HIT * k * (q.st === 'aim' ? 1 : 1 + (q.st === 'fire' ? q.t * 3 : 0));
			this.col.scale.set(e, (q.st === 'aim' ? 9 : 17) * k, e);
		}
		W.copy(q.p).sub(this.eye);
		const L = W.length();
		this.beam.position.copy(this.eye);
		this.beam.quaternion.setFromUnitVectors(DOWN, W.normalize());
		const wd =
			k *
			(q.st === 'fire'
				? 1.5 * f ** 0.6
				: q.st === 'lock'
					? 0.06 + 0.08 * (Math.sin(q.t * 70) * 0.5 + 0.5)
					: 0.06);
		this.beam.scale.set(wd, L, wd);
		this.hot.value = q.st === 'aim' ? 0 : 1;
	}

	// ---------- there are no other cars in here. Whoever was still chasing you comes apart as she takes hold of you ----------
	clear(agents, G) {
		for (const a of agents.a) {
			if (a.on) this.ev('gone', { x: T.xOf(a.u, a.d), y: a.y, z: -a.d });
			a.on = false;
			a.qte = false;
		}
		G.qa = null;
	}
	// the shockwave knocks it off balance, and whatever it was about to do with it
	pulse() {
		const c = this.c;
		if (!c || this.st !== 'small') return 0;
		c.kick = 1.6;
		if (this.q && this.q.st !== 'fire') {
			this.q = null;
			c.t = 0;
			this.ev('stun');
		}
		return 0;
	}
	// a driver for the tests
	bot(P, inp) {
		const k = this.k,
			u0 = T.uOf(P.x, P.d);
		let u = T.clamp(u0, -4.5, 4.5);
		if (__HOOKS__ && window.__clumsy) u = 0;
		else {
			const q = this.q;
			let best = -1e9;
			for (let c = -1.5; c <= 1.5; c += 0.1) {
				let s = -Math.abs(c - u0) * 1.2 - Math.abs(c) * 0.3;
				for (const o of LOT.toys)
					if (o.d > P.d - 0.1 && o.d < P.d + 2.6 && Math.abs(o.u - c) < o.r + 0.1) s -= 6 - (o.d - P.d) * 1.5;
				if (
					q &&
					q.st === 'lock' &&
					q.t > ((__HOOKS__ && window.__react) || 0) &&
					Math.abs(T.uOf(q.p.x, -q.p.z) - c) < 0.27
				)
					s -= 9;
				if (s > best) {
					best = s;
					u = c;
				}
			}
		}
		const D = P.d + 15 * k + P.speed * k * 0.3,
			e = Math.atan2(-(T.xOf(u, D) - P.x), D - P.d) - P.chi,
			w = Math.atan2(Math.sin(e), Math.cos(e));
		inp.steer = T.clamp(-w * 3.4, -1, 1);
		if (__HOOKS__ && window.__react) inp.steer = Math.abs(inp.steer) < 0.12 ? 0 : Math.sign(inp.steer);
		{
			const q = this.q;
			if (q && q.st === 'lock' && q.t > ((__HOOKS__ && window.__react) || 0) && !(__HOOKS__ && window.__clumsy)) {
				const o = T.uOf(q.p.x, -q.p.z) - u0,
					a = Math.abs(u0) > 0.5 ? -Math.sign(u0) : o > 0 ? -1 : 1;
				if (
					Math.hypot(P.x + P.vx * k * (q.lead - q.t) - q.p.x, P.z + P.vz * k * (q.lead - q.t) - q.p.z) <
					9 * k
				)
					inp.steer = this.sd ??= a;
			} else this.sd = null;
		}
		inp.gas = 1;
		inp.brake = 0;
		inp.drift = false;
		inp.boost = !(__HOOKS__ && window.__nb) && P.charge > 0.4;
	}
}
