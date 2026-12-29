// Boost. Pieces of the portal's light that broke off when it was dragged away. Boost comes back by itself on the road; one of these fills it at once. In Horde the first one switches it on
import * as THREE from 'three/webgpu';
import {
	uv,
	vec3,
	sin,
	abs,
	pow,
	dot,
	normalize,
	normalWorld,
	cameraPosition,
	positionWorld,
	positionGeometry,
	length,
	mix,
} from 'three/tsl';
import * as T from './track.js';
import { U, smoothstep } from './world.js';
const AT = [262, 470, 745, 1105, 1405, 1690, 1905, 2235, 2550, 2795, 3165, 3425, 3790, 3945, 4170, 4270],
	LANES = T.FORKS.map(f => (f.a + f.b) / 2);
export const cells = [...AT, ...LANES].map(() => ({}));
export function placeCells() {
	const r = T.rand(71 + T.NOW.seed);
	[...AT, ...LANES].forEach((d, i) => {
		const b = i >= AT.length ? 1 : 0;
		let u = i ? (r() < 0.5 ? -1 : 1) * (1.2 + r() * 2.4) : 0;
		if (b) u *= 0.4;
		else for (const g of T.GAPS) if (g.side && d > g.d - 60 && d < g.d + g.len + 14) u = -g.side * (2.2 + r());
		Object.assign(cells[i], { d, u, b, x: T.xOf(u, d, b), z: -d, y: T.roadH(d, b), dead: false });
	});
}
placeCells();
// two arrowheads, one after the other, pointing up the road
export const arrows = () => {
	const s = new THREE.Shape(
			[
				[0, 0.52],
				[0.56, -0.06],
				[0.56, -0.4],
				[0, 0.16],
				[-0.56, -0.4],
				[-0.56, -0.06],
			].map(p => new THREE.Vector2(...p))
		),
		g = new THREE.ExtrudeGeometry(s, {
			depth: 0.13,
			bevelEnabled: true,
			bevelSize: 0.03,
			bevelThickness: 0.03,
			bevelSegments: 1,
		});
	g.translate(0, 0, -0.065);
	return g;
};
export const glowing = () => {
	const m = new THREE.MeshBasicNodeMaterial({ fog: false }),
		f = pow(abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)))).oneMinus(), 2);
	m.colorNode = mix(
		vec3(1.9, 0.82, 0.16),
		vec3(5.2, 3.6, 1.7),
		f
			.add(
				sin(U.time.mul(6).add(positionWorld.z).add(positionGeometry.y.mul(5)))
					.mul(0.22)
					.add(0.18)
			)
			.clamp(0, 1)
	);
	return m;
};
const Z = new THREE.Matrix4().makeScale(0, 0, 0),
	M = new THREE.Matrix4(),
	Q = new THREE.Quaternion(),
	E = new THREE.Euler(),
	V = new THREE.Vector3(),
	S = new THREE.Vector3();
export class Cells {
	constructor(scene) {
		const add = o =>
				new THREE.MeshBasicNodeMaterial({
					transparent: true,
					depthWrite: false,
					blending: THREE.AdditiveBlending,
					side: THREE.DoubleSide,
					fog: false,
					...o,
				}),
			l = length(uv().sub(0.5).mul(2)),
			disc = add(),
			beam = add();
		disc.colorNode = vec3(2.0, 0.95, 0.22).mul(
			smoothstep(1, 0.78, l)
				.mul(smoothstep(0.58, 0.82, l))
				.add(smoothstep(0.7, 0, l).mul(0.3))
		);
		beam.colorNode = vec3(1.3, 0.55, 0.12)
			.mul(pow(uv().y.oneMinus(), 2.4))
			.mul(smoothstep(0.5, 0.08, abs(uv().x.sub(0.5))))
			.mul(0.6);
		const dg = new THREE.PlaneGeometry(3, 3);
		dg.rotateX(-Math.PI / 2);
		const bg = new THREE.PlaneGeometry(1.1, 8);
		bg.translate(0, 4, 0);
		this.g = new THREE.Group();
		scene.add(this.g);
		this.me = [
			[arrows(), glowing(), cells.length * 2],
			[dg, disc, cells.length],
			[bg, beam, cells.length],
		].map(([g, m, n]) => {
			const i = new THREE.InstancedMesh(g, m, n);
			i.frustumCulled = false;
			i.renderOrder = 5;
			for (let k = 0; k < n; k++) i.setMatrixAt(k, Z);
			this.g.add(i);
			return i;
		});
	}
	reset() {
		for (const c of cells) c.dead = false;
		this.got = 0;
	}
	// returns the cell on the frame you take it
	update(dt, P, live, time) {
		let got = null;
		cells.forEach((c, i) => {
			const near = !c.dead && c.d > P.d - 20 && c.d < P.d + 420 && c.d > U.front.value + 4,
				y = c.y + (near ? T.jelly(c.x, c.d) : 0);
			if (
				live &&
				near &&
				c.b === P.b &&
				Math.abs(c.d - P.d) < 3.4 &&
				Math.abs(c.x - P.x) < 2.5 * T.widen(c.d, c.b) &&
				P.y - y < 2.4
			) {
				c.dead = true;
				this.got++;
				got = c;
			}
			if (!near || c.dead) {
				for (const k of [0, 1]) this.me[0].setMatrixAt(i * 2 + k, Z);
				this.me[1].setMatrixAt(i, Z);
				this.me[2].setMatrixAt(i, Z);
				return;
			}
			const face = Math.atan(-T.roadSlope(c.d, c.b));
			Q.setFromEuler(E.set(-0.18, face, 0, 'YXZ'));
			for (const k of [0, 1]) {
				const w = Math.sin(time * 4.2 - k * 1.1 + i);
				this.me[0].setMatrixAt(
					i * 2 + k,
					M.compose(V.set(c.x, y + 0.92 + k * 0.52 + w * 0.06, c.z - k * 0.16), Q, S.setScalar(1 + w * 0.05))
				);
			}
			this.me[1].setMatrixAt(
				i,
				M.compose(V.set(c.x, y + 0.07, c.z), E.set(0, 0, 0) && Q.identity(), S.setScalar(1))
			);
			this.me[2].setMatrixAt(i, M.compose(V.set(c.x, y, c.z), Q, S));
		});
		for (const m of this.me) m.instanceMatrix.needsUpdate = true;
		return got;
	}
}
