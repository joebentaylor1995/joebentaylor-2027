// Arlo's tennis balls. They sit where a careful driver would never go: tight on the inside of a bend, along the edge of a drop, over a jump.
import * as THREE from 'three/webgpu';
import {
	uniform,
	uv,
	vec3,
	sin,
	abs,
	pow,
	dot,
	mix,
	normalize,
	length,
	normalWorld,
	positionLocal,
	positionWorld,
	cameraPosition,
} from 'three/tsl';
import * as T from './track.js';
import * as W from './world.js';
const { U, smoothstep, h3 } = W,
	MAXN = 26,
	M = new THREE.Matrix4(),
	Q = new THREE.Quaternion(),
	E = new THREE.Euler(),
	V = new THREE.Vector3(),
	S = new THREE.Vector3(),
	Z = new THREE.Matrix4().makeScale(0, 0, 0);
export const balls = [];
export function placeBalls() {
	balls.length = 0;
	const add = (d, u, b, up) => {
			if (balls.length < MAXN)
				balls.push({ d, u, b, x: T.xOf(u, d, b), y: T.roadH(d, b) + up, z: -d, dead: false });
		},
		busy = d =>
			T.GAPS.some(g => d > g.d - 30 && d < g.d + g.len + 16) ||
			T.tinyAt(d) ||
			W.ARCHES.some(a => Math.abs(a - d) < 16) ||
			W.obstacles.some(o => Math.abs(o.d - d) < 9);
	for (const f of T.FORKS) add(f.a + 200, 0, 1, 0.62); // down each of the narrow lanes
	// the inside of the tightest bends
	const bends = [];
	for (let d = 180; d < 4440; d += 6) {
		const k = T.curve(d, 14),
			a = Math.abs(k);
		if (a > 0.0065 && a >= Math.abs(T.curve(d - 6, 14)) && a > Math.abs(T.curve(d + 6, 14)) && !busy(d))
			bends.push({ d, a, s: Math.sign(k) });
	}
	const pick = [];
	for (const b of bends.sort((x, y) => y.a - x.a))
		if (pick.length < 8 && pick.every(p => Math.abs(p.d - b.d) > 150)) pick.push(b);
	for (const b of pick) add(b.d, b.s * 5.9, 0, 0.62);
	// the edge of a drop, and the top of a jump
	let n = 0;
	for (const g of T.GAPS) {
		if (g.last) continue;
		if (g.side && n++ % 2 === 0 && !T.forkAt(g.d)) add(g.d + g.len / 2, -g.side * 1.9, 0, 0.62);
		else if (!g.side) add(g.d + g.len * 0.5, 0, 0, 3.4);
	}
	balls.sort((a, b) => a.d - b.d);
}
export class Balls {
	constructor(scene) {
		// yellow felt with a white seam, and enough light in it to be seen from a long way off
		const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }),
			p = normalize(positionLocal),
			seam = abs(p.y.sub(sin(p.x.atan(p.z).mul(2)).mul(0.52))),
			line = smoothstep(0.085, 0.045, seam),
			fz = pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))).oneMinus(), 2),
			nap = h3(p.mul(60).floor()).mul(0.25).add(0.8);
		m.colorNode = mix(vec3(0.62, 0.86, 0.06).mul(nap), vec3(0.95, 0.97, 0.92), line);
		m.emissiveNode = mix(vec3(0.55, 0.85, 0.04), vec3(0.8, 0.9, 0.6), line).mul(fz.mul(1.4).add(0.55));
		const b = new THREE.MeshBasicNodeMaterial({
				transparent: true,
				depthWrite: false,
				blending: THREE.AdditiveBlending,
				side: THREE.DoubleSide,
				fog: false,
			}),
			l = length(uv().sub(0.5).mul(2));
		b.colorNode = vec3(0.9, 1.3, 0.12).mul(
			smoothstep(1, 0.8, l)
				.mul(smoothstep(0.62, 0.84, l))
				.add(smoothstep(0.7, 0, l).mul(0.28))
		);
		const g = new THREE.SphereGeometry(0.42, 20, 14),
			d = new THREE.PlaneGeometry(2.6, 2.6);
		d.rotateX(-Math.PI / 2);
		this.g = new THREE.Group();
		this.me = [
			[g, m],
			[d, b],
		].map(([g, m]) => {
			const i = new THREE.InstancedMesh(g, m, MAXN);
			i.frustumCulled = false;
			i.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
			this.g.add(i);
			return i;
		});
		this.me[1].renderOrder = 5;
		this.me[0].castShadow = true;
		scene.add(this.g);
		placeBalls();
	}
	reset() {
		for (const b of balls) b.dead = false;
		this.got = 0;
	}
	// returns the ball on the frame you take it
	update(dt, P, live, time) {
		let got = null;
		balls.forEach((b, i) => {
			if (
				live &&
				!b.dead &&
				b.b === P.b &&
				Math.abs(b.d - P.d) < 3 &&
				Math.abs(b.x - P.x) < 2.0 * T.widen(b.d, b.b) &&
				Math.abs(P.y + 0.7 - b.y - T.jelly(b.x, b.d)) < 2.6
			) {
				b.dead = true;
				this.got++;
				got = b;
			}
			if (b.dead || b.d < P.d - 14 || b.d > P.d + 260 || b.d < U.front.value + 3) {
				for (const m of this.me) m.setMatrixAt(i, Z);
				return;
			}
			const jy = T.jelly(b.x, b.d),
				h = Math.abs(Math.sin(time * 3.4 + i * 1.7)),
				sq = 1 - 0.16 * Math.exp(-h * 9);
			this.me[0].setMatrixAt(
				i,
				M.compose(
					V.set(b.x, b.y + jy + h * 0.85, b.z),
					Q.setFromEuler(E.set(time * 2.6 + i, time * 1.1, i)),
					S.set(1, sq, 1)
				)
			);
			this.me[1].setMatrixAt(
				i,
				M.compose(
					V.set(b.x, b.y + jy - (b.y - T.roadH(b.d, b.b) > 2 ? 0 : 0.54), b.z),
					Q.identity(),
					S.setScalar(1 - h * 0.35)
				)
			);
		});
		for (const m of this.me) {
			m.count = Math.max(1, balls.length);
			m.instanceMatrix.needsUpdate = true;
		}
		return got;
	}
}
// The bark that breaks her: rings of sound that leave the car and climb to her face
export class Bark {
	constructor(scene) {
		const m = new THREE.MeshBasicNodeMaterial({
				transparent: true,
				depthWrite: false,
				blending: THREE.AdditiveBlending,
				side: THREE.DoubleSide,
				fog: false,
			}),
			k = (this.k = uniform(0));
		m.colorNode = vec3(3.4, 1.9, 0.55).mul(k);
		const g = new THREE.TorusGeometry(1, 0.035, 6, 56);
		this.me = new THREE.InstancedMesh(g, m, 5);
		this.me.frustumCulled = false;
		this.me.visible = false;
		this.me.renderOrder = 7;
		scene.add(this.me);
		this.t = 9;
		this.a = new THREE.Vector3();
		this.b = new THREE.Vector3();
	}
	fire(P, to) {
		this.t = 0;
		this.a.set(P.x, P.y + 1.2, P.z);
		this.to = to;
	}
	update(dt, P) {
		if (this.t > 1.5) {
			this.me.visible = false;
			return;
		}
		this.t += dt;
		this.me.visible = true;
		this.a.set(P.x, P.y + 1.2, P.z);
		this.b.set(...this.to());
		this.k.value = Math.max(0, 1 - this.t / 1.4);
		V.copy(this.b).sub(this.a);
		const L = V.length();
		Q.setFromUnitVectors(S.set(0, 0, 1), V.normalize());
		for (let i = 0; i < 5; i++) {
			const q = Math.max(0, Math.min(1, (this.t - i * 0.07) / 0.62)),
				r = q > 0 && q < 1 ? 2 + q * q * 34 : 0;
			this.me.setMatrixAt(i, M.compose(V.lerpVectors(this.a, this.b, q), Q, S.setScalar(r + 1e-4)));
		}
		this.me.instanceMatrix.needsUpdate = true;
	}
}
