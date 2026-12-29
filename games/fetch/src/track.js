// Route, landscape height and road breaks. The physics and the vertex shaders share these rules.
// The road runs along -z. d is distance down it, u is distance from the centre line. Water sits at y = 0.
export const END = 4600; // where the exit stands
export const HALF = 7; // half the road width
// The route as headings: at d, start turning to this many degrees (right is plus) round a bend of this radius.
// Anything under about 55 m wants a slide or the brakes at speed. Full breaks always sit on a straight
const TURNS = [
	[150, 14, 140],
	[270, -22, 110],
	[400, 20, 110],
	[505, 0, 100],
	[600, 26, 110],
	[740, -22, 110],
	[860, 0, 100],
	[960, 4, 100],
	[1100, 38, 62],
	[1215, -4, 70],
	[1270, -30, 100],
	[1400, 24, 100],
	[1520, 0, 100],
	[1590, 30, 70],
	[1710, -26, 75],
	[1850, 4, 80],
	[2062, 0, 100],
	[2160, -34, 90],
	[2300, 30, 90],
	[2430, 0, 100],
	[2490, 30, 64],
	[2620, -32, 64],
	[2745, 16, 90],
	[2830, 0, 100],
	[2930, 10, 140],
	[3010, 0, 150],
	[3190, -14, 140],
	[3260, 0, 140],
	[3410, 14, 130],
	[3490, 0, 130],
	[3665, -14, 120],
	[3775, 24, 85],
	[3885, -26, 80],
	[4000, 18, 85],
	[4115, -22, 80],
	[4230, 16, 90],
	[4350, 0, 120],
]; // long sweeps you can hold flat out, and four bends worth sliding round: 1100, 1590, 2490 and 2620
const H = [
	[-200, 6],
	[0, 6],
	[300, 5],
	[700, 4.2],
	[1000, 7],
	[1300, 20],
	[1600, 35],
	[1850, 40],
	[2050, 35],
	[2300, 19],
	[2550, 10],
	[2800, 6.5],
	[3000, 4.2],
	[3700, 4.2],
	[3900, 7],
	[4200, 12],
	[4500, 16],
	[4800, 16],
	[5600, 16],
];

// Blocks of road that drop out ahead of the car. side 0 is the full road; -1 or 1 is one half.
// They come thicker as the run goes on. They are also the only thing that stops an agent.
export const GAPS = [
	{ d: 520, len: 28, side: 1 },
	{ d: 925, len: 28, side: -1 },
	{ d: 1016, len: 18, side: 0 },
	{ d: 1186, len: 32, side: 1 },
	{ d: 1625, len: 28, side: 1 },
	{ d: 1805, len: 32, side: -1 },
	{ d: 2010, len: 21, side: 0 },
	{ d: 2100, len: 28, side: 1 },
	{ d: 2502, len: 30, side: 1 },
	{ d: 2606, len: 28, side: -1 },
	{ d: 2716, len: 28, side: 1 },
	{ d: 2975, len: 26, side: -1 },
	{ d: 3110, len: 18, side: 0 },
	{ d: 3345, len: 21, side: 0 },
	{ d: 3455, len: 26, side: 1 },
	{ d: 3590, len: 24, side: 0 },
	{ d: 3734, len: 28, side: -1 },
	{ d: 3958, len: 28, side: -1 },
	{ d: 4072, len: 32, side: 1 },
	{ d: 4186, len: 32, side: -1 },
	{ d: 4552, len: 400, side: 0, last: true },
];

// There used to be shortcuts here. They are gone, and what stood beside them now stands along the road itself: a village street, a tunnel of trees, a wall above the sea
export const SPOTS = [
		{ a: 572, b: 868, side: -1, kind: 'village' },
		{ a: 1246, b: 1556, side: 1, kind: 'forest' },
		{ a: 2142, b: 2470, side: 1, kind: 'cliff' },
	],
	spotAt = d => SPOTS.find(f => d > f.a && d < f.b);
// the stretch where she makes you small: her last throw, with the way out already in sight. Nothing else happens in it, and the road past it is whole, for the run up to the jump
export const TINY = { a: 4380, b: 4415 },
	tinyAt = (d, m = 0) => d > TINY.a - 45 - m && d < TINY.b + 25 + m;
export const LANE = 4.7; // half the lane's width
export const FORKS = [];
export const CUTS = FORKS.map(f => ({ d: (f.a + f.b) / 2 - 7, len: 14, side: 0, lane: true }));
export const DAM = [3010, 3192]; // the causeway crosses a dam here: deep water on one side, a long drop on the other
// what changes between levels and from day to day: which way round the land lies, and how sharp each bend is
export const NOW = { mirror: 1, seed: 0 };

const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => {
	const t = clamp((v - a) / (b - a));
	return t * t * (3 - 2 * t);
};
export const mix = lerp;
export function rand(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) | 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// 1 m tables, linear points smoothed twice for flowing corners
const D0 = -200,
	LEN = 5801;
function table(pts, r) {
	let a = new Float64Array(LEN);
	for (let i = 0, k = 0; i < LEN; i++) {
		const d = i + D0;
		while (k < pts.length - 2 && d > pts[k + 1][0]) k++;
		const t = smooth(pts[k][0], pts[k + 1][0], d);
		a[i] = lerp(pts[k][1], pts[k + 1][1], lerp(clamp((d - pts[k][0]) / (pts[k + 1][0] - pts[k][0])), t, 0.5));
	}
	for (let n = 0; n < 3; n++) {
		const b = new Float64Array(LEN);
		let s = 0;
		for (let i = -r; i <= r; i++) s += a[clamp(i, 0, LEN - 1)];
		for (let i = 0; i < LEN; i++) {
			b[i] = s / (2 * r + 1);
			s += a[Math.min(LEN - 1, i + r + 1)] - a[Math.max(0, i - r)];
		}
		a = b;
	}
	return a;
}
const F = () => new Float64Array(LEN),
	TX = [F(), F()],
	TH = table(H, 44),
	TS = [F(), F()],
	TP = [F(), F()],
	TA = F(),
	XS = F(),
	TV = F(),
	TO = F(); // the pairs are the road, then the lane
const SIDE0 = GAPS.map(g => g.side);
export function lay({ mirror = 1, seed = 0 } = {}) {
	// turn the list of bends into headings, ease in and out of each, then walk it
	NOW.mirror = mirror;
	NOW.seed = seed;
	const r = rand(seed * 7919 + 5),
		M = mirror,
		forky = d => FORKS.some(f => d > f.a - 95 && d < f.b + 12),
		flat = d => GAPS.some(g => !g.side && Math.abs(g.d - d) < 130) || (d > 2900 && d < 3260);
	const L = TURNS.map(([d, a, R]) => {
		const x = r(),
			y = r();
		return seed
			? [
					d,
					a * M * (forky(d) ? 0.94 + x * 0.12 : flat(d) ? 1 : 0.74 + x * 0.46),
					R * (forky(d) ? 1 : 0.95 + y * 0.3),
				]
			: [d, a * M, R];
	});
	GAPS.forEach((g, i) => {
		const x = r();
		g.side = SIDE0[i] * M * (seed && x < 0.4 && !forky(g.d) && !forky(g.d + g.len) ? -1 : 1);
	});
	let h = 0,
		k = -1;
	const rad = Math.PI / 180,
		X = TX[0],
		S = TS[0],
		P = TP[0];
	X.fill(0);
	for (let i = 0; i < LEN; i++) {
		const d = i + D0;
		while (k < L.length - 1 && d >= L[k + 1][0]) k++;
		if (k >= 0) {
			const a = Math.sin(clamp(L[k][1], -57, 57) * rad),
				R = L[k][2];
			h += clamp(a - h, -1 / R, 1 / R);
		}
		TA[i] = h;
	}
	const soft = (src, dst, r, n) => {
		let a = Float64Array.from(src);
		for (let q = 0; q < n; q++) {
			const b = new Float64Array(LEN);
			let t = 0;
			for (let i = -r; i <= r; i++) t += a[clamp(i, 0, LEN - 1)];
			for (let i = 0; i < LEN; i++) {
				b[i] = t / (2 * r + 1);
				t += a[Math.min(LEN - 1, i + r + 1)] - a[Math.max(0, i - r)];
			}
			a = b;
		}
		dst.set(a);
	};
	soft(TA, TA, 8, 2);
	for (let i = 0; i < LEN; i++) S[i] = TA[i] / Math.sqrt(1 - TA[i] * TA[i]);
	for (let i = 1; i < LEN; i++) X[i] = X[i - 1] + (S[i] + S[i - 1]) / 2;
	const x0 = X[-D0];
	for (let i = 0; i < LEN; i++) X[i] -= x0;
	soft(X, XS, 130, 2);
	// the lane: straight on where the road bows away, with a snake in it
	TX[1].set(X);
	TO.fill(0);
	for (const f of FORKS) {
		const n = f.b - f.a,
			i0 = f.a - D0,
			i1 = f.b - D0,
			[xa, xb, sa, sb] = [X[i0], X[i1], S[i0] * n, S[i1] * n];
		for (let i = i0; i <= i1; i++) {
			const t = (i - i0) / n,
				t2 = t * t,
				t3 = t2 * t;
			TX[1][i] =
				(2 * t3 - 3 * t2 + 1) * xa +
				(t3 - 2 * t2 + t) * sa +
				(3 * t2 - 2 * t3) * xb +
				(t3 - t2) * sb +
				f.bend * f.side * M * Math.sin(6 * Math.PI * t) * smooth(0.1, 0.28, t) * (1 - smooth(0.72, 0.9, t));
			TO[i] = TX[1][i] - X[i];
		}
	}
	for (let i = 0; i < LEN; i++) TS[1][i] = (TX[1][Math.min(LEN - 1, i + 1)] - TX[1][Math.max(0, i - 1)]) / 2;
	for (const b of [0, 1]) {
		TP[b][0] = 0;
		for (let i = 1; i < LEN; i++) TP[b][i] = TP[b][i - 1] + Math.hypot(1, TX[b][i] - TX[b][i - 1]);
	}
	// a tidy lap: as fast as each bend allows, braking for the next. The collapse is timed against it
	for (let i = 0; i < LEN; i++) {
		const c =
			Math.abs(Math.atan(S[Math.min(LEN - 1, i + 12)]) - Math.atan(S[Math.max(0, i - 12)])) /
			(P[Math.min(LEN - 1, i + 12)] - P[Math.max(0, i - 12)]);
		TV[i] = Math.min(65, Math.sqrt(37 / Math.max(c, 1e-4)));
	}
	for (let i = 1; i < LEN; i++) TV[i] = Math.min(TV[i], Math.sqrt(TV[i - 1] ** 2 + 2 * 10 * (P[i] - P[i - 1])));
	for (let i = LEN - 2; i >= 0; i--) TV[i] = Math.min(TV[i], Math.sqrt(TV[i + 1] ** 2 + 2 * 24 * (P[i + 1] - P[i])));
	RAIL.length = 0;
	for (const [a, b, sd] of [
		[2100, 2140, 1],
		[2476, DAM[0] - 4, 1],
		[DAM[1] + 4, 3720, 1],
		[2950, DAM[0] - 4, -1],
		[DAM[1] + 4, 3720, -1],
	])
		RAIL.push([a, b, sd * M]);
	notes();
}
const at = (T, d) => {
	const f = clamp(d - D0, 0, LEN - 2),
		i = f | 0;
	return lerp(T[i], T[i + 1], f - i);
};
// b picks the road (0) or, where there is one, the lane (1). Everywhere else they are the same
export const roadX = (d, b = 0) => at(TX[b], d),
	roadSlope = (d, b = 0) => at(TS[b], d),
	pathLen = (d, b = 0) => at(TP[b], d),
	par = d => at(TV, d),
	broad = d => at(XS, d),
	apart = d => at(TO, d);
export const widen = (d, b = 0) => Math.hypot(1, roadSlope(d, b));
export const forkAt = d => {
	for (const f of FORKS) if (d > f.a && d < f.b) return f;
	return null;
};
// which of the two a point belongs to. It sticks to the one it was on until the other is clearly closer
// While the two still overlap it never changes its mind, or the car would be pulled between them
export const which = (x, d, was = 0) => {
	if (!forkAt(d)) return 0;
	if (Math.abs(apart(d)) < 9) return was;
	const m = Math.abs(uOf(x, d)) - HALF,
		l = Math.abs(uOf(x, d, 1)) - LANE;
	return was ? (m < l - 1.2 ? 0 : 1) : l < m - 1.2 ? 1 : 0;
};
const rise = (g, d) => {
	const L = g.last ? 46 : g.lane ? 17 : 24,
		t = (d - (g.d - L)) / L;
	return t > 0 && t < 1.15 ? (g.last ? 4.2 : g.lane ? 1.5 : 1.9) * Math.min(1, t) ** 1.7 : 0;
};
const kick = (d, b) => {
	let k = 0;
	if (b && forkAt(d)) for (const g of CUTS) k += rise(g, d);
	else {
		for (const g of GAPS) if (!g.side) k += rise(g, d);
		for (const h of HUMPS)
			if (d > h - 24 && d < h + 4)
				k += 1.6 * Math.min(1, (d - h + 24) / 24) ** 1.7 * (1 - smooth(h + 1.6, h + 2.1, d));
	}
	return k;
};
// humps: jumps with no hole behind them, early on where the road runs straight enough to land
export const HUMPS = [200];
export const roadH = (d, b = 0) => at(TH, d) + kick(d, b);
export const baseH = d => at(TH, d);
// how tightly the road bends at d, per metre travelled
export const curve = (d, r = 30, b = 0) =>
	(Math.atan(roadSlope(d + r, b)) - Math.atan(roadSlope(d - r, b))) /
	Math.max(1, pathLen(d + r, b) - pathLen(d - r, b));

// value noise
const G = new Float32Array(65536);
{
	const r = rand(91);
	for (let i = 0; i < 65536; i++) G[i] = r() * 2 - 1;
}
const vn = (x, y) => {
	const i = Math.floor(x),
		j = Math.floor(y),
		f = x - i,
		g = y - j,
		u = f * f * (3 - 2 * f),
		v = g * g * (3 - 2 * g),
		h = (a, b) => G[((a & 255) << 8) | (b & 255)];
	return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v);
};
export const fbm = (x, y, o = 4) => {
	let s = 0,
		a = 0.5;
	for (let i = 0; i < o; i++) {
		s += vn(x, y) * a;
		x = x * 2.03 + 17.1;
		y = y * 2.03 + 5.3;
		a *= 0.5;
	}
	return s;
};

// how much of each landscape is present at d
export const zone = d => ({
	meadow: Math.max(1 - smooth(1000, 1140, d), smooth(3730, 3860, d)),
	forest: smooth(1000, 1140, d) * (1 - smooth(2060, 2200, d)),
	coast: smooth(2060, 2200, d) * (1 - smooth(2900, 3010, d)),
	causeway: smooth(2900, 3010, d) * (1 - smooth(3730, 3860, d)),
});

// the drop below the dam: 0 above it, 1 in the gorge. The land rises into a shoulder at each end to hold the water back
const gorge = (d, su) =>
	su < 0 && d > DAM[0] - 40 && d < DAM[1] + 40
		? smooth(DAM[0] - 6, DAM[0] + 4, d) * (1 - smooth(DAM[1] - 4, DAM[1] + 6, d))
		: 0;
export function terrain(d, u, x) {
	const f = forkAt(d),
		ul = f ? uOf(x, d, 1) : 1e3,
		al = Math.abs(ul),
		a = Math.abs(u);
	if (a <= HALF + 0.35) return roadH(d);
	if (al <= LANE + 0.35) return roadH(d, 1);
	const h = roadH(d),
		z = zone(d),
		M = NOW.mirror,
		xm = x * M,
		um = u * M,
		gap = f ? Math.abs(apart(d)) : 0,
		ae = Math.min(a, al + 1),
		fb = a > 24 ? lerp(a, Math.abs(x - broad(d)), smooth(24, 130, a)) : a,
		f_ = Math.min(fb, al + 4),
		su = um < 0 ? -fb : fb;
	const base = baseH(d),
		n = fbm(xm * 0.017, d * 0.017, 5),
		n2 = fbm(xm * 0.08 + 40, d * 0.08, 3),
		nf = a > 60 ? lerp(n, fbm(xm * 0.0062 + 3, d * 0.0062, 4) * 1.3, smooth(60, 130, a)) : n;
	const off = smooth(HALF + 0.35, HALF + 5, a) * smooth(LANE + 0.35, LANE + 4, al);
	let y = 0;
	if (z.meadow) {
		let c =
			base -
			0.25 +
			n2 * 0.7 * smooth(8, 16, ae) +
			n * 7 * smooth(14, 70, ae) +
			smooth(90, 330, f_) * (18 + nf * 78);
		if (um > 0 && d < 1100) {
			const s = 23 + 12 * fbm(d * 0.011, 4.4, 3),
				l = smooth(230, 340, d) * (1 - smooth(860, 980, d)),
				far = 190 + 60 * fbm(d * 0.009, 8.1, 2);
			c = lerp(c, -4.5 + n2 * 1.2, smooth(s, s + 17, su) * (1 - smooth(far, far + 50, su)) * l);
		}
		y += c * z.meadow;
	}
	if (z.forest)
		y +=
			(base -
				0.2 +
				n2 * 1.1 * smooth(8, 16, ae) +
				smooth(13, 60, ae) * (7 + n * 24) +
				smooth(60, 280, f_) * (30 + nf * 105)) *
			z.forest;
	if (z.coast) {
		let c;
		if (um < 0)
			c =
				base -
				0.2 +
				n2 * smooth(8, 16, a) +
				smooth(12, 50, a) * (13 + n * 22) +
				smooth(50, 260, f_) * (56 + nf * 120);
		else {
			c = lerp(base - 0.2 + n2 * 0.8, -6 + n2, smooth(12.5 + n2 * 3, 29 + n * 9, a));
			// the lane is cut into the cliff: rock on its left, nothing on its right
			if (f) {
				const s = ul * M,
					k = smooth(9, 22, gap),
					cl =
						s > 0
							? lerp(base - 0.1, -6 + n2, smooth(LANE + 1.6, LANE + 6.5 + n2 * 2, s))
							: base - 0.2 + smooth(5, 13, Math.min(a, al)) * (6 + n * 14 + n2 * 2);
				c = lerp(c, cl, k);
			}
			c += smooth(300, 420, f_) * Math.max(0, nf - 0.02) * 120;
		}
		y += c * z.coast;
	}
	if (z.causeway) {
		let c = lerp(base - 0.3, -5.5 + n2, smooth(9.2 + n2, 19 + n2 * 3, a));
		if (um < 0 && d > DAM[0] - 60 && d < DAM[1] + 60) {
			const g = gorge(d, um),
				e = Math.max(
					smooth(DAM[0] - 52, DAM[0] - 26, d) * (1 - smooth(DAM[0] + 2, DAM[0] + 26, d)),
					smooth(DAM[1] - 26, DAM[1] - 2, d) * (1 - smooth(DAM[1] + 26, DAM[1] + 52, d))
				),
				wall = lerp(-5.5, 5 + n * 9 + n2 * 2.5, e * smooth(8.5, 13, a)),
				bed = lerp(lerp(-46, -20 + n * 22, smooth(28, 140, a)), 9 + n * 8, smooth(140, 176, a));
			c = Math.max(c, wall);
			c = lerp(c, Math.max(bed, e > 0.5 ? lerp(-60, wall, smooth(0.5, 1, e)) : -60), g * smooth(8.5, 9.1, a));
		}
		y += (c + smooth(190, 340, f_) * Math.max(0, nf + 0.02) * 150) * z.causeway;
	}
	const end = smooth(4480, 4548, d); // the map simply stops here
	return h + (base - h) * off + (y - base) * off - end * smooth(9, 40, a) * 70;
}

// Breaks follow the grid: hard-edged blocks. 0 is solid, 1 is gone. at is where the break starts
export function gapDepth(d, u, b = 0) {
	const lane = b && forkAt(d),
		list = lane ? CUTS : GAPS;
	for (let k = 0; k < list.length; k++) {
		const g = list[k];
		if (d < g.d - 1 || d > g.d + g.len + 1) continue;
		const a = Math.abs(u);
		let m = smooth(g.d - 0.3, g.d + 0.3, d) * (1 - smooth(g.d + g.len - 0.3, g.d + g.len + 0.3, d));
		if (g.side) {
			const s = u * g.side;
			m *= s > 1 && s < 14.7 ? 1 : 0;
		} else if (!g.last) m *= a < (g.lane ? 12 : 26) ? 1 : 0;
		if (m > 0) return { m, k, at: g.d, g };
	}
	return null;
}
export const OPEN_FAR = 210,
	OPEN_NEAR = 120; // blocks fall between these distances ahead
export const opening = (d, seen) => smooth(OPEN_FAR, OPEN_NEAR, d - seen);
export const DROP = 40;
// holes that open during the run: punched by her, or left behind by an agent. o is how far open, 0 to 1
export const HOLES = Array.from({ length: 8 }, () => ({
	d: -1e5,
	u: 0,
	r: 4,
	o: 0,
	wait: 0,
	warn: 0,
	x: 0,
	kind: 0,
	live: false,
}));
export const holeAt = (d, u, k = 1) => {
	if (forkAt(d)) return null;
	for (const h of HOLES)
		if (h.live && h.o > 0.6 && Math.abs(d - h.d) < h.r) {
			const w = (u - h.u) * widen(d),
				e = d - h.d;
			if (w * w + e * e < h.r * h.r * k * k) return h;
		}
	return null;
};
// open one after a warning. kind 0: hers, 1: an agent's
export function punch(d, u, r, wait, kind = 0) {
	let h = HOLES.find(h => !h.live) || HOLES.reduce((a, b) => (a.d < b.d ? a : b));
	Object.assign(h, { d, u, r, o: 0, wait, warn: wait, x: xOf(u, d), kind, live: true });
	return h;
}
export function holes(dt, back) {
	for (const h of HOLES)
		if (h.live) {
			if (h.wait > 0) h.wait -= dt;
			else h.o = Math.min(1, h.o + dt * 7);
			if (h.d < back) {
				h.live = false;
				h.o = 0;
				h.d = -1e5;
			}
		}
}
// Landing off a jump hits the ground hard enough to send a wave out through it. It drops under the wheels, springs back, and the rest runs away down the road.
// Two can be moving at once. x, z: where you came down, t: how long ago, k: how high in metres, c: how fast it travels
export const RING = [0, 1].map(() => ({ x: 0, z: 0, t: 99, k: 0, c: 95 })),
	WAVE = { w: 13, fade: 1.0, far: 210, on: 0.16, long: 9 };
const env = (r, q) => {
	const t = q.t - r / q.c;
	return t <= 0 ? 0 : q.k * smooth(0, WAVE.on, t) * Math.exp(-WAVE.fade * t - r / WAVE.far);
};
export const jelly = (x, d) => {
	let y = 0;
	for (const q of RING)
		if (q.k) {
			const r = Math.hypot(x - q.x, d + q.z);
			y -= env(r, q) * Math.sin(WAVE.w * Math.max(0, q.t - r / q.c));
		}
	return y;
};
export function boing(x, z, k, v = 0) {
	const q = RING[0].t > RING[1].t ? RING[0] : RING[1];
	Object.assign(q, { x, z, k, t: 0, c: Math.max(72, v + 34) });
}
export const ringing = dt => {
	for (const q of RING)
		if (q.k && (q.t += dt) > WAVE.long) {
			q.k = 0;
			q.t = 99;
		}
};
export const calmed = () => {
	for (const q of RING) {
		q.k = 0;
		q.t = 99;
	}
};
export const quake = (x, d, t) => Math.sin(d * 0.13 - t * 8.1) * 0.34 + Math.sin(d * 0.05 + x * 0.06 - t * 4.7) * 0.66;
// the road without the wave from a landing, and with it
export const groundAt = (x, d, st) => solidAt(x, d, st) + jelly(x, d);
export function solidAt(x, d, st) {
	const b = which(x, d),
		u = uOf(x, d, b),
		g = gapDepth(d, u, b);
	let y = terrain(d, b ? uOf(x, d) : u, x);
	if (g) y -= DROP * g.m * opening(g.at, st.seen);
	if (holeAt(d, u)) y -= DROP;
	return y + quake(x, d, st.time) * st.quake;
}
export const uOf = (x, d, b = 0) => (x - roadX(d, b)) / widen(d, b);
export const xOf = (u, d, b = 0) => roadX(d, b) + u * widen(d, b);
// how far off the road the car may run, left and right. Rails where there is water
export const limits = (d, b = 0) => {
	const z = zone(d),
		M = NOW.mirror,
		f = forkAt(d),
		p = spotAt(d),
		tight = p && p.kind !== 'cliff' && d > p.a + 40 && d < p.b - 38,
		sea = z.causeway > 0.4 || z.coast > 0.4,
		L = [z.causeway > 0.4 ? 8 : tight ? 9.8 : 14.5, sea ? 8 : tight ? 9.8 : 14.5];
	if (M < 0) L.reverse();
	if (!f) return L;
	const s = f.side * M > 0 ? 1 : 0,
		near = Math.abs(apart(d)) < 24;
	if (!b) {
		L[s] = near ? 60 : 14.5;
		return L;
	} // nothing stops you crossing over while the two run side by side
	const o = f.kind === 'cliff' ? [6.6, 5.5] : f.kind === 'village' ? [6.4, 6.4] : [6, 6];
	if (f.kind === 'cliff' && M < 0) o.reverse();
	if (near) o[1 - s] = 60;
	return o;
};
export const CINE = [
	[70, 250, 1],
	[330, 420, -1],
	[860, 1062, -1],
	[1862, 2085, 1],
	[2745, 2850, -1],
	[3015, 3330, 1],
	[3596, 3618, -1],
	[3770, 3838, 1],
	[4490, 4540, 1],
];
export const RAIL = [];

// pace notes: corners, graded 1 (tightest) to 6, plus gaps
export const NOTES = [];
function notes() {
	NOTES.length = 0;
	let d = 60;
	while (d < 4500) {
		const c = curve(d, 24);
		if (Math.abs(c) > 0.0022) {
			const s = Math.sign(c);
			let e = d,
				m = 0;
			while (e < 4500 && curve(e, 24) * s > 0.0012) {
				m = Math.max(m, Math.abs(curve(e, 24)));
				e += 4;
			}
			if (m > 0.009)
				NOTES.push({
					d,
					type: s > 0 ? 'R' : 'L',
					grade: clamp(Math.round(7.2 - m * 265), 1, 6),
					long: e - d > 130,
				});
			d = Math.max(e, d + 40);
		} else d += 4;
	}
	for (const g of GAPS)
		NOTES.push(
			g.last
				? { d: g.d - 46, type: 'gate' }
				: g.side
					? { d: g.d - 8, type: g.side > 0 ? 'keepL' : 'keepR' }
					: { d: g.d - 18, type: 'jump' }
		);
	NOTES.sort((a, b) => a.d - b.d);
}
lay();
