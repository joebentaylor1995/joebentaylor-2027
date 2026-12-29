// Birds. They lift off the verge as you come past and cross over the road. As the world fails they fail with it: further on you pass whole flocks that have simply
// stopped, hanging in the air with their wings open
import * as THREE from 'three/webgpu';
import {
	Fn,
	uniform,
	vec3,
	sin,
	cos,
	abs,
	mix,
	positionGeometry,
	step,
	fract,
	instanceIndex,
	hash,
	varying,
	renderGroup,
} from 'three/tsl';
import { U, smoothstep } from './world.js';
import * as T from './track.js';
export class Flock {
	constructor(n) {
		const g = new THREE.BufferGeometry(); // a body and two wings, two joints each
		g.setAttribute(
			'position',
			new THREE.Float32BufferAttribute(
				[
					0, 0, -0.32, 0.07, 0, 0.02, -0.07, 0, 0.02, 0, 0, 0.34, 0.06, 0, -0.1, 0.06, 0, 0.12, 0.34, 0.03,
					-0.02, 0.34, 0.03, 0.13, 0.72, 0, 0.16, -0.06, 0, -0.1, -0.06, 0, 0.12, -0.34, 0.03, -0.02, -0.34,
					0.03, 0.13, -0.72, 0, 0.16,
				],
				3
			)
		);
		g.setIndex([0, 2, 1, 1, 2, 3, 4, 5, 6, 6, 5, 7, 6, 7, 8, 9, 11, 10, 11, 12, 10, 11, 13, 12]);
		this.u = { at: uniform(new THREE.Vector3(0, -99, 0)), t: uniform(0), dir: uniform(0), still: uniform(0) };
		for (const k in this.u) this.u[k].setGroup(renderGroup);
		const u = this.u,
			i = instanceIndex,
			h = q => hash(i.add(q * 977)),
			p = positionGeometry;
		const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
		m.positionNode = Fn(() => {
			const late = h(1).mul(1.6),
				t = u.t.sub(late).max(0),
				up = smoothstep(0, 1.2, t),
				flap = sin(t.mul(h(2).mul(5).add(15)).add(h(3).mul(6.28)))
					.mul(mix(0.95, 0.5, smoothstep(1, 4, t)))
					.mul(up),
				x = abs(p.x),
				wing = vec3(p.x.mul(cos(flap.mul(0.9))), p.y.add(sin(flap).mul(x)), p.z).mul(
					vec3(mix(0.25, 1, up), 1, 1)
				),
				s = h(4).mul(0.45).add(1.0),
				sway = sin(t.mul(0.9).add(h(5).mul(6.28))).mul(0.35),
				a = u.dir.add(sway.mul(0.5)).add(h(6).sub(0.5).mul(0.6)),
				c = cos(a),
				sn = sin(a),
				w = wing.mul(s),
				turned = vec3(w.x.mul(c).add(w.z.mul(sn)), w.y, w.z.mul(c).sub(w.x.mul(sn)));
			const go = t.mul(h(7).mul(5).add(11)),
				home = vec3(h(8).sub(0.5).mul(15), h(9).mul(0.3), h(10).sub(0.5).mul(24));
			return u.at
				.add(home)
				.add(
					vec3(
						sn.negate().mul(go),
						t.mul(h(11).mul(2.2).add(2.6)).mul(up).add(sway.mul(0.8)),
						c.negate().mul(go)
					)
				)
				.add(turned);
		})();
		const e = varying(h(12));
		m.colorNode = mix(
			vec3(0.018, 0.02, 0.028),
			vec3(0.12, 0.62, 1.9),
			step(e, u.still.mul(0.55)).mul(
				step(0.4, fract(U.time.mul(2.3).add(e.mul(9))))
					.mul(0.7)
					.add(0.3)
			)
		);
		this.mesh = new THREE.InstancedMesh(g, m, n);
		const I = new THREE.Matrix4();
		for (let k = 0; k < n; k++) this.mesh.setMatrixAt(k, I);
		this.mesh.frustumCulled = false;
		this.next = 0;
		this.t = 99;
	}
	update(dt, P, ruin, S) {
		if (P.d < this.d0 - 400) this.next = 0;
		this.t += dt;
		if (P.d > this.next && this.t > 5.5) {
			const d = P.d + 95 + Math.random() * 40,
				side = Math.random() < 0.5 ? -1 : 1,
				x = T.xOf(side * (9 + Math.random() * 7), d);
			this.d0 = d;
			this.u.at.value.set(x, T.groundAt(x, d, S) + 0.2, -d);
			this.u.dir.value = side * (0.5 + Math.random() * 0.5);
			this.next = P.d + 210 + Math.random() * 240;
			this.t = 0;
			this.u.still.value = T.smooth(0.35, 0.75, ruin);
			this.stop = Math.random() < this.u.still.value * 1.1 ? 1.6 + Math.random() * 1.4 : 99;
			if (this.stop < 9) this.t = this.stop;
		}
		this.u.t.value = Math.min(this.t - 0.2, this.stop) + (this.stop < 9 ? 0 : 0);
	}
}
