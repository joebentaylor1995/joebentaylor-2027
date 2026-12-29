// Tyre smoke, dust, sparks, pollen and loose data.
import * as THREE from 'three/webgpu';
import {
	attribute,
	positionWorld,
	instancedDynamicBufferAttribute,
	instanceIndex,
	texture,
	uniform,
	uv,
	vec2,
	vec3,
	float,
	hash,
	fract,
	sin,
	cos,
	exp,
	abs,
	max,
	floor,
	mod,
	varying,
	cameraPosition,
	positionView,
	pow,
	positionLocal,
} from 'three/tsl';
import { U, assets, smoothstep, jellyAt } from './world.js';

export const SC = { k: 1, P: null }; // how big the car is just now
class Pool {
	constructor(n, additive, atlas) {
		this.n = n;
		this.i = 0;
		this.p = Array.from({ length: n }, () => ({ life: 0 }));
		this.A = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
		this.B = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
		this.C = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
		const a = instancedDynamicBufferAttribute(this.A),
			b = instancedDynamicBufferAttribute(this.B),
			c = instancedDynamicBufferAttribute(this.C);
		const m = new THREE.SpriteNodeMaterial({
			transparent: true,
			depthWrite: false,
			blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
		});
		m.positionNode = a.xyz;
		m.scaleNode = additive ? vec2(a.w, a.w.mul(b.z)) : a.w;
		m.rotationNode = b.x;
		const vb = varying(b),
			vc = varying(c);
		if (additive) {
			m.fog = false;
			const q = uv().sub(0.5).mul(2);
			m.colorNode = vc.rgb.mul(exp(q.length().pow(2).mul(-5)).mul(1.15).sub(0.008).max(0)).mul(vb.y);
			m.opacityNode = float(1);
		} else {
			const t = texture(
				atlas,
				uv()
					.mul(0.5)
					.add(vec2(mod(vb.z, 2), floor(vb.z.div(2))).mul(0.5))
			);
			const sun = vec3(1.5, 1.42, 1.25),
				sky = vec3(0.42, 0.5, 0.62);
			m.colorNode = vc.rgb
				.mul(sky.mul(t.r.mul(1.7).add(0.45)).add(sun.mul(t.g.mul(0.1).add(t.r.mul(0.42)).add(0.05))))
				.add(
					vec3(0.2, 1.4, 5)
						.mul(vc.a)
						.mul(t.b.mul(t.b).mul(t.r.mul(1.1).add(0.25)))
				);
			const near = smoothstep(0.4, 2.6, positionView.z.negate());
			const q = uv().sub(0.5),
				va = varying(a.w),
				soft = smoothstep(
					0,
					va.mul(0.38).add(0.1),
					vb.w.add(
						q.y
							.mul(cos(vb.x))
							.add(q.x.mul(sin(vb.x)))
							.mul(va)
					)
				);
			m.opacityNode = t.b
				.mul(t.b)
				.mul(vb.y)
				.mul(near)
				.mul(soft)
				.min(1); /* past 1 it would take light away from what is behind it */
		}
		const s = new THREE.Sprite(m);
		s.count = n;
		s.frustumCulled = false;
		s.renderOrder = additive ? 7 : 6;
		this.obj = s;
		this.add = additive;
	}
	emit(o) {
		const k = SC.k;
		if (k < 1) {
			const c = SC.P;
			o = { ...o };
			if (!o.raw) {
				o.x = c.x + (o.x - c.x) * k;
				o.y = c.y + (o.y - c.y) * k;
				o.z = c.z + (o.z - c.z) * k;
				if (o.gy !== undefined) o.gy = c.y + (o.gy - c.y) * k;
			}
			for (const q of ['vx', 'vy', 'vz', 'g', 's', 'gs', 'floor']) if (o[q]) o[q] *= k;
			if (o.s === undefined) o.s = k;
		}
		const p = this.p[(this.i = (this.i + 1) % this.n)];
		Object.assign(
			p,
			{
				x: 0,
				y: 0,
				z: 0,
				vx: 0,
				vy: 0,
				vz: 0,
				s: 1,
				gs: 0,
				a: 1,
				r: Math.random() * 6.28,
				vr: (Math.random() - 0.5) * 0.8,
				drag: 0,
				g: 0,
				col: [1, 1, 1],
				fire: 0,
				st: 1,
				gy: -999,
				f: (Math.random() * 4) | 0,
				wind: 0,
				floor: 0,
			},
			o
		);
		p.max = p.life;
	}
	update(dt) {
		const a = this.A.array,
			b = this.B.array,
			c = this.C.array;
		this.p.forEach((p, i) => {
			const k = i * 4;
			if (p.life <= 0) {
				a[k + 3] = 0;
				b[k + 1] = 0;
				return;
			}
			p.life -= dt;
			const t = Math.min(1, 1 - p.life / p.max),
				dr = Math.exp(-p.drag * dt);
			p.vx = p.vx * dr + p.wind * dt;
			p.vy = p.vy * dr - p.g * dt;
			p.vz *= dr;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.z += p.vz * dt;
			p.r += p.vr * dt;
			if (p.floor && p.y < p.floor) {
				p.y = p.floor;
				p.vy *= -0.35;
			}
			a[k] = p.x;
			a[k + 1] = p.y;
			a[k + 2] = p.z;
			a[k + 3] = p.s + p.gs * (1 - Math.exp(-t * 2.2));
			b[k] = p.r;
			b[k + 1] = Math.max(0, this.add ? p.a * (1 - t * t) : p.a * Math.min(1, t * 9) * (1 - t) ** 1.25);
			b[k + 2] = this.add ? p.st : p.f;
			b[k + 3] = p.y - p.gy;
			c[k] = p.col[0];
			c[k + 1] = p.col[1];
			c[k + 2] = p.col[2];
			c[k + 3] = p.fire * Math.max(0, 1 - t * 2.6) ** 2;
		});
		this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = true;
	}
	clear() {
		this.p.forEach(p => (p.life = 0));
	}
}
const R = (a, b) => a + Math.random() * (b - a);
export class FX {
	constructor(scene, atlas, k) {
		this.scene = scene;
		this.smoke = new Pool(k > 0.6 ? 300 : 190, false, atlas);
		this.fire = new Pool(k > 0.6 ? 240 : 150, true);
		scene.add(this.smoke.obj, this.fire.obj);
		this.acc = 0;
		this.columns = [];
		this.k = k;
		// pollen, and scraps of data that thicken as the collapse closes in. Both live on the GPU, in a box around the camera
		const drift = (n, B0, size, sp, data) => {
			const m = new THREE.SpriteNodeMaterial({
				transparent: true,
				depthWrite: false,
				blending: THREE.AdditiveBlending,
			});
			m.fog = false;
			const i = instanceIndex,
				h = k => hash(i.add(k * 977)),
				B = vec3(B0, B0 * 0.45, B0),
				t = U.time,
				v = data
					? vec3(h(4).sub(0.5).mul(3), h(5).mul(4).add(1), h(6).mul(-46).sub(20))
					: vec3(
							h(4)
								.sub(0.3)
								.mul(sp * 2),
							h(5)
								.sub(0.5)
								.mul(sp * 0.4),
							h(6).sub(0.5).mul(sp)
						),
				wob = vec3(
					sin(t.mul(1.7).add(h(7).mul(6))),
					sin(t.mul(2.3).add(h(8).mul(6))),
					cos(t.mul(1.3).add(h(9).mul(6)))
				).mul(data ? 0.1 : 0.5);
			const p = fract(vec3(h(1), h(2), h(3)).add(v.mul(t).add(wob).sub(cameraPosition).div(B)))
				.sub(0.5)
				.mul(B)
				.add(cameraPosition);
			m.positionNode = p;
			const on = data ? smoothstep(h(14), h(14).add(0.1), this.danger) : 1;
			m.scaleNode = h(11).mul(0.8).add(0.4).mul(size).mul(on);
			const q = uv().sub(0.5).mul(2),
				near = smoothstep(1, 4, positionView.z.negate()),
				far = smoothstep(B0 * 0.5, B0 * 0.3, positionView.z.negate());
			if (data) {
				const ch = floor(varying(h(15)).mul(63.9)),
					g = vec2(mod(ch, 8), floor(ch.div(8)));
				m.colorNode = vec3(0.25, 1.3, 3.6).mul(
					texture(
						assets.glyph,
						vec2(g.x.add(uv().x.mul(0.8).add(0.1)), g.y.add(uv().y.mul(0.8).add(0.1))).div(8)
					).r
				);
			} else
				m.colorNode = vec3(1.1, 1, 0.7)
					.mul(smoothstep(1, 0.1, q.length()))
					.mul(
						varying(sin(t.mul(h(12).mul(3).add(1)).add(h(13).mul(9))))
							.mul(0.4)
							.add(0.6)
					);
			m.opacityNode = near.mul(far);
			const s = new THREE.Sprite(m);
			s.count = n;
			s.frustumCulled = false;
			s.renderOrder = 8;
			scene.add(s);
			return s;
		};
		this.skid = new Skid();
		scene.add(this.skid.mesh);
		this.danger = uniform(0);
		this.pollen = drift(Math.round(420 * k), 44, 0.035, 1, false);
		this.data = drift(Math.round(420 * k), 60, 0.3, 1, true);
	}
	dust(x, y, z, o = {}) {
		this.smoke.emit({
			x,
			y,
			z,
			gy: y - 0.35,
			life: R(1, 2),
			s: 0.5,
			gs: 3.4,
			a: 0.42,
			vx: R(-1, 1),
			vy: R(0.4, 1.6),
			vz: R(-1, 1),
			drag: 1.4,
			wind: 0.9,
			col: [0.8, 0.74, 0.62],
			...o,
		});
	}
	sparks(x, y, z, n, vx = 0, vz = 0) {
		for (let i = 0; i < n; i++)
			this.fire.emit({
				x,
				y,
				z,
				life: R(0.25, 0.8),
				s: R(0.05, 0.1),
				a: 1,
				st: 1,
				vx: vx * 0.5 + R(-6, 6),
				vy: R(1, 7),
				vz: vz * 0.5 + R(-6, 6),
				g: 14,
				drag: 0.6,
				col: [14, 7, 2.2],
			});
	}
	shatter(x, y, z, vx, vz) {
		for (let i = 0; i < 34; i++)
			this.fire.emit({
				x: x + R(-0.7, 0.7),
				y: y + R(0, 1.3),
				z: z + R(-0.7, 0.7),
				vx: vx * R(0.5, 1.15) + R(-7, 7),
				vy: R(1, 9),
				vz: vz * R(0.5, 1.15) + R(-7, 7),
				g: 13,
				life: R(0.5, 1.3),
				s: R(0.08, 0.3),
				col: [0.8, 3.4, 9],
				drag: 0.7,
			});
	}
	update(dt) {
		this.smoke.update(dt);
		this.fire.update(dt);
	}
	clear() {
		this.smoke.clear();
		this.fire.clear();
		this.skid.clear();
	}
}
// rubber left on the road by the back wheels
class Skid {
	constructor() {
		const n = (this.n = 420);
		this.i = 0;
		const g = (this.geo = new THREE.BufferGeometry());
		this.p = new THREE.BufferAttribute(new Float32Array(n * 12), 3);
		this.a = new THREE.BufferAttribute(new Float32Array(n * 4), 1);
		for (const q of [this.p, this.a]) q.setUsage(THREE.DynamicDrawUsage);
		g.setAttribute('position', this.p);
		g.setAttribute('ink', this.a);
		const I = [];
		for (let i = 0; i < n; i++) I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
		g.setIndex(I);
		const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
		m.colorNode = vec3(0.006, 0.006, 0.007);
		m.positionNode = positionLocal.add(vec3(0, jellyAt(positionLocal), 0));
		m.opacityNode = varying(attribute('ink', 'float')).mul(smoothstep(0, 5, positionWorld.z.negate().sub(U.front)));
		this.mesh = new THREE.Mesh(g, m);
		this.mesh.frustumCulled = false;
		this.mesh.renderOrder = 1;
		this.w = [null, null];
	}
	// one step of one wheel: x, y, z where the tyre meets the road, rx, rz the axle direction
	mark(k, x, y, z, rx, rz, ink) {
		const w = this.w[k];
		if (ink < 0.02) {
			this.w[k] = null;
			return;
		}
		const n = SC.k,
			h = 0.13 * n;
		if (n < 1) {
			x = SC.P.x + (x - SC.P.x) * n;
			z = SC.P.z + (z - SC.P.z) * n;
			y = SC.P.gy + 0.035 * n;
		}
		const c = { l: [x - rx * h, y, z - rz * h], r: [x + rx * h, y, z + rz * h], ink };
		if (!w) {
			this.w[k] = c;
			return;
		}
		if (Math.hypot(c.l[0] - w.l[0], c.l[2] - w.l[2]) < 0.5 * n) return;
		if (Math.hypot(c.l[0] - w.l[0], c.l[2] - w.l[2]) < 6) {
			const i = (this.i = (this.i + 1) % this.n);
			this.p.array.set([...w.l, ...w.r, ...c.l, ...c.r], i * 12);
			this.a.array.set([w.ink, w.ink, ink, ink], i * 4);
			this.p.needsUpdate = this.a.needsUpdate = true;
		}
		this.w[k] = c;
	}
	clear() {
		this.a.array.fill(0);
		this.a.needsUpdate = true;
		this.w = [null, null];
	}
}

// boost: one broad band of light, as wide as the car, poured out behind it. bend swings its tail as the car turns
export function buildJets() {
	const g = new THREE.Group(),
		k = uniform(0),
		bend = uniform(0),
		LEN = 9,
		m = new THREE.MeshBasicNodeMaterial({
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide,
			blending: THREE.AdditiveBlending,
			fog: false,
		}),
		u = uv(),
		t = U.time,
		z = u.y.mul(LEN);
	const w = abs(u.x.sub(0.5)).mul(2),
		n = texture(assets.noise, vec2(u.x.mul(0.9), z.mul(0.035).sub(t.mul(2.6)))).z,
		fine = texture(assets.noise, vec2(u.x.mul(3.1), z.mul(0.05).sub(t.mul(4.1)))).z,
		tail = pow(max(u.y.div(k.max(0.01)).oneMinus(), 0), 1.6).toVar(),
		band = smoothstep(1, 0.8, w),
		core = smoothstep(0.86, 0.1, w);
	m.colorNode = vec3(0.08, 0.5, 2.4)
		.mul(band)
		.mul(fine.mul(0.9).add(0.55))
		.add(vec3(1.5, 2.7, 4.6).mul(core).mul(tail).mul(n.mul(0.8).add(0.5)))
		.add(
			vec3(2.4, 3.6, 5)
				.mul(smoothstep(0.05, 0, u.y))
				.mul(band)
		)
		.mul(tail)
		.mul(k)
		.mul(smoothstep(0, 0.006, u.y));
	const pg = new THREE.PlaneGeometry(1.62, LEN, 10, 14);
	pg.rotateX(-Math.PI / 2);
	{
		const P = pg.attributes.position,
			q = pg.attributes.uv;
		for (let i = 0; i < P.count; i++) {
			const x = P.getX(i) / 0.81,
				v = P.getZ(i) / LEN + 0.5;
			q.setY(i, v);
			P.setXYZ(i, P.getX(i) * (1 + v * 0.12), 0.44 - x * x * 0.1 - v * 0.16, v * LEN + 2.3);
		}
	}
	m.positionNode = positionLocal.add(vec3(bend.mul(u.y).mul(u.y), 0, 0));
	const o = new THREE.Mesh(pg, m);
	o.frustumCulled = false;
	o.renderOrder = 7;
	g.add(o);
	g.visible = false;
	return { g, k, bend };
}
