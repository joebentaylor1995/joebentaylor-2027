// Agents: dark blue Model Ys the system sends after you. They match your pace, line up, and ram.
// Three kinds. Red rams you from the side. Amber sits in front and brakes: boost through it. Pink runs ahead and leaves holes in the road.
// They will steer round a break in the road by themselves. Knock one off balance beside a break and it goes in.
import * as THREE from 'three/webgpu';
import { attribute, varying, vec3, mix, positionGeometry, normalGeometry, uv, floor, uniform } from 'three/tsl';
import * as T from './track.js';
import { scan, h3, smoothstep } from './world.js';
import { model } from './files.js';

const P_ = c => c.P,
	HUB = 0.369,
	AXLE = [-1.465, 1.416],
	WM = new THREE.Matrix4(),
	WL = new THREE.Matrix4(),
	N = 3,
	M = new THREE.Matrix4(),
	Q = new THREE.Quaternion(),
	E = new THREE.Euler(),
	P3 = new THREE.Vector3(),
	ONE = new THREE.Vector3(1, 1, 1),
	NIL = new THREE.Matrix4().makeScale(0, 0, 0);
export const CAP = 8; // how many can be drawn. The road only ever has three
export const RAM = 0,
	BLOCK = 1,
	DROP = 2,
	HUE = [
		[1, 0.018, 0.01],
		[1, 0.42, 0.02],
		[1, 0.05, 0.62],
	];
export async function buildAgents() {
	const g = await model('agent'),
		grp = new THREE.Group(),
		me = [];
	g.scene.updateMatrixWorld(true);
	const code = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2).fill(1), 2);
	code.setUsage(THREE.DynamicDrawUsage);
	const hue = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3).fill(1), 3);
	hue.setUsage(THREE.DynamicDrawUsage);
	const mat = (o, col, em) => {
		const m = new THREE.MeshPhysicalNodeMaterial({
				clearcoat: 0.001,
				clearcoatRoughness: 0.1,
				...o,
			}) /* nine parts, one shader */,
			k = varying(attribute('code', 'vec2')),
			p = positionGeometry,
			id = floor(p.mul(6)),
			S = scan(p.mul(8), normalGeometry, mix(-70, 40, k.x).add(h3(id).sub(0.5).mul(42)).min(16)).toVar();
		m.colorNode = mix(uniform(new THREE.Vector3(...col)), vec3(0.002, 0.008, 0.02), S.a);
		m.emissiveNode = varying(attribute('hue', 'vec3'))
			.mul(uniform(em || 0))
			.mul(k.y.mul(2.4).add(1))
			.mul(S.a.oneMinus())
			.add(S.rgb);
		return m;
	};
	const mats = {
		body: mat({ roughness: 0.3, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03 }, [0.006, 0.02, 0.085]),
		trim: mat({ roughness: 0.55 }, [0.006, 0.006, 0.007]),
		chrome: mat({ roughness: 0.28, metalness: 0.8 }, [0.05, 0.05, 0.055]),
		rim: mat({ roughness: 0.32, metalness: 0.7 }, [0.1, 0.1, 0.11]),
		tyre: mat({ roughness: 0.9 }, [0.008, 0.008, 0.008]),
		glass: mat({ roughness: 0.03, clearcoat: 1 }, [0.002, 0.003, 0.004]),
		lens: mat({ roughness: 0.06, clearcoat: 1 }, [0.012, 0.012, 0.014], 0.5),
		head: mat({ roughness: 0.2 }, [0.1, 0, 0], 5),
		tail: mat({ roughness: 0.2 }, [0.1, 0, 0], 2.4),
	};
	const add = (geo, m, cast) => {
		geo.setAttribute('code', code);
		geo.setAttribute('hue', hue);
		const i = new THREE.InstancedMesh(geo, m, CAP);
		i.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		i.castShadow = cast;
		i.receiveShadow = true;
		i.frustumCulled = false;
		for (let k = 0; k < CAP; k++) i.setMatrixAt(k, NIL);
		grp.add(i);
		me.push(i);
	};
	// wheels: one left and one right, used front and back, so they can turn. Two instances to a car
	const wc = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4).fill(1), 2),
		wm = [],
		wh = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 6), 3);
	wc.setUsage(THREE.DynamicDrawUsage);
	wh.setUsage(THREE.DynamicDrawUsage);
	const wheel = (h, name) => {
		const p = h.attributes.position,
			n = h.attributes.normal,
			I = h.index.array;
		for (const s of [-1, 1]) {
			const map = new Map(),
				P = [],
				Q = [],
				J = [];
			for (let i = 0; i < I.length; i += 3) {
				if (p.getX(I[i]) * s < 0 || p.getZ(I[i]) > 0) continue;
				for (let k = 0; k < 3; k++) {
					const v = I[i + k];
					let o = map.get(v);
					if (o === undefined) {
						o = P.length / 3;
						map.set(v, o);
						P.push(p.getX(v) - s * 0.85, p.getY(v) - HUB, p.getZ(v) - AXLE[0]);
						Q.push(n.getX(v), n.getY(v), n.getZ(v));
					}
					J.push(o);
				}
			}
			const q = new THREE.BufferGeometry();
			q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
			q.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3));
			q.setAttribute('code', wc);
			q.setAttribute('hue', wh);
			q.setIndex(J);
			const m = new THREE.InstancedMesh(q, mats[name], CAP * 2);
			m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
			m.castShadow = name === 'tyre';
			m.receiveShadow = true;
			m.frustumCulled = false;
			m.userData.s = s;
			for (let k = 0; k < CAP * 2; k++) m.setMatrixAt(k, NIL);
			grp.add(m);
			wm.push(m);
		}
	};
	g.scene.traverse(o => {
		if (!o.isMesh) return;
		const s = o.geometry.attributes,
			n = s.position.count,
			p = new Float32Array(n * 3),
			q = new Float32Array(n * 3),
			v = new THREE.Vector3();
		for (let i = 0; i < n; i++) {
			v.fromBufferAttribute(s.position, i)
				.applyMatrix4(o.matrixWorld)
				.toArray(p, i * 3);
			v.fromBufferAttribute(s.normal, i)
				.normalize()
				.toArray(q, i * 3);
		}
		const h = new THREE.BufferGeometry();
		h.setAttribute('position', new THREE.BufferAttribute(p, 3));
		h.setAttribute('normal', new THREE.BufferAttribute(q, 3));
		h.setIndex(o.geometry.index);
		if (/^(rim|tyre)$/.test(o.name)) {
			wheel(h, o.name);
			return;
		}
		add(h, mats[o.name], /body|trim|tyre/.test(o.name));
	});
	// red under-light, so you can read them in a mirror-black car
	const pg = new THREE.PlaneGeometry(4.6, 7.4);
	pg.rotateX(-Math.PI / 2);
	pg.translate(0, 0.06, 0);
	const gm = new THREE.MeshBasicNodeMaterial({
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			fog: false,
		}),
		k = varying(attribute('code', 'vec2')),
		c = uv().sub(0.5).mul(2);
	gm.colorNode = varying(attribute('hue', 'vec3'))
		.mul(0.75)
		.mul(smoothstep(1, 0.1, c.length()))
		.mul(k.x.oneMinus())
		.mul(k.y.mul(1.6).add(0.35));
	add(pg, gm, false);
	return new Agents(grp, me, code, wm, wc, hue);
}
class Agents {
	constructor(grp, me, code, wm, wc, hue) {
		this.hue = hue;
		this.rec = new Float32Array(N * 20);
		this.wm = wm;
		this.wc = wc;
		this.grp = grp;
		this.me = me;
		this.codeA = code;
		this.a = Array.from({ length: N }, (_, i) => ({ i, on: false, b: 0 }));
		this.reset();
	}
	reset() {
		for (const a of this.a) a.on = false;
		this.wait = 2;
		this.kills = 0;
		this.met = 0;
		this.lastKind = 0;
		this.write();
	}
	// slam one aside: a hard shove that leaves it helpless for long enough to reach the next break
	slam(a, side, P) {
		a.qte = false;
		a.st = 'chase';
		a.vu = side * 12.5;
		a.stun = 1.35;
		a.cool = 2.4;
		a.by = 3.2;
		a.hit = 0.6;
		a.flare = 0;
		P.sv += side * 2.6;
	}
	release(a) {
		a.qte = false;
		if (a.st === 'wind') {
			a.st = 'ram';
			a.t = 0;
		}
	}
	// the shockwave: anything very close is gone, anything near is thrown
	pulse(P, uP, kill, ev) {
		let n = 0;
		for (const a of this.a) {
			if (!a.on || a.st === 'fall' || a.st === 'burst') continue;
			const r = Math.hypot(a.d - P.d, (a.u - uP) * T.widen(a.d)),
				s = Math.sign(a.u - uP) || a.side;
			a.qte = false;
			if (r < kill) {
				a.st = 'burst';
				a.t = 0;
				a.side = s;
				a.vu = s * 9;
				a.how = 'pulse';
				this.kills++;
				n++;
				ev('kill', a);
			} else if (r < 24) {
				a.vu = s * 10;
				a.stun = 1;
				a.by = 2.5;
				a.st = 'chase';
				a.cool = 2;
			}
		}
		return n;
	}
	close(P, uP, r) {
		return this.a.some(
			a => a.on && a.st !== 'fall' && a.st !== 'burst' && Math.hypot(a.d - P.d, (a.u - uP) * T.widen(a.d)) < r
		);
	}
	// the first of each kind turns up on its own stretch, then they mix. Never two blockers or two droppers at once
	pick(c) {
		const d = c.P.d,
			has = k => this.a.some(a => a.on && a.kind === k);
		if (c.kind !== undefined) return c.kind;
		if (!(this.met & 2) && d > 1080 && !has(BLOCK)) return BLOCK;
		if (!(this.met & 4) && d > 1720 && !has(DROP)) return DROP;
		const o = [RAM, RAM];
		if (this.met & 2 && !has(BLOCK)) o.push(BLOCK);
		if (this.met & 4 && !has(DROP)) o.push(DROP);
		return o[(Math.random() * o.length) | 0];
	}
	spawn(c) {
		const a = this.a.find(a => !a.on);
		if (!a) return;
		const kind = this.pick(c),
			first = !((this.met >> kind) & 1);
		this.met |= 1 << kind;
		const side = Math.random() < 0.5 ? -1 : 1,
			ahead = kind > 0 || Math.random() < 0.3 + c.hard * 0.2,
			d = c.P.d + (ahead ? 75 + Math.random() * 25 : -Math.min(26, Math.max(12, c.P.d - c.front - 10)));
		Object.assign(a, {
			b: T.forkAt(d) ? P_(c).b : 0,
			on: true,
			kind,
			first,
			life: 0,
			drops: 0,
			next: 1.3,
			brake: 0,
			d,
			u: side * (3 + Math.random() * 2),
			vd: c.vd * (ahead ? 0.82 : 1.05),
			vu: 0,
			y: 0,
			vy: 0,
			air: false,
			stun: 0,
			st: 'chase',
			t: 0,
			cool: 1 + Math.random(),
			side,
			code: 1,
			flare: 0,
			spin: 0,
			yaw: 0,
			hit: 0,
			by: 0,
			roll: Math.random() * 6,
			qte: false,
			how: '',
		});
		a.y = T.groundAt(T.xOf(a.u, a.d, a.b), a.d, c.S);
		c.ev('spawn', a);
		return a;
	}
	// they work as a pack. Two of them take a side each, only one goes for you at a time, and whoever is in front brakes just as you are being hit
	plot(c, dt) {
		const up = a => a.on && a.st !== 'fall' && a.st !== 'burst' && a.st !== 'leave' && a.stun <= 0,
			rams = this.a.filter(a => up(a) && a.kind === RAM),
			wall = this.a.find(a => up(a) && a.kind === BLOCK),
			P = c.P;
		if (rams.length > 1) {
			const [a, b] = rams[0].u < rams[1].u ? rams : [rams[1], rams[0]];
			if (Math.abs(c.uP) < 3.8 && a.st === 'chase' && b.st === 'chase') {
				a.side = -1;
				b.side = 1;
				a.pin = b.pin = true;
			}
			const busy = rams.find(r => r.st !== 'chase');
			if (busy) for (const r of rams) if (r !== busy) r.cool = Math.max(r.cool, T.mix(1.1, 0.75, c.hard));
		} else for (const r of rams) r.pin = false;
		if (wall && wall.d > P.d + 4 && wall.d < P.d + 26)
			for (const r of rams) {
				if (Math.abs(r.d - P.d) < 5 && r.st === 'chase') r.cool -= dt * 0.8;
				if (r.st === 'ram' && wall.brake <= 0 && !c.boost) wall.cool = Math.min(wall.cool, 0.12);
			}
		// a lane is only wide enough for one: the one in front sits in the middle of it and makes you use your boost
		if (wall && wall.b && !c.boost) wall.plug = true;
		else if (wall) wall.plug = false;
	}
	update(dt, c) {
		// c: P, uP, vuP, vd (down-road speed), front, hard 0..1, max, S, ev
		const { P, uP, vuP } = c,
			live = this.a.filter(a => a.on && a.st !== 'fall' && a.st !== 'burst').length;
		this.wait -= dt;
		if (c.max > live && this.wait <= 0 && !P.air) {
			this.spawn(c);
			this.wait = T.mix(5, 1.5, c.hard) + Math.random() * 1.5;
			if (c.max - live > 1 && c.hard > 0.28 && Math.random() < 0.4) {
				const m = this.spawn({ ...c, kind: RAM }),
					n = this.a.find(a => a.on && a !== m && a.kind === RAM && a.life === 0);
				if (m && n) {
					n.side = -1;
					m.side = 1;
					n.u = -4;
					m.u = 4;
					m.d = n.d - 6;
					m.first = false;
				}
			}
		}
		this.plot(c, dt);
		for (const a of this.a) {
			if (!a.on) continue;
			a.t += dt;
			a.roll = (a.roll - (a.vd / 0.369) * dt) % 6.28318;
			a.hit -= dt;
			a.by -= dt;
			const dd = a.d - P.d,
				w = T.widen(a.d, a.b);
			// at a split they go the way you go, if they still can. On the wrong side of it they go down with the road
			{
				const f = T.forkAt(a.d);
				if (!f) a.b = 0;
				else if (a.b !== P.b && a.st !== 'fall' && a.st !== 'burst') {
					if (Math.abs(T.apart(a.d)) < 17) {
						const x = T.xOf(a.u, a.d, a.b);
						a.b = P.b;
						a.u = T.uOf(x, a.d, a.b);
					} else if (c.eaten && a.d < c.eaten - 4) {
						a.st = 'fall';
						a.t = 0;
						a.vy = 0;
						c.ev('lost', a);
					}
				}
			}
			const du = a.u - uP;
			if (a.st === 'burst') {
				a.code = Math.min(1, a.code + dt * 4.5);
				a.y += dt * 5;
				a.spin += dt * 5 * a.side;
				a.d += a.vd * dt;
				a.u += a.vu * dt;
				if (a.t > 0.34) a.on = false;
				continue;
			}
			if (a.st === 'fall') {
				a.vy -= 22 * dt;
				a.y += a.vy * dt;
				a.d += a.vd * dt;
				a.u += a.vu * dt;
				a.vd *= Math.exp(-dt * 1.2);
				a.spin += dt * 2.6 * Math.sign(a.vu || 1);
				a.code = Math.min(1, a.code + dt * 1.5);
				if (a.t > 1.5) a.on = false;
				continue;
			}
			a.code = a.st === 'leave' ? Math.min(1, a.code + dt * 1.6) : Math.max(0, a.code - dt * 1.1);
			if (a.st === 'leave' && a.code >= 1) {
				a.on = false;
				continue;
			}
			// which way round the next break
			let safe = 0,
				near = 1e9;
			if (!a.b)
				for (const g of T.GAPS)
					if (g.side && a.d < g.d + g.len + 2 && g.d - a.d < near) {
						near = g.d - a.d;
						safe = -g.side;
					}
			const mind = near < a.vd * T.mix(0.42, 0.62, c.hard) + 8,
				wrong = safe && a.u * safe < 0;
			a.life += dt;
			a.stun = Math.max(0, a.stun - dt);
			let ut = a.u,
				dt_ = P.d;
			if (a.stun > 0) {
				a.vu *= Math.exp(-dt * 0.7);
				a.vd *= Math.exp(-dt * 0.22);
				a.yaw += (Math.sin(a.t * 19) * 0.16 - a.yaw) * Math.min(1, dt * 9);
			} else if (a.kind === BLOCK) {
				// sit on your line, just ahead, and hit the brakes
				const hold = T.mix(17, 13, c.hard);
				a.cool -= dt;
				ut = mind || near < a.vd * 1.1 ? (safe ? safe * 4 : a.u) : a.plug ? uP * 0.35 : T.clamp(uP, -5.6, 5.6);
				if (a.life > T.mix(15, 20, c.hard)) {
					a.st = 'leave';
				}
				if (a.brake > 0) a.brake -= dt;
				else if (a.cool < 0 && dd > 6 && dd < 24 && Math.abs(du) < 3 && !c.boost && near > 60 && !P.air) {
					a.brake = 0.62;
					a.cool = T.mix(3, 1.8, c.hard);
					c.ev('check', a);
				}
				a.flare = a.brake > 0 ? 1 : Math.max(0, a.flare - dt * 3);
				a.vu += (T.clamp((ut - a.u) * (mind ? 3.6 : 1.9), -8, 8) - a.vu) * Math.min(1, dt * 4.5);
				const goal = c.boost
					? Math.min(c.vd - 17, 60)
					: a.brake > 0
						? c.vd - T.mix(17, 23, c.hard)
						: c.vd + T.clamp((P.d + hold - a.d) * 1.3, -22, 28);
				a.vd += (Math.max(12, goal) - a.vd) * Math.min(1, dt * (a.brake > 0 ? 7 : 3.4));
				a.yaw += (0 - a.yaw) * Math.min(1, dt * 6);
			} else if (a.kind === DROP) {
				// keep well ahead and seed the road
				a.cool -= dt;
				if (!a.lane || a.cool < 0) {
					a.lane = (Math.random() < 0.5 ? -1 : 1) * 3.6;
					if (c.S && Math.random() < 0.7) a.lane = Math.sign(uP || 1) * 3.6;
					a.cool = 1.7;
				}
				ut = mind || near < a.vd * 1.6 ? (safe ? safe * 4 : a.lane) : a.lane;
				if (a.life > 16 || (a.drops > 6 && a.life > 9)) a.st = 'leave';
				a.next -= dt;
				const clear = !T.forkAt(a.d + 10) && T.GAPS.every(g => a.d + 16 < g.d - 46 || a.d > g.d + g.len + 44);
				if (a.next < 0 && dd > 34 && dd < 95 && clear && a.code < 0.1 && !a.air) {
					a.next = T.mix(1.75, 1.15, c.hard);
					a.drops++;
					a.flare = 1;
					c.ev('drop', a);
				}
				a.flare = Math.max(0, a.flare - dt * 2.2);
				a.vu += (T.clamp((ut - a.u) * (mind ? 3.6 : 2.6), -9, 9) - a.vu) * Math.min(1, dt * 5);
				const goal = c.boost ? Math.min(c.vd - 17, 60) : c.vd + T.clamp((P.d + 58 - a.d) * 1.2, -20, 30);
				a.vd += (Math.max(12, goal) - a.vd) * Math.min(1, dt * 3.2);
				a.yaw += (0 - a.yaw) * Math.min(1, dt * 6);
			} else {
				a.cool -= dt;
				if (safe && near > 45 && near < 170 && a.tempt !== safe) {
					a.tempt = safe;
					if (Math.random() < 0.8) a.side = -safe;
				}
				const lure = safe && a.u * safe < 0 && near > 42 && near < 88;
				const want = T.clamp(uP + a.side * 3.5, -6.4, 6.4);
				if (Math.abs(want - uP) < 2.4 && !(safe && near < 170) && !a.pin) a.side *= -1;
				ut = want;
				if (c.boost && dd > 0 && Math.abs(du) < 2.8) ut = uP + (Math.sign(du) || 1) * 4.5;
				if (a.st === 'chase') {
					if (mind) ut = safe * 4.1;
					else if (
						Math.abs(dd) < 2.6 &&
						Math.abs(a.u - want) < 1.3 &&
						a.cool < 0 &&
						!P.air &&
						a.code < 0.1 &&
						!c.boost &&
						(near > 95 || near < 0 || lure)
					) {
						a.st = 'wind';
						a.t = 0;
						c.ev('wind', a);
					}
				} else if (a.st === 'wind') {
					ut = a.u + a.side * 0.5;
					a.flare = Math.min(1, a.flare + dt * 5);
					if (!a.qte && a.t > T.mix(0.62, 0.36, c.hard)) {
						a.st = 'ram';
						a.t = 0;
					}
				} else if (a.st === 'ram') {
					if (a.t > 0.6) {
						a.st = 'chase';
						a.cool = T.mix(2.6, 1.1, c.hard) + Math.random();
					}
				}
				if (a.st !== 'wind' && a.st !== 'ram') a.flare = Math.max(0, a.flare - dt * 3);
				if (c.boost && a.st !== 'chase' && !a.qte) {
					a.st = 'chase';
					a.cool = 1.2;
				}
				const k =
					a.st === 'ram'
						? -Math.sign(du || a.side) * T.mix(9, 13.5, c.hard)
						: T.clamp((ut - a.u) * (mind ? 3.6 : 2.3), -9, 9);
				a.vu += (k - a.vu) * Math.min(1, dt * (a.st === 'ram' ? 9 : 5));
				const goal = c.boost
					? Math.min(c.vd - 17, 60)
					: c.vd + T.clamp((dt_ - a.d) * 1.5, -20, T.mix(17, 26, c.hard));
				a.vd += (Math.max(12, goal) - a.vd) * Math.min(1, dt * (c.boost ? 5 : 3.2));
				a.yaw += (0 - a.yaw) * Math.min(1, dt * 6);
			}
			a.d += a.vd * dt;
			a.u += a.vu * dt;
			const L = T.limits(a.d, a.b),
				lo = -Math.min(L[0], a.b ? 3.9 : 14) + 0.3,
				hi = Math.min(L[1], a.b ? 3.9 : 14) - 0.3;
			if (a.u < lo) {
				a.u = lo;
				a.vu = Math.abs(a.vu) * 0.3;
			}
			if (a.u > hi) {
				a.u = hi;
				a.vu = -Math.abs(a.vu) * 0.3;
			}
			// height, jumps and falling in
			const g = T.groundAt(T.xOf(a.u, a.d, a.b), a.d, c.S),
				gv = T.clamp((g - (a.g ?? g)) / dt, -30, 22);
			a.g = g;
			a.vy -= P.grav * dt;
			a.y += a.vy * dt;
			if (a.y <= g) {
				a.y = g;
				a.vy = Math.min(gv, 12);
			} else if (a.y - g < 0.2) a.y = g;
			if (a.y < T.baseH(a.d) - 1.6 + Math.min(0, T.jelly(T.xOf(a.u, a.d, a.b), a.d))) {
				a.st = 'fall';
				a.t = 0;
				const mine = a.by > 0;
				if (mine) this.kills++;
				c.ev(mine ? 'kill' : 'lost', a);
				continue;
			}
			// over one of the new holes
			if (
				a.y - T.baseH(a.d) < 1 &&
				T.holeAt(a.d, a.u, 0.8) &&
				!(a.kind === DROP && T.holeAt(a.d, a.u).kind === 1 && a.stun <= 0)
			) {
				a.st = 'fall';
				a.t = 0;
				a.vy = -7;
				a.vd *= 0.3;
				const mine = a.by > 0;
				if (mine) this.kills++;
				a.how = 'hole';
				c.ev(mine ? 'kill' : 'lost', a);
				continue;
			}
			if (a.d < c.front + 4) {
				a.st = 'fall';
				a.t = 1;
				a.vy = 0;
				continue;
			}
			if (P.d > T.END - 230 && a.st !== 'leave') a.st = 'leave';
			// contact with you: the wider overlap decides whether it is a side-swipe or a shunt
			const oL = 4.75 - Math.abs(a.d - P.d),
				oW = 2.06 - Math.abs(a.u - uP);
			if (oL > 0 && oW > 0 && Math.abs(a.y - P.y) < 1.3 && a.code < 0.5 && !P.falling) {
				const s = Math.sign(a.u - uP) || a.side;
				if (oW / 2.06 < (oL / 4.75) * 1.25) {
					a.u += s * oW * 0.65;
					P.x -= s * oW * 0.35 * w;
					const rel = (vuP - a.vu) * s;
					if (rel > 0.4) {
						const squeeze = mind && wrong && s === -safe,
							you = squeeze || vuP * s > Math.max(1.4, -a.vu * s * 0.8),
							drift = P.D > 0.3 ? 1.35 : 1,
							j = Math.min(16, rel);
						if (you) {
							a.vu = s * Math.max(8, j * 1.45) * drift;
							a.stun = 0.78 + j * 0.05;
							a.st = 'chase';
							a.cool = 1.6;
							a.by = 2.4;
							P.sv -= s * j * 0.22;
							if (a.hit <= 0) c.ev('shove', a, j);
						} else {
							a.vu = s * j * 0.35;
							P.sv -= s * (2.4 + j * 0.42);
							if (a.st === 'ram') {
								a.st = 'chase';
								a.cool = T.mix(2.4, 1, c.hard) + Math.random();
							}
							if (a.hit <= 0) c.ev('rammed', a, j);
						}
						a.by = 2.4;
						a.hit = 0.35;
					}
				} else {
					const f = Math.sign(a.d - P.d) || 1,
						rel = (c.vd - a.vd) * f;
					if (f > 0 && c.boost && a.code < 0.5) {
						a.st = 'burst';
						a.t = 0;
						a.side = Math.sign(a.u - uP) || 1;
						a.vu = a.side * 12;
						a.how = 'boost';
						this.kills++;
						c.ev('kill', a);
						continue;
					}
					a.d += f * oL * 0.5;
					if (rel > 0) {
						a.vd += f * rel * 0.9 + f * 1.5;
						P.s -= f * rel * 0.28;
						if (f > 0) {
							a.stun = 0.5;
							a.by = 2;
						}
						if (a.hit <= 0 && rel > 2.5) c.ev(f > 0 ? 'shove' : 'rammed', a, Math.min(12, rel * 0.7));
						a.hit = 0.35;
					}
				}
			}
		}
		for (let i = 0; i < N; i++)
			for (let j = i + 1; j < N; j++) {
				const a = this.a[i],
					b = this.a[j];
				if (!a.on || !b.on || /fall|burst/.test(a.st + b.st)) continue;
				const oL = 5 - Math.abs(a.d - b.d),
					oW = 2.2 - Math.abs(a.u - b.u);
				if (oL > 0 && oW > 0) {
					const s = Math.sign(a.u - b.u) || 1;
					a.u += s * oW * 0.5;
					b.u -= s * oW * 0.5;
					if (Math.abs(a.d - b.d) < 2) {
						a.d += oL * dt * 3;
						b.d -= oL * dt * 3;
					}
					if (b.stun > 0 && a.stun <= 0) {
						a.stun = 0.5;
						a.vu += b.vu * 0.7;
						a.by = b.by;
					} else if (a.stun > 0 && b.stun <= 0) {
						b.stun = 0.5;
						b.vu += a.vu * 0.7;
						b.by = a.by;
					}
				}
			}
		this.write();
	}
	write() {
		for (const a of this.a) {
			if (a.on) {
				const x = T.xOf(a.u, a.d, a.b),
					ry = Math.atan(-T.roadSlope(a.d, a.b)),
					pit =
						a.st === 'fall'
							? -a.t * 0.9
							: Math.atan2(T.groundAt(x, a.d + 1.4, FLAT) - T.groundAt(x, a.d - 1.4, FLAT), 2.8);
				E.set(
					T.clamp(pit, -1.6, 1.6),
					ry - Math.atan2(a.vu, Math.max(14, a.vd)) * 0.9 + a.yaw,
					a.st === 'fall' || a.st === 'burst' ? a.spin : T.clamp(a.vu * 0.006, -0.07, 0.07),
					'YXZ'
				);
				M.compose(P3.set(x, a.y, -a.d), Q.setFromEuler(E), ONE);
				M.toArray(this.rec, a.i * 20);
			}
			const o = a.i * 20;
			this.rec[o + 15] = a.on ? 1 : 0;
			this.rec[o + 16] = a.roll;
			this.rec[o + 17] = a.on ? a.code : 1;
			this.rec[o + 18] = a.flare || 0;
			this.rec[o + 19] = a.kind || 0;
		}
		this.put(this.rec, 0);
	}
	// draw three cars from 20 numbers each: a matrix (its last cell says whether the car is there), wheel roll, code, flare, kind
	put(r, at, n = N) {
		let any = false;
		for (const m of this.me) m.count = n;
		for (const m of this.wm) m.count = n * 2;
		for (let i = 0; i < n; i++) {
			const o = at + i * 20,
				on = r[o + 15] > 0.5;
			any ||= on;
			if (on) {
				M.fromArray(r, o);
				M.elements[15] = 1;
			} else M.copy(NIL);
			for (const m of this.me) m.setMatrixAt(i, M);
			for (let k = 0; k < 2; k++) {
				const w = i * 2 + k;
				for (const m of this.wm)
					m.setMatrixAt(
						w,
						on
							? WM.multiplyMatrices(
									M,
									WL.makeRotationX(r[o + 16]).setPosition(m.userData.s * 0.85, HUB, AXLE[k])
								)
							: NIL
					);
				this.wc.setXY(w, r[o + 17], 0);
			}
			this.codeA.setXY(i, r[o + 17], r[o + 18]);
			this.hue.setXYZ(i, ...HUE[r[o + 19] | 0]);
		}
		for (const m of this.me) {
			m.instanceMatrix.needsUpdate = true;
			m.visible = any;
		}
		for (const m of this.wm) {
			m.instanceMatrix.needsUpdate = true;
			m.visible = any;
		}
		this.wc.needsUpdate = this.codeA.needsUpdate = this.hue.needsUpdate = true;
	}
}
const FLAT = { time: 0, quake: 0, seen: -1e9 };
