// The simulated world, and its undoing.
import * as THREE from 'three/webgpu';
import {
	Fn,
	If,
	uniform,
	uniformArray,
	texture,
	textureLoad,
	attribute,
	varying,
	float,
	int,
	ivec2,
	vec2,
	vec3,
	vec4,
	mix,
	clamp,
	sin,
	cos,
	exp,
	pow,
	abs,
	max,
	min,
	dot,
	normalize,
	length,
	fract,
	floor,
	step,
	atan,
	asin,
	hash,
	instanceIndex,
	positionLocal,
	positionWorld,
	positionGeometry,
	normalWorld,
	normalGeometry,
	cameraPosition,
	cameraViewMatrix,
	uv,
	output,
	dFdx,
	dFdy,
	fwidth,
	cross,
	reflect,
	select,
	mod,
	normalMap,
	renderGroup,
} from 'three/tsl';
import * as T from './track.js';
import { tex, model, trees, lite } from './files.js';

// WGSL leaves smoothstep undefined when the edges run high to low, so use our own
export const smoothstep = Fn(([a, b, x]) => {
	const t = clamp(x.sub(a).div(b.sub(a)), 0, 1).toVar();
	return t.mul(t).mul(t.mul(-2).add(3));
}).setLayout({
	name: 'ramp',
	type: 'float',
	inputs: [
		{ name: 'a', type: 'float' },
		{ name: 'b', type: 'float' },
		{ name: 'x', type: 'float' },
	],
});

export const U = {
	haze: uniform(0),
	/* thicker air, when you are small enough for it to matter */ tn: uniform(
		1
	) /* the grain of the tarmac: finer when you are small */,
	time: uniform(0),
	quake: uniform(0),
	seen: uniform(0),
	front: uniform(-120),
	lead: uniform(340),
	decay: uniform(0),
	gateOpen: uniform(1),
	ra: uniform(new THREE.Vector4(0, 0, 99, 0)),
	rb: uniform(new THREE.Vector4(0, 0, 99, 0)),
	rc: uniform(new THREE.Vector2(95, 95)),
	hit: uniform(new THREE.Vector4()),
	whole: uniform(0),
	eye: uniform(new THREE.Vector2()),
	spot: uniform(new THREE.Vector4(1e5, 1e5, 1e5, 1e5)),
	sun: uniform(new THREE.Vector3(-0.6, 0.6, 0.34).normalize()),
	dawn: uniform(new THREE.Vector3(-0.56, 0.2, -0.8).normalize()),
	grass: uniform(new THREE.Vector2()),
	dusk: uniform(0),
	out: uniform(0),
	beat: uniform(0),
	ruin: uniform(0),
	wet: uniform(0),
	rain: uniform(0),
	night: uniform(0),
	lift: uniform(0),
	pits: uniform(0),
	mir: uniform(1),
	city: uniform(0),
	flash: uniform(0),
	eat: uniform(new THREE.Vector4(-1, 0, 0, 0)),
	holes: uniformArray(
		T.HOLES.map(() => new THREE.Vector4(0, 1e6, 1, 0)),
		'vec4'
	),
};
// values every shader reads live in one shared block, written once a frame, instead of once for each thing on screen
export const share = o => {
	for (const k in o) if (o[k]?.isUniformNode) o[k].setGroup(renderGroup);
	return o;
};
share(U);
// how much of the world is already gone at d, 0 to .99. The road is the last of it
// It is well under way when you set off
export const ruinAt = d => (0.4 + 0.59 * T.smooth(-300, 4000, d)) * (1 - U.whole.value);
const RU = d => smoothstep(-300, 4000, d).mul(0.59).add(0.4).mul(U.whole.oneMinus()); // whole: the world before anything went wrong, seen once, at the very start
let N,
	A = {};
export const assets = A;
export const release = () => {
	A.trees = null;
};
const SPECIES = ['oak', 'ash', 'aspen', 'pine', 'bush'];
export async function loadWorld(tick) {
	const jobs = {
		dog: tex('home', 1, false),
		noise: tex('noise'),
		glyph: tex('glyph'),
		asC: tex('asphalt-c', 1),
		asN: tex('asphalt-n'),
		grC: tex('gravel-c', 1),
		grN: tex('gravel-n'),
		gsC: tex('grass-c', 1),
		waN: tex('water-n'),
		impC: tex('imp-c', 1, false),
		impN: tex('imp-n', 0, false),
		rocks: model('rocks'),
		trees: trees('trees'),
	};
	for (const k of ['cliffB', 'cliffC', 'boulE', 'boulF']) {
		jobs[k + 'c'] = tex(k + '-c', 1);
		jobs[k + 'n'] = tex(k + '-n');
	}
	for (const k of ['oak', 'ash', 'aspen', 'pine']) jobs['leaf-' + k] = tex('leaf-' + k, 1, false);
	for (const k of ['oak', 'pine', 'birch']) {
		jobs['bark-' + k] = tex('bark-' + k + '-c', 1);
		jobs['barkn-' + k] = tex('bark-' + k + '-n');
	}
	await Promise.all(
		Object.entries(jobs).map(async ([k, p]) => {
			A[k] = await p;
			tick();
		})
	);
	for (const k in A) if (A[k].isTexture && /^(cliff|boul)/.test(k)) A[k].flipY = false;
	N = A.noise;
	bakeMaps();
}

// ---------- the route and ground height, readable by any shader ----------
const PD0 = -150,
	PN = 2500,
	PS = 2,
	HU = 120,
	HN = 161;
let pathT, landT, pathA, landA;
export function bakeMaps() {
	const p = (pathA ??= new Float32Array(PN * 8)),
		h = (landA ??= new Float32Array(PN * HN * 4)),
		Y = new Float32Array(HN + 1);
	for (let i = 0; i < PN; i++) {
		const d = PD0 + i * PS,
			w = T.widen(d),
			z = T.zone(d),
			f = T.forkAt(d);
		p.set([T.roadX(d), w, T.baseH(d), z.forest], i * 4);
		p.set(f ? [T.roadX(d, 1), T.widen(d, 1), Math.abs(T.apart(d)), 1] : [1e5, 1, 0, 0], (PN + i) * 4);
		for (let j = 0; j <= HN; j++) {
			const u = -HU + j * 1.5;
			Y[j] = T.terrain(d, u, T.xOf(u, d));
		}
		for (let j = 0; j < HN; j++) {
			const u = -HU + j * 1.5,
				y = Y[j],
				a = Math.abs(u),
				al = f ? Math.abs(T.uOf(T.xOf(u, d), d, 1)) : 99,
				g =
					T.smooth(7.9, 9.6, a) *
					T.smooth(T.LANE + 0.8, T.LANE + 2.2, al) *
					T.smooth(0.5, 1.1, y) *
					(1 - T.smooth(0.5, 1, Math.abs(Y[j + 1] - y) / 1.5)) *
					(d > 4544 || T.gapDepth(d, u) || (al < 13 && T.gapDepth(d, 0, 1)) ? 0 : 1);
			h[(i * HN + j) * 4] = y;
			h[(i * HN + j) * 4 + 1] = g;
		}
	}
	const mk = (a, w, hh) => {
		const t = new THREE.DataTexture(a, w, hh, THREE.RGBAFormat, THREE.FloatType);
		t.minFilter = t.magFilter = THREE.NearestFilter;
		return t;
	};
	pathT ??= mk(p, PN, 2);
	landT ??= mk(h, HN, PN);
	pathT.needsUpdate = landT.needsUpdate = true;
}
export const pathAt = Fn(([d]) => {
	const f = clamp(d.sub(PD0).div(PS), 0, PN - 2),
		i = floor(f);
	return mix(textureLoad(pathT, ivec2(int(i), int(0))), textureLoad(pathT, ivec2(int(i).add(1), int(0))), fract(f));
});
// the lane beside the road, where there is one: its centre, how much it widens, how far away it is, whether it exists
export const laneAt = Fn(([d]) => {
	const f = clamp(d.sub(PD0).div(PS), 0, PN - 2),
		i = floor(f),
		a = textureLoad(pathT, ivec2(int(i), int(1))).toVar(),
		b = textureLoad(pathT, ivec2(int(i).add(1), int(1))).toVar();
	return select(b.w.greaterThan(0.5), mix(a, b, fract(f)), a);
});
const landAt = Fn(([d, u]) => {
	const f = clamp(d.sub(PD0).div(PS), 0, PN - 2),
		g = clamp(u.add(HU).div(1.5), 0, HN - 2),
		i = int(floor(f)),
		j = int(floor(g)),
		L = (a, b) => textureLoad(landT, ivec2(j.add(b), i.add(a))).xy;
	return mix(mix(L(0, 0), L(0, 1), fract(g)), mix(L(1, 0), L(1, 1), fract(g)), fract(f));
});

// ---------- the collapse ----------
export const toView = n => n.transformDirection(cameraViewMatrix);
const h2 = p => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.545));
export const h3 = p => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.545));
// metres behind the front. Positive has been deleted. The hills either side go first
export const lost = Fn(([p]) => {
	const d = p.z.negate().toVar(),
		q = pathAt(d).toVar(),
		am = abs(p.x.sub(q.x)).toVar(),
		l = laneAt(d).toVar(),
		al = abs(p.x.sub(l.x)).toVar(),
		s = U.front
			.add(smoothstep(44, 230, min(am.div(q.y), al)).mul(U.lead))
			.sub(d)
			.toVar();
	// where the road split, the way you did not choose goes at once. eat: which one (0 road, 1 lane), how far it has got, and the stretch it covers
	If(U.eat.x.greaterThan(-0.5).and(d.greaterThan(U.eat.z)).and(d.lessThan(U.eat.w)), () => {
		const k = select(U.eat.x.greaterThan(0.5), am.sub(al), al.sub(am));
		s.assign(
			max(
				s,
				U.eat.y
					.sub(d)
					.min(170)
					.sub(smoothstep(12, 30, min(am, al)).mul(230))
					.sub(smoothstep(6, 1, k).mul(1e3))
					.sub(smoothstep(24, 15, l.z).mul(1e3))
			)
		);
	});
	return s;
});
// ground that was deleted before you got there. x: how far it has turned to code, y: how far it has sunk. More of it goes as you come near
const ruinG = Fn(([p]) => {
	const d = p.z.negate(),
		q = pathAt(d),
		l = laneAt(d).toVar(),
		a = min(abs(p.x.sub(q.x)).div(q.y), abs(p.x.sub(l.x)).mul(1.45)).toVar(),
		R = RU(d)
			.sub(smoothstep(50, 320, d.sub(U.seen)).mul(0.24))
			.toVar(),
		id = floor(p.xz.div(select(a.greaterThan(60), float(38), float(12)))).toVar(),
		b = smoothstep(0, 0.05, R.sub(h2(id.add(3.7)).mul(0.97))).toVar(),
		deep = h2(id.add(11.3)).mul(130).add(12).mul(R.mul(0.8).add(0.35));
	return vec2(
		b.mul(select(a.lessThan(8.4), float(46), select(a.lessThan(15.6), float(69), deep.add(60)))).sub(60),
		b.mul(select(a.lessThan(15.6), float(0), deep.add(60))).sub(60)
	);
});
export const lostG = Fn(([p]) => max(lost(p), ruinG(p).x));
// the wave a landing sends out through the ground, exactly as the car feels it (track.js). x: how far the ground has moved, y: how much it is moving here at all, z: the bright leading edge
const env = (p, q, c) => {
	const r = length(p.xz.sub(q.xy)).toVar(),
		t = q.z.sub(r.div(c)).toVar(),
		k = exp(r.div(-T.WAVE.far)).mul(q.w).toVar(),
		e = smoothstep(0, T.WAVE.on, t)
			.mul(exp(max(t, 0).mul(-T.WAVE.fade)))
			.mul(k)
			.toVar(),
		f = t.sub(0.045).mul(c).div(3.2);
	return vec3(e.mul(sin(max(t, 0).mul(T.WAVE.w))).negate(), e, exp(f.mul(f).negate()).mul(k));
};
export const ringAt = Fn(([p]) => {
	const o = vec3(0).toVar();
	If(U.ra.w.add(U.rb.w).greaterThan(0), () => {
		o.assign(env(p, U.ra, U.rc.x).add(env(p, U.rb, U.rc.y)));
	});
	return o;
});
export const jellyAt = p => ringAt(p).x;
// in free roam the jelly also swells up round the car, the way it does when you press on it
export const bulge = p => {
	const r = length(p.xz.sub(U.hit.xy)).sub(4.4);
	return exp(r.mul(r).mul(-0.3)).mul(0.34);
};
const wave = p => {
	const d = p.z.negate(),
		t = U.time;
	return sin(d.mul(0.13).sub(t.mul(8.1)))
		.mul(0.34)
		.add(sin(d.mul(0.05).add(p.x.mul(0.06)).sub(t.mul(4.7))).mul(0.66))
		.mul(U.quake)
		.add(jellyAt(p));
};
export const fall = p => {
	const s = lost(p),
		h = h2(floor(p.xz.div(5)));
	return vec3(
		0,
		wave(p)
			.sub(pow(max(s.sub(6), 0), 1.5).mul(h.mul(0.05).add(0.012)))
			.add(
				smoothstep(-6, 4, s)
					.mul(smoothstep(14, 4, s))
					.mul(h)
					.mul(1.4)
			)
			.add(
				U.lift.mul(h.mul(3.4).add(0.5)).mul(
					sin(U.time.mul(1.1).add(h.mul(20)))
						.mul(0.25)
						.add(1)
				)
			),
		0
	);
};
export const fallG = p => {
	const s = max(lost(p), ruinG(p).y),
		h = h2(floor(p.xz.div(5)));
	return vec3(
		0,
		wave(p)
			.sub(pow(max(s.sub(6), 0), 1.5).mul(h.mul(0.05).add(0.012)))
			.add(
				smoothstep(-6, 4, s)
					.mul(smoothstep(14, 4, s))
					.mul(h)
					.mul(1.4)
			),
		0
	);
};
export const shaken = Fn(() => positionLocal.add(fall(positionLocal)))();
export const glyphs = (q, seed) => {
	const id = floor(q),
		col = h2(vec2(id.x, seed)),
		t = U.time,
		run = fract(
			id.y
				.mul(0.043)
				.add(t.mul(col.mul(0.5).add(0.35)))
				.add(col.mul(9))
		),
		ch = floor(h2(id.add(floor(t.mul(col.mul(5).add(2))))).mul(63.99)),
		f = fract(q).mul(0.86).add(0.07),
		g = vec2(mod(ch, 8), floor(ch.div(8)));
	return texture(A.glyph, vec2(g.x.add(f.x), float(7).sub(g.y).add(f.y)).div(8))
		.level(0)
		.r.mul(pow(run, 5).mul(1.3).add(0.05));
};
// returns glow in rgb and how far the real surface has gone in a
export const scan = Fn(([P, Nn, s0]) => {
	const out = vec4(0).toVar();
	If(s0.greaterThan(-46), () => {
		const an = abs(Nn).toVar(),
			q = select(an.y.greaterThan(0.62), P.xz, select(an.x.greaterThan(an.z), P.zy, P.xy)).toVar();
		const s = s0
				.add(
					h3(floor(P.div(2.4)))
						.sub(0.5)
						.mul(13)
				)
				.toVar(),
			k = smoothstep(-3, 2.5, s).toVar();
		const g = abs(fract(q.div(1.2)).sub(0.5)),
			fw = clamp(fwidth(q.x).add(fwidth(q.y)).div(1.2), 0.0005, 1),
			ln = smoothstep(float(0.485).sub(fw), 0.5, max(g.x, g.y))
				.mul(smoothstep(0.7, 0.1, fw))
				.toVar();
		const gl = glyphs(q.div(0.6), 3)
			.mul(smoothstep(0.55, 0.12, fw))
			.toVar();
		const pre = smoothstep(-46, -6, s0)
			.mul(step(h3(floor(P.div(2.4)).add(floor(U.time.mul(3)))), 0.55))
			.mul(k.oneMinus());
		const c = vec3(0.1, 0.52, 1.6)
			.mul(ln.mul(1.5).add(gl.mul(3.4)).add(0.045))
			.mul(k)
			.mul(U.beat.mul(0.9).add(0.8))
			.add(vec3(0.12, 0.7, 1.7).mul(ln).mul(pre).mul(0.6));
		c.addAssign(
			vec3(1.1, 3.2, 6)
				.mul(exp(abs(s).mul(-0.55)))
				.mul(0.55)
		);
		out.assign(vec4(c.mul(smoothstep(150, 40, s)), k));
	});
	return out;
});
// fold the collapse into any material
export function simulate(m, { color, emissive, normal = normalWorld, gone = true, scale = 1 }) {
	const sv = varying(max(lost(positionLocal), mix(-60, -8, RU(positionLocal.z.negate())))),
		S = scan(positionWorld.mul(scale), normal, sv).toVar();
	m.colorNode = mix(vec3(color), vec3(0.0015, 0.006, 0.016), S.a);
	m.emissiveNode = (emissive ? vec3(emissive).mul(S.a.oneMinus()) : vec3(0)).add(S.rgb);
	if (gone) m.maskNode = h3(floor(positionWorld.div(2.4)).add(7)).greaterThan(smoothstep(24, 130, sv));
	return m;
}

// ---------- sky ----------
const skyOf = dawn =>
	Fn(([dirIn]) => {
		const dir = normalize(dirIn).toVar(),
			y = max(dir.y, 0).toVar(),
			sun = dawn ? U.dawn : U.sun,
			sd = max(dot(dir, sun), 0).toVar(),
			t = U.time;
		const c = (
			dawn
				? mix(
						vec3(0.1, 0.17, 0.4),
						mix(vec3(0.62, 0.5, 0.6), vec3(1.5, 0.72, 0.34), pow(sd, 3)),
						pow(y.oneMinus(), 5)
					)
				: mix(vec3(0.045, 0.17, 0.56), vec3(0.52, 0.74, 0.98), pow(y.oneMinus(), 5.2))
		).toVar();
		const p = dir.xz.div(y.add(0.17)),
			w = texture(N, p.mul(0.055).add(t.mul(0.0009))).toVar(),
			n2 = texture(N, p.mul(0.19).add(w.z.mul(0.1)).add(t.mul(0.0014))).toVar(),
			n3 = texture(N, p.mul(0.55).add(n2.z.mul(0.07))).toVar();
		const den = w.z.mul(0.72).add(n2.z.mul(0.36)).add(n3.z.mul(0.13)).toVar(),
			cv = smoothstep(dawn ? 0.7 : 0.6, dawn ? 0.98 : 0.84, den).toVar(),
			core = smoothstep(0.68, 0.98, den);
		const cloud = dawn
			? mix(vec3(1.7, 0.85, 0.5), vec3(0.42, 0.32, 0.42), core)
			: mix(vec3(1.5, 1.5, 1.5), vec3(0.62, 0.69, 0.82), core.mul(0.85));
		c.assign(
			mix(c, cloud.add(pow(sd, 6).mul(cv.oneMinus()).mul(1.2)), cv.mul(smoothstep(0.015, 0.16, y)).mul(0.94))
		);
		c.addAssign((dawn ? vec3(40, 24, 11) : vec3(30, 27, 22)).mul(pow(sd, 1800))).addAssign(
			(dawn ? vec3(3.2, 1.45, 0.55) : vec3(1, 0.88, 0.66)).mul(pow(sd, 12)).mul(0.34)
		);
		// far ranges, two deep
		const az = atan(dir.x, dir.z.negate()),
			r = y.div(max(length(dir.xz), 0.05)),
			n = (a, b) => texture(N, vec2(a, b));
		const r1 = n(az.mul(0.31).add(0.2), 0.37)
				.y.mul(0.115)
				.add(n(az.mul(1.7), 0.7).z.mul(0.022)),
			r2 = n(az.mul(0.5).add(0.6), 0.81)
				.y.mul(0.062)
				.add(n(az.mul(2.9), 0.2).z.mul(0.012)),
			rk = n(az.mul(4), r.mul(9)).z;
		const m1 = dawn
			? mix(vec3(0.34, 0.27, 0.38), vec3(1.05, 0.66, 0.55), smoothstep(0.05, 0.09, r).mul(rk))
			: mix(vec3(0.26, 0.4, 0.62), vec3(0.8, 0.88, 1), smoothstep(0.05, 0.085, r).mul(smoothstep(0.35, 0.6, rk)));
		c.assign(mix(c, m1, smoothstep(0, 0.003, r1.sub(r))));
		c.assign(
			mix(
				c,
				dawn ? vec3(0.17, 0.15, 0.19) : mix(vec3(0.15, 0.3, 0.34), vec3(0.22, 0.38, 0.36), rk),
				smoothstep(0, 0.002, r2.sub(r))
			)
		);
		return mix(
			c,
			dawn
				? vec3(0.14, 0.13, 0.09)
				: mix(vec3(0.42, 0.6, 0.7), vec3(0.12, 0.2, 0.09), smoothstep(0, -0.1, dir.y)),
			step(dir.y, 0)
		);
	});
export const daySky = skyOf(false),
	dawnSky = skyOf(true);
// the sky is made of panels, and they are going out
const panels = dusk =>
	Fn(([dirIn]) => {
		const dir = normalize(dirIn).toVar(),
			c = (dusk ? dawnSky : daySky)(dir).toVar(),
			az = atan(dir.x, dir.z.negate()),
			el = asin(clamp(dir.y, -1, 1)),
			q = vec2(az.mul(11), el.mul(11)).toVar(),
			id = floor(q),
			h = h2(id);
		const s = dir.z
				.mul(0.95)
				.add(abs(dir.x).mul(0.62))
				.sub(dir.y.mul(0.1))
				.add(U.decay.mul(1.7))
				.sub(1.16)
				.add(h.sub(0.5).mul(0.62))
				.sub(
					dusk
						? smoothstep(
								0.962,
								0.985,
								dot(
									normalize(
										vec3(
											sin(id.x.add(0.5).div(11)).mul(cos(id.y.add(0.5).div(11))),
											sin(id.y.add(0.5).div(11)),
											cos(id.x.add(0.5).div(11))
												.mul(cos(id.y.add(0.5).div(11)))
												.negate()
										)
									),
									U.dawn
								)
							).mul(2.4)
						: 0
				)
				.toVar(),
			k = smoothstep(-0.012, 0.012, s).toVar();
		const g = abs(fract(q).sub(0.5)),
			ln = smoothstep(0.475, 0.497, max(g.x, g.y)),
			gl = glyphs(q.mul(4), 9);
		// a storm, or a night with characters where the stars should be
		{
			const cl = texture(N, dir.xz.div(max(dir.y, 0).add(0.18)).mul(0.09).add(U.time.mul(0.006))).z;
			c.assign(
				mix(
					c,
					mix(vec3(0.1, 0.125, 0.15), vec3(0.42, 0.48, 0.53), cl).mul(mix(1.15, 0.75, max(dir.y, 0))),
					U.rain.mul(0.93)
				)
			);
			c.addAssign(vec3(0.8, 0.95, 1.3).mul(U.flash).mul(cl.mul(cl)).mul(1.6));
			const q2 = vec2(az.mul(26), el.mul(26)).toVar(),
				i2 = floor(q2),
				f2 = fract(q2),
				on = step(0.9, h2(i2.add(41))),
				ch = floor(h2(i2.add(floor(U.time.mul(h2(i2.add(5)).mul(2))))).mul(63.99)),
				st = texture(
					A.glyph,
					vec2(
						mod(ch, 8).add(f2.x),
						float(7)
							.sub(floor(ch.div(8)))
							.add(f2.y)
					).div(8)
				)
					.level(0)
					.r.mul(on)
					.mul(h2(i2.add(9)).mul(0.9).add(0.2))
					.mul(smoothstep(0.02, 0.3, dir.y));
			c.assign(
				mix(
					c,
					mix(vec3(0.01, 0.026, 0.06), vec3(0.0015, 0.004, 0.014), smoothstep(-0.02, 0.5, dir.y)).add(
						vec3(0.35, 1.1, 2.4).mul(st)
					),
					U.night.mul(0.985)
				)
			);
		}
		c.addAssign(vec3(0.35, 0.5, 0.8).mul(U.flash).mul(U.night).mul(0.35));
		const void_ = vec3(0.002, 0.008, 0.022)
			.add(vec3(0.05, 0.32, 1).mul(ln.mul(0.5).add(gl.mul(1.5))))
			.add(
				vec3(0.2, 0.9, 2)
					.mul(exp(max(s, 0).mul(-26)))
					.mul(0.7)
			);
		c.assign(mix(c, void_, k.mul(max(step(-0.02, dir.y), step(0.62, U.decay)))));
		c.addAssign(
			vec3(0.08, 0.4, 1)
				.mul(ln)
				.mul(smoothstep(-0.16, 0, s))
				.mul(k.oneMinus())
				.mul(0.5)
		);
		return c;
	});
export const liveSky = panels(false),
	liveSkyDusk = panels(true);
const V3 = () => positionWorld.sub(cameraPosition);
// one fog for all three worlds. A different fog, or a different sky to reflect, would make every shader in the game be built again
export const fogAll = dark =>
	Fn(() => {
		const v = V3().toVar(),
			d = length(v).toVar(),
			dir = v.div(d),
			sd = max(dot(dir, U.sun), 0),
			se = max(dot(dir, U.dawn), 0),
			gone = mix(1, 0.1, smoothstep(-8, 26, lost(positionWorld))).toVar();
		const cDay = mix(
				mix(vec3(0.47, 0.66, 0.88), vec3(0.95, 0.9, 0.78), pow(sd, 5).mul(0.6)),
				vec3(0.012, 0.045, 0.12),
				U.ruin.mul(0.9)
			)
				.mul(gone)
				.mul(U.night.mul(-0.97).add(1))
				.mul(mix(vec3(1), vec3(0.62, 0.6, 0.56), U.rain)),
			kDay = exp(
				d
					.mul(U.ruin.mul(-0.0009).sub(U.haze).sub(0.00052).sub(U.rain.mul(0.0032)).sub(U.night.mul(0.0008)))
					.mul(clamp(exp(positionWorld.y.mul(-0.006)), 0.3, 1.1))
			).oneMinus();
		const cDusk = mix(
				mix(vec3(0.5, 0.4, 0.48), vec3(1.35, 0.72, 0.38), pow(se, 4)),
				vec3(0.01, 0.035, 0.1),
				U.ruin.mul(0.9)
			)
				.mul(gone)
				.mul(U.night.mul(-0.97).add(1))
				.mul(mix(vec3(1), vec3(0.55, 0.6, 0.66), U.rain)),
			kDusk = exp(d.mul(U.rain.mul(-0.003).sub(U.haze).sub(0.00095).sub(U.night.mul(0.0006)))).oneMinus(),
			[cDark, kDark] = dark(d);
		return vec4(
			mix(output.rgb, mix(mix(cDay, cDusk, U.dusk), cDark, U.out), mix(mix(kDay, kDusk, U.dusk), kDark, U.out)),
			output.a
		);
	})();

// ---------- terrain ----------
const COLS = (() => {
	const c = [
		0, 1, 2.4, 3.6, 4.8, 6, 7, 7.35, 8, 9, 10, 11, 12.2, 13.5, 15, 16.8, 19, 21.5, 24.5, 26, 28, 32, 37, 43, 51, 60,
		71, 84, 99, 116, 136, 160, 188, 222, 262, 310, 370, 450,
	];
	return [
		...c
			.slice(1)
			.reverse()
			.map(v => -v),
		...c,
	];
})();
function rows() {
	const r = [];
	let d = -130;
	while (d < 4600) {
		if (d > T.TINY.a - 10 && d < T.TINY.b + 12) {
			/* you will see this from very close */ r.push(d);
			d += 0.5;
			continue;
		}
		let s = T.clamp(3 / (1 + Math.abs(T.curve(d, 14)) * 50) / Math.sqrt(T.widen(d)), 1.2, 3);
		for (const g of T.GAPS)
			for (const e of g.last ? [g.d] : [g.d, g.d + g.len]) {
				if (Math.abs(d - e) < 4) s = 0.6;
			}
		for (const h of T.HUMPS) if (d > h - 25 && d < h + 5) s = Math.min(s, d > h - 1 ? 0.5 : 1.4);
		r.push(d);
		d += s;
	}
	return r;
}
const CHUNKS = [],
	CH = 40;
let ground;
const face = (P, i, nc, nr, out) => {
	const v = (a, b, c) => P[a * 3 + c] - P[b * 3 + c];
	for (let q = 0; q < nr; q++)
		for (let j = 0; j < nc; j++) {
			const k = q * nc + j,
				l = q * nc + Math.max(0, j - 1),
				r = q * nc + Math.min(nc - 1, j + 1),
				f = Math.min(nr - 1, q + 1) * nc + j,
				p = Math.max(0, q - 1) * nc + j,
				ax = v(r, l, 0),
				ay = v(r, l, 1),
				az = v(r, l, 2),
				bx = v(f, p, 0),
				by = v(f, p, 1),
				bz = v(f, p, 2);
			let x = ay * bz - az * by,
				y = az * bx - ax * bz,
				z = ax * by - ay * bx;
			const n = Math.hypot(x, y, z);
			if (n < 1e-6) {
				x = z = 0;
				y = 1;
			} else {
				x /= n;
				y /= n;
				z /= n;
			}
			out[k * 3] = x;
			out[k * 3 + 1] = y;
			out[k * 3 + 2] = z;
		}
};
const swap = (m, g) => {
	const o = m.geometry;
	m.geometry = g;
	if (o !== g) o?.dispose();
};
export function buildTerrain() {
	ground ??= { mat: terrainMaterial(), grp: new THREE.Group(), lanes: T.FORKS.map(() => new THREE.Mesh()) };
	const { mat, grp } = ground,
		R = rows(),
		nc = COLS.length,
		nr = R.length,
		P = new Float32Array(nr * nc * 3),
		Q = new Float32Array(nr * nc * 4),
		Nn = new Float32Array(nr * nc * 3),
		under = new Uint8Array(nr * nc);
	for (let i = 0, k = 0; i < nr; i++) {
		const d = R[i],
			w = T.widen(d),
			rx = T.roadX(d),
			s = T.pathLen(d),
			fk_ = T.forkAt(d);
		for (let j = 0; j < nc; j++, k++) {
			const u0 = COLS[j],
				fk = T.smooth(26, 230, Math.abs(u0)),
				x = T.mix(rx + u0 * w, T.broad(d) + u0, fk),
				u = fk ? T.uOf(x, d) : u0,
				g = T.gapDepth(d, u);
			let y = T.terrain(d, u, x);
			// the lane has its own strip of ground, so this coarse one keeps out of its way
			if (fk_ && u * fk_.side * T.NOW.mirror > 7.2) {
				const al = Math.abs(T.uOf(x, d, 1));
				if (al < 13.5 && d > fk_.a + 3 && d < fk_.b - 3) under[k] = 1;
				if (al < 13)
					y -=
						3 * T.smooth(13, 9.5, al) + (T.CUTS.some(c => d > c.d - 0.5 && d < c.d + c.len + 0.5) ? 46 : 0);
			}
			P[k * 3] = x;
			P[k * 3 + 1] = y;
			P[k * 3 + 2] = -d;
			Q[k * 4] = u;
			Q[k * 4 + 1] = s;
			Q[k * 4 + 2] = g ? g.m * T.DROP : 0;
			Q[k * 4 + 3] = g ? g.at : 99999;
		}
	}
	for (let i = 1; i < nr - 1; i++)
		for (let j = 0; j < nc; j++) {
			const k = i * nc + j;
			if (Q[k * 4 + 3] > 9e4)
				for (const o of [-nc, nc]) if (Q[(k + o) * 4 + 3] < 9e4) Q[k * 4 + 3] = Q[(k + o) * 4 + 3];
		}
	face(P, 0, nc, nr, Nn);
	let c = 0;
	for (let s = 0; s < nr - 1; s += CH, c++) {
		const n = Math.min(CH, nr - 1 - s) + 1,
			g = new THREE.BufferGeometry(),
			idx = [];
		g.setAttribute('position', new THREE.BufferAttribute(P.slice(s * nc * 3, (s + n) * nc * 3), 3));
		g.setAttribute('normal', new THREE.BufferAttribute(Nn.slice(s * nc * 3, (s + n) * nc * 3), 3));
		g.setAttribute('road', new THREE.BufferAttribute(Q.slice(s * nc * 4, (s + n) * nc * 4), 4));
		for (let i = 0; i < n - 1; i++)
			for (let j = 0; j < nc - 1; j++) {
				const k = i * nc + j,
					q = s * nc + k;
				if (under[q] && under[q + 1] && under[q + nc] && under[q + nc + 1]) continue;
				idx.push(k, k + 1, k + nc, k + 1, k + nc + 1, k + nc);
			}
		g.setIndex(idx);
		g.computeBoundingSphere();
		g.boundingSphere.radius += 40;
		// the same ground with a third of the rows, for when it is far away. The first and last rows stay, so there is no seam
		const f = new THREE.BufferGeometry(),
			fx = [],
			rw = [];
		for (let i = 0; i < n - 1; i += 3) rw.push(i);
		if (n - 1 - rw[rw.length - 1] < 2 && rw.length > 1) rw.pop();
		rw.push(n - 1);
		for (let q = 0; q < rw.length - 1; q++)
			for (let j = 0; j < nc - 1; j++) {
				const a = rw[q] * nc + j,
					b = rw[q + 1] * nc + j;
				fx.push(a, a + 1, b, a + 1, b + 1, b);
			}
		for (const k in g.attributes) f.setAttribute(k, g.attributes[k]);
		f.setIndex(fx);
		f.boundingSphere = g.boundingSphere;
		const C = (CHUNKS[c] ??= [0, 1].map(q => {
			const m = new THREE.Mesh(q ? f : g, mat);
			m.receiveShadow = true;
			m.visible = !q;
			grp.add(m);
			return m;
		}));
		swap(C[0], g);
		swap(C[1], f);
		C[2] = -R[s];
		C[3] = -R[s + n - 1];
	}
	for (; c < CHUNKS.length; c++) {
		CHUNKS[c][2] = CHUNKS[c][3] = 1e6;
		CHUNKS[c][0].visible = CHUNKS[c][1].visible = false;
	}
	T.FORKS.forEach((f, i) => {
		const m = ground.lanes[i];
		swap(m, strip(f));
		m.material = mat;
		m.receiveShadow = true;
		m.renderOrder = -1;
		if (!m.parent) grp.add(m);
	});
	return grp;
}
// the lane's own ground. Where it leaves the road it starts from the road's edge, so the two never fight over the same surface
const LC = (() => {
	const c = [0, 1.6, 3.2, 4.2, 4.75, 5.2, 5.9, 6.8, 8, 9.6, 11.6, 14, 17, 20];
	return [
		...c
			.slice(1)
			.reverse()
			.map(v => -v),
		...c,
	];
})();
function strip(f) {
	const R = [],
		cut = T.CUTS[T.FORKS.indexOf(f)];
	for (let d = f.a + 1; d < f.b - 1; ) {
		R.push(d);
		d += Math.abs(d - cut.d) < 3 || Math.abs(d - cut.d - cut.len) < 3 ? 0.6 : 2.2;
	}
	R.push(f.b - 1);
	const nc = LC.length,
		nr = R.length,
		P = new Float32Array(nr * nc * 3),
		Q = new Float32Array(nr * nc * 4),
		Nn = new Float32Array(nr * nc * 3),
		I = [];
	for (let i = 0, k = 0; i < nr; i++) {
		const d = R[i],
			sd = f.side * T.NOW.mirror,
			w = T.widen(d, 1),
			rx = T.roadX(d, 1),
			s = T.pathLen(d, 1),
			wm = T.widen(d),
			xm = T.roadX(d);
		for (let j = 0; j < nc; j++, k++) {
			let x = rx + LC[j] * w;
			const edge = xm + sd * 6.9 * wm,
				under = (x - edge) * sd < 0;
			if (under) x = edge;
			const u = (x - rx) / w,
				a = Math.abs(u),
				g = T.gapDepth(d, u, 1);
			let y = under ? T.roadH(d) : T.terrain(d, (x - xm) / wm, x);
			if (Math.abs(LC[j]) > 19) y -= under ? 0 : 3;
			P[k * 3] = x;
			P[k * 3 + 1] = y + 0.015;
			P[k * 3 + 2] = -d;
			Q[k * 4] = Math.sign(u) * (a < T.LANE ? (a * 7) / T.LANE : 7 + a - T.LANE);
			Q[k * 4 + 1] = s;
			Q[k * 4 + 2] = g ? g.m * T.DROP : 0;
			Q[k * 4 + 3] = Math.abs(d - cut.d - cut.len / 2) < cut.len / 2 + 2 ? cut.d : 99999;
		}
	}
	face(P, 0, nc, nr, Nn);
	for (let i = 0; i < nr - 1; i++)
		for (let j = 0; j < nc - 1; j++) {
			const k = i * nc + j;
			I.push(k, k + 1, k + nc, k + 1, k + nc + 1, k + nc);
		}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.BufferAttribute(P, 3));
	g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
	g.setAttribute('road', new THREE.BufferAttribute(Q, 4));
	g.setIndex(I);
	g.computeBoundingSphere();
	g.boundingSphere.radius += 40;
	return g;
}
// how wet the tarmac is: puddles that grow as the world fails, and a full sheen in the rain. Shared with the reflections
export const wetness = Fn(([p]) => {
	const a = texture(N, p.xz.mul(0.009)).level(0).z,
		b = texture(N, p.xz.mul(0.061)).level(0).z,
		k = a.mul(0.6).add(b.mul(0.45)),
		w = max(
			max(RU(p.z.negate()), 0.72).mul(smoothstep(0.24, 0.56, k)),
			U.wet.mul(smoothstep(0.22, 0.5, k).mul(0.45).add(0.55))
		); /* a wet streak between you and the one who is really there, a dry one between you and the other */
	const line = s => {
		const ab = U.eye.sub(s),
			q = p.xz.sub(s),
			t = clamp(dot(q, ab).div(dot(ab, ab).max(1)), 0, 1).toVar();
		return q
			.sub(ab.mul(t))
			.length()
			.div(mix(3.0, 1.0, t));
	};
	const o = max(w, clamp(ringAt(p).y.mul(1.2), 0, 0.92)).toVar();
	If(U.spot.x.lessThan(9e4), () => {
		o.assign(
			max(o, smoothstep(1, 0.55, line(U.spot.xy).add(b.mul(0.25))).mul(0.97)).mul(
				smoothstep(0.95, 1.3, line(U.spot.zw))
			)
		);
	});
	return o;
});
// distance to the nearest open hole's edge, in metres. Below zero is inside
const holeEdge = Fn(([p]) => {
	const e = float(99).toVar();
	If(U.pits.greaterThan(0.5), () => {
		const j = h2(floor(p.xz.div(0.8)).add(3))
			.mul(0.9)
			.toVar();
		for (let i = 0; i < T.HOLES.length; i++) {
			const h = U.holes.element(i);
			e.assign(min(e, length(p.xz.sub(h.xy)).sub(h.z.mul(h.w)).add(j).add(step(h.w, 0.01).mul(99))));
		}
	});
	return e;
});
function terrainMaterial() {
	const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide }),
		q = attribute('road', 'vec4');
	const open = clamp(
			float(T.OPEN_FAR)
				.sub(q.w.sub(U.seen))
				.div(T.OPEN_FAR - T.OPEN_NEAR),
			0,
			1
		),
		oe = open.mul(open).mul(open.mul(-2).add(3)),
		sink = q.z.mul(oe);
	m.positionNode = positionLocal.add(fallG(positionLocal)).sub(vec3(0, sink, 0));
	const vq = varying(q),
		vs = varying(sink),
		P = positionWorld,
		u = vq.x,
		s = vq.y,
		au = abs(u);
	const flat0 = normalize(cross(dFdx(P), dFdy(P))),
		flat = flat0.mul(select(dot(flat0, cameraPosition.sub(P)).lessThan(0), float(-1), float(1))),
		broken = smoothstep(0.15, 0.8, vs);
	const Ng = normalize(
			mix(normalize(normalWorld.mul(select(normalWorld.y.lessThan(0), float(-1), float(1)))), flat, broken)
		).toVar(),
		steep = smoothstep(0.8, 0.6, Ng.y).toVar();
	// where the ground is jelly it leans with the wave, shines like liquid, and light gathers along the tops
	const jr = varying(ringAt(positionLocal)).toVar(),
		jk = jr.y.toVar(),
		jz = Fn(() => {
			const o = vec3(0).toVar();
			If(jk.greaterThan(0.004), () => {
				const h0 = jellyAt(P).toVar();
				o.assign(
					vec3(
						jellyAt(P.add(vec3(0.8, 0, 0)))
							.sub(h0)
							.div(0.8),
						h0,
						jellyAt(P.add(vec3(0, 0, 0.8)))
							.sub(h0)
							.div(0.8)
					)
				);
			});
			return o;
		})().toVar();
	const nA = texture(N, P.xz.mul(0.009)).toVar(),
		nB = texture(N, P.xz.mul(0.061)).toVar(),
		nC = texture(N, vec2(u, s).mul(0.028)).toVar();
	// grass at three scales, so it never tiles
	const g1 = texture(A.gsC, P.xz.mul(0.21)).rgb,
		g2 = texture(A.gsC, P.xz.mul(0.047)).rgb,
		gl = dot(g1.mul(g2).mul(9), vec3(0.33)).add(0.35);
	const wet = wetness(P).toVar();
	const lush = mix(vec3(0.105, 0.2, 0.022), vec3(0.21, 0.27, 0.045), smoothstep(0.35, 0.75, nA.z.add(nB.z.mul(0.25))))
		.mul(gl)
		.toVar();
	const guv = mix(P.xz.mul(0.17), vec2(P.x.add(P.z.mul(0.7)), P.y).mul(0.12), step(0.5, steep)),
		gc = texture(A.grC, guv).rgb,
		gn = texture(A.grN, guv).toVar(),
		rock = gc.mul(mix(vec3(0.62, 0.58, 0.54), vec3(0.36, 0.35, 0.34), nA.y)).mul(nB.y.mul(0.7).add(0.6));
	const sand = gc.mul(vec3(1.15, 0.98, 0.74)).mul(nB.z.mul(0.3).add(0.85)),
		shore = smoothstep(1.5, 0.75, P.y.add(nB.z.sub(0.5).mul(1.1))),
		wetSand = smoothstep(0.42, 0.05, P.y);
	const alb = mix(lush, rock, steep).toVar
		? mix(mix(lush, rock, steep), sand.mul(wetSand.mul(-0.55).add(1)), shore).toVar()
		: null;
	// tarmac
	const auv = vec2(u.mul(0.19), s.mul(0.19)).mul(U.tn),
		ac = texture(A.asC, auv).rgb,
		an = texture(A.asN, auv).toVar();
	let tar = ac
		.mul(mix(0.82, 1.18, nC.z))
		.mul(1.25)
		.mul(
			smoothstep(1, 0.1, abs(au.sub(2.5)))
				.mul(-0.2)
				.add(1)
		);
	const wear = smoothstep(0.62, 0.86, nC.z.mul(0.6).add(an.z.mul(0.3))),
		edge = smoothstep(0.1, 0.06, abs(au.sub(6.35))),
		dash = smoothstep(0.09, 0.055, au).mul(step(fract(s.div(9)), 0.45));
	tar = mix(tar, vec3(0.78, 0.78, 0.75), max(edge, dash).mul(wear.oneMinus()).mul(0.92)).mul(wet.mul(-0.42).add(1));
	const road = smoothstep(0.25, -0.12, au.sub(7.15).add(nB.z.sub(0.5).mul(0.7)).add(gn.z.sub(0.7).mul(0.5)))
			.mul(steep.oneMinus())
			.toVar(),
		verge = smoothstep(1.7, 0.1, au.sub(7.2).add(nB.z.sub(0.5).mul(2.6))).mul(steep.oneMinus()),
		alb2 = mix(mix(alb, gc.mul(vec3(0.8, 0.72, 0.6)), verge.mul(0.75)), tar, road).toVar();
	const nn = mix(
			gn.xy
				.mul(2)
				.sub(1)
				.mul(mix(0.55, 1.2, max(steep, shore))),
			an.xy.mul(2).sub(1).mul(RU(P.z.negate()).mul(-0.42).add(0.7)),
			road
		),
		top = vec3(nn.x, 0, nn.y.negate()),
		side = vec3(nn.x.mul(0.8), nn.y, nn.x.mul(-0.6));
	m.normalNode = toView(
		normalize(Ng.add(mix(top, side, steep).mul(jk.min(1).mul(-0.7).add(1))).sub(vec3(jz.x, 0, jz.z).mul(1.6)))
	);
	m.roughnessNode = mix(
		mix(float(0.95), float(0.35), wetSand.mul(shore)),
		mix(an.z.mul(0.35).add(0.48), float(0.25), wet.mul(0.94)),
		road
	);
	// about to drop out: blocks flash, then the cut faces show what the ground was made of
	const warn = smoothstep(0, 0.12, open).mul(step(open, 0.995)).mul(step(0.001, q.z)),
		vw = varying(warn),
		lg = varying(lostG(positionLocal)),
		S = scan(P, Ng, lg).toVar(),
		Hh = scan(P, Ng, float(14).mul(max(broken, vw)).sub(vw.oneMinus().mul(broken.oneMinus()).mul(60))).toVar();
	const he = holeEdge(P).toVar(),
		rimG = smoothstep(2.6, 0.2, he).mul(road);
	const k = max(S.a, broken.max(vw.mul(0.55))).max(rimG.mul(0.8));
	const gel = clamp(jk.mul(1.3), 0, 1).mul(road).toVar(),
		up = jz.y.div(max(jk, 0.05)),
		crest = smoothstep(-0.2, 1.15, up).mul(gel),
		fs = fwidth(s).div(4).max(0.004),
		rib = smoothstep(fs.mul(1.6).add(0.016), fs.mul(0.4), abs(fract(s.div(4)).sub(0.5)))
			.mul(smoothstep(0.55, 0.08, fs))
			.mul(smoothstep(6.3, 6.1, au)),
		edgeL = smoothstep(0.16, 0.03, abs(au.sub(6.35))),
		vein = max(rib.mul(0.75), edgeL.mul(1.6)).mul(gel),
		run = jr.z.min(1).mul(road);
	m.colorNode = mix(
		mix(alb2, alb2.mul(vec3(0.25, 0.62, 1.0)).add(vec3(0, 0.012, 0.035)), gel.mul(0.8)),
		vec3(0.0015, 0.006, 0.016),
		k
	);
	m.emissiveNode = vec3(0.1, 0.75, 2.0)
		.mul(
			crest
				.mul(crest)
				.mul(0.34)
				.add(vein.mul(crest.mul(crest).mul(1.5).add(0.14)))
				.add(run.mul(0.7))
		)
		.add(S.rgb)
		.add(Hh.rgb.mul(max(broken, vw)))
		.add(scan(P, Ng, select(rimG.greaterThan(0.002), float(9), float(-99))).rgb.mul(rimG))
		.add(vec3(0.5, 1.9, 4.2).mul(smoothstep(0.55, 0.05, he)));
	m.maskNode = h3(floor(P.div(2.4)).add(7))
		.greaterThan(smoothstep(24, 130, lg))
		.and(vs.lessThan(T.DROP * 0.93))
		.and(he.greaterThan(0));
	return m;
}

// ---------- water ----------
export function buildWater() {
	const g = new THREE.PlaneGeometry(1, 1);
	g.rotateX(-Math.PI / 2);
	const m = new THREE.MeshBasicNodeMaterial({ transparent: true }),
		P = positionWorld,
		t = U.time;
	const V = P.sub(cameraPosition).toVar(),
		dist = length(V).toVar(),
		dir = V.div(dist).toVar(),
		d = P.z.negate(),
		pa = pathAt(d).toVar(),
		u = P.x.sub(pa.x).div(pa.y).toVar(),
		land = landAt(d, clamp(u, -HU + 1, HU - 1)).x,
		depth = select(abs(u).lessThan(HU - 1), land.negate(), float(6)).toVar();
	const w = (s, x, y) =>
			texture(A.waN, P.xz.mul(s).add(vec2(t.mul(x), t.mul(y))))
				.xy.mul(2)
				.sub(1),
		far = smoothstep(500, 30, dist);
	const n0 = w(0.045, 0.01, 0.006)
			.mul(0.55)
			.add(w(0.11, -0.016, 0.012).mul(0.42).mul(far))
			.add(w(0.31, 0.03, -0.022).mul(0.3).mul(far))
			.add(w(0.011, 0.003, 0.002).mul(0.35)),
		n = n0
			.mul(mix(0.42, 1, smoothstep(0.3, 3, depth)))
			.mul(0.3)
			.toVar();
	const Nw = normalize(vec3(n.x, 1, n.y)).toVar(),
		R = reflect(dir, Nw).toVar(),
		Rr = vec3(R.x, abs(R.y).add(0.015), R.z),
		F = pow(clamp(dot(dir.negate(), Nw), 0, 1).oneMinus(), 5)
			.mul(0.96)
			.add(0.03)
			.toVar();
	const turq = vec3(0.075, 0.36, 0.34),
		deep = vec3(0.006, 0.062, 0.125),
		bed = mix(vec3(0.4, 0.37, 0.26), turq, clamp(depth.mul(0.9), 0, 1)),
		body = mix(bed, deep, exp(max(depth, 0).mul(-0.42)).oneMinus())
			.mul(0.95)
			.add(
				vec3(0.05, 0.26, 0.22)
					.mul(max(n.x.add(n.y), 0))
					.mul(1.6)
			)
			.toVar(); // light through the crests
	const fn = texture(N, P.xz.mul(0.1).add(n.mul(0.5)).add(t.mul(0.004))),
		lap = sin(depth.mul(7).sub(t.mul(1.5)).add(fn.z.mul(5)))
			.mul(0.5)
			.add(0.5),
		foam = smoothstep(0.75, 0.02, depth)
			.mul(smoothstep(0.35, 0.7, fn.z.add(lap.mul(0.3))))
			.mul(0.9);
	const sky = Fn(() => {
			const o = vec3(0).toVar();
			If(U.dusk.greaterThan(0.5), () => {
				o.assign(dawnSky(Rr));
			}).Else(() => {
				o.assign(daySky(Rr));
			});
			return o.min(vec3(9));
		})(),
		c = mix(
			mix(
				body.mul(mix(vec3(1), vec3(0.75, 0.55, 0.5), U.dusk)),
				mix(sky, vec3(0.36, 0.41, 0.45), U.rain.mul(0.9)),
				F
			)
				.mul(U.night.mul(-0.95).add(1))
				.mul(U.rain.mul(-0.45).add(1)),
			vec3(0.92, 0.96, 0.98).mul(U.night.mul(-0.93).add(1)),
			foam
		).toVar();
	const lw = lostG(P).toVar(),
		S = scan(P, vec3(0, 1, 0), lw).toVar();
	m.colorNode = mix(c, vec3(0.002, 0.009, 0.024), S.a).add(S.rgb);
	m.opacityNode = max(smoothstep(-0.02, 0.42, depth), S.a);
	const um = u.mul(U.mir),
		pit = d
			.greaterThan(T.DAM[0] - 6)
			.and(d.lessThan(T.DAM[1] + 6))
			.and(um.lessThan(-8.5))
			.and(um.greaterThan(-172));
	m.maskNode = abs(u)
		.greaterThan(8.6)
		.or(depth.greaterThan(0.3))
		.and(pit.not())
		.and(h3(floor(P.div(4)).add(7)).greaterThan(smoothstep(14, 60, lw)));
	const me = new THREE.Mesh(g, m);
	me.scale.set(5000, 1, 5000);
	me.frustumCulled = false;
	me.renderOrder = 1;
	return me;
}

// ---------- detail levels ----------
const M4 = new THREE.Matrix4(),
	Q = new THREE.Quaternion(),
	E = new THREE.Euler(),
	S1 = new THREE.Vector3(),
	PV = new THREE.Vector3(),
	LODS = [];
function slot(grp, g, mat, n, cast, only) {
	const h = new THREE.BufferGeometry();
	for (const k in g.attributes) h.setAttribute(k, g.attributes[k]);
	h.setIndex(g.index);
	const sd = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
	sd.setUsage(THREE.DynamicDrawUsage);
	h.setAttribute('seed', sd);
	const m = new THREE.InstancedMesh(h, mat, n);
	m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
	m.castShadow = cast;
	m.receiveShadow = true;
	m.frustumCulled = false;
	m.userData.seed = sd;
	if (only) {
		m.layers.set(1);
		m.receiveShadow = false;
	}
	grp.add(m);
	return m;
}
// items are drawn with the first level whose range reaches them. A level is one or more meshes that share placements
export class Lod {
	constructor(grp, items, levels) {
		this.levels = levels.map(l => {
			const cap = Math.max(1, Math.min(l.max || 1e9, Math.ceil(items.length * 1.5) + 8));
			return { to: l.to, n: 0, me: l.parts.map(p => slot(grp, p.g, p.mat, cap, !!p.cast, p.only)), max: cap };
		});
		LODS.push(this);
		this.fill(items);
	}
	fill(items) {
		this.items = items.map(e => {
			const m = new THREE.Matrix4();
			E.set(e.rx || 0, e.ry || 0, e.rz || 0, 'YXZ');
			m.compose(PV.set(e.x, e.y, e.z), Q.setFromEuler(E), e.sv ? S1.set(...e.sv) : S1.setScalar(e.s ?? 1));
			return {
				m: m.elements.slice(),
				x: e.x,
				z: e.z,
				seed: e.seed ?? Math.random(),
				k: e.k || 1,
				last: e.keep ? 2 : T.fbm(e.x * 1.37 * T.NOW.mirror + 9, e.z * 1.13, 1) * 0.5 + 0.5 + (e.s || 0) * 0.001,
				src: e,
			};
		});
	}
	update(x, z, back, k) {
		for (const l of this.levels) l.n = 0;
		const far = this.levels[this.levels.length - 1].to;
		for (const it of this.items) {
			const dz = z - it.z;
			if (dz < -back || it.dead) continue;
			let gone = 1;
			if (this.ruin) {
				const d = -it.z,
					q = ruinAt(d) - 0.24 * T.smooth(50, 320, d - U.seen.value);
				if (q > it.last) continue;
				gone = Math.min(1, (it.last - q) * 22);
			}
			const D = Math.hypot(dz, x - it.x) / it.k,
				F = far * k;
			if (D > F) continue;
			const f = Math.min(1, (F - D) / (F * 0.1)) * gone;
			for (const l of this.levels)
				if (D <= l.to * k) {
					if (l.n < l.max) {
						for (const m of l.me) {
							const A_ = m.instanceMatrix.array,
								o = l.n * 16;
							for (let i = 0; i < 16; i++) A_[o + i] = i < 12 ? it.m[i] * f : it.m[i];
							m.userData.seed.array[l.n] = it.seed;
						}
						l.n++;
					}
					break;
				}
		}
		for (const l of this.levels)
			for (const m of l.me) {
				m.count = l.n;
				m.visible = l.n > 0;
				if (l.n) {
					m.instanceMatrix.clearUpdateRanges();
					m.instanceMatrix.addUpdateRange(0, l.n * 16);
					m.instanceMatrix.needsUpdate = true;
					m.userData.seed.clearUpdateRanges();
					m.userData.seed.addUpdateRange(0, l.n);
					m.userData.seed.needsUpdate = true;
				}
			}
	}
}
let lodTick = 0;
export const lods = LODS;
export function updateLods(x, z, back, k, force) {
	if (!force && ++lodTick % 8) return;
	for (const l of LODS) l.update(x, z, back, k);
	for (const [near, far, a, b] of CHUNKS) {
		const q = Math.max(z - a, b - z, 0) > (lite ? 260 : 420);
		near.visible = !q;
		far.visible = q;
	}
}

// ---------- trees ----------
const sway = amt => {
	const p = positionLocal,
		t = U.time;
	return p
		.add(
			vec3(sin(t.mul(1.3).add(p.x.mul(0.2)).add(p.y.mul(0.3))), 0, cos(t.mul(1.1).add(p.z.mul(0.22))))
				.mul(max(positionGeometry.y, 0))
				.mul(amt)
		)
		.add(fall(p));
};
export const sunThrough = alb => {
	const v = normalize(V3());
	return alb
		.mul(mix(vec3(1.25, 1.25, 0.35), vec3(0.85, 0.58, 0.15), U.dusk))
		.mul(
			pow(max(dot(v, mix(U.sun, U.dawn, U.dusk)), 0), 3)
				.mul(0.9)
				.add(0.1)
		)
		.mul(U.night.mul(-0.97).add(1))
		.mul(U.rain.mul(-0.7).add(1));
};
const TREES = {};
function placeTrees() {
	const r = T.rand(31 + T.NOW.seed),
		list = Object.fromEntries(SPECIES.map(s => [s, []])),
		M = T.NOW.mirror;
	const put = (sp, d, um, s, near) => {
		const u = um * M,
			x = T.xOf(u, d),
			f = T.forkAt(d);
		if (f && !near) {
			const al = Math.abs(T.uOf(x, d, 1));
			if (al < (f.kind === 'village' ? 24 : 11) || Math.abs(u) < 15) return;
		}
		const y = T.terrain(d, u, x);
		if (y < 1.3) return;
		const v = T.spotAt(d);
		if (v && !near && (v.kind === 'village' ? Math.abs(u) < 27 : v.kind === 'forest' && Math.abs(u) < 13)) return;
		list[sp].push({ x, y: y - 0.15, z: -d, s, ry: r() * 6.28, sp, keep: near ? 1 : 0 });
	};
	const okay = (d, um) =>
		T.GAPS.every(
			g =>
				g.last ||
				d < g.d - 3 ||
				d > g.d + g.len + 3 ||
				Math.abs(um) > (g.side ? 17 : 30) ||
				(g.side && um * M * g.side < 0)
		);
	// avenues, copses and forest
	for (let d = -110; d < 4500; d += 3.1) {
		const z = T.zone(d),
			side = r() < 0.5 ? -1 : 1;
		if (z.causeway > 0.5) continue;
		const f = z.forest;
		const near = f > 0.3 ? 0.85 : 0.16 + 0.5 * T.smooth(0.02, 0.2, T.fbm(d * 0.012, side * 9, 3));
		if (r() < near) {
			const u = side * (16.5 + r() ** 1.5 * (f > 0.3 ? 34 : 46));
			if (okay(d, u) && !(z.coast > 0.4 && u > 0))
				put(
					f > 0.3
						? r() < 0.52
							? 'pine'
							: ['oak', 'ash', 'aspen'][(r() * 3) | 0]
						: ['oak', 'oak', 'ash', 'aspen'][(r() * 4) | 0],
					d,
					u,
					0.72 + r() * 0.62
				);
		}
		for (let q = 0; q < (f > 0.3 ? 3 : 1.3); q++) {
			const u = (r() < 0.5 ? -1 : 1) * (48 + r() ** 1.3 * 250),
				c = T.fbm(d * 0.009 + 5, u * 0.012, 3);
			if (f > 0.3 || c > -0.02)
				put(
					r() < (f > 0.3 ? 0.7 : 0.3) ? 'pine' : ['oak', 'ash', 'aspen'][(r() * 3) | 0],
					d + r() * 3,
					u,
					0.8 + r() * 0.7
				);
		}
		if (r() < 0.55 && okay(d, 12)) {
			const u = (r() < 0.5 ? -1 : 1) * (15 + r() * 16);
			if (!(z.coast > 0.4 && u > 0)) put('bush', d, u, 0.5 + r() * 0.8);
		}
	}
	// the lane through the forest: big trees shoulder to shoulder, close enough for their crowns to meet
	{
		const f = T.SPOTS[1];
		for (let d = f.a + 40; d < f.b - 40; d += lite ? 6.4 : 4.6)
			for (const sd of [-1, 1]) {
				const dd = d + r() * 2,
					x = T.xOf(sd * (11.6 + r() * 1.6), dd, 1);
				put(r() < 0.7 ? 'oak' : 'ash', dd, T.uOf(x, dd) * M, 1.22 + r() * 0.34, true);
				if (r() < 0.5) put('bush', dd, T.uOf(T.xOf(sd * (11.2 + r()), dd, 1), dd) * M, 0.6 + r() * 0.5, true);
			}
	}
	return list;
}
export function buildTrees(k) {
	const meta = A.trees,
		grp = new THREE.Group();
	const geo = (e, leaf, cy, R) => {
		const g = new THREE.BufferGeometry(),
			p = Float32Array.from(e.lists[0], v => (v / 32767) * e.pm),
			n = Float32Array.from(e.lists[1], v => v / 127),
			u = Float32Array.from(e.lists[2], v => (v / 32767) * e.um);
		if (leaf) {
			const ao = new Float32Array(p.length / 3),
				v = new THREE.Vector3(),
				q = new THREE.Vector3();
			for (let i = 0; i < ao.length; i++) {
				v.set(p[i * 3], p[i * 3 + 1] - cy, p[i * 3 + 2]);
				ao[i] = T.smooth(0.05, 0.85, v.length() / R) * 0.7 + 0.3;
				q.set(n[i * 3], n[i * 3 + 1], n[i * 3 + 2])
					.lerp(v.normalize(), 0.8)
					.normalize();
				q.toArray(n, i * 3);
			}
			g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
		}
		g.setAttribute('position', new THREE.BufferAttribute(p, 3));
		g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
		g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
		g.setIndex(new THREE.BufferAttribute(e.index, 1));
		return g;
	};
	const tint = {
			oak: [1.25, 1.55, 0.72],
			ash: [1.15, 1.6, 0.75],
			aspen: [0.78, 1.35, 0.55],
			pine: [0.75, 1.15, 0.62],
			bush: [1.2, 1.55, 0.7],
		},
		list = placeTrees(false);
	const im = impostorMaterial(tint);
	for (const sp of SPECIES) {
		const e = meta[sp],
			H = Math.max(...['hil'].map(q => e[q].pm)),
			cy = sp === 'bush' ? 0.9 : H * 0.62,
			R = sp === 'bush' ? 1.5 : H * 0.42,
			bk = sp === 'pine' ? 'pine' : sp === 'aspen' ? 'birch' : 'oak',
			lf = sp === 'bush' ? 'ash' : sp;
		const bm = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
		simulate(bm, {
			color: texture(A['bark-' + bk], uv()).rgb.mul(uniform(sp === 'aspen' ? 1.1 : 1.35)),
			gone: false,
		});
		bm.positionNode = sway(0.0022);
		bm.normalNode = normalMap(texture(A['barkn-' + bk], uv()));
		const lm = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, side: THREE.DoubleSide, alphaTest: 0.45 }),
			lt = texture(A['leaf-' + lf], uv()),
			al = lt.rgb
				.mul(uniform(new THREE.Vector3(...tint[sp])))
				.mul(varying(attribute('seed', 'float')).mul(0.5).add(0.75))
				.mul(attribute('ao', 'float'));
		simulate(lm, { color: al, emissive: sunThrough(al), gone: false });
		lm.opacityNode = lt.a;
		lm.positionNode = sway(0.0045);
		lm.normalNode = toView(normalize(normalWorld));
		const lo = [geo(e.lob, false), geo(e.lol, true, cy, R)],
			part = l =>
				l === 'lo'
					? [
							{ g: lo[0], mat: bm, cast: true },
							{ g: lo[1], mat: lm, cast: true },
						]
					: [
							{ g: geo(e[l + 'b'], false), mat: bm },
							{ g: geo(e[l + 'l'], true, cy, R), mat: lm },
							{ g: lo[0], mat: bm, cast: true, only: true },
							{ g: lo[1], mat: lm, cast: true, only: true },
						],
			col = SPECIES.indexOf(sp),
			it = list[sp];
		const lod = new Lod(grp, it, [
			{ to: sp === 'bush' ? (lite ? 14 : 26) : lite ? 22 : 42, max: 60, parts: part('hi') },
			{ to: sp === 'bush' ? 70 : 105, max: 260, parts: part('lo') },
			{ to: sp === 'bush' ? 170 : 1500, parts: [{ g: crossed(e.size, col), mat: im }] },
		]);
		lod.ruin = true;
		TREES[sp] = lod;
	}
	return grp;
}
// more of the same trees, somewhere else, looked after by whoever asked for them
export const copse = (grp, list) =>
	SPECIES.filter(s => list[s]?.length).map(s => {
		const L = new Lod(
			grp,
			list[s],
			TREES[s].levels.map(l => ({
				to: l.to,
				max: Math.max(l.max, 40),
				parts: l.me.map(m => ({
					g: m.geometry,
					mat: m.material,
					cast: m.castShadow,
					only: m.layers.mask === 2,
				})),
			}))
		);
		LODS.splice(LODS.indexOf(L), 1);
		return L;
	});
function crossed(size, col) {
	const P = [],
		Uv = [],
		I = [],
		Nn = [],
		h = size / 2;
	for (let a = 0; a < 2; a++) {
		const o = P.length / 3;
		for (const [x, y] of [
			[-1, 0],
			[1, 0],
			[1, 1],
			[-1, 1],
		]) {
			P.push(a ? 0 : x * h, y * size, a ? -x * h : 0);
			Uv.push((col + x * 0.5 + 0.5) / 5, 1 - (a + 1 - y) / 2);
			Nn.push(0, 1, 0);
		}
		I.push(o, o + 1, o + 2, o, o + 2, o + 3);
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
	g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
	g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2));
	const tn = SPECIES[col];
	g.setAttribute('sp', new THREE.Float32BufferAttribute(P.map((_, i) => col).slice(0, P.length / 3), 1));
	g.setIndex(I);
	return g;
}
function impostorMaterial(tint) {
	const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, side: THREE.DoubleSide, alphaTest: 0.38 }),
		c = texture(A.impC, uv()),
		sp = varying(attribute('sp', 'float')),
		pick = SPECIES.reduce((a, s, i) => mix(a, vec3(...tint[s]), step(i - 0.5, sp)), vec3(1)),
		al = c.rgb
			.mul(pick)
			.mul(varying(attribute('seed', 'float')).mul(0.5).add(0.75))
			.mul(1.1);
	simulate(m, { color: al, emissive: sunThrough(al), gone: false });
	m.opacityNode = c.a;
	m.positionNode = shaken;
	const n = texture(A.impN, uv()).xyz.mul(2).sub(1);
	m.normalNode = toView(normalize(n.add(vec3(0, 0.35, 0))));
	return m;
}

// ---------- meadow ----------
export function buildGrass(k) {
	const grp = new THREE.Group(),
		clump = (n, tall, wide, spread, seed) => {
			const r = T.rand(seed),
				P = [],
				I = [],
				Nn = [],
				C = [];
			for (let b = 0; b < n; b++) {
				const a = r() * 6.28,
					R = Math.sqrt(r()) * spread,
					ox = Math.cos(a) * R,
					oz = Math.sin(a) * R,
					f = r() * 6.28,
					dx = Math.cos(f) * wide,
					dz = Math.sin(f) * wide,
					h = tall * (0.55 + r() * 0.6),
					l = h * (0.18 + r() * 0.4),
					lx = Math.cos(f + 1.57 + (r() - 0.5)) * l,
					lz = Math.sin(f + 1.57 + (r() - 0.5)) * l,
					o = P.length / 3;
				P.push(
					ox - dx,
					0,
					oz - dz,
					ox + dx,
					0,
					oz + dz,
					ox - dx * 0.75 + lx * 0.35,
					h * 0.55,
					oz - dz * 0.75 + lz * 0.35,
					ox + dx * 0.75 + lx * 0.35,
					h * 0.55,
					oz + dz * 0.75 + lz * 0.35,
					ox + lx,
					h,
					oz + lz
				);
				I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
				for (let i = 0; i < 5; i++) {
					Nn.push(lx * 0.8, 1, lz * 0.8);
					C.push([0, 0, 0.55, 0.55, 1][i], r());
				}
			}
			const g = new THREE.InstancedBufferGeometry();
			g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
			g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
			g.setAttribute('tip', new THREE.Float32BufferAttribute(C, 2));
			g.setIndex(I);
			return g;
		};
	const field = (g, n, B, shift, size, flower) => {
		g.instanceCount = n;
		const B0 = uniform(B, 'uint'),
			m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, side: THREE.DoubleSide }),
			i = instanceIndex,
			h = q =>
				hash(
					i
						.mul(7)
						.add(B0)
						.add(q * 13)
				),
			c = U.grass.xy.add(vec2(cos(0), 0).mul(0));
		const BF = uniform(B),
			SZ = uniform(size);
		const vS = varying(float(0)),
			place = Fn(() => {
				const xz = fract(vec2(h(1), h(2)).sub(c.div(BF)))
						.sub(0.5)
						.mul(BF)
						.add(c)
						.toVar(),
					d = xz.y.negate(),
					pa = pathAt(d).toVar(),
					u = xz.x.sub(pa.x).div(pa.y).toVar(),
					L = landAt(d, u).toVar(),
					n0 = texture(N, xz.mul(0.021)).level(0).toVar(),
					n1 = texture(N, xz.mul(0.13)).level(0).z;
				const D = length(xz.sub(cameraPosition.xz)),
					edge = smoothstep(BF.mul(0.5), BF.mul(0.38), max(abs(xz.x.sub(c.x)), abs(xz.y.sub(c.y)))),
					s = L.y
						.mul(edge)
						.mul(h(3).mul(0.7).add(0.55))
						.mul(SZ)
						.mul(smoothstep(12, 5, lostG(vec3(xz.x, 0, xz.y))))
						.toVar();
				if (flower) s.mulAssign(smoothstep(0.5, 0.62, n0.z.add(n1.mul(0.12))));
				else s.mulAssign(mix(0.55, 1.25, smoothstep(0.35, 0.65, n0.z)).mul(mix(1, 0.6, pa.w)));
				const a = h(4).mul(6.283),
					p = positionGeometry.mul(s).toVar(),
					q = vec3(p.x.mul(cos(a)).sub(p.z.mul(sin(a))), p.y, p.x.mul(sin(a)).add(p.z.mul(cos(a)))).toVar();
				const t = U.time,
					gust = texture(N, xz.mul(0.012).sub(vec2(t.mul(0.05), t.mul(0.03)))).level(0).z,
					w = sin(t.mul(2.6).add(xz.x.mul(0.6)).add(xz.y.mul(0.4)).add(h(5).mul(2)))
						.mul(0.1)
						.add(gust.sub(0.35).mul(0.9))
						.mul(pow(p.y, 1.4));
				q.x.addAssign(w.mul(0.8));
				q.z.addAssign(w.mul(0.4));
				const W = vec3(xz.x.add(q.x), L.x.add(q.y).sub(0.03), xz.y.add(q.z)),
					ls = lostG(vec3(xz.x, 0, xz.y));
				vS.assign(ls);
				return W.add(fallG(vec3(xz.x, 0, xz.y)));
			});
		m.positionNode = place();
		const tip = varying(attribute('tip', 'vec2')),
			pn = texture(N, positionWorld.xz.mul(0.009)).z,
			id = varying(h(6));
		let col;
		if (flower) {
			const f = varying(h(8)),
				petal = select(
					f.lessThan(0.42),
					vec3(0.95, 0.93, 0.84),
					select(
						f.lessThan(0.72),
						vec3(0.98, 0.7, 0.05),
						select(f.lessThan(0.88), vec3(0.85, 0.08, 0.05), vec3(0.42, 0.22, 0.85))
					)
				);
			col = mix(vec3(0.08, 0.19, 0.02), petal, step(0.8, tip.x));
		} else
			col = mix(
				vec3(0.03, 0.068, 0.007),
				mix(vec3(0.17, 0.33, 0.032), vec3(0.36, 0.42, 0.08), smoothstep(0.35, 0.8, pn.add(tip.y.mul(0.35)))),
				tip.x.mul(0.9).add(0.05)
			).mul(id.mul(0.4).add(0.8));
		const S = scan(positionWorld, vec3(0, 1, 0), vS).toVar();
		m.colorNode = mix(col, vec3(0.0015, 0.006, 0.016), S.a);
		m.emissiveNode = sunThrough(col.mul(tip.x)).mul(S.a.oneMinus()).add(S.rgb.mul(tip.x));
		m.normalNode = toView(normalize(vec3(0, 1, 0).add(normalWorld.mul(0.35))));
		const me = new THREE.Mesh(g, m);
		me.frustumCulled = false;
		me.receiveShadow = true;
		me.userData.shift = shift;
		grp.add(me);
		return me;
	};
	field(clump(6, 0.42, 0.016, 0.3, 3), Math.round(26000 * k), 52, 0.3, 1, false);
	field(clump(3, 0.62, 0.045, 0.7, 4), Math.round(24000 * k), 150, 0.36, 1, false);
	field(blossom(), Math.round(5200 * k), 90, 0.36, 1, true);
	return grp;
}
function blossom() {
	const P = [],
		I = [],
		C = [],
		Nn = [],
		r = T.rand(6);
	for (let s = 0; s < 3; s++) {
		const ox = (r() - 0.5) * 0.7,
			oz = (r() - 0.5) * 0.7,
			h = 0.34 + r() * 0.28,
			o = P.length / 3;
		P.push(ox - 0.008, 0, oz, ox + 0.008, 0, oz, ox, h, oz);
		C.push(0, 0, 0, 0, 0.5, 0);
		I.push(o, o + 1, o + 2);
		Nn.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
		const c = P.length / 3;
		P.push(ox, h - 0.012, oz);
		C.push(1, 0);
		Nn.push(0, 1, 0);
		for (let k = 0; k < 7; k++) {
			const a = (k / 7) * 6.283,
				R = 0.062;
			P.push(ox + Math.cos(a) * R, h + 0.014, oz + Math.sin(a) * R);
			C.push(1, 0.5);
			Nn.push(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4);
			I.push(c, c + 1 + k, c + 1 + ((k + 1) % 7));
		}
	}
	const g = new THREE.InstancedBufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
	g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
	g.setAttribute('tip', new THREE.Float32BufferAttribute(C, 2));
	g.setIndex(I);
	return g;
}

// ---------- rock ----------
function bake(o) {
	const s = o.geometry,
		n = s.attributes.position.count,
		g = new THREE.BufferGeometry(),
		v = new THREE.Vector3(),
		p = new Float32Array(n * 3),
		q = new Float32Array(n * 3),
		u = new Float32Array(n * 2);
	for (let i = 0; i < n; i++) {
		v.fromBufferAttribute(s.attributes.position, i)
			.applyMatrix4(o.matrixWorld)
			.toArray(p, i * 3);
		v.fromBufferAttribute(s.attributes.normal, i).toArray(q, i * 3);
		u[i * 2] = s.attributes.uv.getX(i);
		u[i * 2 + 1] = s.attributes.uv.getY(i);
	}
	g.setAttribute('position', new THREE.BufferAttribute(p, 3));
	g.setAttribute('normal', new THREE.BufferAttribute(q, 3));
	g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
	g.setIndex(s.index);
	return g;
}
export const geo = n => {
	let g;
	A.rocks.scene.updateMatrixWorld(true);
	A.rocks.scene.traverse(o => {
		if (o.isMesh && o.name === n) g = o;
	});
	return (g.userData.b ||= bake(g));
};
function rockMaterial(k) {
	const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.88 }),
		P = positionWorld,
		c = texture(A[k + 'c'], uv()).rgb,
		an = abs(normalWorld),
		pv = select(an.y.greaterThan(an.x.max(an.z)), P.xz, select(an.x.greaterThan(an.z), P.zy, P.xy)),
		g1 = texture(A.grN, pv.mul(0.23)).xy.mul(2).sub(1),
		g2 = texture(A.grN, pv.mul(0.061)).xy.mul(2).sub(1),
		gd = g1.mul(0.5).add(g2.mul(0.7));
	const moss = smoothstep(0.45, 0.85, normalWorld.y.add(texture(N, P.xz.mul(0.11)).z.sub(0.5).mul(0.8))).mul(0.8);
	simulate(m, {
		color: mix(
			c.mul(1.45).mul(dot(texture(A.grC, pv.mul(0.2)).rgb, vec3(1.1)).add(0.3)),
			vec3(0.075, 0.13, 0.022),
			moss
		),
		gone: false,
	});
	m.positionNode = shaken;
	m.normalNode = normalize(
		normalMap(texture(A[k + 'n']), vec2(1.3)).add(
			toView(normalize(vec3(gd.x, gd.y, gd.x.sub(gd.y).mul(0.7)).add(1e-4)))
				.mul(length(gd))
				.mul(0.7)
		)
	);
	return m;
}
const ROCKS = {};
function placeRocks() {
	const r = T.rand(21 + T.NOW.seed),
		L = { cliffB0: [], cliffC0: [], boulE0: [], boulE1: [], boulF0: [], boulF1: [] },
		small = ['boulE0', 'boulE1', 'boulF0', 'boulF1'],
		M = T.NOW.mirror;
	const put = (k, d, um, s, sink, extra = {}, b = 0) => {
		const u = um * M,
			x = T.xOf(u, d, b),
			y = T.terrain(d, T.uOf(x, d), x);
		if (!b && T.forkAt(d)) {
			const al = Math.abs(T.uOf(x, d, 1));
			if (al < (/cliff/.test(k) ? 20 : 9 + s) || Math.abs(u) < 12) return;
		}
		L[k].push({
			x,
			y: y - s * sink,
			z: -d,
			s,
			k: 1 + s * (/cliff/.test(k) ? 0.1 : 0.12),
			ry: r() * 6.28,
			rx: (r() - 0.5) * 0.5,
			rz: (r() - 0.5) * 0.5,
			...extra,
		});
	};
	for (let d = 1080; d < 2960; d += 21) {
		const z = T.zone(d),
			side = z.coast > 0.4 ? -1 : r() < 0.5 ? -1 : 1;
		if (r() < (z.coast > 0.4 ? 0.72 : 0.34)) {
			const k = r() < 0.5 ? 'cliffB0' : 'cliffC0',
				s = k === 'cliffB0' ? 2.4 + r() * 2 : 1.5 + r() * 1.1,
				um = side * (24 + r() * 12),
				j = (r() - 0.5) * 0.5,
				t = (r() - 0.5) * 0.1;
			put(k, d, um, s, 0.7, {
				ry: Math.atan(-T.roadSlope(d)) + (side * M > 0 ? -Math.PI / 2 : Math.PI / 2) + j,
				rx: 0,
				rz: t,
			});
		}
	}
	for (let i = 0; i < 700; i++) {
		const d = -60 + r() * 4540,
			z = T.zone(d),
			side = r() < 0.5 ? -1 : 1,
			wet = z.causeway > 0.4 || (z.coast > 0.4 && side > 0),
			k = small[(r() * 4) | 0],
			um = side * (wet ? 11.5 + r() * 12 : 14.5 + r() ** 1.6 * 40),
			s = 1.2 + r() ** 4 * (wet ? 7 : 9);
		if (d > T.DAM[0] - 8 && d < T.DAM[1] + 8 && um < 0) continue;
		put(k, d, um, s, 0.08);
	}
	// the lane along the cliff: a wall of rock on the land side, stacks standing in the sea on the other
	{
		const f = T.SPOTS[2];
		for (let d = f.a + 60; d < f.b - 50; d += 11) {
			const k = r() < 0.5 ? 'cliffB0' : 'cliffC0',
				s = k === 'cliffB0' ? 1.7 + r() * 0.8 : 1.1 + r() * 0.5;
			put(
				k,
				d,
				-(16.5 + r() * 3),
				s,
				0.55,
				{
					ry: Math.atan(-T.roadSlope(d, 1)) + (M > 0 ? Math.PI / 2 : -Math.PI / 2) + (r() - 0.5) * 0.4,
					rx: 0,
					rz: (r() - 0.5) * 0.1,
				},
				1
			);
		}
		for (let d = f.a + 70; d < f.b + 60; d += 34) {
			const um = 34 + r() * 60,
				x = T.xOf(um * M, d, 1),
				k = r() < 0.5 ? 'cliffB0' : 'cliffC0',
				s = 1.6 + r() * 2.4;
			L[k].push({
				x,
				y: -9 - r() * 4,
				z: -d,
				s,
				k: 1.4,
				ry: r() * 6.28,
				rx: 0,
				rz: (r() - 0.5) * 0.2,
				sv: [s * 0.8, s * (1.2 + r()), s * 0.8],
			});
		}
	}
	return L;
}
export function buildRocks() {
	const grp = new THREE.Group(),
		L = placeRocks(false);
	const mats = {
		cliffB: rockMaterial('cliffB'),
		cliffC: rockMaterial('cliffC'),
		boulE: rockMaterial('boulE'),
		boulF: rockMaterial('boulF'),
	};
	for (const k in L) {
		const mat = mats[k.slice(0, -1)],
			big = /cliff/.test(k);
		const lod = new Lod(grp, L[k], [
			{ to: big ? 55 : 24, parts: [{ g: geo(k), mat, cast: true }] },
			{ to: big ? 620 : 150, parts: [{ g: geo(k + '_lo'), mat, cast: !big }] },
		]);
		lod.ruin = true;
		ROCKS[k] = lod;
	}
	return grp;
}

// ---------- things made of boxes ----------
export function boxes() {
	const P = [],
		Nn = [],
		UV = [],
		M = [],
		I = [],
		v = new THREE.Vector3(),
		n = new THREE.Vector3(),
		F = [
			[1, 0, 0],
			[-1, 0, 0],
			[0, 1, 0],
			[0, -1, 0],
			[0, 0, 1],
			[0, 0, -1],
		];
	return {
		add(cx, cy, cz, sx, sy, sz, mat) {
			F.forEach(f => {
				n.set(...f);
				const o = P.length / 3,
					a = f[0] ? [0, 0, 1] : [1, 0, 0],
					b = f[1] ? [0, 0, 1] : [0, 1, 0];
				for (const [i, j] of [
					[-1, -1],
					[1, -1],
					[1, 1],
					[-1, 1],
				]) {
					P.push(
						((f[0] + a[0] * i + b[0] * j) * sx) / 2 + cx,
						((f[1] + a[1] * i + b[1] * j) * sy) / 2 + cy,
						((f[2] + a[2] * i + b[2] * j) * sz) / 2 + cz
					);
					Nn.push(...f);
					UV.push(i * 0.5 + 0.5, j * 0.5 + 0.5);
					M.push(mat);
				}
				const flip = f[0] + f[1] + f[2] > 0 !== (!!f[0] || !!f[1]);
				flip ? I.push(o, o + 1, o + 2, o, o + 2, o + 3) : I.push(o, o + 2, o + 1, o, o + 3, o + 2);
			});
		},
		done() {
			const g = new THREE.BufferGeometry();
			g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
			g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
			g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
			g.setAttribute('kind', new THREE.Float32BufferAttribute(M, 1));
			g.setIndex(I);
			return g;
		},
	};
}
export const ARCHES = [880, 1940, 2885, 3852];
export const obstacles = [];
const FURN = {};
function placeFurniture() {
	const r = T.rand(77 + T.NOW.seed),
		rail = [],
		posts = [],
		ob = [];
	for (const [a, b, sd] of T.RAIL)
		for (let d = a; d < b; d += 4) {
			if (T.GAPS.some(g => !g.side && !g.last && d > g.d - 3 && d < g.d + g.len + 1)) continue;
			const p = [d, d + 4].map(q => new THREE.Vector3(T.xOf(sd * 9.05, q), T.roadH(q), -q)),
				m = p[0].clone().add(p[1]).multiplyScalar(0.5),
				v = p[1].clone().sub(p[0]);
			rail.push({
				x: m.x,
				y: m.y,
				z: m.z,
				sv: [1, 1, v.length() / 4],
				ry: Math.atan2(-v.x, -v.z),
				rx: Math.asin(v.y / v.length()),
			});
		}
	for (let d = -60; d < 4540; d += 26)
		for (const sd of [-1, 1]) {
			const x = T.xOf(sd * 8.1, d);
			if (
				T.gapDepth(d, sd * 6) ||
				T.RAIL.some(q => q[2] === sd && d > q[0] && d < q[1]) ||
				(d > T.DAM[0] - 6 && d < T.DAM[1] + 6) ||
				(T.forkAt(d) && Math.abs(T.uOf(x, d, 1)) < 8)
			)
				continue;
			posts.push({ x, y: T.terrain(d, sd * 8.1, x) - 0.05, z: -d, ry: Math.atan(-T.roadSlope(d)) });
		}
	// corrupted blocks: they load in on the road ahead
	obstacles.length = 0;
	const add = (d, u, s, b) => {
		const o = { x: T.xOf(u, d, b), z: -d, r: s * 0.62, d, s, b };
		obstacles.push(o);
		ob.push({ x: o.x, y: T.roadH(d, b), z: o.z, s, ry: r() * 6, seed: r() });
	};
	for (let d = 240; d < 4400; d += T.mix(125, 48, T.clamp(d / 4200)) + r() * 70) {
		if (
			T.GAPS.some(g => d > g.d - 62 && d < g.d + g.len + 34) ||
			ARCHES.some(a => Math.abs(a - d) < 40) ||
			T.tinyAt(d, 25)
		)
			continue;
		const n = 1 + ((r() * 2) | 0),
			u0 = (r() * 2 - 1) * 4.6;
		for (let i = 0; i < n; i++)
			add(d + i, T.clamp(u0 + i * 2.1 * (u0 > 0 ? -1 : 1), -5.6, 5.6), 1.1 + r() * 0.6, 0);
	}
	// the lanes are where the trouble is
	T.FORKS.forEach((f, i) => {
		const c = T.CUTS[i];
		for (let d = f.a + 82, k = 0; d < f.b - 62; d += 34 + r() * 14, k++)
			if (d < c.d - 42 || d > c.d + c.len + 26) add(d, (k % 2 ? 1 : -1) * (1.7 + r() * 1.2), 1 + r() * 0.35, 1);
	});
	return { rail, posts, ob };
}
export function buildFurniture() {
	const grp = new THREE.Group(),
		{ rail, posts, ob } = placeFurniture();
	const b = boxes();
	b.add(0, 0.66, 0, 0.06, 0.17, 4.05, 0);
	b.add(-0.035, 0.66, 0, 0.03, 0.06, 4.05, 0);
	b.add(0, 0.3, 0, 0.09, 0.7, 0.12, 0);
	const rm = new THREE.MeshStandardNodeMaterial({ metalness: 0.75, roughness: 0.38 });
	simulate(rm, { color: vec3(0.55, 0.57, 0.59) });
	rm.positionNode = shaken;
	FURN.rail = new Lod(grp, rail, [{ to: 420, parts: [{ g: b.done(), mat: rm, cast: true }] }]);
	const pb = boxes();
	pb.add(0, 0.5, 0, 0.11, 1, 0.06, 0);
	pb.add(0, 0.84, 0.033, 0.07, 0.14, 0.01, 1);
	const pm = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 }),
		kd = varying(attribute('kind', 'float'));
	simulate(pm, {
		color: mix(
			select(positionGeometry.y.greaterThan(0.7).and(positionGeometry.y.lessThan(0.94)), vec3(0.03), vec3(0.8)),
			vec3(0.9, 0.2, 0.04),
			kd
		),
		emissive: vec3(0.5, 0.1, 0.01).mul(kd),
	});
	pm.positionNode = shaken;
	FURN.posts = new Lod(grp, posts, [{ to: 300, parts: [{ g: pb.done(), mat: pm, cast: true }] }]);
	// checkpoint arches: the system still working
	const am = new THREE.MeshStandardNodeMaterial({ roughness: 0.25 });
	simulate(am, {
		color: vec3(0.85),
		emissive: vec3(0.4, 1.6, 4).mul(step(0.38, uv().y)).mul(step(uv().y, 0.62)).mul(1.4),
	});
	am.positionNode = shaken;
	FURN.arches = ARCHES.map(d => {
		const t = new THREE.Mesh(arch(d), am);
		t.castShadow = true;
		grp.add(t);
		return t;
	});
	const cb = boxes();
	cb.add(0, 0.62, 0, 1, 1, 1, 0);
	const cm = new THREE.MeshStandardNodeMaterial({ roughness: 0.2, metalness: 0.4 }),
		e = abs(uv().sub(0.5)),
		ln = smoothstep(0.44, 0.49, max(e.x, e.y));
	cm.colorNode = vec3(0.004, 0.012, 0.03);
	cm.emissiveNode = vec3(0.15, 0.85, 2.6).mul(
		ln
			.mul(1.8)
			.add(glyphs(uv().mul(4), 5).mul(2.6))
			.add(0.05)
	);
	{
		const pos = positionLocal,
			near = smoothstep(190, 120, pos.z.negate().sub(U.seen)),
			t = U.time,
			sd = attribute('seed', 'float');
		cm.positionNode = pos
			.add(fall(pos))
			.add(
				vec3(
					0,
					sin(t.mul(2).add(sd.mul(20)))
						.mul(0.1)
						.add(0.12)
						.sub(near.oneMinus().mul(3)),
					0
				)
			)
			.add(
				vec3(
					sin(t.mul(31).add(sd.mul(90)))
						.mul(step(0.93, fract(sin(t.mul(3).add(sd.mul(50))).mul(9))))
						.mul(0.35),
					0,
					0
				)
			);
	}
	FURN.blocks = new Lod(grp, ob, [{ to: 260, parts: [{ g: cb.done(), mat: cm, cast: true }] }]);
	obstacles.forEach((o, i) => (o.it = FURN.blocks.items[i]));
	return grp;
}
function arch(d) {
	const g = new THREE.TorusGeometry(9.8 * T.widen(d), 0.26, 14, 72, Math.PI);
	g.rotateY(Math.atan(-T.roadSlope(d)));
	g.translate(T.roadX(d), T.roadH(d) - 0.6, -d);
	g.computeBoundingSphere();
	return g;
}
// lay the whole world out again on a different road. Every mesh and every shader is kept; only what stands where changes
export async function relay(opt, rest) {
	T.lay(opt);
	U.mir.value = T.NOW.mirror;
	bakeMaps();
	await rest();
	buildTerrain();
	await rest();
	const t = placeTrees();
	for (const k in TREES) TREES[k].fill(t[k]);
	await rest();
	const L = placeRocks();
	for (const k in ROCKS) ROCKS[k].fill(L[k]);
	const { rail, posts, ob } = placeFurniture();
	FURN.rail.fill(rail);
	FURN.posts.fill(posts);
	FURN.blocks.fill(ob);
	obstacles.forEach((o, i) => (o.it = FURN.blocks.items[i]));
	FURN.arches.forEach((m, i) => swap(m, arch(ARCHES[i])));
	GATE.set(T.roadX(T.END), T.baseH(T.END) + 24, -T.END);
	await rest();
}

// ---------- the front itself ----------
export function buildFront(k) {
	const grp = new THREE.Group();
	// curtains of falling code along the line of deletion
	const n = 84,
		P = [],
		Uv = [],
		I = [];
	for (let i = 0; i <= n; i++) {
		const u = (i / n) * 2 - 1,
			a = Math.sign(u) * Math.abs(u) ** 1.7 * 420;
		for (const y of [0, 1]) {
			P.push(a, y, 0);
			Uv.push(i, y);
		}
		if (i < n) {
			const o = i * 2;
			I.push(o, o + 2, o + 3, o, o + 3, o + 1);
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
	g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2));
	g.setIndex(I);
	const m = new THREE.MeshBasicNodeMaterial({
			transparent: true,
			side: THREE.DoubleSide,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			fog: false,
		}),
		vq = varying(vec2(0));
	m.positionNode = Fn(() => {
		const p = positionGeometry,
			p0 = pathAt(U.front).toVar(),
			l0 = laneAt(U.front).toVar(),
			lead = smoothstep(44, 230, min(abs(p.x), abs(p0.x.add(p.x.mul(p0.y)).sub(l0.x)))).mul(U.lead),
			d = U.front.add(lead),
			pa = pathAt(d).toVar(),
			H = float(46).add(abs(p.x).mul(0.16)),
			y0 = pa.z.sub(10);
		vq.assign(vec2(p.x.mul(pa.y), p.y.mul(H)));
		return vec3(pa.x.add(p.x.mul(pa.y)), y0.add(p.y.mul(H)), d.negate());
	})();
	const top = uv().y,
		gl = glyphs(vq.div(1.5), 21).add(glyphs(vq.div(0.8), 4).mul(0.5));
	m.colorNode = vec3(0.1, 0.55, 1.7)
		.mul(gl.mul(3).add(0.09))
		.add(
			vec3(0.3, 1.2, 2.6)
				.mul(exp(top.mul(-16)))
				.mul(0.5)
		);
	m.opacityNode = smoothstep(1, 0.25, top).mul(smoothstep(4, 22, length(positionWorld.sub(cameraPosition))));
	const me = new THREE.Mesh(g, m);
	me.frustumCulled = false;
	me.renderOrder = 4;
	grp.add(me);
	// blocks of landscape lifting away
	const bx = boxes();
	bx.add(0, 0, 0, 1, 1, 1, 0);
	const vg = new THREE.InstancedBufferGeometry(),
		b0 = bx.done();
	for (const q in b0.attributes) vg.setAttribute(q, b0.attributes[q]);
	vg.setIndex(b0.index);
	vg.instanceCount = Math.round(900 * k);
	const vm = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 }),
		i = instanceIndex,
		h = q => hash(i.mul(5).add(q * 31));
	const life = fract(h(1).add(U.time.mul(h(2).mul(0.05).add(0.05)))),
		vl = varying(life);
	vm.positionNode = Fn(() => {
		const u0 = h(3).mul(2).sub(1),
			u = u0.mul(abs(u0)).mul(300).toVar(),
			d = U.front
				.add(smoothstep(44, 230, abs(u)).mul(U.lead))
				.add(8)
				.sub(life.mul(70)),
			pa = pathAt(d).toVar(),
			s = h(4)
				.pow(3)
				.mul(4.2)
				.add(0.35)
				.mul(smoothstep(0, 0.08, life))
				.mul(smoothstep(1, 0.7, life)),
			a = U.time.mul(h(5).sub(0.5)).add(h(6).mul(6)),
			p = positionGeometry.mul(s),
			q = vec3(p.x.mul(cos(a)).sub(p.y.mul(sin(a))), p.x.mul(sin(a)).add(p.y.mul(cos(a))), p.z);
		return q.add(
			vec3(
				pa.x.add(u.mul(pa.y)),
				pa.z
					.add(abs(u).mul(0.12))
					.add(life.mul(life).mul(h(7).mul(60).add(14)))
					.sub(1),
				d.negate()
			)
		);
	})();
	const e = abs(uv().sub(0.5)),
		ln = smoothstep(0.43, 0.49, max(e.x, e.y));
	vm.colorNode = mix(
		mix(vec3(0.12, 0.2, 0.03), vec3(0.25, 0.2, 0.14), varying(h(8))),
		vec3(0.002, 0.01, 0.03),
		smoothstep(0.05, 0.4, vl)
	);
	vm.emissiveNode = vec3(0.12, 0.7, 2.1)
		.mul(ln.mul(1.5).add(glyphs(uv().mul(3), 8).mul(2)))
		.mul(smoothstep(0.02, 0.3, vl));
	const vb = new THREE.Mesh(vg, vm);
	vb.frustumCulled = false;
	grp.add(vb);
	return grp;
}

// ---------- the exit ----------
export const GATE = new THREE.Vector3(T.roadX(T.END), T.baseH(T.END) + 24, -T.END),
	GATE_R = 44;
// ---------- what is left: lumps of landscape hanging in the void, on either side of the road ----------
export function buildWreck(k) {
	const bx = boxes();
	bx.add(0, 0, 0, 1, 1, 1, 0);
	const g = new THREE.InstancedBufferGeometry(),
		b = bx.done();
	for (const q in b.attributes) g.setAttribute(q, b.attributes[q]);
	g.setIndex(b.index);
	g.instanceCount = Math.round(620 * k);
	const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 }),
		i = instanceIndex,
		h = q => hash(i.mul(3).add(q * 41 + 17)),
		B = vec3(300, 120, 420),
		t = U.time,
		code = varying(step(h(9), 0.55));
	m.positionNode = Fn(() => {
		const c = fract(
				vec3(h(1), h(2), h(3))
					.add(vec3(0, t.mul(h(4).mul(0.01).add(0.003)), 0))
					.sub(cameraPosition.mul(vec3(1, 0, 1)).div(B))
			)
				.sub(0.5)
				.mul(B)
				.toVar(),
			w = vec3(c.x.add(cameraPosition.x), c.y.add(18), c.z.add(cameraPosition.z)).toVar(),
			d = w.z.negate(),
			pa = pathAt(d).toVar(),
			u = abs(w.x.sub(pa.x)).div(pa.y);
		const s = h(5)
				.pow(4)
				.mul(11)
				.add(0.5)
				.mul(smoothstep(20, 34, u))
				.mul(smoothstep(16, 28, abs(w.x.sub(laneAt(d).x))))
				.mul(smoothstep(h(6).mul(0.8).add(0.1), h(6).mul(0.8).add(0.2), RU(d)))
				.mul(smoothstep(0.5, 0.4, max(abs(c.x.div(B.x)), abs(c.z.div(B.z)))))
				.mul(smoothstep(0.5, 0.42, abs(c.y.div(B.y)))),
			a = t.mul(h(7).sub(0.5).mul(0.35)).add(h(8).mul(6)),
			e = h(10).sub(0.5),
			p = positionGeometry
				.mul(vec3(1, h(11).mul(0.8).add(0.25), h(12).mul(0.8).add(0.6)))
				.mul(s)
				.toVar();
		const q = vec3(p.x.mul(cos(a)).sub(p.z.mul(sin(a))), p.y, p.x.mul(sin(a)).add(p.z.mul(cos(a)))).toVar();
		return w
			.add(vec3(0, pa.z, 0))
			.add(vec3(q.x.mul(cos(e)).sub(q.y.mul(sin(e))), q.x.mul(sin(e)).add(q.y.mul(cos(e))), q.z));
	})();
	const top = step(0.5, normalGeometry.y),
		ed = abs(uv().sub(0.5)),
		ln = smoothstep(0.44, 0.49, max(ed.x, ed.y)),
		soil = texture(A.grC, uv().mul(1.5)).rgb.mul(vec3(0.62, 0.52, 0.42)),
		turf = texture(A.gsC, uv().mul(1.5)).rgb.mul(vec3(1.3, 2.2, 0.4));
	m.colorNode = mix(mix(soil, turf, top), vec3(0.002, 0.008, 0.022), code);
	m.emissiveNode = vec3(0.12, 0.7, 2.1)
		.mul(ln.mul(1.4).add(glyphs(uv().mul(4), 8).mul(1.8)))
		.mul(code.mul(0.9).add(0.06));
	m.roughnessNode = mix(float(0.9), float(0.35), code);
	const o = new THREE.Mesh(g, m);
	o.frustumCulled = false;
	o.receiveShadow = false;
	return o;
}
