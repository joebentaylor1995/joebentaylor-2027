// The car: finish, lights, wheels, and how it drives.
import * as THREE from 'three/webgpu';
import {
	If,
	uniform,
	texture,
	attribute,
	float,
	vec2,
	vec3,
	mix,
	clamp,
	step,
	fract,
	abs,
	max,
	normalize,
	positionLocal,
	positionGeometry,
	positionWorld,
	normalGeometry,
	uv,
	fwidth,
	floor,
	sin,
	renderGroup,
	Fn,
	select,
	exp,
	vec4,
	dot,
	pow,
	cross,
	reflect,
	cameraPosition,
	normalWorldGeometry,
	transformNormalToView,
	varying,
	length,
	modelWorldMatrix,
	modelWorldMatrixInverse,
	cos,
	output,
} from 'three/tsl';
import * as T from './track.js';
import { assets, U, smoothstep, scan, h3 } from './world.js';
import { tex, model } from './files.js';

// the little carbon lip on the boot. It follows the edge of the lid between the shut lines: it leaves the bodywork flush, rises to a blunt back edge, and tapers at each end
const bootLip = () => {
	const zE = x => 2.3273 + x * x * (-0.2625 + x * x * (0.0015 + x * x * -0.5304)),
		yE = x => 0.9574 + x * x * (-0.0044 + x * x * -0.0207);
	// [back, up, shade], once round the section from the front foot
	const S = [
			[-0.086, 0.024, 0.8],
			[-0.066, 0.031, 0.9],
			[-0.045, 0.0355, 1],
			[-0.022, 0.0405, 1],
			[-0.002, 0.0455, 1],
			[0.007, 0.0468, 1],
			[0.0125, 0.0455, 1],
			[0.0145, 0.0415, 0.95],
			[0.0135, 0.024, 0.85],
			[0.011, 0.006, 0.6],
			[0.006, 0.001, 0.4],
			[-0.03, 0.002, 0.3],
		],
		n = S.length,
		X = 56,
		HW = 0.675,
		pos = [],
		nor = [],
		ao = [],
		uv_ = [],
		idx = [];
	const at = (u, k) => {
		const x = u * HW,
			end = Math.max(0, (Math.abs(x) - HW + 0.05) / 0.05),
			t = 1 - 0.28 * end * end,
			[b, h] = S[k],
			foot = 0.32 * -b;
		return [
			x,
			yE(x) + foot * (b < 0 ? 1 : 0) + (h - (b < 0 ? foot : 0)) * (b < -0.08 ? 1 : t),
			zE(x) + (b > -0.08 ? b - 0.008 * end * end : b),
		];
	};
	const add = (p, m, a) => {
		pos.push(...p);
		nor.push(...m);
		ao.push(a);
		uv_.push(p[0], p[2]);
		return ao.length - 1;
	};
	for (let k = 0; k < n; k++) {
		const j = (k + 1) % n,
			rows = [];
		for (let i = 0; i <= X; i++) {
			const u = (i / X) * 2 - 1,
				a = at(u, k),
				b = at(u, j),
				prev = at(u, (k + n - 1) % n),
				next = at(u, (j + 1) % n),
				N_ = (p, q) => {
					const y = q[2] - p[2],
						z = p[1] - q[1],
						l = Math.hypot(y, z) || 1;
					return [0, y / l, z / l];
				},
				soft = (p, q) => {
					const d = p[1] * q[1] + p[2] * q[2];
					if (d < 0.5) return p;
					const y = p[1] + q[1],
						z = p[2] + q[2],
						l = Math.hypot(y, z);
					return [0, y / l, z / l];
				},
				me = N_(a, b),
				sl = (zE(u * HW + 0.01) - zE(u * HW - 0.01)) / 0.02,
				lean = m => {
					const l = Math.hypot(m[2] * sl, m[1], m[2]);
					return [(-m[2] * sl) / l, m[1] / l, m[2] / l];
				};
			rows.push([add(a, lean(soft(me, N_(prev, a))), S[k][2]), add(b, lean(soft(me, N_(b, next))), S[j][2])]);
		}
		for (let i = 0; i < X; i++) {
			const [a, b] = rows[i],
				[c, d] = rows[i + 1];
			idx.push(a, b, c, c, b, d);
		}
	}
	for (const s of [-1, 1]) {
		const r = S.map((q, k) => add(at(s, k), [s, 0, 0], 0.8));
		for (let k = 1; k < n - 1; k++) s > 0 ? idx.push(r[0], r[k], r[k + 1]) : idx.push(r[0], r[k + 1], r[k]);
	}
	const g = new THREE.BufferGeometry(),
		f = (k, a, w) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), w));
	f('position', pos, 3);
	f('normal', nor, 3);
	f('ao', ao, 1);
	f('uv', uv_, 2);
	g.setIndex(idx);
	return g;
};
export const C = {
	/* the pull of the way out: how far it has the car stretched, where the car is, and where it is being dragged to */ pull: uniform(
		0
	),
	at: uniform(new THREE.Vector3()),
	tow: uniform(new THREE.Vector3(0, 0, -1)),
	/* in open sunshine the wrap would wash out to sky blue: the colour goes deeper, and only the clear coat carries the shine */ sun: uniform(
		new THREE.Vector3(1, 1, 1)
	),
	haze: uniform(1),
	brake: uniform(0),
	dirt: uniform(0.12),
	beam: uniform(1),
	dmg: uniform(0),
	mat: uniform(0),
	portal: uniform(0),
	eat: uniform(0),
	gone: uniform(0),
	end: uniform(-T.END),
	wet: uniform(0),
	flow: uniform(0),
	blur: uniform(0),
	hits: uniform(new THREE.Vector4()),
	hang: uniform(0),
	glass: uniform(0),
};
for (const k in C) C[k].setGroup(renderGroup);
// real damage. hits holds how badly the left, right, nose and tail have been knocked about; the bumper drops and the glass goes once it is bad enough
const HIT = { l: 'x', r: 'y', f: 'z', b: 'w' };
Object.defineProperties(C, {
	base: { writable: true, value: 0 },
	wound: {
		configurable: true,
		writable: true,
		value: (side, a) => {
			const H = C.hits.value,
				k = HIT[side] || 'z';
			H[k] = Math.min(1, H[k] + a * 0.04);
			for (const q of 'xyzw') if (q !== k) H[q] = Math.min(1, H[q] + a * 0.004);
			C.settle();
		},
	},
	heal: {
		value: k => {
			C.hits.value.multiplyScalar(1 - k);
			C.settle();
		},
	},
	settle: {
		value: () => {
			const H = C.hits.value,
				all = H.x + H.y + H.z + H.w;
			C.drop = T.smooth(0.42, 0.62, H.w) || T.smooth(1.5, 1.9, all);
			C.glass.value = T.clamp((all - 0.55) * 0.62);
		},
	},
	drop: { value: 0, writable: true },
	pack: {
		value: () => {
			const H = C.hits.value,
				q = v => Math.round(T.clamp(v) * 31);
			return q(H.x) + 32 * q(H.y) + 1024 * q(H.z) + 32768 * q(H.w);
		},
	},
	unpack: {
		value: v => {
			const n = Math.round(v),
				H = C.hits.value;
			H.set((n & 31) / 31, ((n >> 5) & 31) / 31, ((n >> 10) & 31) / 31, ((n >> 15) & 31) / 31);
			C.settle();
			C.hang.value = C.drop;
		},
	},
});
// drawn out like hot glass. The end nearest the exit goes first and furthest, thinning and turning as it goes, and the back is left holding on
const drawn = wp => {
	const ax = C.tow.sub(C.at),
		L = max(length(ax), 0.01),
		x = ax.div(L).toVar(),
		v = wp.sub(C.at).toVar(),
		a = dot(v, x).toVar(),
		f = clamp(a.add(2.7).div(5.3), 0, 1).toVar(),
		k = C.pull;
	return { x, v, a, f, k, L };
};
const tug = Fn(([p]) => {
	const w = modelWorldMatrix.mul(vec4(p, 1)).xyz.toVar(),
		{ x, v, a, f, k, L } = drawn(w),
		go = k.mul(L.add(5)).mul(pow(f, mix(3.6, 1.9, k))),
		rad = v.sub(x.mul(a)).toVar(),
		th = k
			.mul(f)
			.mul(f)
			.mul(2.6)
			.add(
				sin(a.mul(2.2).sub(U.time.mul(38)))
					.mul(0.05)
					.mul(k)
			),
		thin = mix(1, 0.24, k.mul(smoothstep(0.1, 1, f)));
	const turned = rad
			.mul(cos(th))
			.add(cross(x, rad).mul(sin(th)))
			.mul(thin),
		q = C.at.add(x.mul(a.add(go))).add(turned);
	return select(abs(k).greaterThan(0.0005), modelWorldMatrixInverse.mul(vec4(q, 1)).xyz, p);
});
// how far each patch of the car has turned to code: from damage, from the exit, from the collapse, or while it is being rebuilt
// the plates behind the doors came a little too far out and showed through the gaps as brown slivers
const tuck = (g, inner) => {
	const p = g.attributes.position;
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i),
			y = p.getY(i),
			z = p.getZ(i);
		if (x > -0.72 && x < -0.28 && y > 0.6 && y < 1.06 && z > -0.785 && z < -0.47)
			p.setX(i, x + 0.86); /* Joe's is right-hand drive */
		if (inner && Math.abs(x) > 0.925 && y < 0.95 && ((z > -0.9 && z < -0.7) || (z > -0.1 && z < 0.4)))
			p.setX(i, Math.sign(x) * 0.925);
	}
};
// The passenger door. The model is one shell, so its triangles are sorted by where they sit: what belongs to the door hangs from a hinge, and the rest stays put.
// Nothing changes until it is opened: closed, the car is drawn exactly as it came
const EDGE = [
		[0.25, 0.2005],
		[0.65, 0.2015],
		[0.73, 0.206],
		[0.8, 0.2105],
		[0.84, 0.2155],
		[0.89, 0.2245],
		[0.93, 0.234],
		[1.0, 0.262],
	],
	zr = y => {
		for (let i = 1; i < EDGE.length; i++)
			if (y < EDGE[i][0]) {
				const [a, b] = [EDGE[i - 1], EDGE[i]];
				return T.mix(a[1], b[1], T.clamp((y - a[0]) / (b[0] - a[0])));
			}
		return 0.262;
	};
const HANGS = {
	paint: (x, y, z) => x < -0.74 && y < 1.0 && z > -0.8202 && z < zr(y),
	inner: (x, y, z) => x < -0.69 && y > 0.27 && y < 1.0 && z > -0.8 && z < 0.2,
	black: (x, y, z) =>
		x < -0.68 &&
		((y > 0.955 && y < 1.035 && z > -0.64 && z < 0.262) || (y > 0.9 && z > -0.8 && z < -0.55 && x < -0.88)),
	cap: x => x < 0,
	mirror: x => x < 0,
	glass: (x, y, z) => x < -0.5 && y > 0.965 && y < 1.345 && z > -0.66 && z < 0.325 - (y - 1) * -0.02,
};
function doorOf(body, parts, mats) {
	const HX = -0.945,
		HZ = -0.79,
		g = new THREE.Group(),
		hung = new THREE.Group(),
		swaps = [];
	g.position.set(HX, 0, HZ);
	hung.position.set(-HX, 0, -HZ);
	g.add(hung);
	for (const k in HANGS) {
		const me = parts[k];
		if (!me) continue;
		const q = me.geometry,
			p = q.attributes.position,
			I = q.index.array,
			on = [],
			off = [];
		for (let i = 0; i < I.length; i += 3) {
			const a = I[i],
				b = I[i + 1],
				c = I[i + 2];
			(HANGS[k](
				(p.getX(a) + p.getX(b) + p.getX(c)) / 3,
				(p.getY(a) + p.getY(b) + p.getY(c)) / 3,
				(p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3
			)
				? on
				: off
			).push(a, b, c);
		}
		const cut = L => {
			const n = new THREE.BufferGeometry();
			for (const a in q.attributes) n.setAttribute(a, q.attributes[a]);
			n.setIndex(L);
			return n;
		};
		swaps.push([me, q, cut(off), k === 'glass']);
		if (k !== 'glass') {
			const d = new THREE.Mesh(cut(on), me.material);
			d.castShadow = me.castShadow;
			d.receiveShadow = true;
			hung.add(d);
		}
	}
	// its edges, and the trim on the inside, so it is a solid thing when it swings
	{
		const out = [
				[0.27, -0.995],
				[0.38, -1.003],
				[0.41, -0.992],
				[0.44, -0.974],
				[0.48, -0.966],
				[0.57, -0.962],
				[0.7, -0.959],
				[0.8, -0.957],
				[0.87, -0.948],
				[0.93, -0.928],
				[0.965, -0.895],
			].map(([y, x]) => [y, x + 0.012]),
			P = [],
			A = [],
			I = [],
			IN = -0.8,
			quad = (a, b, c, d, o = 0.8) => {
				for (const f of [0, 1]) {
					const n = P.length / 3;
					P.push(...a, ...b, ...c, ...d);
					A.push(o, o * 0.6, o * 0.6, o);
					I.push(...(f ? [n, n + 1, n + 2, n, n + 2, n + 3] : [n, n + 2, n + 1, n, n + 3, n + 2]));
				}
			};
		for (let i = 1; i < out.length; i++) {
			const [a, b] = [out[i - 1], out[i]];
			quad(
				[a[1], a[0], zr(a[0]) - 0.002],
				[IN, a[0], zr(a[0]) - 0.002],
				[IN, b[0], zr(b[0]) - 0.002],
				[b[1], b[0], zr(b[0]) - 0.002]
			);
			quad([a[1] + 0.02, a[0], -0.812], [IN, a[0], -0.812], [IN, b[0], -0.812], [b[1] + 0.02, b[0], -0.812]);
			quad([IN, a[0], -0.812], [IN, a[0], zr(a[0])], [IN, b[0], zr(b[0])], [IN, b[0], -0.812], 0.5);
		}
		quad([-0.995, 0.27, -0.8], [IN, 0.27, -0.8], [IN, 0.272, 0.2], [-0.995, 0.272, 0.2]);
		quad([-0.865, 0.962, -0.7], [IN, 0.962, -0.7], [IN, 0.972, 0.22], [-0.865, 0.972, 0.22]);
		const n = new THREE.BufferGeometry();
		n.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
		n.setAttribute('ao', new THREE.Float32BufferAttribute(A, 1));
		n.setIndex(I);
		n.computeVertexNormals();
		const d = new THREE.Mesh(n, mats.inner);
		d.receiveShadow = d.castShadow = true;
		hung.add(d);
	}
	// an armrest, a grab handle, a speaker and a line of warm light along the top
	{
		const box = (x, y, z, w, h, d, m, rx = 0) => {
			const q = new THREE.BoxGeometry(w, h, d);
			q.setAttribute('ao', new THREE.Float32BufferAttribute(new Float32Array(24).fill(1), 1));
			const o = new THREE.Mesh(q, m);
			o.position.set(x, y, z);
			o.rotation.x = rx;
			hung.add(o);
		};
		box(-0.785, 0.66, -0.28, 0.07, 0.055, 0.62, mats.trim, -0.03);
		box(-0.79, 0.8, -0.4, 0.03, 0.03, 0.3, mats.trim, -0.06);
		box(-0.793, 0.885, -0.3, 0.012, 0.012, 0.86, mats.led, -0.03);
		box(-0.793, 0.42, -0.34, 0.012, 0.13, 0.74, mats.trim);
		const q = new THREE.CylinderGeometry(0.085, 0.085, 0.012, 28);
		q.rotateZ(Math.PI / 2);
		q.setAttribute(
			'ao',
			new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count).fill(1), 1)
		);
		const o = new THREE.Mesh(q, mats.trim);
		o.position.set(-0.792, 0.5, -0.64);
		hung.add(o);
	}
	// painted round its edge, like the rest of the body
	{
		const P = [],
			A = [],
			I = [],
			out = [
				[0.29, -1.0],
				[0.38, -1.004],
				[0.41, -0.993],
				[0.44, -0.975],
				[0.48, -0.967],
				[0.57, -0.963],
				[0.7, -0.96],
				[0.8, -0.958],
				[0.87, -0.949],
				[0.93, -0.929],
				[0.972, -0.9],
			];
		for (let i = 1; i < out.length; i++) {
			const [a, b] = [out[i - 1], out[i]],
				n = P.length / 3;
			P.push(
				a[1],
				a[0],
				zr(a[0]) - 0.001,
				a[1] + 0.045,
				a[0],
				zr(a[0]) - 0.001,
				b[1] + 0.045,
				b[0],
				zr(b[0]) - 0.001,
				b[1],
				b[0],
				zr(b[0]) - 0.001
			);
			A.push(0.8, 0.7, 0.7, 0.8);
			I.push(n, n + 1, n + 2, n, n + 2, n + 3, n, n + 2, n + 1, n, n + 3, n + 2);
		}
		const n = new THREE.BufferGeometry();
		n.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
		n.setAttribute('ao', new THREE.Float32BufferAttribute(A, 1));
		n.setAttribute(
			'normal',
			new THREE.Float32BufferAttribute(
				P.map((_, i) => (i % 3 === 2 ? 1 : 0)),
				3
			)
		);
		n.setIndex(I);
		hung.add(new THREE.Mesh(n, mats.paint));
	}
	g.visible = false;
	body.add(g);
	let was = 0;
	// a: how far open, 0 to 1. down: the window
	return {
		set(a, down = a > 0) {
			const on = a > 0.001 ? 2 : down ? 1 : 0;
			if (on !== was) {
				/* shut, only the glass is gone and the body is whole again */ for (const [
					me,
					full,
					rest,
					pane,
				] of swaps)
					me.geometry = on === 2 || (on && pane) ? rest : full;
				g.visible = on === 2;
				was = on;
			}
			g.rotation.y = -a * 1.16;
		},
	};
}
// the air outlet behind each front wheel, between the wing and the door. The model left it open, so this is the black duct inside it
const vents = () => {
	const E = [
		[0.372, 1.002, 0.9995],
		[0.385, 1.003, 0.995],
		[0.4, 1.003, 0.984],
		[0.42, 1.003, 0.97],
		[0.44, 1.002, 0.955],
		[0.46, 1.002, 0.943],
		[0.48, 1.002, 0.937],
		[0.51, 1.001, 0.933],
		[0.56, 0.999, 0.932],
		[0.62, 0.995, 0.932],
		[0.68, 0.988, 0.933],
		[0.72, 0.981, 0.935],
		[0.76, 0.973, 0.939],
		[0.785, 0.968, 0.944],
		[0.797, 0.966, 0.95],
		[0.806, 0.964, 0.9605],
	];
	return [-1, 1].map(sg => {
		const P = [],
			A = [],
			I = [],
			row = E.map(([y, w, d]) => {
				const g = w - d,
					z = Math.min(1, g / 0.03);
				return [
					[w - 0.002, -0.8205, 0.9],
					[w - 0.008, -0.8205 - 0.016 * z, 0.55],
					[d + g * 0.55, -0.8205 - 0.038 * z, 0.3],
					[d - 0.004, -0.8205 - 0.04 * z, 0.22],
					[d - 0.004, -0.8185, 0.55],
				].map(([x, z, a]) => [x * sg, y, z, a]);
			});
		for (let i = 0; i < row.length - 1; i++)
			for (let j = 0; j < 4; j++)
				for (const f of [0, 1]) {
					const q = [row[i][j], row[i][j + 1], row[i + 1][j + 1], row[i + 1][j]],
						n = P.length / 3;
					for (const v of q) {
						P.push(v[0], v[1], v[2]);
						A.push(v[3]);
					}
					I.push(...(f ? [n, n + 1, n + 2, n, n + 2, n + 3] : [n, n + 2, n + 1, n, n + 3, n + 2]));
				}
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
		g.setAttribute('ao', new THREE.Float32BufferAttribute(A, 1));
		g.setIndex(I);
		g.computeVertexNormals();
		return g;
	});
};
const cellOf = p => floor(p.mul(6.5));
export function codeify(m) {
	const p = positionGeometry,
		id = cellOf(p),
		hc = h3(id),
		tick = h3(id.add(floor(U.time.mul(7)).mul(3)));
	const hurt = step(0.002, C.dmg)
			.mul(step(hc, C.dmg.mul(0.3)))
			.mul(step(C.dmg.mul(-0.5).add(0.75), tick))
			.mul(74)
			.sub(60),
		front = U.front.add(positionWorld.z).mul(2.4).sub(C.eat.oneMinus().mul(400)),
		gate = C.end.sub(positionWorld.z).add(-1).mul(4).sub(C.portal.oneMinus().mul(1e5)),
		made = mix(-70, 40, C.mat).add(hc.sub(0.5).mul(42));
	const S = scan(p.mul(8.5), normalGeometry, max(max(hurt, front.min(16)), max(gate.min(16), made.min(16)))).toVar(),
		base = m.colorNode ?? (m.map ? texture(m.map).rgb : vec3(m.color.r, m.color.g, m.color.b));
	m.colorNode = mix(vec3(base), vec3(0.002, 0.008, 0.02), S.a);
	m.emissiveNode = (m.emissiveNode ? vec3(m.emissiveNode).mul(S.a.oneMinus()) : vec3(0)).add(S.rgb.mul(0.8));
	m.maskNode = h3(id.add(11))
		.add(0.004)
		.greaterThan(C.gone.mul(1.01)); /* and it burns gold where it is stretched thinnest */
	{
		const { f, k } = drawn(modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz),
			hot = varying(f.mul(f).mul(k)),
			str = texture(
				assets.noise,
				vec2(
					positionGeometry.x.add(positionGeometry.y).mul(1.9),
					positionGeometry.z.mul(0.05).add(U.time.mul(0.4))
				)
			).z;
		m.emissiveNode = m.emissiveNode.add(
			vec3(5.5, 2.5, 0.7)
				.mul(hot.mul(hot))
				.mul(smoothstep(0.44, 0.74, str).mul(1.2).add(0.03))
		);
	}
	return m;
}

export const AXLE = { f: -1.483, r: 1.43, x: 0.865, y: 0.396 };
// a low-profile tyre: rim guard, bulged sidewall with raised lettering, square shoulder, grooved tread. kind 0 is tread, 1 is sidewall
function tyre() {
	const side = [
			[0.112, 0.285],
			[0.126, 0.291],
			[0.134, 0.3],
			[0.1375, 0.318],
			[0.139, 0.338],
			[0.1365, 0.358],
			[0.13, 0.374],
			[0.121, 0.3855],
		],
		tread = [
			[-0.121, 0.3855],
			[-0.112, 0.3905],
			[-0.09, 0.3935],
			[-0.045, 0.3955],
			[0, 0.396],
			[0.045, 0.3955],
			[0.09, 0.3935],
			[0.112, 0.3905],
			[0.121, 0.3855],
		],
		SG = 84,
		P = [],
		N = [],
		UV = [],
		K = [],
		I = [];
	const strip = (pr, kind, dir) => {
		const o = P.length / 3,
			n = pr.length,
			L = [0];
		for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(pr[i][0] - pr[i - 1][0], pr[i][1] - pr[i - 1][1]));
		for (let a = 0; a <= SG; a++) {
			const t = (a / SG) * Math.PI * 2,
				c = Math.cos(t),
				q = Math.sin(t);
			pr.forEach(([x, R], i) => {
				const A = pr[Math.max(0, i - 1)],
					B = pr[Math.min(n - 1, i + 1)],
					l = Math.hypot(B[0] - A[0], B[1] - A[1]);
				let nx = -(B[1] - A[1]) / l,
					nr = (B[0] - A[0]) / l;
				if (kind) {
					nx = Math.sign(x) * Math.abs(nx);
					nr = i < 2 ? -Math.abs(nr) * 0.4 : Math.abs(nr) * (i > 3 ? 1 : 0.2);
				} else nr = Math.abs(nr);
				P.push(x, R * c, R * q);
				N.push(nx, nr * c, nr * q);
				UV.push(kind ? (a / SG) * dir : (a / SG) * 18, L[i] / L[n - 1]);
				K.push(kind);
			});
		}
		for (let a = 0; a < SG; a++)
			for (let i = 0; i < n - 1; i++) {
				const k = o + a * n + i;
				for (const [A, B, D] of [
					[k, k + 1, k + n],
					[k + 1, k + n + 1, k + n],
				]) {
					const v = (q, j) => P[q * 3 + j],
						e = [0, 1, 2].map(j => v(B, j) - v(A, j)),
						f = [0, 1, 2].map(j => v(D, j) - v(A, j)),
						d =
							(e[1] * f[2] - e[2] * f[1]) * N[A * 3] +
							(e[2] * f[0] - e[0] * f[2]) * N[A * 3 + 1] +
							(e[0] * f[1] - e[1] * f[0]) * N[A * 3 + 2] +
							(e[1] * f[2] - e[2] * f[1]) * Math.sign(P[A * 3]) * kind * 0.5;
					I.push(...(d > 0 ? [A, B, D] : [A, D, B]));
				}
			}
	};
	strip(tread, 0, 1);
	strip(side, 1, -1);
	strip(
		side.map(([x, R]) => [-x, R]),
		1,
		1
	);
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
	g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
	g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
	g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1));
	g.setIndex(I);
	return g;
}
// the wheels on Joe's own car: the stock Taycan design in gloss black. Five open windows with a slim spoke down each side, flat blades between them with two thin
// ribs running out to the rim, a dished centre and the bolts sunk into the stems.
// side is 1 for the right of the car and -1 for the left
function wheel(side) {
	const P = [],
		A = [],
		I = [],
		ss = (a, b, v) => T.smooth(a, b, v),
		TAU = Math.PI * 2,
		sec = TAU / 5;
	const face = q => T.mix(T.mix(0.0785, 0.1035, ss(0.062, 0.152, q)), 0.1125, ss(0.12, 0.27, q)),
		win = q => {
			if (q <= 0.0795 || q >= 0.266) return 0;
			const w = T.mix(0.0265, 0.0425, ss(0.095, 0.2, q));
			return (
				w *
				Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, 0.102 - q) / 0.0225, 2))) *
				Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, q - 0.253) / 0.013, 2)))
			);
		};
	const R = [
		0.04, 0.05, 0.06, 0.07, 0.0795, 0.0805, 0.083, 0.087, 0.093, 0.102, 0.112, 0.122, 0.132, 0.144, 0.158, 0.178,
		0.2, 0.222, 0.241, 0.253, 0.258, 0.2615, 0.264, 0.2655, 0.266, 0.273,
	];
	// a sheet of points becomes its own smooth patch, so every fold between patches stays crisp
	const sheet = (rows, cols, at) => {
		const o = P.length / 3;
		for (let i = 0; i < rows; i++)
			for (let j = 0; j < cols; j++) {
				const [x, y, z, a] = at(i, j);
				P.push(x * side, y, z);
				A.push(a);
			}
		for (let i = 0; i < rows - 1; i++)
			for (let j = 0; j < cols - 1; j++) {
				const k = o + i * cols + j;
				side > 0
					? I.push(k, k + 1, k + cols, k + 1, k + cols + 1, k + cols)
					: I.push(k, k + cols, k + 1, k + 1, k + cols, k + cols + 1);
			}
	};
	const section = q => {
		const L = (sec / 2 - Math.asin(Math.min(1, win(q) / q))) * q,
			sp = Math.min(0.0088, L * 0.3),
			c = Math.max(0.0044, Math.min(0.031, L - sp - 0.0052)),
			rb = 0.0036,
			out = 1 - ss(0.263, 0.273, q),
			d = ss(0.098, 0.15, q) * out,
			e = ss(0.122, 0.158, q) * out,
			wall = q > 0.0795 && q < 0.266 ? 0.044 : 0.003;
		return [
			[0, -wall, 0.12],
			[0, -0.0014 * out - 0.0004, 0.75],
			[0.0014, 0, 1],
			[sp - 0.0014, 0, 1],
			[sp, -0.0052 * d, 0.62],
			[L - c - rb, -0.005 * d, 0.66],
			[L - c - rb * 0.55, -0.005 * d + 0.004 * e, 0.98],
			[L - c + rb * 0.55, -0.005 * d + 0.004 * e, 0.98],
			[L - c + rb, -0.005 * d, 0.66],
			[L, -0.005 * d, 0.66],
		].map(([l, x, a]) => [(L - l) / q, x + face(q), a]);
	};
	const sc = R.map(section);
	for (let g = 0; g < 5; g++) {
		const mid = g * sec + sec / 2 + 0.1;
		for (const m of [1, -1])
			for (let j = 0; j < 9; j++)
				sheet(R.length, 2, (i, c) => {
					const n = m > 0 ? c : 1 - c,
						[t, x, a] = sc[i][j + n],
						q = R[i],
						w = mid + t * m;
					return [x, Math.cos(w) * q, Math.sin(w) * q, a];
				});
	}
	// turned parts: the dish behind the spokes and the centre cap
	const turn = (pr, n) => {
		for (let j = 0; j < pr.length - 1; j++)
			sheet(n + 1, 2, (i, c) => {
				const [q, x, a] = pr[j + 1 - c],
					w = (i / n) * TAU;
				return [x, Math.cos(w) * q, Math.sin(w) * q, a];
			});
	};
	turn(
		[
			[0.28, 0.115, 1],
			[0.274, 0.113, 1],
			[0.27, 0.1085, 0.8],
			[0.2645, 0.086, 0.25],
			[0.262, 0.015, 0.1],
		],
		48
	);
	turn(
		[
			[0.04, 0.077, 0.3],
			[0.0365, 0.08, 0.3],
			[0.0355, 0.103, 0.8],
			[0.034, 0.1062, 1],
			[0.0315, 0.1076, 1],
			[0.006, 0.109, 1],
		],
		28
	);
	turn(
		[
			[0.006, 0.109, 1],
			[0.0002, 0.109, 1],
		],
		28
	);
	for (let g = 0; g < 5; g++) {
		const w = g * sec + sec / 2 + 0.1,
			cy = Math.cos(w) * 0.058,
			cz = Math.sin(w) * 0.058,
			x0 = face(0.058),
			ring = (n, q0, x0_, a0, q1, x1, a1) =>
				sheet(n + 1, 2, (i, c) => {
					const v = (i / n) * TAU,
						q = c ? q0 : q1;
					return [c ? x0_ : x1, cy + Math.cos(v) * q, cz + Math.sin(v) * q, c ? a0 : a1];
				});
		ring(16, 0.0142, x0 + 0.0005, 0.8, 0.0124, x0 + 0.0022, 1);
		ring(16, 0.0124, x0 + 0.0022, 0.6, 0.0112, x0 + 0.0012, 0.02);
		ring(16, 0.0112, x0 + 0.0012, 0.02, 0.0002, x0 + 0.0012, 0.02);
		ring(6, 0.0076, x0 + 0.0012, 0.3, 0.0072, x0 + 0.0052, 0.9);
		ring(6, 0.0072, x0 + 0.0052, 0.9, 0.0002, x0 + 0.0052, 0.7);
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
	g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(A), 1));
	g.setIndex(I);
	g.computeVertexNormals();
	return g;
}
// the badge in the middle, cut from the same picture as the one on the bonnet
function capBadge(side) {
	const o = [
			[112, 26],
			[140, 34],
			[165, 49],
			[180, 82],
			[186, 140],
			[187, 214],
			[160, 236],
			[110, 243],
			[58, 237],
			[22, 214],
			[25, 140],
			[35, 82],
			[55, 49],
			[84, 34],
		],
		P = [],
		N = [],
		U_ = [],
		I = [],
		put = (u, v) => {
			P.push(0.1096 * side, (v - 135) / 4600, (-(u - 105) / 4600) * side);
			N.push(side, 0, 0);
			U_.push(u / 400, v / 400);
		};
	put(105, 135);
	for (const q of o) put(...q);
	for (let i = 0; i < o.length; i++) {
		const a = i + 1,
			b = ((i + 1) % o.length) + 1;
		I.push(0, a, b);
	}
	const g = new THREE.BufferGeometry(),
		f = (k, a, w) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), w));
	f('position', P, 3);
	f('normal', N, 3);
	f('uv', U_, 2);
	f(
		'ao',
		P.filter((_, i) => i % 3 === 0).map(() => 1),
		1
	);
	const e = (i, j) => P[I[i] * 3 + j],
		c = (e(1, 1) - e(0, 1)) * (e(2, 2) - e(0, 2)) - (e(1, 2) - e(0, 2)) * (e(2, 1) - e(0, 1));
	if (c * side < 0) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
	g.setIndex(I);
	return g;
}
// a turned metal ring where the wheel meets the rubber
function lip() {
	const g = new THREE.LatheGeometry(
		[
			[0.268, 0.112],
			[0.278, 0.121],
			[0.2855, 0.1235],
			[0.289, 0.119],
			[0.287, 0.11],
		].map(q => new THREE.Vector2(...q)),
		64
	);
	g.rotateZ(-Math.PI / 2);
	g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
	return g;
}
// what stands around the car, as the lacquer sees it: a gold horizon under the sun, and the lit walls of code opposite
const around = Fn(([nw]) => {
	const V = normalize(cameraPosition.sub(positionWorld)),
		R = reflect(V.negate(), nw).toVar(),
		f = pow(clamp(dot(nw, V), 0, 1).oneMinus(), 5)
			.mul(0.94)
			.add(0.05),
		h = normalize(R.xz.add(1e-4)),
		sn = normalize(U.dawn.xz),
		to = pow(max(dot(h, sn), 0), 2.5).toVar();
	// a jagged skyline sliding past along the lacquer, so the light on it has an edge
	const az = h.x.mul(0.9).add(h.y.mul(0.35)),
		line = texture(assets.noise, vec2(az.mul(0.42).add(positionWorld.z.mul(0.0035)), 0.37))
			.y.mul(0.26)
			.add(texture(assets.noise, vec2(az.mul(1.9).add(positionWorld.z.mul(0.011)), 0.81)).z.mul(0.07))
			.toVar(),
		sky = smoothstep(line, line.add(0.018), R.y).toVar();
	const warm = vec3(2.1, 1.02, 0.42)
			.mul(sky.mul(0.85).add(0.15))
			.mul(exp(abs(R.y.sub(0.07)).mul(-8)))
			.mul(to)
			.mul(U.night.mul(-0.95).add(1))
			.mul(U.rain.mul(-0.75).add(1)),
		g = step(0.93, fract(R.y.mul(15)))
			.add(step(0.95, fract(h.x.mul(11))))
			.mul(0.9),
		cool = vec3(0.05, 0.3, 0.95)
			.mul(exp(abs(R.y.sub(0.26)).mul(-4.2)))
			.mul(to.oneMinus())
			.mul(U.ruin.mul(0.8).add(0.25))
			.mul(g.add(0.75))
			.mul(step(0, R.y));
	const back = smoothstep(0.15, 0.95, R.z)
			.mul(exp(abs(R.y.sub(0.16)).mul(-3)))
			.mul(U.night.mul(-0.4).add(1)),
		wall = vec3(0.05, 0.34, 1.05).mul(back).mul(g.mul(1.1).add(0.55)).mul(0.16).mul(step(-0.05, R.y));
	const day = vec3(0.05, 0.42, 0.8)
		.mul(sky)
		.mul(exp(max(R.y.sub(line), 0).mul(-2.6)))
		.mul(U.night.mul(-0.93).add(1))
		.mul(U.rain.mul(-0.35).add(1))
		.mul(f.mul(0.9).add(0.035));
	return warm.add(cool).mul(f).add(day).add(wall).mul(U.out.oneMinus());
});
export async function makeCar() {
	const [g, crest, trT, sdT, bdT] = await Promise.all([
		model('car'),
		tex('crest', 1),
		tex('tread', 0),
		tex('side', 0),
		tex('beads', 0),
	]);
	crest.flipY = false;
	const root = new THREE.Group(),
		body = new THREE.Group();
	root.add(body);
	const N = assets.noise,
		p = positionGeometry,
		occ = attribute('ao', 'float');
	const dust = clamp(
			smoothstep(0.75, 0.05, p.y)
				.mul(0.75)
				.add(texture(N, p.xz.add(p.y).mul(0.55)).z.sub(0.35))
				.mul(C.dirt.mul(1.7)),
			0,
			0.85
		),
		grime = vec3(0.115, 0.098, 0.088);
	// rain on the bodywork: beads that sit still, and a second set that runs back along the car as it moves
	const rain = Fn(([n]) => {
		const an = abs(n).toVar(),
			top = an.y.greaterThan(0.6),
			sd = an.x.greaterThan(an.z),
			q = select(top, p.xz, select(sd, p.zy, p.xy)).toVar(),
			a = texture(bdT, q.mul(1.55)),
			run = select(
				top,
				vec2(0, C.flow.negate()),
				select(sd, vec2(C.flow.negate(), U.time.mul(0.05)), vec2(0, U.time.mul(0.09)))
			),
			b = texture(
				bdT,
				q
					.mul(select(top, vec2(1.9, 0.7), select(sd, vec2(0.7, 1.8), vec2(2.0, 0.8))))
					.add(run)
					.add(0.37)
			).toVar(),
			w = C.wet.oneMinus();
		const ka = smoothstep(w, w.add(0.12), a.z).mul(step(0.04, a.z)),
			kb = smoothstep(w.add(0.18), w.add(0.34), b.z).mul(step(0.04, b.z)),
			s = a.xy.mul(2).sub(1).mul(ka).add(b.xy.mul(2).sub(1).mul(kb).mul(0.8)).toVar();
		return vec4(select(top, vec3(s.x, 0, s.y), select(sd, vec3(0, s.y, s.x), vec3(s.x, s.y, 0))), max(ka, kb));
	});
	// paint, carbon and glass all wear the same water and see the same surroundings
	const wetCoat = (m, k = 1, glow = 1) => {
		const w = varying(vec4(0)),
			W_ = rain(normalGeometry).toVar(),
			n = normalize(normalGeometry.add(W_.xyz.mul(1.5 * k)));
		m.clearcoatNormalNode = transformNormalToView(n);
		m.normalNode = transformNormalToView(normalize(normalGeometry.add(W_.xyz.mul(0.7 * k))));
		if (m.colorNode) m.colorNode = m.colorNode.mul(W_.w.mul(-0.22).add(1));
		if (m.roughnessNode) m.roughnessNode = mix(m.roughnessNode, float(0.08), W_.w.mul(0.7));
		m.emissiveNode = around(normalize(normalWorldGeometry))
			.mul(glow)
			.add(
				vec3(0.5, 0.55, 0.62)
					.mul(W_.w)
					.mul(pow(max(W_.xyz.dot(vec3(-0.35, 0.5, -0.5)), 0), 2))
					.mul(0.9)
					.mul(U.night.mul(-0.8).add(1))
			);
		return W_;
	};
	const phys = (o, f) => {
		const m = new THREE.MeshPhysicalNodeMaterial(o);
		m.aoNode = occ;
		f && f(m);
		return m;
	};
	// ao also darkens the base a little, so shut lines and vents read in direct sun
	const dirty = (m, c, r, k = 1) => {
		const d = dust.mul(k);
		m.colorNode = mix(vec3(c), grime, d).mul(occ.mul(0.45).add(0.55));
		m.roughnessNode = mix(float(r), float(0.92), d);
		if (m.clearcoat) m.clearcoatNode = float(m.clearcoat).mul(d.mul(1.1).oneMinus().max(0));
	};
	// twill weave, faded out before it can shimmer
	const wz = p.z.sub(p.y),
		w = vec2(p.x.add(wz), p.x.sub(wz)).mul(64),
		aa = clamp(fwidth(w.x).mul(1.3).oneMinus(), 0, 1),
		a = step(0.5, fract(w.x.mul(0.5))),
		b = step(0.5, fract(w.y.mul(0.5))),
		tw = a.mul(b).add(a.oneMinus().mul(b.oneMinus()));
	const NV = clamp(dot(normalize(normalWorldGeometry), normalize(cameraPosition.sub(positionWorld))), 0, 1),
		carbon = mix(vec3(0.007, 0.0085, 0.0105), vec3(0.056, 0.068, 0.084), mix(float(0.42), tw, aa)),
		deep = new THREE.Color('#007ce6'),
		lit = new THREE.Color('#0388f2'),
		hN = q => texture(N, q).level(0);
	// where the body has been pushed in, and by how much
	const crush = Fn(([p]) => {
		const H = C.hits,
			q = p.toVar(),
			a = hN(vec2(p.z.mul(0.21), p.y.mul(0.33))).toVar(),
			b = hN(vec2(p.x.mul(0.27).add(0.4), p.y.mul(0.3))).toVar(),
			s = smoothstep(0.55, 0.92, abs(p.x))
				.mul(select(p.x.greaterThan(0), H.y, H.x))
				.mul(smoothstep(0.36, 0.62, a.z));
		q.x.subAssign(p.x.sign().mul(s).mul(0.11));
		const f = smoothstep(-1.65, -2.4, p.z).mul(H.z),
			r = smoothstep(1.75, 2.4, p.z).mul(H.w);
		q.z.addAssign(f.mul(b.z.mul(0.2).add(0.02)).sub(r.mul(b.x.mul(0.2).add(0.02))));
		q.y.addAssign(
			f
				.mul(b.y.sub(0.5))
				.mul(0.1)
				.sub(r.mul(b.y.sub(0.5)).mul(0.08))
		);
		// the back bumper, torn off its clips at one end
		const e = smoothstep(1.98, 2.16, p.z)
			.mul(smoothstep(0.64, 0.53, p.y))
			.mul(smoothstep(0.75, -0.95, p.x))
			.mul(C.hang);
		q.y.subAssign(e.mul(0.19));
		q.z.addAssign(e.mul(0.1));
		return q;
	});
	// scrapes: long streaks down the flanks, short ones across the ends. x: paint gone, y: how deep the dent is here
	const scar = Fn(([p, n]) => {
			const H = C.hits,
				sd = select(p.x.greaterThan(0), H.y, H.x).mul(smoothstep(0.45, 0.75, abs(n.x))),
				en = select(
					p.z.lessThan(0),
					H.z.mul(smoothstep(-1.2, -2.2, p.z)),
					H.w.mul(smoothstep(1.4, 2.2, p.z))
				).mul(smoothstep(0.35, 0.65, abs(n.z))),
				k = max(sd, en).toVar();
			const u1 = select(sd.greaterThan(en), vec2(p.z.mul(0.1), p.y.mul(1.9)), vec2(p.x.mul(0.22), p.y.mul(1.7))),
				t = texture(N, u1)
					.z.mul(0.62)
					.add(texture(N, u1.mul(vec2(3.1, 2.7)).add(0.3)).z.mul(0.38))
					.toVar(),
				band = smoothstep(0.2, 0.34, p.y).mul(smoothstep(1.02, 0.8, p.y));
			return vec3(
				smoothstep(k.mul(-0.42).add(0.8), k.mul(-0.42).add(0.84), t).mul(band).mul(step(0.03, k)),
				k.mul(band),
				t
			);
		}),
		scars = Fn(([p, n]) => {
			const o = vec4(0).toVar();
			If(dot(C.hits, vec4(1)).greaterThan(0.02), () => {
				const s = scar(p, n).toVar();
				o.assign(vec4(s, texture(N, vec2(p.z.mul(0.21).add(p.x.mul(0.27)), p.y.mul(0.33))).x));
			});
			return o;
		});
	// cracks run out from where the glass was hit, further the worse it gets
	const cracks = (() => {
		const c = document.createElement('canvas'),
			S = (c.width = c.height = 512),
			x = c.getContext('2d'),
			r = T.rand(17);
		x.fillStyle = '#000';
		x.fillRect(0, 0, S, S);
		x.globalCompositeOperation = 'lighter';
		for (const [cx, cy] of [
			[150, 170],
			[370, 330],
			[110, 430],
			[420, 90],
		]) {
			const arms = 15;
			for (let a = 0; a < arms; a++) {
				let an = (a / arms) * 6.283 + r() * 0.3,
					X = cx,
					Y = cy,
					D = 0;
				const L = 90 + r() * 120;
				while (D < L) {
					const st = 7 + r() * 12,
						nx = X + Math.cos(an) * st,
						ny = Y + Math.sin(an) * st,
						g = Math.round(255 * (1 - D / 215));
					x.strokeStyle = `rgb(255,${g},0)`;
					x.lineWidth = 1.5 - D / 260;
					x.beginPath();
					x.moveTo(X, Y);
					x.lineTo(nx, ny);
					x.stroke();
					X = nx;
					Y = ny;
					D += st;
					an += (r() - 0.5) * 0.55;
				}
			}
			for (const R of [16, 34, 58]) {
				x.strokeStyle = `rgb(200,${Math.round(255 * (1 - R / 215))},0)`;
				x.lineWidth = 1;
				x.beginPath();
				for (let a = 0; a <= arms; a++) {
					const an = (a / arms) * 6.283,
						q = R * (0.8 + r() * 0.4),
						A_ = [cx + Math.cos(an) * q, cy + Math.sin(an) * q];
					a ? x.lineTo(...A_) : x.moveTo(...A_);
				}
				x.stroke();
			}
		}
		const t = new THREE.CanvasTexture(c);
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.anisotropy = 4;
		return t;
	})();
	const coat = { clearcoat: 1, clearcoatRoughness: 0.035 },
		dark = vec3(0.012, 0.0125, 0.0135);
	const v3 = c => uniform(c.isColor ? new THREE.Vector3(c.r, c.g, c.b) : new THREE.Vector3(...c)),
		num = v => uniform(v);
	// the four door handles, drawn in gloss black. They are part of the painted shell, too rough at the edges to cut out, so the paint itself knows where they are
	const handles = (() => {
		const bar = (z, y, rise) => {
				const q = vec2(p.z.sub(z), p.y.sub(y).sub(p.z.sub(z).mul(rise))),
					h = abs(q).sub(vec2(0.097, 0.015).sub(0.0085));
				return length(max(h, 0)).add(max(h.x, h.y).min(0)).sub(0.0085);
			},
			d = bar(0.079, 0.8545, 0.02).min(bar(0.974, 0.8815, 0.02)),
			w = fwidth(p.y).add(fwidth(p.z)).mul(0.5).max(0.0004);
		return smoothstep(w, w.negate(), d).mul(step(0.9, abs(p.x)));
	})();
	const lacquer = ({
		grip = 0,
		a = [0, 0, 0],
		b = a,
		weave = 0,
		rough = 0.3,
		metal = 0,
		dirt = 1,
		coat = 1,
		coatRough = 0.035,
		bead = 1,
		glow = 1,
		hue = 0,
		neon = 0,
	}) =>
		phys({ clearcoat: coat, clearcoatRoughness: coatRough, metalness: metal }, m => {
			m.outputNode = vec4(output.rgb.min(5.5), output.a); /* one bright glint must not flood the whole picture */
			const d = dust.mul(num(dirt)).toVar(),
				W_ = rain(normalGeometry).toVar(),
				k = num(bead),
				ua = v3(a),
				ub = v3(b),
				uw = num(weave),
				ut = uniform(new THREE.Vector3(0.35, 1.42, 1)),
				us = uniform(new THREE.Vector3(0.12, 0.8, 1.2)),
				un = num(neon),
				gm = handles.mul(num(grip)).toVar(),
				base = mix(mix(mix(ua, ub, pow(NV, 1.4)), carbon, uw), vec3(0.004), gm).toVar();
			m.userData.skin = { a: ua, b: ub, weave: uw, fill: ut, see: us, neon: un };
			const sc = scars(p, normalGeometry).toVar(),
				raw = mix(vec3(0.09, 0.092, 0.1), vec3(0.46, 0.47, 0.49), smoothstep(0.8, 0.9, sc.z));
			m.colorNode = mix(mix(base.mul(mix(vec3(1), C.sun, uw.oneMinus())), grime, d), raw, sc.x)
				.mul(occ.mul(0.45).add(0.55))
				.mul(W_.w.mul(-0.22).add(1));
			m.specularIntensityNode = mix(C.haze, float(1), uw);
			m.roughnessNode = mix(
				mix(mix(mix(num(rough), float(0.12), gm), float(0.92), d), float(0.52), sc.x),
				float(0.08),
				W_.w.mul(0.7)
			);
			m.clearcoatNode = num(coat).mul(d.mul(1.1).oneMinus().max(0)).mul(sc.x.oneMinus());
			const dn = vec3(sc.w.sub(0.5), sc.z.sub(0.5), sc.w.sub(sc.z)).mul(sc.y).mul(1.6);
			m.clearcoatNormalNode = transformNormalToView(
				normalize(normalGeometry.add(dn).add(W_.xyz.mul(k.mul(1.5))))
			);
			m.normalNode = transformNormalToView(normalize(normalGeometry.add(dn).add(W_.xyz.mul(k.mul(0.7)))));
			const sees = around(normalize(normalWorldGeometry)).toVar(),
				fill = base
					.mul(ut)
					.mul(un)
					.mul(
						mix(1, 2.3, smoothstep(-0.1, 0.75, normalWorldGeometry.z)).mul(
							mix(0.42, 1.12, smoothstep(-0.75, 0.55, normalWorldGeometry.y))
						)
					)
					.mul(d.oneMinus())
					.mul(sc.x.oneMinus())
					.mul(occ)
					.mul(U.night.mul(-0.72).add(1))
					.mul(U.out.mul(-0.8).add(1)); // carbon mirrors its surroundings in grey, and the wrap keeps its blue even on the shaded side
			m.emissiveNode = mix(sees, vec3(sees.dot(vec3(0.3, 0.5, 0.2))), max(uw.mul(0.8), gm.mul(0.6)))
				.mul(mix(vec3(1), us, num(hue).mul(gm.oneMinus())))
				.mul(mix(num(glow), float(1), gm))
				.add(fill)
				.add(
					vec3(0.5, 0.55, 0.62)
						.mul(W_.w)
						.mul(pow(max(W_.xyz.dot(vec3(-0.35, 0.5, -0.5)), 0), 2))
						.mul(0.9)
						.mul(U.night.mul(-0.8).add(1))
				);
		});
	// every plain part of the car is this one material with different numbers in it. A phone takes about a third of a second to prepare each new shader,
	// so sharing matters far more than the few sums it wastes. dent: moves with the bodywork. edge: dark in the recesses, bright on the ridges
	const part = ({
		c = [1, 1, 1],
		rough = 0.5,
		met = 0,
		coat = 0.001,
		cr = 0.1,
		spec = 1,
		dirt = 0,
		glow = 0,
		ao = 0,
		edge = 0,
		e = [0, 0, 0],
		beam = [0, 0, 0],
		stop = [0, 0, 0],
		dent = 0,
	}) =>
		phys({ clearcoat: coat, clearcoatRoughness: cr, metalness: met, specularIntensity: spec }, m => {
			const d = dust.mul(num(dirt)),
				up = mix(float(1), occ.mul(occ), num(edge)).toVar();
			m.colorNode = mix(v3(c), grime, d)
				.mul(mix(float(1), occ.mul(0.45).add(0.55), num(ao)))
				.mul(up.mul(0.84).add(0.16));
			m.roughnessNode = mix(num(rough), float(0.92), d);
			m.emissiveNode = around(normalize(normalWorldGeometry))
				.mul(num(glow))
				.mul(up.mul(0.95).add(0.05))
				.add(v3(e))
				.add(v3(beam).mul(C.beam))
				.add(v3(stop).mul(C.brake.mul(2).add(0.9)));
			m.positionNode = mix(positionLocal, crush(positionLocal), num(dent));
		});
	const hex = h => new THREE.Color(h);
	const mats = {
		/* a solid gloss wrap: no metal in it, one blue all over and a clear coat on top */ paint: lacquer({
			grip: 1,
			a: deep,
			b: lit,
			rough: 0.46,
			metal: 0,
			coatRough: 0.02,
			hue: 1,
			glow: 1.9,
			neon: 0.2,
		}),
		hood: lacquer({ weave: 1, rough: 0.38, dirt: 0.5 }),
		roof: lacquer({ weave: 1, rough: 0.36, dirt: 0.5 }),
		cap: lacquer({ weave: 1, rough: 0.34, dirt: 0.5 }),
		black: lacquer({ a: [0.012, 0.0125, 0.0135], rough: 0.42, coat: 0.35, coatRough: 0.2, bead: 0.8, glow: 0.45 }),
		gloss: lacquer({ a: [0.004, 0.004, 0.004], rough: 0.16, dirt: 0.4 }),
		glass: phys(
			{
				color: 0x050709,
				roughness: 0.03,
				clearcoat: 1,
				clearcoatRoughness: 0.02,
				transparent: true,
				opacity: 0.74,
			},
			m => {
				m.aoNode = null;
				m.roughnessNode = float(0.03);
				const w = wetCoat(m, 1.1, 1.15);
				const cr = texture(cracks, vec2(p.x.mul(0.46).add(0.5), p.z.mul(0.42).add(p.y.mul(0.6)))),
					on = step(C.glass.oneMinus(), cr.g)
						.mul(smoothstep(0.25, 0.7, cr.r))
						.mul(step(0.02, C.glass))
						.toVar();
				m.colorNode = mix(vec3(0.004, 0.0055, 0.007), vec3(0.62, 0.68, 0.72), on);
				m.roughnessNode = mix(float(0.03), float(0.6), on);
				m.emissiveNode = m.emissiveNode.add(vec3(0.16, 0.19, 0.22).mul(on).mul(U.night.mul(-0.7).add(1)));
				m.opacityNode = max(max(float(0.76), w.w.mul(0.92)), on.mul(0.97));
			}
		),
		lens: phys({ color: 0x0a0c0e, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.32 }, m => {
			m.aoNode = null;
		}),
		inner: part({ c: [0.022, 0.021, 0.022], rough: 0.8, ao: 1, dent: 1 }),
		mirror: part({ met: 1, rough: 0.03, dent: 1 }),
		lamp: part({ c: hex(0x3a3d42), met: 0.8, rough: 0.3, dent: 1 }),
		letters: part({ c: [0.75, 0.75, 0.75], rough: 0.3, e: [0.5, 0.02, 0.02], dent: 1 }),
		crest: phys({ metalness: 0.5, roughness: 0.35, map: crest }),
		head: part({ c: hex(0x222222), rough: 0.2, beam: [10.5, 12.6, 15], dent: 1 }),
		tail: part({ c: hex(0x200204), rough: 0.2, stop: [2.6, 0.014, 0.009], dent: 1 }),
		rim: part({
			c: [0.017, 0.0185, 0.0215],
			rough: 0.3,
			coat: 0.9,
			cr: 0.1,
			spec: 0.6,
			dirt: 0.5,
			glow: 1.7,
			ao: 1,
			edge: 1,
		}),
		rim2: part({
			c: [0.006, 0.007, 0.009],
			rough: 0.4,
			coat: 0.22,
			cr: 0.16,
			spec: 0.35,
			dirt: 0.5,
			glow: 0.2,
			ao: 1,
		}),
		disc: part({ c: hex(0x4a4e54), met: 1, rough: 0.46 }),
		pad0: part({ c: hex(0x1a1a1c), met: 0.6, rough: 0.5 }),
		pad: part({ c: [0.62, 0.006, 0.008], rough: 0.35, coat: 0.6 }),
		lip: part({ c: hex(0x101215), rough: 0.36, spec: 0.5 }),
		trim: part({ c: [0.034, 0.036, 0.04], rough: 0.5, spec: 0.5 }),
		led: part({ c: [0.02, 0.015, 0.01], e: [3.4, 2.0, 0.85] }),
		duct: part({ c: [0.003, 0.0032, 0.0036], rough: 0.5, spec: 0.22, ao: 1, dent: 1 }),
		tyre: (() => {
			const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, specularIntensity: 0.35 }),
				k = attribute('kind', 'float'),
				a = texture(trT, uv()),
				b = texture(sdT, uv()),
				t = mix(a, b, step(0.5, k)).toVar(),
				n = normalGeometry,
				T_ = normalize(vec3(0, p.z.negate(), p.y)),
				B = cross(n, T_),
				s = t.xy.mul(2).sub(1),
				w = smoothstep(0.35, 1, C.wet);
			m.normalNode = transformNormalToView(normalize(n.add(T_.mul(s.x)).add(B.mul(s.y))));
			const dustT = texture(N, vec2(p.y, p.z).mul(1.7)).z;
			m.colorNode = mix(
				mix(vec3(0.015, 0.018, 0.022), vec3(0.01, 0.0122, 0.0152), step(0.5, k)),
				vec3(0.032, 0.035, 0.038),
				dustT.mul(0.35).mul(w.oneMinus())
			).mul(t.z.mul(1.15).add(0.12));
			m.roughnessNode = mix(float(0.8), float(0.46), w.mul(t.z));
			m.aoNode = t.z;
			return m;
		})(),
	};
	for (const k in mats) codeify(mats[k]);
	for (const k of ['paint', 'hood', 'roof', 'cap', 'black', 'gloss', 'glass', 'lens', 'crest'])
		mats[k].positionNode = crush(positionLocal);
	for (const k in mats) mats[k].positionNode = tug(mats[k].positionNode ?? positionLocal);
	// plain float buffers, with the baked occlusion moved out of vertex colour
	const own = o => {
		const q = new THREE.BufferGeometry(),
			s = o.geometry.attributes,
			n = s.position.count,
			v = new THREE.Vector3(),
			P = new Float32Array(n * 3),
			M = new Float32Array(n * 3),
			A = new Float32Array(n);
		for (let i = 0; i < n; i++) {
			v.fromBufferAttribute(s.position, i)
				.applyMatrix4(o.matrixWorld)
				.toArray(P, i * 3);
			v.fromBufferAttribute(s.normal, i)
				.normalize()
				.toArray(M, i * 3);
			A[i] = s.color.getX(i);
		}
		q.setAttribute('position', new THREE.BufferAttribute(P, 3));
		q.setAttribute('normal', new THREE.BufferAttribute(M, 3));
		q.setAttribute('ao', new THREE.BufferAttribute(A, 1));
		if (s.uv) {
			const U2 = new Float32Array(n * 2);
			for (let i = 0; i < n; i++) {
				U2[i * 2] = s.uv.getX(i);
				U2[i * 2 + 1] = s.uv.getY(i);
			}
			q.setAttribute('uv', new THREE.BufferAttribute(U2, 2));
		}
		q.setIndex(o.geometry.index);
		return q;
	};
	const parts = {},
		wheels = { L: [], R: [] };
	g.scene.updateMatrixWorld(true);
	g.scene.traverse(o => {
		if (!o.isMesh) return;
		const q = own(o),
			m = /^w([LR])_(.+)/.exec(o.name);
		if (m) {
			if (m[2] === 'disc') {
				const I = q.index.array,
					P = q.attributes.position,
					far = [],
					near = [];
				for (let i = 0; i < I.length; i += 3)
					(Math.hypot(P.getY(I[i]), P.getZ(I[i])) > 0.19 ? far : near).push(I[i], I[i + 1], I[i + 2]);
				const b = q.clone();
				b.setIndex(far);
				q.setIndex(near);
				wheels[m[1]].push(['rim2', b]);
			}
			wheels[m[1]].push([m[2], q]);
			return;
		}
		if (/inner|gloss|black/.test(o.name)) tuck(q, o.name === 'inner');
		const me = new THREE.Mesh(q, mats[o.name]);
		me.castShadow = (window.__phone ? /paint|roof|black/ : /paint|hood|roof|black|gloss|glass|cap/).test(o.name);
		me.receiveShadow = !/glass|lens/.test(o.name);
		if (/glass|lens/.test(o.name)) me.renderOrder = 2;
		parts[o.name] = me;
		body.add(me);
	});
	for (const q of vents()) {
		const me = new THREE.Mesh(q, mats.duct);
		me.receiveShadow = true;
		body.add(me);
	}
	{
		const me = new THREE.Mesh(bootLip(), mats.hood);
		me.castShadow = !window.__phone;
		me.receiveShadow = true;
		body.add(me);
	}
	for (const [k, v] of [
		['L', -1],
		['R', 1],
	])
		wheels[k].push(['rim', wheel(v)], ['crest', capBadge(v)]);
	const tg = tyre(),
		lg = lip(),
		W = [],
		bm = new THREE.MeshStandardNodeMaterial({
			transparent: true,
			depthWrite: false,
			metalness: 0.7,
			roughness: 0.4,
			side: THREE.DoubleSide,
		}),
		br = uv().sub(0.5).mul(2).length();
	bm.colorNode = mix(vec3(0.008), vec3(0.024, 0.027, 0.032), smoothstep(0.25, 0.95, br));
	bm.opacityNode = smoothstep(1, 0.97, br)
		.mul(smoothstep(0.1, 0.35, br))
		.mul(C.blur);
	const bg = new THREE.CircleGeometry(0.272, 40);
	bg.rotateY(Math.PI / 2);
	for (const [x, z, s, st] of [
		[-AXLE.x, AXLE.f, 'L', 1],
		[AXLE.x, AXLE.f, 'R', 1],
		[-AXLE.x, AXLE.r, 'L', 0],
		[AXLE.x, AXLE.r, 'R', 0],
	]) {
		const hub = new THREE.Group(),
			spin = new THREE.Group();
		hub.position.set(x, AXLE.y, z);
		hub.add(spin);
		root.add(hub);
		for (const [k, q] of wheels[s]) {
			const me = new THREE.Mesh(q, mats[k]);
			me.castShadow = k === 'rim' && !window.__phone;
			me.receiveShadow = true;
			(/pad/.test(k) ? hub : spin).add(me);
		}
		const t = new THREE.Mesh(tg, mats.tyre);
		t.castShadow = t.receiveShadow = true;
		spin.add(t);
		{
			const o = new THREE.Mesh(lg, mats.lip);
			o.scale.x = Math.sign(x);
			o.receiveShadow = true;
			spin.add(o);
			const f = new THREE.Mesh(bg, bm);
			f.position.x = Math.sign(x) * 0.117;
			f.renderOrder = 1;
			hub.add(f);
		}
		W.push({ hub, spin, steer: st, y: AXLE.y, x, z });
	}
	// soft contact shadow
	const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x000000 });
	const q = uv().sub(0.5).mul(vec2(3.6, 6.8)),
		under = length(max(abs(q).sub(vec2(0.72, 2.05)), 0)),
		tyreD = length(max(abs(abs(q).sub(vec2(0.86, 1.45))).sub(vec2(0.09, 0.1)), 0));
	sm.opacityNode = max(exp(under.mul(under).mul(-7.5)).mul(0.94), exp(tyreD.mul(-9)).mul(0.97)).mul(
		smoothstep(1.8, 1.4, abs(q.x))
	);
	const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 6.8), sm);
	blob.rotation.x = -Math.PI / 2;
	blob.position.y = 0.03;
	blob.renderOrder = 1;
	root.add(blob);
	// headlights
	const spot = new THREE.SpotLight(0xdfeaff, 900, 130, 0.46, 0.75, 1.6);
	spot.position.set(0, 0.75, -2.5);
	spot.target.position.set(0, -1.2, -26);
	root.add(spot, spot.target);
	// tail lamps on the tarmac
	const gm = new THREE.MeshBasicNodeMaterial({
		transparent: true,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		fog: false,
	});
	{
		const g = uv().sub(vec2(0.5, 0.82)).mul(vec2(2.1, 1.3));
		gm.colorNode = vec3(0.1, 0.004, 0.003)
			.mul(smoothstep(1, 0, g.length()).pow(2))
			.mul(smoothstep(1, 0.84, uv().y))
			.mul(smoothstep(0.5, 0.16, abs(uv().x.sub(0.5))))
			.mul(smoothstep(0, 0.35, uv().y))
			.mul(C.brake.mul(1.9).add(0.35));
	}
	const glow = new THREE.Mesh(new THREE.PlaneGeometry(5, 5.5), gm);
	glow.rotation.x = -Math.PI / 2;
	glow.position.set(0, 0.05, 4.9);
	glow.renderOrder = 1;
	root.add(glow);
	// the light that comes on when the door opens: over the seat, and across the road beside it
	const lampK = uniform(0),
		lm = new THREE.MeshBasicNodeMaterial({
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			fog: false,
			side: THREE.DoubleSide,
		}),
		lq = uv().sub(0.5).mul(2).length();
	lm.colorNode = vec3(1.0, 0.62, 0.27)
		.mul(smoothstep(1, 0, lq).pow(1.7))
		.mul(lampK);
	const shine = new THREE.Group();
	{
		const a = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.0), lm),
			b = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.2), lm);
		a.rotation.x = -Math.PI / 2;
		a.position.set(-1.62, 0.035, -0.12);
		b.rotation.y = -Math.PI / 2;
		b.position.set(-0.3, 0.72, -0.12);
		a.renderOrder = b.renderOrder = 2;
		shine.add(a, b);
	}
	shine.visible = false;
	body.add(shine);
	return {
		root,
		shine: k => {
			shine.visible = k > 0.001;
			lampK.value = k * 0.42;
		},
		body,
		W,
		blob,
		glow,
		spot,
		mats,
		door: doorOf(body, parts, mats),
	};
}

// put a different wrap on the car. Nothing is rebuilt: the paint is the same shader with other numbers in it
const JOE = { a: '#007ce6', b: '#0388f2', fill: [0.35, 1.42, 1], see: [0.12, 0.8, 1.2], neon: 0.2, weave: 0 };
export function dress(car, w) {
	const k = car.mats.paint.userData.skin,
		q = { ...JOE, ...w },
		set = (u, h) => {
			const c = new THREE.Color(h);
			u.value.set(c.r, c.g, c.b);
		};
	set(k.a, q.a);
	set(k.b, q.b);
	k.fill.value.set(...q.fill);
	k.see.value.set(...q.see);
	k.neon.value = q.weave ? 0 : q.neon;
	k.weave.value = q.weave || 0;
	C.base = q.code || 0;
}
const F = new THREE.Vector3(),
	M = new THREE.Matrix4(),
	v1 = new THREE.Vector3(),
	v2 = new THREE.Vector3(),
	up = new THREE.Vector3();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/* Handling. The car has a course (where it is going) and a slide angle on top (where it points).
   Steering bends the course directly, limited only by grip, so the nose always answers.
   Drifting opens the slide angle and holds it where the stick asks, so it can never spin out. */
export class Drive {
	constructor() {
		this.drain = 1;
		this.assist = 0.6;
		this.grav = 17;
		this.grip = 1;
		this.wet = 1;
		this.reset(12);
	}
	reset(d, b = 0) {
		T.calmed();
		if (!T.forkAt(d)) b = 0;
		const y = Math.atan(-T.roadSlope(d, b));
		Object.assign(this, {
			park: 0,
			ride: 0,
			rw: 0,
			b,
			d,
			x: T.roadX(d, b),
			z: -d,
			y: T.roadH(d, b),
			vx: 0,
			vz: 0,
			vy: 0,
			yaw: y,
			chi: y,
			beta: 0,
			s: 0,
			om: 0,
			D: 0,
			steer: 0,
			air: false,
			airT: 0,
			peak: 0,
			fall: 0,
			cell: false,
			charge: 1,
			idle: 0,
			spent: false,
			boosting: false,
			slip: 0,
			speed: 0,
			vf: 0,
			bp: 0,
			br: 0,
			bpv: 0,
			brv: 0,
			bh: 0,
			bhv: 0,
			spin: 0,
			off: 0,
			u: 0,
			safe: d,
			aid: 0,
			gy: T.roadH(d, b),
			falling: false,
			sv: 0,
			acc: 0,
			lat: 0,
			rail: 0,
			guide: false,
			free: 0,
			n: new THREE.Vector3(0, 1, 0),
			q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, y, 0)),
		});
	}
	launch(v) {
		this.s = v;
		this.vx = -Math.sin(this.chi) * v;
		this.vz = -Math.cos(this.chi) * v;
	}
	// which way the road is heading a moment from now, and how hard it bends
	help(d, v, b) {
		const f = q => {
				const k = T.forkAt(q) ? T.smooth(9, 16, Math.abs(T.apart(q))) : 1,
					m = (a, z) => T.mix((a + z) / 2, b ? z : a, k);
				return k === 1 ? g(q, b) : { c: m(g(q, 0).c, g(q, 1).c), y: m(g(q, 0).y, g(q, 1).y) };
			},
			g = (q, w) => ({ c: T.curve(q, 14, w), y: Math.atan(-T.roadSlope(q, w)) });
		return { c: f(d + v * 0.12).c, y: f(d + v * 0.1).y };
	}
	step(dt, inp, st, ev) {
		const G = (x, z) => (st.ground ? st.ground(x, -z) : T.solidAt(x, -z, st)),
			v = Math.abs(this.s),
			d0 = -this.z,
			b = (this.b = st.ground ? 0 : T.which(this.x, d0, this.b)),
			u = T.uOf(this.x, d0, b),
			a0 = this.s;
		// off the tarmac counts from the edge of whichever road is closer
		this.u = u;
		const over_ = b ? Math.min(Math.abs(u) + T.HALF - T.LANE, Math.abs(T.uOf(this.x, d0))) : Math.abs(u),
			off = (this.off = st.ground ? (st.off?.(this.x, this.z) ?? 0.4) : T.smooth(7.3, 9, over_));
		// stick: quick on, quicker off, so small corrections stay small
		const ds = inp.steer - this.steer;
		this.steer +=
			ds *
			Math.min(1, dt * (Math.abs(inp.steer) < Math.abs(this.steer) || inp.steer * this.steer < 0 ? 15 : 8.5));
		const st1 = this.steer;
		// the handbrake opens a slide; holding the stick into it keeps it alive
		const into = Math.abs(st1) > 0.35 && st1 * this.beta < 0;
		this.D +=
			((inp.drift && v > 11 ? 1 : 0) - this.D) *
			Math.min(1, dt * (inp.drift ? 6.5 : into && inp.gas ? 1.7 : 4.6));
		const D = this.D;
		this.free = Math.max(0, this.free - dt);
		if (!st.ground || st.tiny)
			this.cell = true; /* on the road there is always more boost coming. Out in the open the first piece has to be found */
		if (!this.cell) this.charge = 0;
		if (this.charge <= 0.01) this.spent = true;
		if (this.charge > 0.22 || (!inp.boost && this.charge > 0.05))
			this.spent = false; /* run dry, it comes back in bursts rather than stutters */
		this.boosting = (this.free > 0 || (inp.boost && !this.spent)) && this.s > 3;
		this.idle = this.boosting ? 0 : this.idle + dt;
		if ((!st.ground || st.tiny) && this.idle > 0.5) this.charge = Math.min(1, this.charge + dt * 0.11);
		if (this.boosting && this.free <= 0) this.charge = Math.max(0, this.charge - dt * 0.33 * this.drain);
		if (!this.air) {
			const top = this.boosting ? 96 : 77;
			let ac = 0;
			if (inp.gas)
				ac =
					(this.boosting ? 23 : 15.5) *
					inp.gas *
					Math.max(0, 1 - (this.s / top) ** 2) *
					(this.s < 0 ? 2 : 1) *
					(1 - D * 0.22);
			if (inp.brake) ac -= this.s > 0.5 ? 31 * inp.brake : this.s > -9 ? 8 * inp.brake : 0;
			if (!inp.gas && !inp.brake) ac -= this.s * 0.13;
			if (this.s > top) ac -= (this.s - top) * 0.8;
			ac -= off * this.s * 0.13 + Math.abs(this.om) * this.s * 0.035;
			this.s += ac * dt;
			const vv = Math.max(4, Math.abs(this.s)),
				cap = T.mix(32, 39, T.clamp(vv / 70)) * (1 + 0.5 * D) * (1 - 0.22 * off) * this.grip,
				rate = Math.min(cap / vv, vv * 0.235);
			let om = -st1 * rate * Math.sign(this.s || 1);
			// a little help with the bends. It carries part of each curve and lines the nose up as the stick comes off, but it never aims for the middle of
			// the road, gives way the moment you steer against it, and where the road splits it follows the line between the two, so the choice stays yours
			if (!st.ground && this.s > 8) {
				const h = this.help(d0, vv, b),
					e = T.clamp(wrap(h.y - this.chi), -0.35, 0.35),
					w = -h.c * vv,
					against = st1 * w > 0 ? T.smooth(0.08, 0.45, Math.abs(st1)) : 0,
					loose = 1 - T.smooth(0.06, 0.4, Math.abs(st1));
				const wide = e * u > 0 && !T.forkAt(d0) ? 1 + 1.2 * T.smooth(3.5, 6.5, Math.abs(u)) : 1,
					to = this.assist * (1 - 0.6 * D) * (1 - 0.5 * off) * (w * (1 - against) + e * 1.5 * loose * wide);
				this.aid += (T.clamp(to, -rate * 0.8, rate * 0.8) - this.aid) * Math.min(1, dt * 7);
				om = T.clamp(om + this.aid, -rate * 1.12, rate * 1.12);
			} else this.aid = 0;
			this.om += (om - this.om) * Math.min(1, dt * T.mix(12, 8, D));
			const bt = -st1 * (0.045 + 0.6 * D) * T.smooth(6, 20, vv);
			this.beta += (bt - this.beta) * Math.min(1, dt * T.mix(7.5, 4.6, D));
			if (this.s < 0) this.beta *= Math.exp(-dt * 9);
			if (D > 0.4 && Math.abs(this.beta) > 0.16)
				this.charge = Math.min(1, this.charge + dt * 0.24 * this.wet * (this.chain || 1));
			else if (!this.boosting && st.ground) this.charge = Math.min(1, this.charge + dt * 0.035);
		} else {
			this.om += (-st1 * (this.grav < 12 ? 0.8 : 0.35) - this.om) * Math.min(1, dt * 1.4);
			if (this.guide && !st.ground) {
				const e = wrap(Math.atan(-T.roadSlope(d0 + 6, b)) - this.chi);
				this.chi += e * Math.min(1, dt * 1.6) * (1 - Math.min(1, Math.abs(st1) * 2));
				this.sv += (T.clamp(u, b ? -3 : -4.5, b ? 3 : 4.5) - u) * dt * 14;
			}
		}
		this.chi += this.om * dt * (this.air ? (this.grav < 12 ? 0.8 : 0.55) : 1);
		this.yaw = this.chi + this.beta;
		this.vx = -Math.sin(this.chi) * this.s;
		this.vz = -Math.cos(this.chi) * this.s;
		this.x += (this.vx + this.sv) * dt;
		this.z += this.vz * dt;
		this.sv *= Math.exp(-dt * 3.4);
		// the edge of the drivable strip turns you back along the road rather than stopping you
		if (!st.ground) {
			const d = -this.z,
				L = T.limits(d, b),
				u2 = T.uOf(this.x, d, b),
				sd = Math.sign(u2),
				lim = L[sd < 0 ? 0 : 1],
				over = Math.abs(u2) - lim + (lim < 9 ? 2.2 : 2.0);
			if (over > 0 && this.s > 0) {
				const ry = Math.atan(-T.roadSlope(d, b)),
					e = wrap(ry - this.chi);
				if (e * sd > -0.02) {
					this.chi +=
						(e + sd * 0.06) *
						Math.min(
							1,
							dt * (1.6 + over * 4.5)
						); /* a rail leans you back along the road well before you touch it */
				}
				if (Math.abs(u2) > lim) {
					const hit = Math.abs(Math.sin(e)) * this.s;
					{
						const to = T.xOf(sd * lim, d, b) - this.x,
							ex = Math.abs(to);
						this.x += ex < 1.6 ? to : Math.sign(to) * Math.min(ex, dt * (16 + v * 0.5));
					} /* far outside, it is eased back rather than snapped */
					if (lim < 9 && hit > 3.2 && this.rail <= 0) {
						ev('scrape', Math.min(1, hit / 14), this.x + sd * 1.05, this.z);
						this.rail = 0.12;
					}
					this.s *= 1 - Math.min(0.03, hit * 0.0022);
				}
			}
		}
		this.rail -= dt;
		this.speed = Math.abs(this.s);
		this.vf = this.s;
		this.slip = Math.abs(this.beta) * this.speed * 0.55;
		this.acc += ((this.s - a0) / dt - this.acc) * Math.min(1, dt * 9);
		this.lat += (this.om * this.s - this.lat) * Math.min(1, dt * 8);
		// ground, sampled at four wheels. The wave from a landing is left out here and added at the end: it carries the car, but never throws it or changes how far it flies
		this.y -= this.ride;
		this.gy -= this.rw;
		const s2 = Math.sin(this.yaw),
			c2 = Math.cos(this.yaw),
			f2x = -s2,
			f2z = -c2,
			r2x = c2,
			r2z = -s2,
			w = [
				G(this.x + f2x * 1.48 - r2x * 0.85, this.z + f2z * 1.48 - r2z * 0.85),
				G(this.x + f2x * 1.48 + r2x * 0.85, this.z + f2z * 1.48 + r2z * 0.85),
				G(this.x - f2x * 1.43 - r2x * 0.85, this.z - f2z * 1.43 - r2z * 0.85),
				G(this.x - f2x * 1.43 + r2x * 0.85, this.z - f2z * 1.43 + r2z * 0.85),
			];
		const mxw = Math.max(...w);
		let sum = 0,
			c = 0;
		for (const h of w)
			if (h > mxw - 3) {
				sum += h;
				c++;
			}
		const g = c >= 2 ? sum / c : Math.min(...w);
		const gv = T.clamp((g - this.gy) / dt, -30, 26);
		this.gy = g;
		this.vy -= this.grav * dt;
		this.y += this.vy * dt;
		if (
			!st.ground &&
			!this.falling &&
			this.y - T.baseH(-this.z) < 1.1 &&
			T.holeAt(-this.z, T.uOf(this.x, -this.z), 0.74)
		) {
			this.falling = true;
			this.air = true;
			this.vy = -9;
			ev('hit', 1, this.x, this.z);
			this.s *= 0.22;
			this.vx *= 0.22;
			this.vz *= 0.22;
		}
		if (this.y <= g + 0.005 && !this.falling) {
			if (g - this.y > 1.8 && this.air && !st.ground) {
				this.falling = true;
				ev('hit', 1, this.x, this.z);
				this.s *= -0.12;
			} else {
				if (this.air) {
					const im = gv - this.vy;
					if (this.airT > 0.22) {
						this.fall = this.peak - g;
						ev('land', Math.min(1, im / 15));
						this.bhv -= Math.min(5, im * 0.36);
						this.bpv -= Math.min(0.8, im * 0.05);
					}
					this.airT = 0;
				}
				this.y = g;
				this.vy = T.clamp(gv, -14, 13);
				this.air = false;
			}
		} else if (st.ground && !this.air && this.y <= g + 0.1) {
			this.vy -= 4 * dt;
			this.y = Math.max(
				g,
				this.y - 1.2 * dt
			); /* over a crest: the springs reach for the ground, but nothing pins the car to it, so take it fast enough and it flies */
		} else if (this.y > g + (st.ground ? 0.1 : 0.16)) {
			if (!this.air) {
				this.peak = this.y;
				if (st.ground && this.vy > 1)
					this.vy = Math.min(14, this.vy * 1.12 + T.clamp((v - 30) * 0.035, 0, 1.2));
			}
			this.air = true;
			this.airT += dt;
			this.peak = Math.max(this.peak, this.y);
		} else if (!this.air && !this.falling) {
			this.y = g;
			this.vy = Math.min(this.vy, gv);
		}
		const d = (this.d = -this.z);
		if (
			!this.air &&
			!this.falling &&
			!T.gapDepth(d, this.u, b) &&
			!T.gapDepth(d + 5, this.u, b) &&
			!T.holeAt(d, this.u, 1.5)
		)
			this.safe = d;
		if (!st.ground && this.y < T.baseH(d) - 5) this.falling = true;
		if (this.falling && this.y < T.baseH(d) - 11) ev('fell');
		let rw = 0;
		{
			const at = (a, b) => T.jelly(this.x + f2x * a + r2x * b, -(this.z + f2z * a + r2z * b));
			if (T.RING[0].k || T.RING[1].k)
				[
					[1.48, -0.85],
					[1.48, 0.85],
					[-1.43, -0.85],
					[-1.43, 0.85],
				].forEach((q, i) => {
					const h = at(...q);
					w[i] += h;
					rw += h / 4;
				});
		}
		if (!this.air && !this.falling && c === 4) {
			const px = (w[1] + w[3] - w[0] - w[2]) / 3.4,
				pz = (w[0] + w[1] - w[2] - w[3]) / 5.82;
			up.set(-px * r2x - pz * f2x, 1, -px * r2z - pz * f2z).normalize();
		} else if (this.falling) up.set(this.n.x + f2x * dt * 0.4, 1, this.n.z + f2z * dt * 0.4).normalize();
		else {
			const k = T.clamp(this.vy * 0.012, -0.2, 0.2);
			up.set(-f2x * k, 1, -f2z * k).normalize();
		}
		this.rw = rw;
		this.ride = this.falling ? 0 : rw * (1 - T.smooth(1.2, 5, this.y - this.gy));
		this.y += this.ride;
		this.gy += rw;
		this.n.lerp(up, Math.min(1, dt * (this.air ? 2.2 : 14))).normalize();
		F.set(f2x, 0, f2z)
			.addScaledVector(this.n, -(f2x * this.n.x + f2z * this.n.z))
			.normalize();
		v1.crossVectors(F, this.n).normalize();
		v2.copy(F).negate();
		M.makeBasis(v1, this.n, v2);
		this.q.setFromRotationMatrix(M);
		// two tonnes on springs: it squats, dives and leans, and takes a moment to settle again
		this.bpv += ((T.clamp(-this.acc * 0.003, -0.042, 0.05) - this.bp) * 92 - this.bpv * 9.5) * dt;
		this.bp = T.clamp(this.bp + this.bpv * dt, -0.06, 0.07);
		this.brv += ((T.clamp(-this.lat * 0.0025, -0.07, 0.07) - this.br) * 80 - this.brv * 9) * dt;
		this.br = T.clamp(this.br + this.brv * dt, -0.085, 0.085);
		if (!this.air) {
			const w = this.speed * dt,
				r = Math.sin(d * 1.9) * Math.sin(d * 0.37 + 1) + Math.sin(d * 4.3) * 0.4;
			this.bhv += r * w * (0.05 + this.off * 0.32);
			this.brv += Math.sin(d * 1.3 + 2) * w * this.off * 0.1;
		}
		this.bhv += (-this.bh * 210 - this.bhv * 15) * dt;
		this.bh = T.clamp(this.bh + this.bhv * dt, -0.09, 0.11);
		this.spin -= (this.s / 0.396) * dt;
	}
	apply(car) {
		car.root.position.set(this.x, this.y, this.z);
		car.root.quaternion.copy(this.q);
		car.body.rotation.set(this.bp, 0, this.br);
		car.body.position.y = this.bh + (this.air ? 0.05 : 0);
		const droop = this.air ? -0.09 : 0,
			wa = T.clamp(
				-this.beta * 1.05 -
					this.steer * T.mix(0.46, 0.13, T.clamp(this.speed / 45)) * (1 - this.D * 0.8) +
					(this.park || 0),
				-0.62,
				0.62
			); // front wheels follow the course, so slides show opposite lock
		for (const w of car.W) {
			w.dy = (w.dy || 0) + (droop - (w.dy || 0)) * 0.2;
			w.hub.position.y = w.y + w.dy;
			w.hub.rotation.y = w.steer ? wa : 0;
			w.spin.rotation.x = this.spin - (w.steer ? 0 : this.burn || 0);
		}
		C.flow.value = (C.flow.value + this.speed * 0.00055 + 0.0002) % 100;
		C.blur.value = T.smooth(14, 42, this.speed) * 0.62;
		C.hang.value +=
			(C.drop * (0.86 + Math.sin(this.d * 0.9) * 0.1 * Math.min(1, this.speed / 20) + this.bh * 2) -
				C.hang.value) *
			0.18;
		car.blob.visible = car.glow.visible = this.y - this.gy < 0.7;
	}
}
