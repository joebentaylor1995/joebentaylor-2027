// Arlo. A golden retriever, sitting where he said he would be, and the same dog on his feet. A light body with real length to his coat: the same skin
// drawn a few times over, each a little further out, keeping only the strands that reach that far.
import * as THREE from 'three/webgpu';
import {
	Fn,
	uniform,
	uniformArray,
	texture,
	attribute,
	uv,
	vec3,
	vec4,
	float,
	int,
	mix,
	max,
	pow,
	sin,
	cos,
	abs,
	dot,
	normalize,
	clamp,
	instanceIndex,
	varying,
	transformNormalToView,
	cameraPosition,
	positionWorld,
	normalWorld,
	step,
	renderGroup,
} from 'three/tsl';
import { U, glyphs, smoothstep, h3 } from './world.js';
import { tex, mesh } from './files.js';

let A;
export async function loadArlo() {
	const one = async k => {
		const [d, c, f] = await Promise.all([mesh(k), tex(k + '-c', 1, false), tex(k + '-f', 0, false)]);
		return { d, c, f };
	};
	const [sit, run] = await Promise.all([one('arlo'), one('run')]);
	A = { sit, run };
}
export const SIZE = 0.86; // metres from the ground to the top of his head when he sits
// what is round his neck. Every tennis ball counts towards the next one
export const COLLARS = [
	{ k: 'red', name: 'Red', dot: '#c01526', need: 0 },
	{ k: 'blue', name: 'Neon blue', dot: '#0a78ff', need: 10 },
	{ k: 'ball', name: 'Tennis ball', dot: '#b4dc1e', need: 25 },
	{ k: 'white', name: 'White', dot: '#f2f5f8', need: 45 },
	{ k: 'pink', name: 'Hot pink', dot: '#ff2f8e', need: 70 },
	{ k: 'gold', name: 'Gold', dot: '#f0b429', need: 100 },
];
const collar = uniform(new THREE.Color('#c01526')),
	own = uniform(1);
collar.setGroup(renderGroup);
own.setGroup(renderGroup);
export const wear = k => {
	const c = COLLARS.find(c => c.k === k) || COLLARS[0];
	collar.value.set(c.dot);
	own.value = c.k === 'red' ? 1 : 0;
};

function dog(kind, shells) {
	const Q = A[kind],
		run = kind === 'run',
		{ n, s, c: neck, root, hinge, bones } = Q.d,
		geo = new THREE.InstancedBufferGeometry();
	const [P, W, N, F, M, X, Y] = Q.d.lists,
		I = Q.d.index,
		f3 = (a, k) => Float32Array.from(a, v => v * k),
		B = (k, a, w, nm = true) => geo.setAttribute(k, new THREE.BufferAttribute(a, w, nm));
	B('position', f3(P, s / 32767), 3, false);
	B(
		'uv',
		f3(W, 1 / 32767).map((v, i) => (i % 2 ? 1 - v : v)),
		2,
		false
	);
	B(
		'normal',
		Float32Array.from({ length: n * 3 }, (_, i) => N[((i / 3) | 0) * 4 + (i % 3)] / 127),
		3,
		false
	);
	B('flow', F, 4);
	B('rigw', M, 4);
	if (run) {
		B('boneI', X, 4, false);
		B('boneW', Y, 4);
	} else B('mouth', X, 4);
	geo.setIndex(new THREE.BufferAttribute(I, 1));
	geo.instanceCount = shells + 1;
	const u = {
		nod: uniform(0),
		turn: uniform(0),
		tilt: uniform(0),
		ear: uniform(0),
		wag: uniform(0),
		tip: uniform(0),
		lift: uniform(0),
		jaw: uniform(0),
		breath: uniform(0),
		hop: uniform(0),
		false_: uniform(0),
		gone: uniform(0),
		cut: uniform(-1e4),
		up: uniform(new THREE.Vector3(0, 1, 0)),
		fill: uniform(0),
		wind: uniform(0),
		n: uniform(shells),
	};
	for (const k in u) u[k].setGroup(renderGroup);
	const mv = attribute('rigw', 'vec4'),
		fl4 = attribute('flow', 'vec4'),
		fl = fl4.xyz,
		h = float(instanceIndex).div(u.n),
		hv = varying(h),
		strap = varying(fl4.w);
	// turning a point about x, then y, then z
	const rx = (p, a) => {
			const c = cos(a),
				s = sin(a);
			return vec3(p.x, p.y.mul(c).sub(p.z.mul(s)), p.y.mul(s).add(p.z.mul(c)));
		},
		ry = (p, a) => {
			const c = cos(a),
				s = sin(a);
			return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s)));
		},
		rz = (p, a) => {
			const c = cos(a),
				s = sin(a);
			return vec3(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)), p.z);
		};
	let bend,
		rig = null;
	if (run) {
		const V4 = Array.from({ length: bones.length * 3 }, () => new THREE.Vector4()),
			arr = uniformArray(V4, 'vec4'),
			bi = attribute('boneI', 'uvec4'),
			bw = attribute('boneW', 'vec4');
		arr.setGroup?.(renderGroup);
		rig = { V4, bones };
		const row = k => {
			let r = null;
			for (const q of ['x', 'y', 'z', 'w']) {
				const t = arr.element(int(bi[q]).mul(3).add(k)).mul(bw[q]);
				r = r ? r.add(t) : t;
			}
			return r.toVar();
		};
		let R = null;
		bend = (p, piv) => {
			R ??= [row(0), row(1), row(2)];
			const v = vec4(p, piv);
			return vec3(dot(R[0], v), dot(R[1], v), dot(R[2], v));
		};
	} else {
		const nk = vec3(neck[0], neck[1] - 0.02, neck[2] - 0.1),
			rt = vec3(...root),
			hg = vec3(...hinge),
			mo = attribute('mouth', 'vec4');
		bend = (p0, piv) => {
			// piv: 1 for a point, 0 for a direction
			// the mouth: 0 is the smile he was photographed with, 1 is shut, with his tongue back where it belongs
			const p = rx(p0.sub(hg.mul(piv)), u.jaw.mul(mo.x).mul(-0.225))
				.add(hg.mul(piv))
				.sub(vec3(0, mo.y.mul(-0.012), mo.y.mul(0.055)).mul(u.jaw).mul(piv));
			const w = mv.x,
				e = mv.y,
				q = p.sub(nk.mul(piv));
			let a = rz(ry(rx(q, u.nod.mul(w)), u.turn.mul(w)), u.tilt.mul(w));
			a = a.add(
				vec3(e.mul(u.ear).mul(0.03), abs(e).mul(abs(u.ear)).mul(0.008), abs(e).mul(u.ear).mul(-0.02)).mul(piv)
			);
			const t = mv.z,
				b = a.add(nk.mul(piv)).sub(rt.mul(piv)),
				g = ry(b, u.wag.mul(t).add(u.tip.mul(t).mul(t)));
			return g.add(rt.mul(piv)).add(vec3(0, t.mul(t).mul(u.lift).mul(piv), 0));
		}; // the tail bends more towards its tip, and the tip follows a little late
	}
	const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.62, metalness: 0 });
	m.specularIntensity = 0.35;
	const p0 = attribute('position', 'vec3'),
		n0 = attribute('normal', 'vec3'),
		len = mv.w.mul(0.056),
		grav = vec3(0, -0.35, 0);
	// coming apart: he is a grid of small blocks, and each lets go at its own moment, from the ground up
	const blocks = p =>
		h3(p.mul(17).floor())
			.mul(0.62)
			.add(clamp(p.y.add(0.5), 0, 1).mul(0.3))
			.add(0.04);
	m.positionNode = Fn(() => {
		const b = u.breath
				.mul(smoothstep(-0.35, -0.05, p0.y))
				.mul(mv.x.oneMinus())
				.mul(0.007),
			sway = sin(U.time.mul(2.1).add(p0.y.mul(9)).add(p0.x.mul(7)))
				.mul(u.wind)
				.mul(0.25),
			dirn = normalize(
				n0
					.add(fl.mul(h.mul(1.7).add(0.55)))
					.add(grav.mul(h))
					.add(vec3(sway, 0, sway.mul(0.5)).mul(h))
			),
			p = p0.add(n0.mul(b)).add(dirn.mul(len.mul(h)));
		const q = bend(p, 1).toVar();
		q.y.addAssign(0.5);
		const off = smoothstep(-0.1, 0.05, u.gone.mul(1.12).sub(blocks(p0))).mul(step(0.001, u.gone));
		q.addAssign(vec3(n0.x.mul(0.05), off.mul(0.09).add(0.01), n0.z.mul(0.05)).mul(off));
		return q.mul(SIZE).add(vec3(0, u.hop, 0));
	})();
	const nb = varying(normalize(bend(n0, 0))),
		fb = varying(normalize(bend(fl, 0)));
	m.normalNode = transformNormalToView(normalize(nb.add(fb.mul(hv.mul(0.55)))));
	const C = texture(Q.c, uv()),
		L = texture(Q.f, uv()),
		skin = varying(p0),
		soft = smoothstep(0.12, 0.62, L.b),
		cell = h3(skin.mul(mix(620, 330, step(0.35, L.b))).floor())
			.mul(0.6)
			.add(h3(skin.mul(520).floor().add(7)).mul(0.4)),
		strand = mix(
			smoothstep(0.12, 0.88, cell),
			L.r,
			smoothstep(3.5, 8, positionWorld.sub(cameraPosition).length()).mul(0.75)
		).toVar(),
		clump = L.g,
		long = L.b; // written b, g, r
	// the collar is a true ring: where a flat slice through his neck meets the skin. The fur is trimmed along it, more above than below because that is the way it falls
	const from = skin.sub(run ? vec3(0, 0.166, 0.534) : vec3(0.018, 0.19, 0.184)).toVar(),
		high = dot(from, run ? vec3(0, 0.786, 0.619) : vec3(0.016, 0.881, 0.472)).toVar(),
		neckly = smoothstep(0.185, 0.155, from.length()).toVar(),
		ring = smoothstep(0.0165, 0.0145, abs(high)).mul(neckly).toVar(),
		trim = mix(1, max(smoothstep(0.018, 0.062, high), smoothstep(-0.016, -0.034, high)), neckly);
	const reach = clamp(strand.mul(0.88).add(clump.mul(0.2)), 0, 1)
		.mul(smoothstep(0.02, 0.1, long))
		.mul(trim);
	const left = blocks(skin).sub(u.gone.mul(1.12)).toVar(),
		leaving = smoothstep(0.16, 0.0, left).mul(step(0.001, u.gone));
	m.colorNode = Fn(() => {
		const c = C.rgb.toVar(),
			k = smoothstep(0.02, 0.16, long);
		c.assign(
			mix(c, mix(c, vec3(dot(c, vec3(0.33))), 0.1).mul(vec3(0.87, 0.765, 0.625)), k)
		); /* deep in the coat it is dark, and the tips catch the light */
		c.mulAssign(
			mix(
				1,
				mix(mix(0.72, 0.26, soft), mix(1.03, 1.16, soft), pow(hv, 0.7))
					.mul(mix(strand.mul(0.1).add(0.95), strand.mul(0.34).add(0.78), soft))
					.mul(clump.mul(0.34).add(0.8)),
				k
			)
		);
		/* whatever colour the old strap left on the hair around it goes back to the colour of his coat */ const coat =
				vec3(0.6, 0.49, 0.36).mul(hv.mul(0.4).add(0.62)),
			stain = max(
				max(smoothstep(0.03, 0.1, C.r.sub(C.g)).mul(smoothstep(0.02, 0.3, strap)), smoothstep(0.34, 0.14, C.r)),
				smoothstep(0.012, 0.06, C.r.sub(C.b).sub(C.r.mul(0.62)))
			).mul(
				max(
					smoothstep(0.05, 0.035, abs(high))
						.mul(neckly)
						.mul(step(from.z, run ? 0.085 : 0.075)),
					smoothstep(0.105, 0.08, skin.sub(run ? vec3(0, 0.09, 0.61) : vec3(0, 0.15, 0.25)).length())
				)
			);
		c.assign(mix(c, coat, stain));
		c.assign(
			mix(
				c,
				collar.mul(smoothstep(0.0165, 0.01, abs(high)).mul(0.5).add(0.5)).mul(strand.mul(0.12).add(0.9)),
				ring
			)
		);
		c.mulAssign(leaving.mul(-0.93).add(1));
		return c;
	})();
	m.opacityNode = float(1);
	m.maskNode = h3(vec3(positionWorld.mul(22).floor().xy, U.time.mul(16).floor()))
		.greaterThan(smoothstep(0.55, 1, u.false_).mul(0.93).sub(0.01))
		.and(left.greaterThan(step(0.001, u.gone).mul(1.0).sub(1)))
		.and(positionWorld.dot(u.up).greaterThan(u.cut) /* the window sill, which leans when the car does */)
		.and(hv.lessThan(0.001).or(reach.greaterThan(pow(hv, 1.15).mul(0.96).add(0.03))));
	// light through the ends of the hair when it is behind him, and wet eyes and nose
	const V = normalize(cameraPosition.sub(positionWorld)),
		rim = pow(max(dot(normalWorld, V), 0).oneMinus(), 3.2),
		fur = smoothstep(0.02, 0.16, long);
	m.roughnessNode = mix(float(0.16), float(0.72), fur);
	const code = glyphs(uv().mul(46), 5).mul(2.2).add(0.08),
		bad = u.false_,
		tear = max(
			step(h3(vec3(positionWorld.y.mul(26).floor(), U.time.mul(11).floor(), 4)), bad.mul(1.05).sub(0.02)),
			leaving
		);
	u.rim = uniform(new THREE.Vector3(0.5, 0.5, 0.5));
	m.emissiveNode = C.rgb
		.mul(u.rim)
		.mul(rim)
		.mul(hv.mul(0.8).add(0.2))
		.mul(fur)
		.mul(soft.mul(0.7).add(0.3))
		.add(m.colorNode.mul(u.fill))
		.add(
			vec3(0.1, 0.55, 1.7)
				.mul(code.add(leaving.mul(leaving).mul(0.35)))
				.mul(tear)
		);
	const mesh = new THREE.Mesh(geo, m);
	mesh.frustumCulled = false;
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	const g = new THREE.Group();
	g.add(mesh);
	g.visible = false;
	// fewer layers when he is small on the screen
	const lod = d => {
		const k = Math.max(5, Math.min(shells, Math.round((shells * 9) / Math.max(9, d))));
		if (k !== u.n.value) {
			u.n.value = k;
			geo.instanceCount = k + 1;
		}
	};
	return { g, mesh, u, rig, lod };
}

// him, sitting
export function buildArlo(shells = 18) {
	const { g, mesh, u, lod } = dog('sit', shells);
	return {
		g,
		mesh,
		u,
		lod,
		t: 0,
		mood: 0,
		look: 0,
		lookX: 0,
		cock: 0,
		want: 0,
		next: 1,
		bark_: 0,
		smile: 1,
		sm: 1,
		still: false,
		// mood: 0 waiting, 1 he has seen you. look: which way to face, in radians from straight ahead. smile: 1 mouth open
		bark() {
			this.bark_ = 1;
		},
		// it rests round his side, so the sweep is out behind him and never through his foot
		tail(ph, amp) {
			u.wag.value = Math.sin(ph) * amp * 0.55 - amp * 0.62;
			u.tip.value = Math.sin(ph - 0.95) * amp * 0.55 - amp * 0.1;
			u.lift.value = amp * (0.035 + 0.02 * Math.cos(ph * 2));
		},
		update(dt) {
			const t = (this.t += dt),
				e = k => 1 - Math.exp(-dt * k);
			this.next -= dt;
			if (this.next < 0) {
				this.next = 1.6 + Math.random() * 2.6;
				this.want = Math.random() < 0.5 ? (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.16) : 0;
				this.glance = (Math.random() - 0.5) * 0.22;
			}
			if (this.still) {
				this.want = 0;
				this.glance = 0;
			}
			this.bark_ = Math.max(0, this.bark_ - dt * 3.4);
			const b = Math.sin(this.bark_ * Math.PI);
			this.cock += (this.want - this.cock) * e(6);
			this.lookX += (this.look + (this.glance || 0) - this.lookX) * e(3.6);
			this.amp = (this.amp || 0) + ((this.still ? 0 : 0.1 + this.mood * 0.62) - (this.amp || 0)) * e(2.5);
			this.ph = (this.ph || 0) + dt * (5 + this.mood * 8);
			this.sm += (this.smile - this.sm) * e(5);
			const pant = this.sm * (0.5 + 0.5 * Math.sin(t * (this.still ? 0 : 13 + this.mood * 5))) * 0.26;
			u.jaw.value = Math.max(-0.35, 1 - this.sm + pant - b * 1.25);
			u.breath.value = this.still ? 0 : Math.sin(t * (2.1 + this.mood * 1.6));
			u.turn.value = this.lookX;
			u.tilt.value = this.cock;
			u.nod.value = (this.still ? 0 : Math.sin(t * 0.9) * 0.025) - this.mood * 0.05 - b * 0.24 + (this.nod || 0);
			this.tail(this.ph, this.amp);
			u.ear.value =
				(this.still ? 0 : Math.sin(t * 1.3) * 0.12) +
				b * 1.1 +
				Math.abs(Math.sin(this.ph)) * this.mood * 0.1 +
				(this.gust || 0) * (0.9 + Math.sin(t * 23) * 0.5 + Math.sin(t * 37) * 0.3);
			u.hop.value = b * 0.022;
			mesh.rotation.z = Math.sin(this.ph) * this.mood * 0.006;
		},
	};
}

// him, on his feet. Every pose is a handful of turned joints, blended together
const E = new THREE.Euler(),
	q0 = new THREE.Quaternion(),
	one = new THREE.Vector3(1, 1, 1),
	v0 = new THREE.Vector3(),
	TAU = Math.PI * 2,
	sm = (a, b, x) => {
		const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
		return t * t * (3 - 2 * t);
	};
export function buildRunner(shells = 18) {
	const { g, mesh, u, rig, lod } = dog('run', shells),
		n = rig.bones.length,
		ix = {},
		off = [],
		M = [],
		S = new THREE.Matrix4(),
		J = rig.bones.map(b => b[1]);
	rig.bones.forEach(([k, p, up], i) => {
		ix[k] = i;
		off.push(new THREE.Vector3(...p).sub(up < 0 ? v0.set(0, 0, 0) : v0.set(...J[up])));
		M.push(new THREE.Matrix4());
	});
	const R = Array.from({ length: n }, () => [0, 0, 0]),
		at = { y: 0, z: 0 },
		add = (k, x, y = 0, z = 0, w = 1) => {
			const r = R[ix[k]];
			r[0] += x * w;
			r[1] += y * w;
			r[2] += z * w;
		};
	const solve = () => {
		rig.bones.forEach(([, , up], i) => {
			const r = R[i];
			q0.setFromEuler(E.set(r[0], r[1], r[2], 'YXZ'));
			v0.copy(off[i]);
			if (up < 0) {
				v0.y += at.y;
				v0.z += at.z;
			}
			M[i].compose(v0, q0, one);
			if (up >= 0) M[i].premultiply(M[up]);
			S.copy(M[i]).multiply(new THREE.Matrix4().makeTranslation(-J[i][0], -J[i][1], -J[i][2]));
			const e = S.elements;
			for (let k = 0; k < 3; k++) rig.V4[i * 3 + k].set(e[k], e[4 + k], e[8 + k], e[12 + k]);
		});
	};
	const leg = (s, front, th, A, bias, w) => {
		const a = -Math.cos(th) * A + bias,
			f = Math.max(0, -Math.sin(th)) ** 0.75,
			st = Math.max(0, Math.sin(th));
		if (front) {
			add(`f${s}1`, a + f * 0.1, 0, 0, w);
			add(`f${s}2`, -f * 1.25 - st * 0.1, 0, 0, w);
			add(`f${s}3`, f * 1.55 + sm(0.5, 1, Math.cos(th - 2.6)) * 0.5, 0, 0, w);
		} else {
			add(`b${s}1`, a - f * 0.12, 0, 0, w);
			add(`b${s}2`, f * 1.2 + st * 0.16, 0, 0, w);
			add(`b${s}3`, -f * 1.05 - st * 0.1 + sm(0.4, 1, Math.cos(th - 2.7)) * 0.5, 0, 0, w);
		}
	};
	const me = {
		g,
		mesh,
		u,
		lod,
		t: 0,
		ph: 0,
		R,
		ix,
		bark_: 0,
		bark() {
			this.bark_ = 1;
		},
		// go: how much of a gallop, 0 standing. rise: 0 still half sitting, 1 up. leap: 0 on the ground to 1 landing. fast: strides a second
		update(dt, { go = 0, rise = 1, leap = 0, fast = 2.6, turn = 0, wag = 1, look = 0, up = 0, mouth = 1 } = {}) {
			const t = (this.t += dt);
			this.ph = (this.ph + dt * fast * (go > 0.02 ? 1 : 0)) % 1;
			for (const r of R) r[0] = r[1] = r[2] = 0;
			at.y = at.z = 0;
			const th = this.ph * TAU,
				air = leap > 0 && leap < 1 ? Math.sin(leap * Math.PI) : 0,
				w = go * (1 - air);
			this.bark_ = Math.max(0, this.bark_ - dt * 3.4);
			const b = Math.sin(this.bark_ * Math.PI);
			// the gallop. Back legs reach through together while the spine folds, then the front legs, then everything is off the ground
			if (w > 0.001) {
				leg('l', 0, th, 0.82, 0.06, w);
				leg('r', 0, th - 0.62, 0.82, 0.06, w);
				leg('l', 1, th - 3.05, 0.8, 0.02, w);
				leg('r', 1, th - 3.72, 0.8, 0.02, w);
				const fold = Math.cos(th - 0.3);
				add('hips', 0.16 * fold + 0.05 * Math.sin(th), 0, 0, w);
				add('spine', -0.26 * fold, 0, 0, w);
				add('chest', -0.12 * fold - 0.05 * Math.sin(th), 0, 0, w);
				add('neck', 0.2 * fold + 0.16, 0, 0, w);
				add('head', 0.06 * fold - 0.14, 0, 0, w);
				at.y += w * (0.035 * Math.cos(2 * th + 1.1) + 0.02);
				add('t1', -0.22 + 0.2 * Math.sin(th - 0.8), 0, 0, w);
				add('t2', 0.18 * Math.sin(th - 1.6), 0, 0, w);
				add('t3', 0.22 * Math.sin(th - 2.4), 0, 0, w);
				const ear = 0.55 + 0.5 * Math.sin(th - 1.2);
				add('el', 0.35 * ear, 0, -0.75 * ear, w);
				add('er', 0.35 * ear, 0, 0.75 * ear, w);
			}
			// getting up: hindquarters still folded under him, chest already high
			const k = 1 - rise;
			if (k > 0.001) {
				add('hips', -0.62, 0, 0, k);
				at.y -= 0.262 * k;
				at.z += 0.03 * k;
				add('spine', -0.06, 0, 0, k);
				add('chest', 0.02, 0, 0, k);
				add('neck', 0.22, 0, 0, k);
				add('head', 0.36, 0, 0, k);
				for (const s of 'lr') {
					add(`b${s}1`, -0.72, 0, 0, k);
					add(`b${s}2`, 1.78, 0, 0, k);
					add(`b${s}3`, -0.72, 0, 0, k);
					add(`f${s}1`, 0.58, 0, 0, k);
					add(`f${s}2`, 0.06, 0, 0, k);
				}
				add('t1', -0.95, 0, 0, k);
				add('t2', 0.25, 0, 0, k);
			}
			// through the air
			if (air > 0) {
				const rs = Math.cos(leap * Math.PI);
				add('hips', -0.34 * rs, 0, 0, 1);
				for (const s of 'lr') {
					add(`f${s}1`, -1.0, 0, 0, air);
					add(`f${s}2`, -0.55 + leap * 0.3, 0, 0, air);
					add(`f${s}3`, 0.55, 0, 0, air);
					add(`b${s}1`, 0.85 - leap * 1.3, 0, 0, air);
					add(`b${s}2`, 0.25 + leap * 0.8, 0, 0, air);
					add(`b${s}3`, 0.35 - leap * 0.7, 0, 0, air);
				}
				add('neck', 0.12, 0, 0, air);
				add('t1', -0.45, 0, 0, air);
				add('el', 0.5, 0, -0.9, air);
				add('er', 0.5, 0, 0.9, air);
			}
			// on his feet, pleased to see you: the whole back half goes with the tail
			const id = (1 - w) * wag * (1 - air),
				wg = Math.sin(t * 15);
			add('hips', 0, 0.05 * wg * id);
			add('t1', 0.16 * id, 0.6 * wg * id);
			add('t2', 0, 0.45 * Math.sin(t * 15 - 0.7) * id);
			add('t3', 0, 0.45 * Math.sin(t * 15 - 1.4) * id);
			add('neck', -up * 0.5, turn * 0.5);
			add('head', -up * 0.3 - b * 0.3, turn * 0.5 + look, Math.sin(t * 1.3) * 0.05 * (1 - w));
			add('jaw', -(1 - mouth) * 0.24 - (0.5 + 0.5 * Math.sin(t * 15)) * 0.07 * mouth + b * 0.3);
			u.breath.value = Math.sin(t * 5) * (1 - w);
			u.wind.value = 0.4 + w * 0.8;
			solve();
		},
	};
	me.update(0);
	return me;
}
