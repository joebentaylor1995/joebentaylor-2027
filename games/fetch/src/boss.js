// The fight. She stands ahead of you over the sea, reaches into the road and tears holes in it, and throws the pieces.
// Hurt her three times and she lets go, more on later levels: knock the wreckage back, or cut her wrist with a boost or a shockwave while her claws are stuck.
import * as THREE from 'three/webgpu';
import {
	Fn,
	uniform,
	texture,
	attribute,
	varying,
	vec2,
	vec3,
	mix,
	fract,
	step,
	abs,
	max,
	pow,
	uv,
	length,
	atan,
	positionLocal,
	normalGeometry,
	normalize,
	select,
	dot,
	vec4,
} from 'three/tsl';
import * as T from './track.js';
import { U, assets, glyphs, smoothstep } from './world.js';
import { tex, model } from './files.js';
import { Ascii } from './ascii.js';

export const FROM = 2935,
	TO = 4215,
	S = 10.5,
	SLABS = 16;
let A;
export async function loadHand() {
	const [g, l, n] = await Promise.all([model('hand'), tex('hand-l', 0, false), tex('hand-n', 0, false)]);
	A = { g, l, n };
}
const Q = new THREE.Quaternion(),
	E = new THREE.Euler(),
	M = new THREE.Matrix4(),
	V1 = new THREE.Vector3(),
	V2 = new THREE.Vector3(),
	NIL = new THREE.Matrix4().makeScale(0, 0, 0),
	up = new THREE.Vector3(0, 1, 0),
	hash = i => {
		const s = Math.sin(i * 127.1) * 43758.5;
		return s - Math.floor(s);
	};
const tilt = d => Math.atan2(T.roadH(d + 3) - T.roadH(d - 3), 6);

// her hand, in the same characters as her face. The origin sits at the fingertips, the end that has to land in the right place
function hand() {
	let src;
	A.g.scene.updateMatrixWorld(true);
	A.g.scene.traverse(o => {
		if (o.isMesh) src = o;
	});
	const a = src.geometry.attributes,
		n = a.position.count,
		P = new Float32Array(n * 3),
		W = new Float32Array(n * 2),
		v = new THREE.Vector3(),
		g = new THREE.BufferGeometry(),
		sheet = new Ascii(0.62, 1.04, 30, [0, 0.95, 0]),
		inner = new THREE.Group();
	for (let i = 0; i < n; i++) {
		v.fromBufferAttribute(a.position, i).applyMatrix4(src.matrixWorld);
		v.y += 0.95;
		v.toArray(P, i * 3);
		W[i * 2] = a.uv.getX(i);
		W[i * 2 + 1] = 1 - a.uv.getY(i);
	}
	g.setAttribute('position', new THREE.BufferAttribute(P, 3));
	g.setAttribute('normal', a.normal);
	g.setAttribute('uv', new THREE.BufferAttribute(W, 2));
	g.setIndex(src.geometry.index);
	const m = new THREE.MeshBasicNodeMaterial();
	m.colorNode = Fn(() => {
		const k = texture(A.l, uv()),
			nn = normalize(texture(A.n, uv()).xyz.mul(2).sub(1)),
			key = max(dot(nn, normalize(vec3(-0.55, 0.35, 0.8))), 0),
			rim = max(dot(nn, normalize(vec3(0.95, 0.1, 0.1))), 0);
		return vec4(
			smoothstep(0.05, 0.75, k.r)
				.mul(key.mul(1.1).add(0.06))
				.add(rim.mul(0.42))
				.add(smoothstep(0.16, 0.05, k.r).mul(0.3)),
			0,
			0,
			1
		);
	})();
	const me = new THREE.Mesh(g, m),
		o = new THREE.Object3D();
	me.frustumCulled = false;
	inner.add(me);
	sheet.scene.add(inner);
	sheet.u.back.value = 0.97;
	o.visible = false;
	o.userData = { show: sheet.u.show, hot: sheet.u.hot, sheet, paint: (r, c) => sheet.paint(r, c, o, inner) };
	return o;
}
export class Boss {
	constructor(scene, fx) {
		this.fx = fx;
		this.g = new THREE.Group();
		scene.add(this.g);
		this.hand = hand();
		this.g.add(this.hand.userData.sheet.quad);
		// pieces of road: tarmac on top, code where they broke
		const bg = new THREE.BoxGeometry(1, 1, 1),
			bm = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 }),
			top = step(0.5, normalGeometry.y),
			e = abs(uv().sub(0.5)),
			ln = smoothstep(0.45, 0.49, max(e.x, e.y)),
			hot = (this.hotSlab = uniform(0));
		bm.colorNode = mix(
			texture(assets.grC, uv()).rgb.mul(0.4),
			texture(assets.asC, uv().mul(0.6)).rgb.mul(1.1),
			top
		);
		bm.emissiveNode = vec3(0.15, 0.85, 2.6).mul(ln.mul(1.7).add(glyphs(uv().mul(5), 6).mul(top.oneMinus()).mul(2)));
		this.slabs = new THREE.InstancedMesh(bg, bm, SLABS);
		this.slabs.castShadow = true;
		this.slabs.frustumCulled = false;
		this.slabs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		this.g.add(this.slabs);
		this.bits = Array.from({ length: SLABS }, () => ({
			on: false,
			p: new THREE.Vector3(),
			v: new THREE.Vector3(),
			r: new THREE.Vector3(),
			w: new THREE.Vector3(),
			s: new THREE.Vector3(1, 1, 1),
		}));
		// holes: a shaft of code going down, and the warning painted on the road before it opens
		const H = T.HOLES.length,
			sg = new THREE.CylinderGeometry(1, 0.86, 1, 28, 1, true);
		sg.translate(0, -0.5, 0);
		const sm = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false }),
			q = vec2(uv().x.mul(24), positionLocal.y.mul(1));
		sm.colorNode = vec3(0.004, 0.014, 0.03).add(
			vec3(0.1, 0.55, 1.7)
				.mul(
					glyphs(vec2(uv().x.mul(30), uv().y.mul(26)), 12)
						.mul(2.6)
						.add(step(0.94, fract(uv().x.mul(30))).mul(0.5))
						.add(0.03)
				)
				.mul(pow(uv().y, 1.6))
		);
		this.shafts = new THREE.InstancedMesh(sg, sm, H);
		const wg = new THREE.PlaneGeometry(2, 2);
		wg.rotateX(-Math.PI / 2);
		this.warn = new THREE.InstancedBufferAttribute(new Float32Array(H * 2), 2);
		this.warn.setUsage(THREE.DynamicDrawUsage);
		wg.setAttribute('warn', this.warn);
		const wm = new THREE.MeshBasicNodeMaterial({
				transparent: true,
				depthWrite: false,
				blending: THREE.AdditiveBlending,
				fog: false,
				polygonOffset: true,
				polygonOffsetFactor: -4,
				polygonOffsetUnits: -8,
			}),
			c = uv().sub(0.5).mul(2),
			l = length(c),
			wv = varying(attribute('warn', 'vec2')),
			an = atan(c.y, c.x)
				.mul(12 / Math.PI)
				.add(U.time.mul(4));
		wm.colorNode = select(wv.y.greaterThan(0.5), vec3(2.6, 0.14, 1.4), vec3(3.2, 0.55, 0.12))
			.mul(
				smoothstep(1, 0.97, l)
					.mul(smoothstep(0.88, 0.91, l))
					.add(smoothstep(wv.x, wv.x.sub(0.03), l).mul(0.34))
					.add(
						smoothstep(0.86, 0.84, l)
							.mul(smoothstep(0.76, 0.78, l))
							.mul(step(0.5, fract(an)))
							.mul(0.7)
					)
			)
			.mul(step(0.001, wv.x));
		this.marks = new THREE.InstancedMesh(wg, wm, H);
		for (const m of [this.shafts, this.marks]) {
			m.frustumCulled = false;
			m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
			this.g.add(m);
		}
		this.marks.renderOrder = 2;
		this.reset(1);
	}
	reset(level) {
		Object.assign(this, {
			on: false,
			done: false,
			won: false,
			max: Math.min(6, 3 + level),
			hp: Math.min(6, 3 + level),
			next: 0,
			st: 'off',
			t: 0,
			hd: 0,
			hu: 0,
			hy: -90,
			wait: 0,
			shot: null,
			hits: 0,
			turn: 0,
			flinch: 0,
			level,
			side: 1,
			cut: false,
		});
		this.hand.visible = false;
		this.hand.userData.show.value = 0;
		for (const b of this.bits) b.on = false;
		for (const h of T.HOLES) Object.assign(h, { live: false, o: 0, d: -1e5, wait: 0 });
		this.draw();
	}
	begin(P, her) {
		this.on = true;
		this.st = 'rise';
		this.t = 0;
		this.hd = P.d + 330;
		this.hu = 0;
		this.hy = -95;
		her.show('fight', 0, 1);
		this.wait = 2.1;
	}
	// which half of the road to take: yours if there is room to move over, otherwise the half that is about to go anyway
	half(d, u) {
		for (const g of T.GAPS) if (g.side && d > g.d - 78 && d < g.d + g.len + 78) return g.side;
		return u < 0 ? -1 : 1;
	}
	// a full jump needs clean road on both sides of it
	clear(d) {
		return T.GAPS.every(g => d < g.d - (g.side ? 9 : 74) || d > g.d + g.len + (g.side ? 9 : 62));
	}
	fling(x, y, z, n, vx, vz, k = 1) {
		for (let i = 0; i < n; i++) {
			const b = this.bits.find((b, j) => j > 1 && !b.on);
			if (!b) return;
			b.on = true;
			b.p.set(x + (Math.random() - 0.5) * 5, y, z + (Math.random() - 0.5) * 5);
			b.v.set(vx + (Math.random() - 0.5) * 16, 9 + Math.random() * 13 * k, vz + (Math.random() - 0.5) * 16);
			b.r.set(Math.random() * 6, Math.random() * 6, 0);
			b.w.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 4 - 2);
			const s = 0.7 + Math.random() * 1.7;
			b.s.set(s * 1.4, s * 0.4, s);
		}
	}
	// she takes a hit
	hurt(ev, how, n = 1) {
		if (!this.on || this.hp <= 0 || this.flinch > 0.9) return false;
		this.hp = Math.max(0, this.hp - n);
		this.hits++;
		this.flinch = 1.4;
		const h = this.hd,
			x = T.xOf(this.hu, h);
		for (let i = 0; i < 26; i++)
			this.fx.fire.emit({
				x: x + (Math.random() - 0.5) * 60,
				y: this.hy + 10 + (Math.random() - 0.5) * 60,
				z: -h + 30,
				vx: (Math.random() - 0.5) * 90,
				vy: Math.random() * 60,
				vz: 30 + Math.random() * 40,
				g: 40,
				life: 0.8 + Math.random() * 0.9,
				s: 1.4 + Math.random() * 3.2,
				col: [0.9, 3.6, 9],
			});
		ev('hit', how);
		if (this.hp <= 0) {
			this.st = 'dead';
			this.t = 0;
			this.won = true;
			this.hand.userData.hot.value = 0;
			ev('won');
		}
		return true;
	}
	// a shockwave or a boost, close to the wrist while the claws are in the road
	cutAt(P, u, r) {
		return this.st === 'stuck' && !this.cut && Math.abs(P.d - this.sd) < r && Math.abs(u - this.su) < 9;
	}
	update(dt, c) {
		// c: P, u, vd, ev, her, live (nobody else is asking for a button), hard, S, time (0..1 of the ring, or null)
		const { P, u, ev, her } = c;
		this.t += dt;
		this.flinch = Math.max(0, this.flinch - dt);
		if (!this.on) {
			this.pieces(dt, c);
			this.draw();
			return;
		}
		// her place in the world: ahead, over the water, losing ground when you boost
		const far = 235 - (this.max - this.hp) * 8;
		this.hd += T.clamp((P.d + far - this.hd) * 1.5, 8, 130) * dt;
		if (this.st !== 'rise' && this.hd < P.d + 150) this.hd = P.d + 150;
		const wob = Math.sin(this.t * 0.7) * 9;
		this.hu += (T.clamp(-u * 2.2 + wob, -24, 24) - this.hu) * Math.min(1, dt * 1.4);
		const top = T.baseH(this.hd) + 43;
		this.hy += ((this.st === 'dead' ? -150 : top) - this.hy) * Math.min(1, dt * (this.st === 'dead' ? 0.7 : 1.5));
		her.place = [T.xOf(this.hu, this.hd), this.hy, -this.hd, this.flinch];
		const H = this.hand,
			D = H.userData;
		let sh = 0;
		if (this.st === 'dead') {
			if (this.t > 1.5) {
				this.on = false;
				this.done = true;
				her.hide();
			}
			if (Math.random() < dt * 30)
				this.fx.fire.emit({
					x: her.place[0] + (Math.random() - 0.5) * 70,
					y: this.hy + Math.random() * 60,
					z: her.place[2] + 30,
					vx: (Math.random() - 0.5) * 40,
					vy: 30 * Math.random(),
					vz: 40,
					g: 20,
					life: 1.2,
					s: 2 + Math.random() * 3,
					col: [0.9, 3.6, 9],
				});
		} else if (P.d > TO) {
			this.on = false;
			this.done = true;
			this.st = 'off';
			her.hide();
			ev('lost');
		} else if (this.st === 'rise') {
			if (this.t > 1.3) {
				this.st = 'wait';
				this.wait = 0;
			}
		} else if (this.st === 'wait') {
			this.wait -= dt;
			this.late = this.wait <= 0 ? (this.late || 0) + dt : 0;
			if (this.wait <= 0 && !P.falling && c.live) {
				const lead = Math.max(82, c.vd * T.mix(1.75, 1.35, c.hard)),
					slam = (this.turn % 2 === 0) !== this.late > 0.25;
				if (slam) {
					const d = P.d + lead;
					if (d < TO - 20 && this.clear(d)) {
						this.turn = this.turn - (this.turn % 2) + 1;
						this.sd = d;
						this.side = this.half(d, u);
						this.su = this.side * 3.9;
						T.punch(d, this.su, 4.25, 99);
						this.hole = T.HOLES.find(h => h.live && h.d === d);
						this.span = (lead * 0.56) / Math.max(20, c.vd);
						this.st = 'raise';
						this.t = 0;
						this.cut = false;
						ev('raise');
					} else this.wait = 0;
				} else if (
					!P.air &&
					T.GAPS.every(g =>
						g.side ? P.d < g.d - 58 || P.d > g.d + 4 : P.d < g.d - 84 || P.d > g.d + g.len + 3
					)
				) {
					this.turn = this.turn - (this.turn % 2) + 2;
					this.st = 'grab';
					this.t = 0;
					this.side = u > 0 ? -1 : 1;
					if (Math.random() < 0.3) this.side *= -1;
					ev('grab');
				}
			}
		} else if (this.st === 'raise') {
			sh = T.smooth(0, 0.3, this.t);
			const k = Math.min(1, this.t / this.span);
			this.hole.warn = this.span;
			this.hole.wait = 99;
			this.hole.fill = k;
			D.hot.value = k;
			const y = T.roadH(this.sd);
			H.position.set(
				T.xOf(this.su, this.sd),
				y + T.mix(19, 13, k) + Math.sin(this.t * 9) * 0.4 + (k > 0.82 ? (k - 0.82) * 22 : 0),
				-this.sd
			);
			this.pose(-0.62 + k * 0.12, 0);
			if (this.t >= this.span) {
				this.st = 'slam';
				this.t = 0;
				this.from = H.position.y;
			}
		} else if (this.st === 'slam') {
			sh = 1;
			const k = Math.min(1, this.t / 0.11),
				y = T.roadH(this.sd);
			H.position.y = T.mix(this.from, y - 3.4, k * k);
			this.pose(-0.5, 0);
			if (k >= 1) {
				this.st = 'stuck';
				this.t = 0;
				this.hole.wait = 0;
				this.hole.fill = 0;
				D.hot.value = 0;
				const x = T.xOf(this.su, this.sd);
				this.fling(x, y + 0.5, -this.sd, 11, 0, -c.vd * 0.35);
				for (let i = 0; i < 26; i++) {
					const a = (i / 26) * 6.283;
					this.fx.dust(x + Math.cos(a) * 4, y + 0.4, -this.sd + Math.sin(a) * 4, {
						vx: Math.cos(a) * 15,
						vz: Math.sin(a) * 15,
						gs: 7,
						s: 1,
						a: 0.4,
						life: 1.3,
					});
				}
				ev('slam', x);
			}
		} else if (this.st === 'stuck') {
			sh = 1;
			this.pose(-0.5 + Math.sin(this.t * 31) * 0.014, Math.sin(this.t * 23) * 0.012);
			if (P.boosting && Math.abs(P.d - this.sd) < 4 && this.cutAt(P, u, 5)) {
				this.cut = true;
				this.hurt(ev, 'boost');
			}
			if (this.st === 'stuck' && (this.cut || P.d > this.sd + 9 || this.t > 3)) {
				this.st = 'lift';
				this.t = 0;
			}
		} else if (this.st === 'lift') {
			sh = 1 - T.smooth(0.1, 0.55, this.t);
			H.position.y += dt * (12 + this.t * 60);
			if (this.t > 0.45) {
				this.st = 'wait';
				this.wait = T.mix(0.3, 0.1, c.hard);
			}
		}
		// up out of the sea with a piece of the road, and a flick of the wrist
		else if (this.st === 'grab') {
			const k = this.t / 0.7,
				d = P.d + 74,
				uu = this.side * 15.5;
			sh = T.smooth(0, 0.25, k);
			H.position.set(T.xOf(uu, d), T.baseH(d) - 9 + 14 * T.smooth(0, 0.5, k), -d);
			const f = T.smooth(0.62, 1, k);
			this.pose(-1.05 + f * 1.75, this.side * 0.22);
			const b = this.bits[0];
			b.on = true;
			b.s.set(3.8, 1.2, 3.2);
			b.r.set(this.t * 1.5, this.t, 0.3);
			b.w.set(4, 2.6, 1.4);
			V1.set(0, 0.2, 0.32).multiplyScalar(S).applyQuaternion(H.quaternion).add(H.position);
			b.p.copy(V1);
			b.v.set(0, 0, 0);
			b.held = true;
			if (k >= 1) {
				this.shot = {
					t: 0,
					T: T.mix(1.3, 0.95, c.hard),
					d0: b.p.z * -1 - P.d,
					u0: T.uOf(b.p.x, -b.p.z),
					y0: b.p.y - P.y,
					ut: T.clamp(u, -5.4, 5.4),
				};
				b.held = false;
				this.st = 'fly';
				this.t = 0;
				ev('throw', this.shot);
			}
		} else if (this.st === 'fly') {
			sh = 1 - T.smooth(0.2, 0.7, this.t);
			H.position.z -= c.vd * dt * 0.8;
			const s = this.shot,
				b = this.bits[0];
			s.t += dt;
			const k = c.time ?? s.t / s.T;
			if (k < 0.7) s.ut += (T.clamp(u, -5.6, 5.6) - s.ut) * Math.min(1, dt * 5);
			const kk = Math.min(1.12, k),
				d = P.d + T.mix(s.d0, 1.2, kk),
				uu = T.mix(s.u0, s.ut, T.smooth(0, 1, kk));
			b.p.set(T.xOf(uu, d), P.y + T.mix(s.y0, 0.9, kk) + Math.sin(Math.min(1, kk) * Math.PI) * 6.5, -d);
			if (c.time === null && k >= 1) this.land(c);
		} else if (this.st === 'back') {
			const b = this.bits[0],
				k = Math.min(1, this.t / 0.62);
			b.p.lerpVectors(V2.copy(this.b0), V1.set(her.place[0], this.hy + 6, her.place[2] + 24), k);
			b.p.y += Math.sin(k * Math.PI) * 26;
			if (k >= 1) {
				b.on = false;
				this.st = 'wait';
				this.wait = 0.2;
				this.hurt(ev, 'wreck');
			}
		}
		if (this.st === 'dead') sh = 0;
		D.show.value += T.clamp(sh - D.show.value, -dt * 5, dt * 6);
		H.visible = D.show.value > 0.01;
		this.pieces(dt, c);
		this.draw();
	}
	pose(p, r) {
		this.hand.rotation.set(p, Math.atan(-T.roadSlope(-this.hand.position.z)), r, 'YXZ');
		this.hand.scale.set(this.side < 0 ? -S : S, S, S);
	}
	// the piece you have been thrown: knocked back, or not
	knock(P) {
		if (this.st !== 'fly') return;
		this.b0 = this.bits[0].p.clone();
		this.st = 'back';
		this.t = 0;
		this.shot = null;
	}
	land(c) {
		if (this.st !== 'fly') return;
		const s = this.shot,
			b = this.bits[0],
			miss = Math.abs(c.u - s.ut) > 2.5 || c.P.y - c.P.gy > 2.4;
		b.on = false;
		this.shot = null;
		this.st = 'wait';
		this.wait = 0.2;
		this.fling(b.p.x, b.p.y, b.p.z, 6, c.P.vx * 0.5, c.P.vz * 0.5, 0.8);
		c.ev(miss ? 'dodge' : 'wreck');
	}
	pieces(dt, c) {
		this.bits.forEach((b, i) => {
			if (!b.on || (i === 0 && (b.held || this.st === 'fly' || this.st === 'back'))) {
				if (b.on && i === 0) b.r.addScaledVector(b.w, dt);
				return;
			}
			b.v.y -= 26 * dt;
			b.p.addScaledVector(b.v, dt);
			b.r.addScaledVector(b.w, dt);
			if (b.p.y < -12) b.on = false;
		});
	}
	draw() {
		this.bits.forEach((b, i) =>
			this.slabs.setMatrixAt(i, b.on ? M.compose(b.p, Q.setFromEuler(E.set(b.r.x, b.r.y, b.r.z)), b.s) : NIL)
		);
		this.slabs.instanceMatrix.needsUpdate = true;
		this.slabs.visible = this.bits.some(b => b.on);
		let any = false;
		T.HOLES.forEach((h, i) => {
			const v = U.holes.array[i];
			v.set(h.x, -h.d, h.r, h.live ? h.o : 0);
			any ||= h.live;
			if (!i) U.pits.value = 0;
			if (h.live) U.pits.value = 1;
			if (!h.live) {
				this.shafts.setMatrixAt(i, NIL);
				this.marks.setMatrixAt(i, NIL);
				this.warn.setXY(i, 0, h.kind);
				return;
			}
			Q.setFromEuler(E.set(tilt(h.d), 0, 0));
			const y = T.roadH(h.d);
			if (h.o > 0)
				this.shafts.setMatrixAt(
					i,
					M.compose(V1.set(h.x, y - 0.12, -h.d), Q, V2.set(h.r + 0.25, 26, h.r + 0.25))
				);
			else this.shafts.setMatrixAt(i, NIL);
			const f = h.wait > 0 ? (h.fill ?? 1 - h.wait / Math.max(0.01, h.warn)) : 0;
			this.marks.setMatrixAt(
				i,
				f > 0 || h.wait > 0 ? M.compose(V1.set(h.x, y + 0.07, -h.d), Q, V2.set(h.r, 1, h.r)) : NIL
			);
			this.warn.setXY(i, h.wait > 0 ? Math.max(0.02, f) : 0, h.kind);
		});
		for (const m of [this.shafts, this.marks]) {
			m.visible = any;
			m.instanceMatrix.needsUpdate = true;
		}
		this.warn.needsUpdate = true;
	}
}
