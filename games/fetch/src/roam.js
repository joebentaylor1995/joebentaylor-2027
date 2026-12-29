// Free roam. The same sunny country he is waiting in, with no road through it and no end to it: tarmac to slide on, ramps, blocks to break, and ground that has gone to jelly.
// One square of country, 1536 m across, that meets itself at every edge, so you can drive for ever in any direction
import * as THREE from 'three/webgpu';
import {
	Fn,
	uniform,
	texture,
	varying,
	float,
	vec2,
	vec3,
	mix,
	sin,
	pow,
	abs,
	max,
	min,
	dot,
	normalize,
	length,
	fract,
	step,
	hash,
	instanceIndex,
	positionLocal,
	positionWorld,
	positionGeometry,
	normalLocal,
	cameraPosition,
	fwidth,
	output,
	vec4,
	renderGroup,
} from 'three/tsl';
import * as T from './track.js';
import { U, assets as A, smoothstep, toView, copse, jellyAt, ringAt, bulge } from './world.js';
import { homeSun, grower } from './home.js';

const L = 1536,
	N = 512,
	C = L / N,
	O = new THREE.Vector3(0, 0, -12000),
	S = T.smooth,
	SUN = vec3(homeSun.x, homeSun.y, homeSun.z),
	clk = uniform(0),
	calm = uniform(1);
clk.setGroup(renderGroup);
calm.setGroup(renderGroup);
export const at = O;
const wrap = v => v - Math.round(v / L) * L,
	box = (x, z, p) => {
		const c = Math.cos(p.a),
			s = Math.sin(p.a),
			dx = wrap(x - p.x),
			dz = wrap(z - p.z),
			u = Math.abs(dx * c - dz * s) - p.w + p.r,
			v = Math.abs(dx * s + dz * c) - p.l + p.r;
		return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - p.r;
	};
// tarmac: one big square to start on, a long strip to find out how fast it goes, and two more places to slide
const PANS = [
	{ x: 0, z: 0, w: 92, l: 92, r: 34, a: 0 },
	{ x: 250, z: -330, w: 26, l: 330, r: 26, a: 0.52 },
	{ x: -470, z: 250, w: 84, l: 84, r: 84, a: 0 },
	{ x: -330, z: -470, w: 60, l: 105, r: 40, a: -0.7 },
];
const JELLIES = [
	{ x: 300, z: 300, r: 215 },
	{ x: -370, z: -110, r: 170 },
	{ x: 610, z: 40, r: 120 },
];
const tarmac = (x, z) => Math.min(...PANS.map(p => box(x, z, p))),
	gel = (x, z) => Math.max(...JELLIES.map(j => S(j.r, j.r - 46, Math.hypot(wrap(x - j.x), wrap(z - j.z)))));
// noise that repeats every square
const R = new Float32Array(4096);
{
	const r = T.rand(5);
	for (let i = 0; i < 4096; i++) R[i] = r() * 2 - 1;
}
const pn = (x, z, p) => {
	x = (x / L) * p;
	z = (z / L) * p;
	const i = Math.floor(x),
		j = Math.floor(z),
		f = x - i,
		g = z - j,
		u = f * f * (3 - 2 * f),
		v = g * g * (3 - 2 * g),
		h = (a, b) => R[((((a % p) + p) % p) * 61 + (((b % p) + p) % p) * 17 + p * 131) & 4095];
	return T.mix(T.mix(h(i, j), h(i + 1, j), u), T.mix(h(i, j + 1), h(i + 1, j + 1), u), v);
};
const hills = (x, z) => {
	const e = tarmac(x, z),
		k = S(3, 95, e) * (1 - gel(x, z) * 0.85);
	return (
		(7 + pn(x, z, 5) * 15 + pn(x, z, 11) * 8 + pn(x, z, 24) * 3.8) * k +
		pn(x, z, 60) * 0.5 * S(2, 20, e) * (1 - gel(x, z))
	);
};
// ramps: x, z, which way they send you, width, length, height. All of them stand on flat ground
const RAMPS = [
	[-52, -30, 0, 9, 13, 2.1],
	[58, 34, Math.PI, 9, 13, 2.1],
	[14, 74, -1.571, 7, 10, 1.4],
	[186, -466, 0.52, 11, 18, 3.4],
	[314, -194, 0.52 + Math.PI, 11, 18, 3.4],
	[-470, 285, 0, 10, 15, 2.6],
	[-440, 215, 2.2, 8, 11, 1.7],
	[-330, -470, -0.7, 10, 15, 2.6],
].map(([x, z, ry, w, l, h]) => ({ x, z, ry, w, l, h, c: Math.cos(ry), s: Math.sin(ry) }));
// how high a ramp is under a point, or -1 beside it
const onRamp = (r, lx, lz) => {
	const dx = wrap(lx - r.x),
		dz = wrap(lz - r.z);
	if (dx * dx + dz * dz > 500) return -1;
	const u = dx * r.c - dz * r.s,
		v = -(dx * r.s + dz * r.c) + r.l / 2;
	return Math.abs(u) > r.w / 2 || v < 0 || v > r.l ? -1 : r.h * (v / r.l) ** 1.45;
};

let F = null,
	map = null;
async function bake(tell) {
	const hf = THREE.DataUtils.toHalfFloat,
		bk = THREE.DataUtils.fromHalfFloat,
		D = new Uint16Array(N * N * 4);
	F = new Float32Array(N * N * 3);
	for (let j = 0, q = 0, k = 0; j < N; j++) {
		if (j % 64 === 63) await tell(j / N);
		for (let i = 0; i < N; i++, q += 4, k += 3) {
			const x = i * C - L / 2,
				z = j * C - L / 2;
			D[q] = hf(hills(x, z));
			D[q + 1] = hf(Math.max(-40, Math.min(60, tarmac(x, z))));
			D[q + 2] = hf(gel(x, z));
			D[q + 3] = hf(1);
			F[k] = bk(D[q]);
			F[k + 1] = bk(D[q + 1]);
			F[k + 2] = bk(D[q + 2]);
		}
	}
	map = new THREE.DataTexture(D, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
	map.magFilter = map.minFilter = THREE.LinearFilter;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.needsUpdate = true;
}
// what the graphics card reads, worked out the same way for the car: height, metres from tarmac, how much jelly
const out3 = [0, 0, 0];
function read(x, z, o = out3) {
	const u = (x - O.x + L / 2) / C,
		v = (z - O.z + L / 2) / C,
		i = Math.floor(u),
		j = Math.floor(v),
		f = u - i,
		g = v - j,
		m = q => ((q % N) + N) % N,
		a = (m(j) * N + m(i)) * 3,
		b = (m(j) * N + m(i + 1)) * 3,
		c = (m(j + 1) * N + m(i)) * 3,
		d = (m(j + 1) * N + m(i + 1)) * 3;
	for (let k = 0; k < 3; k++)
		o[k] = (F[a + k] * (1 - f) + F[b + k] * f) * (1 - g) + (F[c + k] * (1 - f) + F[d + k] * f) * g;
	return o;
}
let time = 0;
const swell = (x, z) =>
	(Math.sin(x * 0.086 + z * 0.066 - time * 1.35) * 0.95 +
		Math.sin(z * 0.118 - x * 0.052 + time * 1.7) * 0.75 +
		Math.sin(x * 0.23 + z * 0.16 - time * 2.7) * 0.16) *
	calm.value;
const ramp = (x, z) => {
	let h = 0;
	for (const r of RAMPS) h = Math.max(h, onRamp(r, x - O.x, z - O.z));
	return h;
};
export const height = (x, z) => {
	const q = read(x, z);
	return q[0] + (q[2] > 0.002 ? q[2] * swell(x, z) : 0) + ramp(x, z);
};
export const offTar = (x, z) => {
	const q = read(x, z);
	return q[2] > 0.4 ? 0.05 : S(-0.5, 1.5, q[1]) * 0.42;
};
export const inJelly = (x, z) => read(x, z)[2];
// the same, for the shaders
const look = xz =>
		texture(
			map,
			xz
				.sub(vec2(O.x, O.z))
				.add(L / 2)
				.div(C)
				.add(0.5)
				.div(N)
		).level(0),
	swellN = xz =>
		sin(xz.x.mul(0.086).add(xz.y.mul(0.066)).sub(clk.mul(1.35)))
			.mul(0.95)
			.add(sin(xz.y.mul(0.118).sub(xz.x.mul(0.052)).add(clk.mul(1.7))).mul(0.75))
			.add(sin(xz.x.mul(0.23).add(xz.y.mul(0.16)).sub(clk.mul(2.7))).mul(0.16))
			.mul(calm);
const lift = Fn(([xz]) => {
	const q = look(xz).toVar();
	return q.x.add(q.z.mul(swellN(xz).add(bulge(vec3(xz.x, 0, xz.y)))));
});

// tell reports how far it has got, 0 to 1, and gives the page a moment to draw it
export async function buildRoam(k, grass, lite, tell = async () => 0) {
	await bake(p => tell(p * 0.5));
	const g = new THREE.Group(),
		P = positionWorld,
		noise = A.noise;
	g.visible = false;
	// the ground: rings of coarser and coarser squares round the car, each one snapped to its own grid so nothing swims
	const gm = new THREE.MeshStandardNodeMaterial({ metalness: 0 }),
		RINGS = [];
	{
		// positionWorld would be circular here, so the place is worked out from the mesh's own offset
		const off = uniform(new THREE.Vector3()).onObjectUpdate(({ object }, self) =>
				self.value.setFromMatrixPosition(object.matrixWorld)
			),
			xz = positionLocal.xz.add(off.xz),
			q = look(xz).toVar();
		gm.positionNode = vec3(
			positionLocal.x,
			q.x
				.add(q.z.mul(swellN(xz).add(bulge(vec3(xz.x, 0, xz.y)))))
				.add(jellyAt(vec3(xz.x, 0, xz.y)))
				.sub(positionLocal.y),
			positionLocal.z
		);
		const e = 1.5,
			p = P.xz,
			h = (a, b) => lift(p.add(vec2(a, b))),
			nx = h(-e, 0).sub(h(e, 0)),
			nz = h(0, -e).sub(h(0, e)),
			m = look(p).toVar(),
			s = m.y,
			j = smoothstep(0.05, 0.75, m.z).toVar(),
			rg = ringAt(P).toVar(),
			sv = rg.x;
		const nA = texture(noise, p.mul(0.011)).toVar(),
			nB = texture(noise, p.mul(0.067)).toVar(),
			nC = texture(noise, p.mul(0.23)).toVar(),
			ac = texture(A.asC, p.mul(0.19)).rgb,
			an = texture(A.asN, p.mul(0.19)),
			gc = texture(A.gsC, p.mul(0.16)).rgb,
			vc = texture(A.grC, p.mul(0.17)).rgb,
			vn = texture(A.grN, p.mul(0.17));
		const tar = smoothstep(0.25, -0.15, s.add(nC.z.sub(0.5).mul(0.5))).toVar(),
			verge = smoothstep(2.6, 0.3, s.add(nB.z.sub(0.5).mul(2.4))),
			gcol = gc
				.mul(
					mix(
						vec3(0.62, 1.02, 0.3),
						vec3(1.1, 1.05, 0.42),
						smoothstep(0.36, 0.7, nA.z.mul(0.65).add(nB.z.mul(0.4)))
					)
				)
				.mul(nB.z.mul(0.5).add(0.72))
				.toVar();
		// paint: an edge line round every piece of tarmac, and rings on the first one to slide round
		const o = p.sub(vec2(O.x, O.z)),
			w = o.sub(o.div(L).add(0.5).floor().mul(L)),
			rr = length(w),
			line = (d, t) => smoothstep(t, t - 0.05, abs(d)),
			centre = step(max(abs(w.x), abs(w.y)), 92),
			paint = max(
				line(s.add(1.6), 0.11),
				max(
					max(line(rr.sub(14), 0.13), line(rr.sub(32), 0.13)),
					max(line(w.x, 0.09), line(w.y, 0.09)).mul(step(rr, 32)).mul(step(14, rr))
				).mul(centre)
			)
				.mul(smoothstep(0.92, 0.66, nC.z))
				.mul(tar);
		const asph = mix(
				ac.mul(vec3(0.66, 0.65, 0.66)).mul(nB.z.mul(0.24).add(0.86)),
				vec3(0.74, 0.73, 0.7),
				paint.mul(0.85)
			),
			dry = mix(mix(gcol, vc.mul(vec3(0.62, 0.54, 0.4)), verge.mul(0.85)), asph, tar);
		// jelly: deep and clear, with the grid it was drawn on showing through and light sitting on the tops
		const sw = swellN(p).toVar(),
			F0 = pow(max(dot(normalize(cameraPosition.sub(P)), vec3(0, 1, 0)), 0).oneMinus(), 3),
			gl = q => {
				const f = fwidth(q).max(0.0005);
				return smoothstep(f.mul(1.6).add(0.01), f.mul(0.4), abs(fract(q).sub(0.5))).mul(
					smoothstep(0.45, 0.05, f)
				);
			},
			net = max(gl(p.x.div(6)), gl(p.y.div(6))),
			top = smoothstep(-1.1, 1.5, sw.add(bulge(P).mul(2)));
		gm.colorNode = mix(dry, mix(vec3(0.002, 0.03, 0.13), vec3(0.03, 0.34, 0.62), top.mul(top)), j);
		gm.roughnessNode = mix(mix(float(0.95), float(0.78), tar), float(0.4), j);
		gm.metalnessNode = float(0);
		const nn = mix(vn.xy, an.xy, tar).mul(2).sub(1).mul(max(tar, verge)).mul(0.8).mul(j.oneMinus()),
			sx = jellyAt(P.add(vec3(1, 0, 0))).sub(sv),
			sz = jellyAt(P.add(vec3(0, 0, 1))).sub(sv);
		gm.normalNode = toView(
			normalize(vec3(nx.sub(sx.mul(e * 2)), e * 2, nz.sub(sz.mul(e * 2))).add(vec3(nn.x, 0, nn.y).mul(e * 2)))
		);
		const V = normalize(P.sub(cameraPosition)),
			rim = smoothstep(0.02, 0.5, m.z).mul(smoothstep(0.98, 0.5, m.z));
		gm.emissiveNode = vec3(0.05, 0.5, 1.15)
			.mul(net.mul(top.mul(top).mul(3.2).add(0.3)).add(top.mul(top).mul(top).mul(0.22)).add(F0.mul(0.06)))
			.mul(j)
			.add(vec3(0.05, 0.55, 1.3).mul(rim).mul(0.35))
			.add(
				vec3(0.1, 0.75, 2.0)
					.mul(
						rg.z
							.min(1)
							.mul(0.9)
							.add(net.mul(rg.y.min(1)).mul(smoothstep(-0.3, 0.9, sv).mul(1.2).add(0.15)))
					)
					.mul(max(tar, j))
			)
			.add(
				gcol
					.mul(vec3(1.2, 1.0, 0.35))
					.mul(pow(max(dot(V, SUN), 0), 3))
					.mul(smoothstep(20, 90, length(P.sub(cameraPosition))))
					.mul(0.26)
					.mul(max(max(tar, verge), j).oneMinus())
			);
		gm.outputNode = vec4(output.rgb.min(1.0), output.a); // the sun on wet jelly would otherwise flood the whole picture
		const n = 64;
		for (let l = 0; l < 5; l++) {
			const c = 3 * 2 ** l,
				I = [],
				V = [],
				hole = l ? n / 4 - 1 : 0;
			for (let a = 0; a <= n; a++)
				for (let b = 0; b <= n; b++) V.push((b - n / 2) * c, l * 0.04, (a - n / 2) * c);
			for (let a = 0; a < n; a++)
				for (let b = 0; b < n; b++) {
					if (Math.abs(a + 0.5 - n / 2) < hole && Math.abs(b + 0.5 - n / 2) < hole) continue;
					const i = a * (n + 1) + b;
					I.push(i, i + n + 1, i + 1, i + 1, i + n + 1, i + n + 2);
				}
			const G = new THREE.BufferGeometry();
			G.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
			G.setAttribute(
				'normal',
				new THREE.Float32BufferAttribute(
					V.map((_, i) => (i % 3 === 1 ? 1 : 0)),
					3
				)
			);
			G.setIndex(I);
			const me = new THREE.Mesh(G, gm);
			me.frustumCulled = false;
			me.receiveShadow = true;
			me.userData.c = c * 2;
			g.add(me);
			RINGS.push(me);
		}
	}
	await tell(0.6, 'Growing the grass');
	// grass and flowers, everywhere that is neither tarmac nor jelly
	const grow = grower(
			g,
			xz => {
				const q = look(xz).toVar();
				return vec3(
					q.x.add(jellyAt(vec3(xz.x, 0, xz.y))),
					q.y.add(3.7).sub(smoothstep(0, 0.25, q.z).mul(60)),
					0
				);
			},
			0.62
		),
		[near, wide, bloom] = grass.children;
	grow(near.geometry, Math.round(30000 * k), 46, 0.3);
	grow(wide.geometry, Math.round(34000 * k), 170, 0.36);
	grow(bloom.geometry, Math.round(6500 * k), 80, 0.36, true);
	g.userData.grass = g.children.filter(m => m.userData.shift !== undefined);
	await tell(0.75, 'Setting out the ramps');
	// ramps: solid wedges, dark, with light along the edges and arrows that run up them
	const rm = new THREE.MeshStandardNodeMaterial({ metalness: 0.1, roughness: 0.42 }),
		topF = varying(step(0.5, normalLocal.y)),
		pl = varying(positionGeometry);
	{
		const v = pl.z.negate().add(0.5),
			ar = fract(v.mul(3).add(abs(pl.x).mul(1.1)).sub(U.time.mul(0.8))),
			chev = smoothstep(0.34, 0.3, abs(ar.sub(0.5))).mul(smoothstep(0.4, 0.36, abs(pl.x))),
			rim = max(smoothstep(0.465, 0.48, abs(pl.x)), smoothstep(0.975, 0.985, v));
		rm.colorNode = mix(vec3(0.012, 0.016, 0.026), vec3(0.02, 0.028, 0.045), topF);
		rm.emissiveNode = vec3(0.08, 0.62, 1.7).mul(
			rim.mul(1.3).add(chev.mul(0.42)).mul(topF).add(topF.oneMinus().mul(0.05))
		);
	}
	const wedge = (() => {
		const V = [],
			I = [],
			n = 12,
			pt = (x, i, y) => V.push(x, y, 0.5 - i / n) - 1;
		const q = (a, b, c, d) => {
				const i = V.length / 3;
				V.push(...a, ...b, ...c, ...d);
				I.push(i, i + 1, i + 2, i, i + 2, i + 3);
			},
			h = i => (i / n) ** 1.45,
			z = i => 0.5 - i / n;
		for (let i = 0; i < n; i++) {
			q([-0.5, h(i), z(i)], [0.5, h(i), z(i)], [0.5, h(i + 1), z(i + 1)], [-0.5, h(i + 1), z(i + 1)]);
			q([0.5, -0.1, z(i)], [0.5, -0.1, z(i + 1)], [0.5, h(i + 1), z(i + 1)], [0.5, h(i), z(i)]);
			q([-0.5, -0.1, z(i + 1)], [-0.5, -0.1, z(i)], [-0.5, h(i), z(i)], [-0.5, h(i + 1), z(i + 1)]);
		}
		q([0.5, -0.1, -0.5], [-0.5, -0.1, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]);
		const G = new THREE.BufferGeometry();
		G.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
		G.setIndex(I);
		G.computeVertexNormals();
		return G;
	})();
	const ramps = RAMPS.map(r => {
		const m = new THREE.Mesh(wedge, rm);
		m.scale.set(r.w, r.h, r.l);
		m.rotation.y = r.ry;
		m.castShadow = m.receiveShadow = true;
		g.add(m);
		return m;
	});
	// blocks, in little walls and heaps
	const r = T.rand(23),
		B = [],
		heap = (x, z, a, w, up) => {
			const s = 1.7;
			for (let y = 0; y < up; y++)
				for (let i = 0; i < w - y; i++) {
					const q = (i - (w - 1 - y) / 2) * (s + 0.12);
					B.push({
						x: x + Math.cos(a) * q,
						z: z - Math.sin(a) * q,
						y: s * (y + 0.5) + y * 0.02,
						s,
						ry: a + (r() - 0.5) * 0.12,
						t: 0,
						dead: false,
						h: r(),
					});
				}
		};
	heap(0, -78, 0, 5, 3);
	heap(-24, 80, 0, 4, 3);
	heap(-74, 20, 1.571, 4, 2);
	heap(66, -58, 0.7, 4, 3);
	heap(250, -330, 0.52, 5, 3);
	heap(-470, 188, 0, 6, 3);
	heap(-520, 262, 1.2, 4, 2);
	heap(-352, -440, -0.7, 4, 3);
	heap(-300, -520, 0.9, 3, 2);
	const bm = new THREE.MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.1 });
	{
		const p = abs(positionGeometry),
			a = max(min(p.x, p.y), max(min(p.y, p.z), min(p.x, p.z))),
			ed = smoothstep(0.455, 0.478, a),
			id = hash(instanceIndex.add(7));
		bm.colorNode = mix(vec3(0.02, 0.028, 0.045), vec3(0.55, 0.16, 0.035), step(0.62, id));
		bm.emissiveNode = mix(vec3(0.1, 0.75, 2.0), vec3(2.2, 0.85, 0.22), step(0.62, id))
			.mul(ed)
			.mul(1.1);
	}
	const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bm, B.length);
	blocks.frustumCulled = false;
	blocks.castShadow = blocks.receiveShadow = true;
	g.add(blocks);
	await tell(0.85, 'Planting trees');
	// trees, in company, well away from anywhere you would want to slide
	const tl = { oak: [], ash: [], aspen: [], pine: [], bush: [] },
		trunks = [],
		put = (sp, x, z, s) => {
			x = wrap(x);
			z = wrap(z);
			if (tarmac(x, z) < (sp === 'bush' ? 9 : 44) || gel(x, z) > 0.01) return;
			const it = { x, z, y: hills(x, z) - 0.15, s, ry: r() * 6.28, sp };
			tl[sp].push(it);
			if (sp !== 'bush') trunks.push(it);
		};
	for (let c = 0; c < (lite ? 46 : 74); c++) {
		const x = (r() - 0.5) * L,
			z = (r() - 0.5) * L,
			n = (2 + r() * 6) | 0,
			pine = r() < 0.32;
		for (let q = 0; q < n; q++) {
			const a = r() * 6.28,
				D = 5 + r() * 17;
			put(
				pine ? 'pine' : ['oak', 'ash', 'aspen'][(r() * 3) | 0],
				x + Math.cos(a) * D,
				z + Math.sin(a) * D,
				0.75 + r() * 0.7
			);
			if (r() < 0.4) put('bush', x + Math.cos(a) * D * 1.3, z + Math.sin(a) * D * 1.3, 0.5 + r() * 0.8);
		}
	}
	for (const k in tl)
		for (const it of tl[k]) {
			it.x += O.x;
			it.z += O.z;
		}
	const lods = copse(g, tl);

	const M = new THREE.Matrix4(),
		Q = new THREE.Quaternion(),
		E = new THREE.Euler(),
		V1 = new THREE.Vector3(),
		V2 = new THREE.Vector3(),
		near_ = (v, c) => v + Math.round((c - v) / L) * L;
	let lx = 1e9,
		lz = 1e9,
		lq = 0;
	// put a copy of everything on whichever repeat of the square is closest to the car
	g.userData.update = (cam, q, dt) => {
		clk.value = time;
		const X = cam.position.x,
			Z = cam.position.z;
		for (const m of RINGS) {
			const c = m.userData.c;
			m.position.set(Math.round(X / c) * c, 0, Math.round(Z / c) * c);
			m.updateMatrixWorld();
		}
		RAMPS.forEach((r, i) => ramps[i].position.set(near_(O.x + r.x, X), hillAt(r), near_(O.z + r.z, Z)));
		B.forEach((b, i) => {
			const x = near_(O.x + b.x, X),
				z = near_(O.z + b.z, Z);
			if (b.dead && (b.t += dt) > 12 && Math.hypot(x - X, z - Z) > 70) b.dead = false;
			b.wx = x;
			b.wz = z;
			b.g ??= read(O.x + b.x, O.z + b.z)[0];
			blocks.setMatrixAt(
				i,
				M.compose(V1.set(x, b.g + b.y, z), Q.setFromEuler(E.set(0, b.ry, 0)), V2.setScalar(b.dead ? 0 : b.s))
			);
		});
		blocks.instanceMatrix.needsUpdate = true;
		if (Math.hypot(X - lx, Z - lz) > 7 || q !== lq) {
			lx = X;
			lz = Z;
			lq = q;
			for (const o of lods) {
				for (const it of o.items) {
					const x = near_(it.x, X),
						z = near_(it.z, Z);
					if (x !== it.x || z !== it.z) {
						it.x = it.m[12] = x;
						it.z = it.m[14] = z;
					}
				}
				o.update(X, Z, 1e4, q);
			}
		}
	};
	const hillAt = r => (r.y ??= read(O.x + r.x, O.z + r.z)[0]);
	g.userData.stir = () => {
		lx = 1e9;
	};
	// the nearest trunk within reach of a point, as [x, z]. Looked up in a coarse grid, because every agent asks several times a frame
	{
		const C2 = 24,
			W2 = L / C2,
			key = (i, j) => (((i % W2) + W2) % W2) * W2 + (((j % W2) + W2) % W2),
			grid = new Map();
		for (const t of trunks) {
			const k = key(Math.floor((t.x - O.x) / C2), Math.floor((t.z - O.z) / C2));
			(grid.get(k) || grid.set(k, []).get(k)).push([t.x, t.z]);
		}
		g.userData.trunk = (x, z, reach) => {
			const i = Math.floor((x - O.x) / C2),
				j = Math.floor((z - O.z) / C2);
			for (let a = -1; a < 2; a++)
				for (let b = -1; b < 2; b++) {
					const l = grid.get(key(i + a, j + b));
					if (l)
						for (const t of l) {
							const X = near_(t[0], x),
								Z = near_(t[1], z);
							if (Math.abs(X - x) < reach && Math.abs(Z - z) < reach && Math.hypot(X - x, Z - z) < reach)
								return [X, Z];
						}
				}
			return null;
		};
	}
	g.userData.break_ = (x, y, z, reach, out) => {
		for (const b of B)
			if (
				!b.dead &&
				b.wx !== undefined &&
				Math.abs(b.wx - x) < reach &&
				Math.abs(b.wz - z) < reach &&
				b.g + b.y - y < 3
			) {
				b.dead = true;
				b.t = 0;
				out(b);
			}
	};
	// what the car runs into. Returns what it hit: 'block', 'tree' or 'ramp'
	g.userData.touch = (P, reach, out) => {
		const s = Math.sin(P.yaw),
			c = Math.cos(P.yaw),
			hit = [];
		for (const b of B)
			if (!b.dead) {
				const dx = b.wx - P.x,
					dz = b.wz - P.z,
					D = Math.hypot(dx, dz);
				if (D > 40) continue;
				const f = -(dx * s + dz * c),
					l = dx * c - dz * s,
					h = b.g + b.y - P.y;
				if (
					reach
						? D < reach
						: Math.abs(f) < 2.5 + b.s * 0.55 &&
							Math.abs(l) < 1.0 + b.s * 0.55 &&
							h < 1.5 + b.s * 0.5 &&
							h > -0.6 - b.s * 0.5
				) {
					b.dead = true;
					b.t = 0;
					hit.push(b);
				}
			}
		if (hit.length) out('block', hit);
		if (reach) return;
		// anything left standing on nothing comes down with it
		for (const h of hit)
			for (const b of B)
				if (!b.dead && b.y > h.y && Math.hypot(b.wx - h.wx, b.wz - h.wz) < 1.5) {
					b.dead = true;
					b.t = 0;
					out('block', [b]);
				}
		if (P.y - P.gy < 2.5)
			for (const t of trunks) {
				const dx = near_(t.x, P.x) - P.x,
					dz = near_(t.z, P.z) - P.z;
				if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
				const f = -(dx * s + dz * c),
					l = dx * c - dz * s;
				if (Math.abs(f) < 2.4 + t.s * 0.3 && Math.abs(l) < 0.95 + t.s * 0.3) {
					out('tree', t, dx, dz);
					break;
				}
			}
		// the tall end of a ramp is a wall
		if (P.speed > 1) {
			const w = P.s < 0 ? -1 : 1,
				nx = P.x - s * 2.5 * w - O.x,
				nz = P.z - c * 2.5 * w - O.z;
			for (const r of RAMPS) {
				const h = onRamp(r, nx, nz);
				if (h > 0.8 && hillAt(r) + h - P.y > 0.75 && onRamp(r, P.x - O.x, P.z - O.z) < 0) {
					out('ramp', r);
					break;
				}
			}
		}
	};
	return g;
}
export const tick = (t, still) => {
	time = t;
	calm.value = still ? 0.4 : 1;
};
