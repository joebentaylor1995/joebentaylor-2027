// The simulation glitching: ten seconds of rain, night, or almost no gravity. Each one takes something and gives something.
import * as THREE from 'three/webgpu';
import { vec2, vec3, fract, hash, instanceIndex, normalize, length, cameraPosition, positionGeometry } from 'three/tsl';
import { U, smoothstep } from './world.js';

export const KINDS = {
	rain: { t: 8, say: 'rain' },
	night: { t: 8, say: 'lights' },
	float: { t: 10, say: 'grav' },
};
export class Weather {
	constructor(scene, k) {
		const n = Math.round(1700 * k),
			g = new THREE.PlaneGeometry(0.014, 1.1),
			m = new THREE.MeshBasicNodeMaterial({
				transparent: true,
				depthWrite: false,
				side: THREE.DoubleSide,
				fog: false,
			}),
			i = instanceIndex,
			B = vec3(38, 18, 38),
			h = q => hash(i.add(q * 811));
		const p = fract(
				vec3(h(1), h(2), h(3))
					.add(vec3(0.05, -1.35, 0.02).mul(U.time.mul(h(4).mul(0.3).add(0.85))))
					.sub(cameraPosition.div(B))
			)
				.sub(0.5)
				.mul(B)
				.add(cameraPosition),
			side = normalize(vec2(p.z.sub(cameraPosition.z), cameraPosition.x.sub(p.x)).add(1e-4)),
			r = length(p.sub(cameraPosition));
		m.positionNode = p.add(
			vec3(
				side.x.mul(positionGeometry.x).add(positionGeometry.y.mul(0.07)),
				positionGeometry.y,
				side.y.mul(positionGeometry.x)
			)
		);
		m.colorNode = vec3(0.72, 0.8, 0.88);
		m.opacityNode = smoothstep(19, 9, r)
			.mul(smoothstep(0.6, 2.5, r))
			.mul(U.rain)
			.mul(0.34);
		const M = (this.drops = new THREE.InstancedMesh(g, m, n)),
			I = new THREE.Matrix4();
		for (let q = 0; q < n; q++) M.setMatrixAt(q, I);
		M.frustumCulled = false;
		M.renderOrder = 8;
		M.visible = false;
		scene.add(M);
		this.k = { rain: 0, night: 0, float: 0 };
		this.reset(1);
	}
	// where each one starts. Gravity goes just before the second long jump, and the daily road swaps the other two
	reset(level) {
		const a = level % 2 ? ['rain', 'night'] : ['night', 'rain'];
		this.plan = [
			[1562, a[0]],
			[1945, 'float'],
			[2475, a[1]],
		];
		this.i = 0;
		this.now = null;
		this.left = 0;
		for (const q in this.k) this.k[q] = 0;
		this.apply(0);
	}
	// returns the kind on the frame it begins, or 'clear' on the frame it stops
	update(dt, d, live) {
		let ev = null;
		if (live) {
			const n = this.plan[this.i];
			if (n && d > n[0]) {
				this.i++;
				if (d < n[0] + 260) {
					this.now = n[1];
					this.left = KINDS[n[1]].t;
					ev = n[1];
				}
			}
			if (this.now) {
				this.left -= dt;
				if (this.left <= 0 || d > 2905) {
					this.now = null;
					ev = 'clear';
				}
			}
		} else if (this.now && !live) this.now = null;
		for (const q in this.k) {
			const w = this.now === q ? 1 : 0;
			this.k[q] = w > this.k[q] ? Math.min(w, this.k[q] + dt * 2.6) : Math.max(w, this.k[q] - dt * 1.5);
		}
		this.apply(dt);
		return ev;
	}
	apply(dt) {
		U.rain.value = this.k.rain;
		U.night.value = this.k.night;
		U.lift.value = this.k.float;
		U.wet.value =
			this.k.rain > 0.3
				? dt
					? Math.min(1, U.wet.value + dt * 1.1)
					: 1
				: dt
					? Math.max(0, U.wet.value - dt * 0.16)
					: 0;
		this.drops.visible = this.k.rain > 0.01;
	}
}
