// Shockwave cores: small charges standing on the road. Pick one up, press E, and anything very close is deleted.
import { SC } from './fx.js';
import * as THREE from 'three/webgpu';
import {
	Fn,
	uniform,
	uv,
	vec3,
	sin,
	fract,
	abs,
	pow,
	dot,
	normalize,
	normalWorld,
	cameraPosition,
	positionWorld,
	positionLocal,
	length,
	atan,
	mix,
	max,
} from 'three/tsl';
import * as T from './track.js';
import { U, smoothstep } from './world.js';

export const MAX = 2,
	KILL = 9.5;
const AT = [300, 690, 960, 1330, 1560, 1745, 2130, 2350, 2640, 2850, 3040, 3235, 3500, 3650, 3850, 4010, 4120, 4245],
	LANES = T.FORKS.map(f => f.b - 78);
// always on the solid side when a break is near
export const cores = [...AT, ...LANES].map(() => ({}));
// one more waits on each of the lanes, where only the brave will find it
export function placeCores() {
	const r = T.rand(44 + T.NOW.seed);
	[...AT, ...LANES].forEach((d, i) => {
		const b = i >= AT.length ? 1 : 0;
		let u = (i % 2 ? 1 : -1) * (2 + r() * 1.6);
		if (b) u *= 0.5;
		else for (const g of T.GAPS) if (g.side && d > g.d - 60 && d < g.d + g.len + 14) u = -g.side * (2.6 + r());
		Object.assign(cores[i], { d, u, x: T.xOf(u, d, b), z: -d, y: T.roadH(d, b) + 0.95, dead: false });
	});
}
placeCores();
export class Pulse {
	constructor(scene) {
		this.g = new THREE.Group();
		this.n = 0;
		this.t = 9;
		this.k = uniform(0);
		this.a = uniform(0);
		scene.add(this.g);
		const N = cores.length,
			mt = o =>
				new THREE.MeshBasicNodeMaterial({
					transparent: true,
					depthWrite: false,
					blending: THREE.AdditiveBlending,
					side: THREE.DoubleSide,
					fog: false,
					...o,
				});
		const f = pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))).oneMinus(), 2.2),
			core = new THREE.MeshBasicNodeMaterial({ fog: false });
		core.colorNode = mix(
			vec3(0.05, 0.5, 1.6),
			vec3(2.2, 3.4, 4.6),
			f.mul(0.6).add(sin(U.time.mul(7).add(positionWorld.z)).mul(0.2).add(0.2))
		);
		const ring = mt();
		ring.colorNode = vec3(0.5, 1.7, 3.6);
		const beam = mt();
		beam.colorNode = vec3(0.12, 0.55, 1.4)
			.mul(pow(uv().y.oneMinus(), 2.2))
			.mul(smoothstep(0.5, 0.1, abs(uv().x.sub(0.5))))
			.mul(0.7);
		const disc = mt();
		const q = uv().sub(0.5).mul(2),
			l = length(q);
		disc.colorNode = vec3(0.15, 0.7, 1.8)
			.mul(smoothstep(1, 0.75, l))
			.mul(smoothstep(0.55, 0.8, l).add(smoothstep(0.6, 0, l).mul(0.35)));
		const dg = new THREE.PlaneGeometry(2.6, 2.6);
		dg.rotateX(-Math.PI / 2);
		const bg = new THREE.PlaneGeometry(0.9, 9);
		bg.translate(0, 4.5, 0);
		this.me = [
			[new THREE.OctahedronGeometry(0.3, 0), core],
			[new THREE.TorusGeometry(0.62, 0.025, 6, 40), ring],
			[bg, beam],
			[dg, disc],
		].map(([g, m]) => {
			const i = new THREE.InstancedMesh(g, m, N);
			i.frustumCulled = false;
			i.renderOrder = 5;
			this.g.add(i);
			return i;
		});
		// the wave itself: a dome of code and a ring racing over the ground
		const dome = mt({ side: THREE.DoubleSide });
		dome.colorNode = Fn(() => {
			const p = positionLocal,
				rim = pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))).oneMinus(), 2.5),
				g = max(smoothstep(0.93, 1, fract(p.y.mul(16))), smoothstep(0.95, 1, fract(atan(p.x, p.z).mul(9))));
			return vec3(0.35, 1.5, 4)
				.mul(rim.mul(0.9).add(g.mul(0.42)).add(0.01))
				.mul(this.a);
		})();
		this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), dome);
		const w = mt();
		w.colorNode = vec3(0.6, 2.2, 5.2)
			.mul(smoothstep(0.72, 0.97, l))
			.mul(smoothstep(1, 0.975, l))
			.mul(this.a)
			.mul(1.6);
		const wg = new THREE.PlaneGeometry(2, 2);
		wg.rotateX(-Math.PI / 2);
		this.wave = new THREE.Mesh(wg, w);
		for (const o of [this.dome, this.wave]) {
			o.frustumCulled = false;
			o.renderOrder = 7;
			o.visible = false;
			scene.add(o);
		}
		this.dome.visible = this.wave.visible = false;
	}
	reset(level = 1, start = 0) {
		this.n = start;
		this.t = 9;
		cores.forEach((c, i) => (c.dead = level > 1 && i % 5 < Math.min(3, level - 1)));
	} // fewer of them each level
	// returns true on the frame a core is collected
	update(dt, P, u, time) {
		let got = false;
		const M = Pulse.M,
			Q = Pulse.Q,
			E = Pulse.E,
			V = Pulse.V,
			S = Pulse.S;
		cores.forEach((c, i) => {
			const jy = Math.abs(c.d - P.d) < 430 ? T.jelly(c.x, c.d) : 0;
			if (
				!c.dead &&
				Math.abs(c.d - P.d) < 3.2 &&
				Math.abs(u) < 50 &&
				Math.abs(c.x - P.x) < 2.3 * T.widen(c.d) &&
				P.y - (c.y + jy - 0.95) < 2.2
			) {
				c.dead = true;
				if (this.n < MAX) this.n++;
				got = true;
			}
			const near = !c.dead && c.d > P.d - 30 && c.d < P.d + 420 && -c.z > U.front.value + 4,
				y = c.y + jy + Math.sin(time * 2.4 + i) * 0.1;
			if (!near) {
				for (const m of this.me) m.setMatrixAt(i, Pulse.Z);
				return;
			}
			this.me[0].setMatrixAt(
				i,
				M.compose(V.set(c.x, y, c.z), Q.setFromEuler(E.set(0, time * 2.2 + i, 0)), S.set(1, 1.5, 1))
			);
			this.me[1].setMatrixAt(
				i,
				M.compose(
					V,
					Q.setFromEuler(E.set(1.57 + Math.sin(time * 1.7 + i) * 0.5, Math.cos(time * 1.3 + i) * 0.5, 0)),
					S.setScalar(1)
				)
			);
			this.me[2].setMatrixAt(i, M.compose(V.set(c.x, c.y + jy - 0.95, c.z), Q.identity(), S));
			this.me[3].setMatrixAt(i, M.compose(V.set(c.x, c.y + jy - 0.88, c.z), Q, S));
		});
		for (const m of this.me) m.instanceMatrix.needsUpdate = true;
		this.t += dt;
		this.pose(this.t, P, P.q);
		return got;
	}
	pose(t, P, q) {
		const z = SC.k,
			k = t / 0.55,
			on = k < 1;
		this.dome.visible = this.wave.visible = on;
		if (on) {
			const e = 1 - (1 - k) ** 3;
			this.a.value = (1 - k) ** 1.4;
			this.dome.position.set(P.x, P.y, P.z);
			this.dome.scale.set(e * 15 + 0.5, e * 8 + 0.5, e * 15 + 0.5).multiplyScalar(z);
			this.wave.position.set(P.x, P.y + 0.25 * z, P.z);
			this.wave.scale.setScalar((e * 26 + 0.5) * z);
			this.wave.quaternion.copy(q);
		}
	}
	fire() {
		if (!this.n) return false;
		this.n--;
		this.t = 0;
		return true;
	}
}
Pulse.M = new THREE.Matrix4();
Pulse.Q = new THREE.Quaternion();
Pulse.E = new THREE.Euler();
Pulse.V = new THREE.Vector3();
Pulse.S = new THREE.Vector3();
Pulse.Z = new THREE.Matrix4().makeScale(0, 0, 0);
