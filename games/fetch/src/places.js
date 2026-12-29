// The places you drive through: a village, a tunnel of trees, a road cut into a cliff, and a dam.
// Everything solid here is made of blocks that share one mesh and one shader. Each block knows what it is made of and how it lets go.
import * as THREE from 'three/webgpu';
import {
	Fn,
	If,
	property,
	texture,
	attribute,
	varying,
	float,
	vec2,
	vec3,
	vec4,
	mix,
	clamp,
	sin,
	cos,
	pow,
	abs,
	max,
	min,
	dot,
	normalize,
	cross,
	fract,
	floor,
	step,
	select,
	uv,
	mod,
	positionGeometry,
	normalGeometry,
	positionWorld,
	cameraPosition,
} from 'three/tsl';
import * as T from './track.js';
import { U, assets as A, smoothstep, toView, scan, lost, fall, h3 } from './world.js';

const PLASTER = 0,
	STONE = 1,
	TILE = 2,
	WOOD = 3,
	CONCRETE = 4,
	WINDOW = 5,
	SIGN = 6,
	TOWER = 7,
	FALLS = 8;
const LIFT = 0,
	BURST = 1,
	HOLD = 2,
	TOPPLE = 3,
	FLOAT = 4; // how a block goes: up and apart, out into the gorge, not until the wave comes, over the edge, off in whole floors
const Q = new THREE.Quaternion(),
	Q2 = new THREE.Quaternion(),
	E = new THREE.Euler(),
	V = new THREE.Vector3(),
	Y = new THREE.Vector3(0, 1, 0);
// a pile of blocks, described in the local frame of whatever is being built
class Pile {
	constructor() {
		this.n = 0;
		this.a = [[], [], [], []];
		this.at(0, 0, 0, 0);
	}
	at(x, y, z, yaw) {
		this.o = [x, y, z];
		this.q = new THREE.Quaternion().setFromAxisAngle(Y, yaw);
		return this;
	}
	// centre, size, material, way it breaks. piv is what it moves with, so a window leaves with its wall
	add(x, y, z, sx, sy, sz, kind, way, seed = Math.random(), { rx = 0, rz = 0, ry = 0, piv = null, tint = 0.5 } = {}) {
		const [P, D, R, W] = this.a;
		V.set(x, y, z).applyQuaternion(this.q);
		P.push(V.x + this.o[0], V.y + this.o[1], V.z + this.o[2], seed);
		D.push(sx, sy, sz, kind);
		Q2.setFromEuler(E.set(rx, ry, rz, 'YXZ'));
		Q.copy(this.q).multiply(Q2);
		R.push(Q.x, Q.y, Q.z, Q.w);
		if (piv) V.set(...piv).applyQuaternion(this.q);
		W.push(V.x + this.o[0], V.y + this.o[1], V.z + this.o[2], way + Math.min(0.98, tint));
		this.n++;
	}
}
const unit = () => {
	const b = new THREE.BoxGeometry(1, 1, 1);
	b.deleteAttribute('uv');
	b.clearGroups();
	return b;
};
let BOX, MAT, LEAF;
const SITES = [],
	GRP = new THREE.Group();
function material() {
	const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 }),
		P = attribute('aP', 'vec4'),
		D = attribute('aD', 'vec4'),
		R = attribute('aQ', 'vec4'),
		W = attribute('aW', 'vec4'),
		t = U.time,
		spin = (v, q) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
	const way = floor(W.w),
		sd = P.w,
		piv = W.xyz,
		ahead = piv.z.negate().sub(U.seen),
		near = select(
			way.equal(HOLD),
			float(-1e4),
			select(
				way.equal(FLOAT),
				mix(70, 330, sd),
				select(
					way.equal(BURST),
					mix(-10, 120, sd),
					select(way.equal(TOPPLE), mix(-5, 75, sd), mix(-18, 120, sd))
				)
			)
		);
	// k runs from whole to gone as the car comes up to it. Some have already gone, more of them the further you get
	const span = select(way.equal(FLOAT), float(150), float(62)),
		k = clamp(near.sub(ahead).div(span), 0, 1).toVar(),
		vn = varying(vec3(0)),
		vl = varying(vec3(0)),
		vm = varying(vec3(0)),
		vk = varying(vec4(0)),
		vs = varying(float(0)),
		vc = varying(float(0));
	m.positionNode = Fn(() => {
		const lp = positionGeometry.mul(D.xyz).toVar(),
			n = spin(normalGeometry, R).toVar(),
			p = spin(lp, R).add(P.xyz).sub(piv).toVar(),
			h = fract(sd.mul(57.3)),
			h2 = fract(sd.mul(113.7)),
			e = k.mul(k).toVar(),
			mx = U.mir,
			shrink = smoothstep(1, 0.72, k);
		const a = e.mul(h.sub(0.5).mul(select(way.equal(FLOAT), float(0.7), float(5)))).toVar(),
			b = e.mul(h2.sub(0.5).mul(select(way.equal(FLOAT), float(0.35), float(4)))).toVar(),
			rot = v => {
				const y = vec3(v.x.mul(cos(a)).sub(v.z.mul(sin(a))), v.y, v.x.mul(sin(a)).add(v.z.mul(cos(a))));
				return vec3(y.x, y.y.mul(cos(b)).sub(y.z.mul(sin(b))), y.y.mul(sin(b)).add(y.z.mul(cos(b))));
			};
		vn.assign(rot(n));
		vl.assign(lp);
		vm.assign(abs(normalGeometry));
		vk.assign(vec4(D.w, fract(W.w), sd, way));
		const tall = smoothstep(0, 60, piv.y.sub(lp.y));
		const go = select(
			way.equal(BURST),
			vec3(mx.mul(-9).mul(k), e.mul(-44), h.sub(0.5).mul(e).mul(12)),
			select(
				way.equal(TOPPLE),
				vec3(mx.mul(8).mul(k), e.mul(-30), h.sub(0.5).mul(e).mul(5)),
				select(
					way.equal(FLOAT),
					vec3(h.sub(0.5).mul(e).mul(14), e.mul(h2.mul(46).add(8)), h2.sub(0.5).mul(e).mul(12)),
					vec3(h.sub(0.5).mul(e).mul(16), e.mul(h2.mul(17).add(6)), h2.sub(0.5).mul(e).mul(14))
				)
			)
		);
		const L = lost(piv).toVar(),
			s = max(L, select(k.greaterThan(0.004), mix(-14, 15, min(k.mul(2.4), 1)), float(-60))).toVar();
		vs.assign(
			max(
				s,
				select(
					step(h2, U.ruin.mul(0.3)).mul(step(0.02, way)).greaterThan(0.5),
					sin(t.mul(h.mul(2).add(0.6)).add(h.mul(30)))
						.mul(9)
						.sub(3),
					float(-60)
				)
			)
		);
		vc.assign(e);
		return rot(p).mul(shrink).add(piv).add(go).add(fall(piv));
	})();
	// surfaces. Coordinates are metres along whichever face this is
	const glow = property('vec3', 'blockGlow'),
		rough = property('float', 'blockRough'),
		bump = property('vec2', 'blockBump'),
		surface = Fn(() => {
			const q = select(vm.y.greaterThan(0.5), vl.xz, select(vm.x.greaterThan(0.5), vl.zy, vl.xy)).toVar(),
				side = step(vm.y, 0.5),
				K = floor(vk.x.add(0.5)).toVar(),
				is = i => abs(K.sub(i)).lessThan(0.5),
				tint = vk.y,
				co = texture(A.coC, q.mul(0.16).add(vk.z.mul(7))).rgb.toVar(),
				cn = texture(A.coN, q.mul(0.16).add(vk.z.mul(7))).toVar(),
				nz = texture(A.noise, q.mul(vec2(0.031, 0.012)).add(vk.z.mul(3))).z.toVar();
			const col = vec3(0).toVar();
			glow.assign(vec3(0));
			rough.assign(0.86);
			bump.assign(cn.xy.sub(0.5));
			const row = floor(q.y.div(0.42)),
				brick = max(
					smoothstep(0.4, 0.47, abs(fract(q.y.div(0.42)).sub(0.5))),
					smoothstep(0.45, 0.485, abs(fract(q.x.div(0.9).add(row.mul(0.5))).sub(0.5)))
				);
			If(is(FALLS), () => {
				const w = texture(A.noise, vec2(q.x.mul(0.07), q.y.mul(0.014).add(t.mul(0.42)))).z,
					w2 = texture(A.noise, vec2(q.x.mul(0.31), q.y.mul(0.045).add(t.mul(0.9)))).z;
				const f = smoothstep(0.3, 0.72, w.mul(0.6).add(w2.mul(0.5)));
				col.assign(mix(vec3(0.16, 0.3, 0.36), vec3(0.86, 0.93, 0.97), f));
				glow.assign(vec3(0.1, 0.15, 0.18).mul(f).mul(U.night.mul(-0.8).add(1)));
				rough.assign(0.35);
			})
				.ElseIf(is(SIGN), () => {
					const g = step(0.5, fract(q.x.mul(U.mir).mul(sign2(tint)).sub(abs(q.y)).div(1.0)));
					col.assign(mix(vec3(0.02), vec3(0.95, 0.5, 0.03), g));
					glow.assign(vec3(2.4, 0.95, 0.06).mul(g).mul(side).mul(0.55));
					rough.assign(0.5);
				})
				.ElseIf(is(WINDOW), () => {
					const fr = max(
						step(0.46, abs(fract(q.x.div(0.52)).sub(0.5))),
						step(0.46, abs(fract(q.y.div(0.66)).sub(0.5)))
					);
					col.assign(mix(vec3(0.02, 0.028, 0.035), vec3(0.72, 0.68, 0.6), fr));
					rough.assign(mix(0.1, 0.7, fr));
					glow.assign(
						vec3(1.7, 0.82, 0.28)
							.mul(step(0.45, fract(vk.z.mul(31))))
							.mul(fr.oneMinus())
							.mul(U.night.mul(1.2).add(0.6))
					);
				})
				.ElseIf(is(TILE), () => {
					const r = fract(q.x.div(0.34)),
						j = abs(fract(q.y.div(0.24).add(floor(q.x.div(0.34)).mul(0.5))).sub(0.5)),
						hh = h3(vec3(floor(q.x.div(0.34)), floor(q.y.div(0.24)), vk.z));
					col.assign(
						mix(vec3(0.3, 0.105, 0.05), vec3(0.115, 0.125, 0.15), step(0.62, tint))
							.mul(hh.mul(0.5).add(0.75))
							.mul(r.mul(0.55).add(0.5))
							.mul(smoothstep(0.5, 0.42, j).mul(0.4).add(0.6))
							.mul(1.5)
					);
					rough.assign(0.72);
				})
				.ElseIf(is(WOOD), () => {
					col.assign(
						vec3(0.085, 0.05, 0.028)
							.mul(nz.mul(1.1).add(0.45))
							.mul(
								step(0.06, fract(q.x.div(0.22)))
									.mul(0.5)
									.add(0.5)
							)
					);
				})
				.Else(() => {
					const drip = smoothstep(
							0.42,
							0.8,
							texture(A.noise, vec2(q.x.mul(0.11).add(vk.z), q.y.mul(0.008))).z
						).mul(side),
						stone = mix(vec3(0.62, 0.55, 0.46), vec3(0.46, 0.46, 0.46), tint),
						wash = mix(
							mix(vec3(1.06, 0.94, 0.76), vec3(1.05, 0.74, 0.54), step(0.33, tint)),
							vec3(0.8, 0.9, 1),
							step(0.66, tint)
						);
					col.assign(
						select(
							is(PLASTER),
							wash.mul(co.mul(0.35).add(0.42)).mul(nz.mul(0.35).add(0.78)),
							select(
								is(STONE),
								co.mul(stone).mul(1.5).mul(brick.mul(-0.55).add(1)).mul(nz.mul(0.5).add(0.72)),
								co
									.mul(1.02)
									.mul(drip.mul(-0.45).add(1))
									.mul(
										max(
											smoothstep(0.488, 0.497, abs(fract(q.x.div(4)).sub(0.5))),
											smoothstep(0.488, 0.497, abs(fract(q.y.div(4)).sub(0.5)))
										)
											.mul(-0.5)
											.add(1)
									)
							)
						)
					);
				});
			return col;
		})();
	const N = normalize(vn).toVar(),
		S = scan(positionWorld, N, vs).toVar(),
		flash = smoothstep(0.0, 0.12, vc).mul(smoothstep(1, 0.3, vc));
	const q = select(vm.y.greaterThan(0.5), vl.xz, select(vm.x.greaterThan(0.5), vl.zy, vl.xy));
	m.colorNode = mix(surface, vec3(0.0015, 0.006, 0.016), S.a.max(flash.mul(0.55)));
	m.emissiveNode = glow
		.mul(S.a.oneMinus())
		.add(S.rgb)
		.add(
			vec3(0.1, 0.55, 1.7)
				.mul(flash)
				.mul(max(smoothstep(0.4, 0.5, max(abs(fract(q.x).sub(0.5)), abs(fract(q.y).sub(0.5)))), 0.06))
		);
	m.roughnessNode = rough;
	m.normalNode = toView(normalize(N.add(vec3(bump.x, bump.y, bump.x.sub(bump.y)).mul(0.7).mul(rough))));
	return m;
}
const sign2 = v => step(0.5, v).mul(2).sub(1);

// ---------- what gets built ----------
const yawAt = (d, b) => Math.atan(-T.roadSlope(d, b)),
	low = (x, z, r) =>
		Math.min(
			...[
				[-r, -r],
				[r, -r],
				[-r, r],
				[r, r],
				[0, 0],
			].map(([a, b]) => {
				const d = -(z + b);
				return T.terrain(d, T.uOf(x + a, d), x + a);
			})
		);
function house(P, x, z, yaw, r, facing) {
	const W = 6.4 + r() * 2.2,
		L = 8 + r() * 4.5,
		two = r() < 0.55,
		H = two ? 5.2 : 3.1,
		y = low(x, z, 4) - 0.4,
		tint = r(),
		rt = r(),
		n = 3,
		fl = two ? 2 : 1,
		h = H / fl;
	P.at(x, y, z, yaw);
	const seeds = {};
	for (let i = 0; i < 2; i++)
		for (let k = 0; k < n; k++)
			for (let f = 0; f < fl; f++) {
				const c = [((i - 0.5) * W) / 2, h * (f + 0.5), ((k - (n - 1) / 2) * L) / n],
					s = r() * (f ? 0.95 : 0.7);
				seeds[`${i}${k}${f}`] = [c, s];
				P.add(...c, W / 2, h, L / n, PLASTER, LIFT, s, { tint }); // openings on the outer long side of each block
				const sd = i ? 1 : -1,
					door = !f && k === 1 && sd === facing;
				if (door) P.add(sd * (W / 2 + 0.03), 1.05, c[2], 0.14, 2.1, 1.15, WOOD, LIFT, s, { piv: c });
				else {
					P.add(sd * (W / 2 + 0.03), c[1] + 0.1, c[2], 0.1, 1.32, 1.1, WINDOW, LIFT, s, { piv: c });
					P.add(sd * (W / 2 + 0.06), c[1] - 0.66, c[2], 0.22, 0.12, 1.34, STONE, LIFT, s, { piv: c });
				}
			}
	P.add(0, 0.22, 0, W + 0.3, 0.9, L + 0.3, STONE, LIFT, 0.2, { tint: 0.7 });
	const pitch = 0.72,
		run = W / 2 + 0.55,
		sl = run / Math.cos(pitch),
		rise = (Math.tan(pitch) * W) / 2;
	for (const e of [-1, 1])
		for (let g = 0; g < 3; g++) {
			const t = (g + 0.5) / 3,
				[c, s] = seeds[`${g > 1 ? 1 : g}${e > 0 ? n - 1 : 0}${fl - 1}`];
			P.add(0, H + rise * t - 0.02, e * (L / 2 - 0.16), W * (1 - t) * 0.98, rise / 3, 0.3, PLASTER, LIFT, s, {
				tint,
				piv: c,
			});
		}
	for (const e of [-1, 1])
		for (let k = 0; k < n; k++)
			P.add(
				(e * run) / 2,
				H + rise - (Math.tan(pitch) * run) / 2 + 0.1,
				((k - 1) * (L + 0.7)) / n,
				sl,
				0.2,
				(L + 0.7) / n + 0.01,
				TILE,
				LIFT,
				r(),
				{ rz: -e * pitch, tint: rt }
			);
	P.add(W * 0.18, H + rise + 0.25, L * 0.32, 0.85, 2.0, 0.85, STONE, LIFT, r(), { tint: 0.3 });
}
function church(P, x, z, yaw, r) {
	const y = low(x, z, 5) - 0.5;
	P.at(x, y, z, yaw);
	for (let i = 0; i < 6; i++) {
		const s = r() * 0.9;
		for (const a of [-1, 1])
			for (const b of [-1, 1])
				P.add(a * 1.35, i * 3 + 1.5, b * 1.35, 2.7, 3, 2.7, STONE, LIFT, r() * 0.9, { tint: 0.15 });
		if (i === 4)
			for (const [a, b] of [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1],
			])
				P.add(a * 2.74, i * 3 + 1.6, b * 2.74, a ? 0.1 : 1.3, 2.1, b ? 0.1 : 1.3, WOOD, LIFT, s);
	}
	P.add(0, 18.2, 0, 6.2, 0.5, 6.2, STONE, LIFT, r());
	for (let i = 0; i < 7; i++) {
		const w = 5.2 * (1 - i / 7);
		P.add(0, 18.9 + i * 1.45, 0, w, 1.46, w, TILE, LIFT, r(), { tint: 0.9 });
	}
	for (let k = 0; k < 4; k++)
		for (const a of [-1, 1]) {
			P.add(a * 2.2, 2.9, 4.8 + k * 3.6, 4.4, 5.8, 3.6, STONE, LIFT, r() * 0.9, { tint: 0.15 });
			P.add(a * 4.46, 3.2, 4.8 + k * 3.6, 0.12, 2.8, 1.1, WINDOW, LIFT, 0.5);
			P.add(a * 2.5, 7.55, 4.8 + k * 3.6, 6.6, 0.24, 3.62, TILE, LIFT, r(), { rz: -a * 0.75, tint: 0.9 });
		}
}
function village(P, f, cut, r) {
	const free = d => d > f.a + 40 && d < f.b - 36,
		S = f.side * T.NOW.mirror;
	let n = 0;
	for (const sd of [-1, 1])
		for (let d = f.a + 50 + (sd > 0 ? 8 : 0); d < f.b - 44; d += 15.5 + r() * 3) {
			if (!free(d) || (!free(d + 7) && !free(d - 7))) continue;
			const u = sd * (15.8 + r() * 1.2),
				x = T.xOf(u, d, 1);
			house(P, x, -d, yawAt(d, 1) + (r() - 0.5) * 0.1, r, -sd);
			n++;
			if (r() < 0.6) {
				const d2 = d + 6,
					u2 = sd * (31 + r() * 7),
					x2 = T.xOf(u2, d2, 1);
				if (Math.abs(T.uOf(x2, d2)) > 22) house(P, x2, -d2, yawAt(d, 1) + (r() - 0.5) * 1.4, r, -sd);
			}
		}
	{
		const d = f.b - 92,
			u = -S * 36,
			x = T.xOf(u, d, 1);
		if (Math.abs(T.uOf(x, d)) > 24) church(P, x, -d, yawAt(d, 1) + 1.2, r);
	}
	// low walls hold the lane in
	for (const sd of [-1, 1])
		for (let d = f.a + 46; d < f.b - 44; d += 3.1) {
			if (!free(d) || r() < 0.14) continue;
			const x = T.xOf(sd * 11.1, d, 1);
			P.at(x, T.terrain(d, T.uOf(x, d), x) + 0.32, -d, yawAt(d, 1));
			P.add(0, 0, 0, 0.46, 0.95, 3.0, STONE, LIFT, r(), { tint: 0.25 });
		}
}
function cliff(P, f, cut, r) {
	const S = f.side * T.NOW.mirror;
	for (let d = f.a + 44; d < f.b - 40; d += 2.5) {
		const x = T.xOf(S * 9.6, d, 1),
			y = T.roadH(d, 1),
			i = Math.round(d / 2.5),
			post = i % 5 === 0;
		P.at(x, y, -d, yawAt(d, 1));
		P.add(0, post ? 0.45 : 0.28, 0, post ? 0.8 : 0.5, post ? 1.35 : 0.95, post ? 0.8 : 2.42, STONE, TOPPLE, r(), {
			tint: 0.1,
		});
		if (i % 2) P.add(S * 0.5, -1.5, 0, 1.4, 2.6, 4.9, STONE, TOPPLE, r() * 0.8, { tint: 0.2 });
	}
}
function dam(P, r) {
	const M = T.NOW.mirror,
		[a, b] = T.DAM,
		hole = T.GAPS.find(g => !g.side && g.d > a && g.d < b),
		at = (u, d, y = 0) => P.at(T.xOf(u * M, d), T.baseH(d) + y, -d, yawAt(d, 0)),
		broken = d => d > hole.d - 4 && d < hole.d + hole.len + 4;
	for (let d = a - 6; d < b + 6; d += 8) {
		for (let j = 0; j < 7; j++) {
			if (broken(d) && j < 2) continue;
			at(-10.4 - j * 0.55, d, -4.6 - j * 7.8);
			P.add(0, 0, 0, 3, 7.8, 8.04, CONCRETE, j < 5 ? BURST : HOLD, Math.min(1, r() * 0.8 + (5 - j) * 0.06), {
				tint: 0.4,
			});
		}
		for (const u of [-8.75, 8.75])
			if (!broken(d)) {
				at(u, d, 0.42);
				P.add(0, 0, 0, 0.5, 1.1, 7.7, CONCRETE, u < 0 ? BURST : HOLD, r());
				P.add(0, 0.62, 0, 0.7, 0.16, 7.9, CONCRETE, u < 0 ? BURST : HOLD, r());
			}
	}
	for (let d = a + 10; d < b; d += 24)
		if (!broken(d)) {
			at(-14.6, d, -26);
			P.add(0, 0, 0, 7, 46, 2.6, CONCRETE, BURST, r() * 0.5, { rz: -0.1 * M, tint: 0.6 });
		}
	for (const d of [a + 34, b - 34]) {
		at(-13.2, d, 0);
		for (let i = 0; i < 3; i++) P.add(0, i * 3.6 + 0.6, 0, 6.4, 3.6, 8, CONCRETE, BURST, r() * 0.8, { tint: 0.2 });
		P.add(0, 11.0, 0, 7.6, 0.6, 9.4, CONCRETE, BURST, r());
		P.add(3.24 * M, 8.0, 0, 0.1, 1.7, 6.6, WINDOW, BURST, 0.7);
		at(13.5, d, -5);
		P.add(0, 5, 0, 5, 16, 5, CONCRETE, HOLD, 0.5);
		P.add(0, 13.4, 0, 6.2, 0.7, 6.2, CONCRETE, HOLD, 0.5);
		P.add(-2.54 * M, 10.6, 0, 0.1, 1.5, 3.6, WINDOW, HOLD, 0.8);
	}
	// water going over: four spillways, and the breach you jump
	for (const d of [a + 52, a + 70, b - 52, b - 14])
		if (!broken(d)) {
			at(-12.6, d, -25);
			P.add(0, 0, 0, 0.6, 46, 5.6, FALLS, HOLD, r());
		}
	at(-10.2, hole.d + hole.len / 2, -26);
	P.add(0, 0, 0, 1.4, 47, hole.len - 0.6, FALLS, HOLD, 0.4);
	at(0, hole.d + hole.len / 2, -9.6);
	P.add(-2 * M, 0, 0, 21, 1.2, hole.len - 0.4, FALLS, HOLD, 0.9, { rz: 0.1 * M });
}
// where the road splits: striped boards on the point between the two
function boards(P, r) {
	for (const f of T.FORKS) {
		let d = f.a;
		while (Math.abs(T.apart(d)) < 16.5) d++;
		const x = (T.xOf(0, d) * 4.7 + T.xOf(0, d, 1) * 7) / 11.7,
			s = Math.sign(T.apart(d));
		P.at(x, T.terrain(d, T.uOf(x, d), x), -d, (yawAt(d, 0) + yawAt(d, 1)) / 2);
		for (const e of [-1, 1]) {
			P.add(e * 1.22, 1.45, 0, 2.3, 1.5, 0.12, SIGN, LIFT, 0.2, { ry: e * -0.22, tint: e > 0 ? 0.9 : 0.1 });
			P.add(e * 1.22, 0.4, 0.1, 0.14, 1.2, 0.14, WOOD, LIFT, 0.2);
		}
		for (const k of [1, 2]) {
			const dd = d - k * 9;
			P.at(T.xOf((Math.abs(T.apart(dd)) > 14 ? 0 : s * 0) + s * 7.9, dd), T.roadH(dd), -dd, yawAt(dd, 0));
			if (Math.abs(T.uOf(T.xOf(s * 7.9, dd), dd, 1)) > 5.4) P.add(0, 0.5, 0, 0.16, 1.1, 0.16, SIGN, LIFT, 0.1);
		}
	}
}

// ---------- leaves overhead ----------
function leaves() {
	const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide, alphaTest: 0.42 }),
		P = attribute('aP', 'vec4'),
		R = attribute('aQ', 'vec4'),
		t = U.time,
		sd = P.w,
		ahead = P.z.negate().sub(U.seen),
		k = clamp(mix(-44, 46, sd).sub(ahead).div(50), 0, 1),
		vk = varying(k),
		h = fract(sd.mul(91.7)),
		spin = (v, q) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
	// they turn to characters where they hang, then come down like rain
	m.positionNode = Fn(() => {
		const a = k.mul(h.sub(0.5).mul(5)),
			p = positionGeometry
				.mul(R.w.sign())
				.mul(h.mul(1.3).add(2.3))
				.mul(smoothstep(1, 0.8, k)),
			g = spin(vec3(p.x.mul(cos(a)).sub(p.y.mul(sin(a))), p.x.mul(sin(a)).add(p.y.mul(cos(a))), p.z), R);
		return g
			.add(P.xyz)
			.add(
				vec3(
					sin(t.mul(1.4).add(P.x))
						.mul(0.1)
						.add(sin(k.mul(9).add(h.mul(6))).mul(k)),
					k.mul(k).mul(-11),
					cos(t.mul(1.1).add(P.z)).mul(0.08)
				)
			)
			.add(fall(P.xyz));
	})();
	const c = texture(A['leaf-oak'], uv()),
		ch = floor(
			fract(
				varying(h)
					.mul(63.7)
					.add(floor(t.mul(5)).mul(0.137))
			).mul(63.99)
		),
		f = uv().mul(0.84).add(0.08),
		g = texture(
			A.glyph,
			vec2(
				mod(ch, 8).add(f.x),
				float(7)
					.sub(floor(ch.div(8)))
					.add(f.y)
			).div(8)
		).r,
		code = smoothstep(0.08, 0.3, vk),
		sv = varying(lost(P.xyz)),
		sun = pow(max(dot(normalize(positionWorld.sub(cameraPosition)), U.dawn), 0), 3),
		al = c.rgb.mul(vec3(1.25, 1.5, 0.7)).mul(varying(h).mul(0.5).add(0.7));
	const gone = max(code, smoothstep(-3, 2, sv));
	m.colorNode = mix(al, vec3(0.002, 0.008, 0.02), gone);
	m.emissiveNode = al
		.mul(vec3(0.95, 0.62, 0.16))
		.mul(sun.mul(1.3).add(0.1))
		.mul(U.night.mul(-0.95).add(1))
		.mul(U.rain.mul(-0.8).add(1))
		.mul(gone.oneMinus())
		.add(vec3(0.14, 0.8, 2.4).mul(g).mul(gone));
	m.opacityNode = mix(c.a, g, gone);
	m.normalNode = toView(
		normalize(varying(vec3(P.xyz.sub(vec3(P.x, P.y.sub(3), P.z)))).add(vec3(h.sub(0.5), 0, sd.sub(0.5)).mul(0.8)))
	);
	return m;
}
function canopy(k) {
	const f = T.SPOTS[1],
		r = T.rand(5 + T.NOW.seed),
		P = [],
		R = [];
	let last = -1e9;
	for (let d = f.a + 44; d < f.b - 44; d += 0.3 / k) {
		const a = (r() * 2 - 1) * 1.45,
			rad = 11.4 + r() * 2.6,
			w = T.widen(d, 1),
			x = T.roadX(d, 1) + Math.sin(a) * rad * w,
			y = T.roadH(d, 1) + 1.0 + Math.cos(a) * rad * 0.98;
		P.push(x, y, -d, r());
		E.set(Math.PI / 2 + (r() - 0.5) * 1.3, r() * 6.28, -a + (r() - 0.5) * 1.1, 'ZXY');
		Q.setFromEuler(E);
		if (Q.w < 0) Q.set(-Q.x, -Q.y, -Q.z, -Q.w);
		R.push(Q.x, Q.y, Q.z, Math.max(1e-3, Q.w));
	}
	return { P, R };
}

const pack = (g, sets) => {
	const o = new THREE.InstancedBufferGeometry();
	for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
	o.setIndex(g.index);
	let n = 0;
	const B = new THREE.Box3();
	for (const [name, arr] of sets) {
		o.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(arr), 4));
		n = arr.length / 4;
	}
	o.instanceCount = Math.max(1, n);
	const p = sets[0][1];
	for (let i = 0; i < p.length; i += 4) B.expandByPoint(V.set(p[i], p[i + 1], p[i + 2]));
	o.boundingSphere = B.getBoundingSphere(new THREE.Sphere());
	o.boundingSphere.radius += 46;
	return o;
};
let quad;
// put up everything the current road calls for. Called again when the land changes: meshes and shaders stay
export function buildPlaces(k = 1) {
	BOX ??= unit();
	MAT ??= material();
	LEAF ??= leaves();
	quad ??= new THREE.PlaneGeometry(1, 1);
	const r = T.rand(404 + T.NOW.seed),
		piles = [new Pile(), new Pile(), new Pile(), new Pile()];
	village(piles[0], T.SPOTS[0], null, r);
	cliff(piles[1], T.SPOTS[2], null, r);
	dam(piles[2], r);
	boards(piles[3], r);
	piles.forEach((p, i) => {
		const g = p.n
				? pack(BOX, [
						['aP', p.a[0]],
						['aD', p.a[1]],
						['aQ', p.a[2]],
						['aW', p.a[3]],
					])
				: null,
			m = (SITES[i] ??= (() => {
				const o = new THREE.Mesh(
					g ||
						pack(BOX, [
							['aP', [0, -900, 0, 0]],
							['aD', [1, 1, 1, 0]],
							['aQ', [0, 0, 0, 1]],
							['aW', [0, -900, 0, 0]],
						]),
					MAT
				);
				o.receiveShadow = true;
				o.castShadow = i < 4;
				GRP.add(o);
				return o;
			})());
		if (g && m.geometry !== g) {
			m.geometry.dispose();
			m.geometry = g;
		}
		m.userData.n = p.n;
		m.visible = p.n > 0;
	});
	{
		const { P, R } = canopy(k),
			g = pack(quad, [
				['aP', P],
				['aQ', R],
			]),
			i = piles.length,
			m = (SITES[i] ??= (() => {
				const o = new THREE.Mesh(g, LEAF);
				o.receiveShadow = true;
				GRP.add(o);
				return o;
			})());
		if (m.geometry !== g) {
			m.geometry.dispose();
			m.geometry = g;
		}
		m.userData.n = P.length / 4;
	}
	return GRP;
}
// only what is near enough to see
export function cullPlaces(z, back, far) {
	for (const m of SITES) {
		const s = m.geometry.boundingSphere,
			dz = z - s.center.z;
		m.visible = m.userData.n > 0 && dz > -s.radius - back && dz < s.radius + far;
	}
}
