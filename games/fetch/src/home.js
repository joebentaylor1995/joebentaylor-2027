// Where the road was going all along. Grass, hills, one quiet road, and somebody waiting on it.
import * as THREE from 'three/webgpu';
import {
	Fn,
	uniform,
	texture,
	attribute,
	varying,
	float,
	vec2,
	vec3,
	mix,
	sin,
	cos,
	exp,
	pow,
	abs,
	max,
	dot,
	normalize,
	length,
	fract,
	step,
	select,
	hash,
	atan,
	instanceIndex,
	positionWorld,
	positionGeometry,
	normalWorld,
	cameraPosition,
	uv,
	renderGroup,
} from 'three/tsl';
import * as T from './track.js';
import { U, assets as A, smoothstep, toView, copse } from './world.js';
import { tex } from './files.js';

export const D = { gate: uniform(1), box: uniform(0), at: new THREE.Vector3(0, 0, -7000) };
D.gate.setGroup(renderGroup);
D.box.setGroup(renderGroup);
export const homeSun = new THREE.Vector3(-0.36, 0.27, -0.89).normalize();
const SUN = vec3(homeSun.x, homeSun.y, homeSun.z),
	N = () => A.noise,
	S = T.smooth;
// the road, by how far it is past the place where the car stops. Straight and level there, then away over the hills
export const roadX = s =>
		S(46, 190, s) * (Math.sin((s - 46) / 92) * 25 - Math.sin((s - 46) / 41) * 4) + S(300, 620, s) * 46,
	roadY = s =>
		-2.6 * S(34, 104, s) + 10.5 * S(96, 235, s) - 5.5 * S(240, 318, s) + 21 * S(312, 455, s) - 46 * S(474, 700, s);
export const bearing = s => Math.atan((roadX(s - 0.6) - roadX(s + 0.6)) / 1.2),
	slope = s => Math.atan((roadY(s + 0.6) - roadY(s - 0.6)) / 1.2);
const swell = (x, s) => T.fbm(x * 0.0052 + 3.1, s * 0.0047 + 1.7, 3) * 34 + T.fbm(x * 0.017 + 9, s * 0.015, 2) * 5;
export const land = (x, s) => {
	const u = Math.abs(x - roadX(s)),
		far = S(10, 120, u),
		up = S(60, 330, u) * 20 + S(-130, -420, s) * 26;
	return (
		roadY(s) +
		(swell(x, s) + 7) * far * 0.9 +
		up -
		0.1 * S(3.7, 5.4, u) +
		0.22 * S(6, 13, u) * (T.fbm(x * 0.09, s * 0.09, 2) + 0.3)
	);
};

export const homeSky = Fn(([dirIn]) => {
	const dir = normalize(dirIn).toVar(),
		y = max(dir.y, 0).toVar(),
		sd = max(dot(dir, SUN), 0).toVar(),
		t = U.time,
		p = dir.xz.div(y.add(0.17)),
		n = (a, b) => texture(N(), vec2(a, b));
	const c = mix(
		vec3(0.075, 0.235, 0.6),
		mix(vec3(0.5, 0.66, 0.84), vec3(1.32, 0.88, 0.54), pow(sd, 6)),
		pow(y.oneMinus(), 6.5)
	).toVar();
	const w = texture(N(), p.mul(0.052).add(t.mul(0.001)).add(0.31)).toVar(),
		n2 = texture(N(), p.mul(0.18).add(w.z.mul(0.1)).add(t.mul(0.0015))).toVar(),
		n3 = texture(N(), p.mul(0.52).add(n2.z.mul(0.07))).toVar(),
		den = w.z.mul(0.72).add(n2.z.mul(0.36)).add(n3.z.mul(0.14)).toVar(),
		cv = smoothstep(0.63, 0.88, den),
		core = smoothstep(0.7, 1.0, den);
	c.assign(
		mix(
			c,
			mix(
				mix(vec3(1.35, 1.24, 1.15), vec3(2.0, 1.35, 0.82), pow(sd, 3)),
				vec3(0.6, 0.6, 0.7),
				core.mul(0.75)
			).add(pow(sd, 6).mul(cv.oneMinus())),
			cv.mul(smoothstep(0.02, 0.17, y)).mul(0.92)
		)
	);
	c.addAssign(vec3(42, 29, 15).mul(pow(sd, 1500))).addAssign(vec3(2.6, 1.45, 0.62).mul(pow(sd, 16)).mul(0.34));
	// two far ranges, going blue
	const az = atan(dir.x, dir.z.negate()),
		r = y.div(max(length(dir.xz), 0.05)),
		r1 = n(az.mul(0.31).add(0.62), 0.37)
			.y.mul(0.105)
			.add(n(az.mul(1.7), 0.7).z.mul(0.02)),
		r2 = n(az.mul(0.5).add(0.15), 0.81)
			.y.mul(0.07)
			.add(n(az.mul(2.9), 0.2).z.mul(0.012)),
		warm = pow(sd, 3);
	c.assign(mix(c, mix(vec3(0.36, 0.5, 0.68), vec3(1.02, 0.74, 0.56), warm), smoothstep(0, 0.003, r1.sub(r))));
	c.assign(mix(c, mix(vec3(0.24, 0.38, 0.4), vec3(0.66, 0.5, 0.36), warm), smoothstep(0, 0.002, r2.sub(r))));
	// only in what the car reflects: one long soft light along each side, so the bodywork keeps its shape
	const strip = (x, k) =>
		smoothstep(0.16, 0.06, abs(dir.x.sub(x)))
			.mul(smoothstep(0.1, 0.22, dir.y))
			.mul(smoothstep(0.62, 0.46, dir.y))
			.mul(k);
	c.addAssign(
		vec3(1.1, 1.05, 0.95)
			.mul(strip(-0.74, 1.3).add(strip(0.78, 0.9)))
			.mul(D.box)
	);
	return mix(c, mix(vec3(0.16, 0.2, 0.07), vec3(0.34, 0.28, 0.12), warm), step(dir.y, 0));
});
export const fogHome = d => {
	const v = normalize(positionWorld.sub(cameraPosition)),
		se = pow(max(dot(v, SUN), 0), 9);
	return [mix(vec3(0.5, 0.64, 0.8), vec3(1.12, 0.8, 0.54), se), exp(d.mul(-0.00105)).oneMinus()];
};

export async function loadHome() {
	const [c, n] = await Promise.all([tex('concrete-c', 1), tex('concrete-n')]);
	A.coC = c;
	A.coN = n;
}
// the same blades and flowers as the rest of the world, on any ground. at gives the height at a place and how far it is from the nearest road
export const grower =
	(g, at, tall = 1) =>
	(src, n, B, shift, flower) => {
		const q = new THREE.InstancedBufferGeometry();
		for (const a in src.attributes) q.setAttribute(a, src.attributes[a]);
		q.setIndex(src.index);
		q.instanceCount = n;
		const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, side: THREE.DoubleSide }),
			i = instanceIndex,
			B0 = uniform(B + 5, 'uint'),
			BF = uniform(B),
			h = a =>
				hash(
					i
						.mul(7)
						.add(B0)
						.add(a * 13)
				),
			eye = U.grass;
		m.positionNode = Fn(() => {
			const c = eye.xy,
				xz = fract(vec2(h(1), h(2)).sub(c.div(BF)))
					.sub(0.5)
					.mul(BF)
					.add(c)
					.toVar(),
				L = at(xz).toVar(),
				n0 = texture(N(), xz.mul(0.021)).level(0).z,
				n1 = texture(N(), xz.mul(0.13)).level(0).z,
				edge = smoothstep(BF.mul(0.5), BF.mul(0.36), max(abs(xz.x.sub(c.x)), abs(xz.y.sub(c.y)))),
				s = edge
					.mul(h(3).mul(0.7).add(0.6))
					.mul(smoothstep(3.95, 5.6, L.y.add(n1.sub(0.5).mul(1.3))))
					.mul(smoothstep(4, 10, L.y).mul(0.55).add(0.55))
					.mul(tall)
					.toVar();
			if (flower) s.mulAssign(smoothstep(0.44, 0.56, n0.add(n1.mul(0.14))));
			else s.mulAssign(mix(0.75, 1.35, smoothstep(0.35, 0.65, n0)));
			const a = h(4).mul(6.283),
				p = positionGeometry.mul(s).toVar(),
				r = vec3(p.x.mul(cos(a)).sub(p.z.mul(sin(a))), p.y, p.x.mul(sin(a)).add(p.z.mul(cos(a)))).toVar(),
				t = U.time,
				gust = texture(N(), xz.mul(0.012).sub(vec2(t.mul(0.05), t.mul(0.03)))).level(0).z,
				w = sin(t.mul(2.4).add(xz.x.mul(0.6)).add(xz.y.mul(0.4)).add(h(5).mul(2)))
					.mul(0.1)
					.add(gust.sub(0.35).mul(0.9))
					.mul(pow(p.y, 1.4));
			r.x.addAssign(w.mul(0.8));
			r.z.addAssign(w.mul(0.4));
			return vec3(xz.x.add(r.x), L.x.add(r.y).sub(0.03), xz.y.add(r.z));
		})();
		const tip = varying(attribute('tip', 'vec2')),
			pn = texture(N(), positionWorld.xz.mul(0.009)).z,
			id = varying(h(6));
		let col;
		if (flower) {
			const f = varying(h(8)),
				petal = select(
					f.lessThan(0.42),
					vec3(0.95, 0.93, 0.84),
					select(
						f.lessThan(0.74),
						vec3(0.98, 0.72, 0.06),
						select(f.lessThan(0.88), vec3(0.86, 0.09, 0.06), vec3(0.42, 0.24, 0.86))
					)
				);
			col = mix(vec3(0.08, 0.19, 0.02), petal, step(0.8, tip.x));
		} else
			col = mix(
				vec3(0.036, 0.075, 0.009),
				mix(vec3(0.19, 0.34, 0.036), vec3(0.42, 0.44, 0.09), smoothstep(0.35, 0.8, pn.add(tip.y.mul(0.35)))),
				tip.x.mul(0.9).add(0.05)
			).mul(id.mul(0.4).add(0.8));
		m.colorNode = col;
		m.emissiveNode = col
			.mul(tip.x)
			.mul(vec3(1.25, 1.05, 0.38))
			.mul(
				pow(max(dot(normalize(positionWorld.sub(cameraPosition)), SUN), 0), 3)
					.mul(0.62)
					.add(0.08)
			);
		m.normalNode = toView(normalize(vec3(0, 1, 0).add(normalWorld.mul(0.35))));
		const me = new THREE.Mesh(q, m);
		me.frustumCulled = false;
		me.receiveShadow = true;
		me.userData.shift = shift;
		g.add(me);
		return me;
	};
const X0 = 350,
	S0 = -450,
	S1 = 950,
	STEP = 2,
	TW = (X0 * 2) / STEP + 1,
	TH = (S1 - S0) / STEP + 1;
export function buildHome(k, grass, lite) {
	const g = new THREE.Group(),
		O = D.at,
		P = positionWorld;
	g.visible = false;
	// how high the ground is and how far from the road, for anything that grows on it
	const F = new Uint16Array(TW * TH * 4),
		hf = THREE.DataUtils.toHalfFloat;
	for (let j = 0, q = 0; j < TH; j++) {
		const s = S0 + j * STEP,
			rx = roadX(s);
		for (let i = 0; i < TW; i++, q += 4) {
			const x = -X0 + i * STEP;
			F[q] = hf(land(x, s));
			F[q + 1] = hf(Math.min(60, Math.abs(x - rx)));
			F[q + 3] = hf(1);
		}
	}
	const map = new THREE.DataTexture(F, TW, TH, THREE.RGBAFormat, THREE.HalfFloatType);
	map.magFilter = map.minFilter = THREE.LinearFilter;
	map.needsUpdate = true;
	const at = xz =>
		texture(
			map,
			vec2(
				xz.x.sub(O.x).add(X0).div(STEP).add(0.5).div(TW),
				float(O.z).sub(xz.y).sub(S0).div(STEP).add(0.5).div(TH)
			)
		).level(0);
	// the ground: fine by the road, coarse in the hills
	const xs = [],
		ss = [];
	for (let x = 0, d = 1.2; x < X0; x += d, d = Math.min(16, d * (x > 9 ? 1.1 : 1))) xs.push(x);
	xs.push(X0);
	const X = [
		...xs
			.slice(1)
			.reverse()
			.map(x => -x),
		...xs,
	];
	for (let s = S0; s < S1; s += s < -130 ? 12 : s < 480 ? 3 : 12) ss.push(s);
	ss.push(S1);
	const pos = [],
		nor = [],
		side = [],
		idx = [],
		v = new THREE.Vector3();
	ss.forEach((s, j) => {
		const rx = roadX(s),
			w = S(480, 700, s) + S(-130, -200, s);
		X.forEach((x0, i) => {
			const x = x0 + rx * (1 - S(120, 300, Math.abs(x0))),
				e = Math.abs(x0) < 12 ? 0.5 : 2;
			pos.push(O.x + x, land(x, s), O.z - s);
			v.set(land(x - e, s) - land(x + e, s), 2 * e, land(x, s + e) - land(x, s - e)).normalize();
			nor.push(v.x, v.y, v.z);
			side.push(x - rx);
			if (i && j) {
				const a = (j - 1) * X.length + i - 1,
					b = a + X.length;
				idx.push(a, a + 1, b, a + 1, b + 1, b);
			}
		});
	});
	const tg = new THREE.BufferGeometry();
	tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	tg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
	tg.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
	tg.setIndex(idx);
	const gm = new THREE.MeshStandardNodeMaterial(),
		u = varying(attribute('side', 'float')),
		au = abs(u),
		nA = texture(N(), P.xz.mul(0.011)).toVar(),
		nB = texture(N(), P.xz.mul(0.067)).toVar(),
		nC = texture(N(), P.xz.mul(0.23)).toVar(),
		ac = texture(A.asC, P.xz.mul(0.19)).rgb,
		an = texture(A.asN, P.xz.mul(0.19)),
		gc = texture(A.gsC, P.xz.mul(0.16)).rgb,
		vc = texture(A.grC, P.xz.mul(0.17)).rgb,
		vn = texture(A.grN, P.xz.mul(0.17));
	const road = smoothstep(3.62, 3.4, au.add(nC.z.sub(0.5).mul(0.3))),
		verge = smoothstep(4.7, 3.9, au.add(nB.z.sub(0.5).mul(1.5))),
		dash = smoothstep(0.075, 0.045, au)
			.mul(step(fract(P.z.div(6)), 0.42))
			.mul(smoothstep(0.7, 0.45, nC.z))
			.mul(road),
		field = mix(
			vec3(0.62, 1.02, 0.3),
			vec3(1.1, 1.05, 0.42),
			smoothstep(0.36, 0.7, nA.z.mul(0.65).add(nB.z.mul(0.4)))
		),
		gcol = gc.mul(field).mul(nB.z.mul(0.5).add(0.72)).toVar();
	gm.colorNode = mix(
		mix(gcol, vc.mul(vec3(0.62, 0.54, 0.4)), verge.mul(0.85)),
		mix(
			ac.mul(vec3(0.62, 0.6, 0.6)).mul(
				smoothstep(0.9, 2.2, abs(au.sub(1.7)))
					.mul(0.1)
					.add(0.92)
			),
			vec3(0.62, 0.6, 0.56),
			dash.mul(0.8)
		),
		road
	);
	gm.roughnessNode = mix(float(0.95), float(0.8), road);
	const nn = mix(vn.xy, an.xy, road).mul(2).sub(1).mul(max(road, verge)).mul(0.8);
	gm.normalNode = toView(normalize(normalWorld.add(vec3(nn.x, 0, nn.y))));
	gm.emissiveNode = gcol
		.mul(vec3(1.2, 1.0, 0.35))
		.mul(pow(max(dot(normalize(P.sub(cameraPosition)), SUN), 0), 3))
		.mul(smoothstep(20, 90, length(P.sub(cameraPosition))))
		.mul(0.26)
		.mul(max(road, verge).oneMinus());
	const ground = new THREE.Mesh(tg, gm);
	ground.receiveShadow = true;
	ground.frustumCulled = false;
	g.add(ground);
	// what grows on it
	const plant = grower(g, at);
	const [near, wide, bloom] = grass.children;
	plant(near.geometry, Math.round(30000 * k), 46, 0.3);
	plant(wide.geometry, Math.round(34000 * k), 170, 0.36);
	plant(bloom.geometry, Math.round(6500 * k), 80, 0.36, true);
	// trees: a few on their own, the rest in company
	const r = T.rand(77),
		L = { oak: [], ash: [], aspen: [], pine: [], bush: [] },
		put = (sp, x, s, z) => {
			const u = Math.abs(x - roadX(s));
			if (u < (sp === 'bush' ? 6.5 : 10) || Math.abs(x) > X0 - 8) return;
			L[sp].push({ x: O.x + x, y: land(x, s) - 0.15, z: O.z - s, s: z, ry: r() * 6.28, sp });
		};
	put('oak', -15.5, 31, 1.25);
	put('oak', 22, 58, 1.35);
	put('ash', -27, 74, 1.1);
	put('oak', 17, -32, 1.2);
	put('ash', -21, -58, 1.1);
	put('oak', 30, -84, 1.3);
	put('bush', -9.5, 22, 0.9);
	put('bush', 11, 27, 1.1);
	for (let c = 0; c < (lite ? 26 : 38); c++) {
		const s = -330 + r() * 1050,
			sd = r() < 0.5 ? -1 : 1,
			x = roadX(s) + sd * (30 + r() ** 1.3 * 210),
			n = (2 + r() * 6) | 0,
			pine = r() < 0.3;
		for (let q = 0; q < n; q++) {
			const a = r() * 6.28,
				R = 4 + r() * 15;
			put(
				pine ? 'pine' : ['oak', 'ash', 'aspen'][(r() * 3) | 0],
				x + Math.cos(a) * R,
				s + Math.sin(a) * R,
				0.75 + r() * 0.7
			);
			if (r() < 0.4) put('bush', x + Math.cos(a) * R * 1.3, s + Math.sin(a) * R * 1.3, 0.5 + r() * 0.8);
		}
	}
	const lods = copse(g, L);
	// pollen, drifting through the light
	const pn = Math.round(260 * k),
		pg = new THREE.PlaneGeometry(1, 1),
		pm = new THREE.MeshBasicNodeMaterial({
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			fog: false,
		}),
		i = instanceIndex,
		hx = q => hash(i.add(q * 811)),
		Bx = vec3(22, 6, 22),
		t = U.time,
		pp = fract(
			vec3(
				hx(1).add(t.mul(0.012)),
				hx(2).add(sin(t.mul(0.4).add(hx(5).mul(6))).mul(0.05)),
				hx(3).add(t.mul(0.007))
			).sub(cameraPosition.div(Bx))
		)
			.sub(0.5)
			.mul(Bx)
			.add(cameraPosition),
		vd = normalize(pp.sub(cameraPosition)),
		rt = normalize(vec3(vd.z, 0, vd.x.negate())),
		up = vec3(0, 1, 0),
		dd = length(pp.sub(cameraPosition));
	pm.positionNode = pp.add(
		rt.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(hx(4).mul(0.016).add(0.01))
	);
	pm.colorNode = vec3(1.5, 1.15, 0.62)
		.mul(smoothstep(0.5, 0.1, length(uv().sub(0.5))))
		.mul(
			pow(max(dot(vd, SUN), 0), 2)
				.mul(1.4)
				.add(0.18)
		);
	pm.opacityNode = smoothstep(10, 6, dd)
		.mul(smoothstep(0.5, 1.4, dd))
		.mul(0.8);
	const motes = new THREE.InstancedMesh(pg, pm, pn),
		I4 = new THREE.Matrix4();
	for (let q = 0; q < pn; q++) motes.setMatrixAt(q, I4);
	motes.frustumCulled = false;
	motes.renderOrder = 8;
	g.add(motes);
	// the way out, closing behind the car
	const cm = new THREE.MeshBasicNodeMaterial({
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			side: THREE.DoubleSide,
			fog: false,
		}),
		l = length(uv().sub(0.5).mul(2)),
		wob = texture(N(), vec2(atan(uv().y.sub(0.5), uv().x.sub(0.5)).mul(0.32), t.mul(0.21)))
			.z.sub(0.5)
			.mul(0.1),
		ring = smoothstep(0.1, 0, abs(l.sub(0.8).add(wob)));
	{
		const q = atan(uv().y.sub(0.5), uv().x.sub(0.5)).add(t.mul(5)),
			f = texture(N(), vec2(cos(q), sin(q)).mul(1.4).add(l.mul(2))).z,
			out = max(l.sub(0.62), 0),
			body = exp(abs(l.sub(0.62)).mul(-34));
		cm.colorNode = mix(vec3(3.4, 1.0, 0.18), vec3(9, 6, 2.8), smoothstep(0.38, 0.7, f))
			.mul(
				body.add(
					exp(out.mul(-9))
						.mul(step(0.62, l))
						.mul(smoothstep(0.42, 0.75, f))
						.mul(1.3)
				)
			)
			.add(
				vec3(1.2, 0.55, 0.16)
					.mul(exp(abs(l.sub(0.62)).mul(-7)))
					.mul(0.5)
			)
			.add(
				vec3(0.1, 0.34, 0.95)
					.mul(smoothstep(0.62, 0.2, l))
					.mul(0.6)
			)
			.mul(smoothstep(1, 0.85, l))
			.mul(smoothstep(0, 0.15, D.gate));
	}
	const hole = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), cm);
	hole.position.set(O.x, 4.2, O.z + 82);
	hole.renderOrder = 6;
	g.add(hole);
	g.userData.update = (cam, q) => {
		for (const o of lods) o.update(cam.position.x, cam.position.z, 1e4, q);
		hole.visible = D.gate.value > 0.01;
		hole.scale.setScalar(Math.max(0.001, D.gate.value));
	};
	return g;
}
