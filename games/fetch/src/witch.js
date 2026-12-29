// Her. The simulation, drawn in its own characters. Underneath is a sculpt with a hinged jaw; her mouth follows a track
// measured from each recording, so what you see is what she is saying.
import * as THREE from 'three/webgpu';
import {
	Fn,
	uniform,
	texture,
	attribute,
	vec3,
	vec4,
	max,
	dot,
	normalize,
	sin,
	cos,
	uv,
	positionGeometry,
	normalWorld,
	smoothstep as ss,
} from 'three/tsl';
import * as T from './track.js';
import { tex, model } from './files.js';
import { Ascii } from './ascii.js';

const pow_ = (x, n) => {
	let y = x;
	for (let i = 1; i < n; i++) y = y.mul(x);
	return y;
};
const V = {
	show: uniform(0),
	jaw: uniform(0),
	eyes: uniform(1),
	wide: uniform(0.5),
	dark: uniform(0),
	gape: uniform(0),
	haze: { value: 0 },
};
let A;
export async function loadHer() {
	const [g, l, n] = await Promise.all([model('her'), tex('her-l', 0, false), tex('her-n', 0, false)]);
	A = { g, l, n };
}
// the hinge sits in front of the ears. Everything below the mouth swings on it, cheeks stretch, the throat stays put
const HY = 0.02,
	REST = (14.5 * Math.PI) / 180,
	OPEN = (9 * Math.PI) / 180,
	sm = (a, b, x) => {
		const t = T.clamp((x - a) / (b - a));
		return t * t * (3 - 2 * t);
	};
const jawOf = (x, y, z) => {
	let p = Math.atan2(y - HY, z) * 57.2958;
	if (p > 90) p -= 360;
	const h = 1.6 + 13 * sm(0.15, 0.3, Math.abs(x));
	return (1 - sm(-30 - h, -30 + h, p)) * sm(-97, -64, p);
};
export function buildHer() {
	const g = new THREE.Object3D(),
		inner = new THREE.Group(),
		sheet = new Ascii(0.86, 1.3, 104, [0, -0.1, 0]);
	let src;
	A.g.scene.updateMatrixWorld(true);
	A.g.scene.traverse(o => {
		if (o.isMesh) src = o;
	});
	const a = src.geometry.attributes,
		n = a.position.count,
		P = new Float32Array(n * 3),
		W = new Float32Array(n * 2),
		J = new Float32Array(n * 2),
		v = new THREE.Vector3(),
		geo = new THREE.BufferGeometry();
	for (let i = 0; i < n; i++) {
		v.fromBufferAttribute(a.position, i)
			.applyMatrix4(src.matrixWorld)
			.toArray(P, i * 3);
		J[i * 2] = jawOf(v.x, v.y, v.z);
		J[i * 2 + 1] = sm(0.34, 0.1, Math.hypot(v.x * 0.8, v.y + 0.24)) * sm(0.15, 0.3, v.z);
		W[i * 2] = a.uv.getX(i);
		W[i * 2 + 1] = 1 - a.uv.getY(i);
	}
	geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
	geo.setAttribute('normal', src.geometry.attributes.normal);
	geo.setAttribute('uv', new THREE.BufferAttribute(W, 2));
	geo.setAttribute('jaw', new THREE.BufferAttribute(J, 2));
	geo.setIndex(src.geometry.index);
	const m = new THREE.MeshBasicNodeMaterial(),
		jw = attribute('jaw', 'vec2'),
		ang = jw.x.mul(V.jaw),
		p0 = vec3(
			positionGeometry.x.mul(positionGeometry.y.sub(0.1).min(0).mul(0.34).add(0.9)),
			positionGeometry.y.add(positionGeometry.y.sub(0.02).min(0).mul(V.gape.mul(0.55).add(0.16))),
			positionGeometry.z
		),
		p = vec3(p0.x.mul(jw.y.mul(V.wide.sub(0.5)).mul(0.62).add(1)), p0.y.sub(HY), p0.z),
		c = cos(ang),
		s = sin(ang);
	m.positionNode = vec3(p.x, p.y.mul(c).add(p.z.mul(s)).add(HY), p.z.mul(c).sub(p.y.mul(s)));
	// lit for reading, not for beauty: soft from the front, a key from above, and the lips in their own colour
	// skin stretched over a skull: the sockets are holes with something small and bright a long way down them, and the mouth is a hole with nothing in it
	m.colorNode = Fn(() => {
		const k = texture(A.l, uv()),
			nn = normalize(texture(A.n, uv()).xyz.mul(2).sub(1)),
			front = max(nn.z, 0),
			key = max(dot(nn, normalize(vec3(-0.1, 0.8, 0.6))), 0),
			rim = max(max(dot(nn, normalize(vec3(0.98, 0.1, -0.05))), dot(nn, normalize(vec3(-0.98, 0.1, -0.05)))), 0),
			q = positionGeometry,
			eye = (x, w) => {
				const d = vec3(q.x.sub(x), q.y.sub(0.085).mul(1.05), 0).length();
				return ss(w, w * 0.55, d).mul(ss(0.05, 0.2, q.z));
			},
			pit = eye(-0.15, 0.15).add(eye(0.15, 0.15)).clamp(0, 1),
			pin = eye(-0.14, 0.042).add(eye(0.14, 0.042)),
			maw = ss(0.17, 0.1, vec3(q.x.mul(1.05), q.y.add(0.27).mul(0.62), 0).length())
				.mul(ss(0.1, 0.25, q.z))
				.mul(ss(0.12, 0.5, V.gape)),
			al = ss(0.06, 0.62, k.r);
		const flesh = al
			.mul(front.mul(front).mul(0.2).add(pow_(key, 3).mul(0.95)))
			.add(rim.mul(0.2))
			.mul(pit.oneMinus())
			.mul(maw.oneMinus());
		return vec4(flesh.mul(V.dark.mul(-0.93).add(1)).add(rim.mul(V.dark).mul(0.05)), 0, pin.mul(V.eyes).mul(1.3), 1);
	})();
	m.maskNode = positionGeometry.y.greaterThan(-0.7);
	const head = new THREE.Mesh(geo, m);
	head.frustumCulled = false;
	inner.add(head);
	// hair: long, wet, hanging straight down over the shoulders of nothing, and some of it across her face
	const N = 64,
		og = new THREE.CylinderGeometry(0.5, 0.18, 1, 5, 1);
	og.translate(0, -0.5, 0);
	const cm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
	cm.colorNode = vec4(max(normalWorld.x.abs(), 0.15).mul(0.26).mul(V.dark.mul(-0.75).add(1)).add(0.03), 0, 0, 1);
	const crown = new THREE.InstancedMesh(og, cm, N),
		r = T.rand(8),
		M = new THREE.Matrix4(),
		Qn = new THREE.Quaternion(),
		Eu = new THREE.Euler(),
		pos = new THREE.Vector3(),
		scl = new THREE.Vector3(),
		B = [];
	for (let i = 0; i < N; i++) {
		const face = i > 53,
			a = face ? (r() - 0.5) * 1.7 : (r() < 0.5 ? -1 : 1) * (0.95 + r() * 2.1),
			R = 0.4 + r() * 0.05;
		B.push({
			x: Math.sin(a) * R * 1.02,
			z: Math.cos(a) * R * 0.98 - (face ? -0.03 : 0.05),
			y: 0.36 + r() * 0.16 - Math.abs(Math.sin(a)) * 0.1,
			l: face ? 0.45 + r() * 0.55 : 1.0 + r() * 0.65,
			w: face ? 0.016 + r() * 0.014 : 0.04 + r() * 0.045,
			p: r() * 6,
			s: 0.02 + r() * 0.05,
		});
	}
	crown.frustumCulled = false;
	inner.add(crown);
	sheet.scene.add(inner);
	g.visible = false;
	V.show = sheet.u.show;
	const her = {
		g,
		V,
		sheet,
		t: 0,
		end: 0,
		want: 0,
		mode: '',
		tic: 0,
		ticT: 2,
		tk: 0,
		open: 0,
		wide: 0.5,
		rage: 0,
		back: 0,
		// how: sky (standing on the horizon), fight (over the road), wave (out of the collapse, for the car). She belongs to the simulation, so she is never outside it
		show(mode, sec, rage = 0) {
			this.age = mode === 'rush' ? 0 : this.age;
			if (mode !== this.mode || V.show.value < 0.02) {
				V.show.value = 0;
				this.at = null;
				this.back = 0;
			}
			this.mode = mode;
			this.end = sec;
			this.rage = rage;
			this.want = 1;
		},
		hide() {
			this.want = 0;
			this.end = 0;
		},
		reset() {
			this.hide();
			V.show.value = 0;
			g.visible = sheet.quad.visible = false;
			this.mode = '';
			this.at = null;
			this.back = 0;
			this.open = 0;
		},
		update(dt, { P, G, cam, voice, gone = 0 }) {
			this.t += dt; /* she does not move smoothly. She holds still, and then she is somewhere else */
			this.ticT -= dt;
			if (this.ticT < 0) {
				this.ticT = Math.random() < 0.3 ? 0.07 : 0.6 + Math.random() * 2.2;
				this.ticTo = Math.random() < 0.55 ? (Math.random() - 0.5) * 1.1 : 0;
			}
			this.tic += ((this.ticTo || 0) - this.tic) * Math.min(1, dt * 26);
			this.age = (this.age || 0) + dt;
			if (this.end > 0 && (this.end -= dt) <= 0) this.want = 0;
			V.show.value = T.clamp(V.show.value + (this.want ? dt * 1.5 : -dt * 1.8));
			g.visible = V.show.value > 0.001;
			if (!g.visible) return;
			const tall = cam.aspect < 1,
				c = cam.position,
				beat = Math.floor(this.t * 7) / 7,
				sway = Math.sin(beat * 0.4) * 0.5 + Math.sin(beat * 0.93) * 0.3;
			let dark = 0,
				gape = 0;
			let s,
				pit,
				[want, wide] = voice,
				bite = 0;
			if (this.mode === 'sky') {
				// something the size of a mountain, standing behind the mountains. Only the eyes, coming up slowly over the skyline, and never for long
				s = 520;
				if (!this.at) {
					const hd = tall ? P.chi - 0.05 : Math.atan(-T.roadSlope(P.d + 260)) * 0.6 - 0.16,
						R = 1750;
					this.at = [P.x - Math.sin(hd) * R, P.y * 0.5, P.z - Math.cos(hd) * R];
					this.age = 0;
				}
				const up = sm(0, 3.2, this.age),
					down = this.want ? 0 : 1;
				g.position.set(
					this.at[0],
					this.at[1] + T.mix(-560, tall ? 330 : 290, up) - down * (1 - V.show.value) * 260,
					this.at[2]
				);
				if (Math.hypot(P.x - this.at[0], P.z - this.at[2]) < 900) this.want = 0;
				pit = 0.06;
				dark = 1 - this.rage * 0.35;
				gape = this.rage * 0.5;
				sheet.u.back.value = 0.97;
			} else if (this.mode === 'rush') {
				// on the road ahead, too close, looking the wrong way. Then not looking the wrong way. Then here
				const a = this.age,
					k = Math.max(0, (a - 1.15) / 0.5);
				s = 3.1;
				const e = Math.min(1, k) ** 2.2,
					dz = T.mix(46, -0.6, e),
					d = P.d + dz,
					x = T.mix(T.roadX(d, P.b), P.x, e);
				g.position.set(x, T.roadH(d) + T.mix(3.4, 2.5, e) + (k > 1 ? Math.sin(this.t * 90) * 0.12 : 0), -d);
				pit = 0.02;
				dark = T.mix(0.8, 0, sm(0.02, 0.4, k));
				gape = sm(0.05, 0.55, k) * 1.0;
				want = Math.max(want, sm(0, 0.3, k));
				this.turned = 1 - sm(0.55, 0.62, a);
				sheet.u.back.value = 0.99;
				if (k > 1.45) {
					this.want = 0;
					V.show.value = 0;
				}
			} else if (this.mode === 'wave') {
				// up out of the collapse behind the car, then down onto it. She is lined up with the shot once, by the way the car was facing
				s = 9;
				if (G.state === 'end') this.back = Math.min(1, this.back + dt * 0.8);
				bite = sm(0.02, 0.5, gone) * (1 - this.back);
				const dz = T.mix(T.clamp(G.gap + 14, 18, 60), 5.4, bite),
					an = P.chi + 2.62 + (tall ? 0 : 0.1) * (1 - bite),
					y = T.mix(s * 0.6, 0.8 + s * 0.3, bite);
				g.position.set(P.x - Math.sin(an) * dz, P.y + y - (1 - V.show.value) * 7, P.z - Math.cos(an) * dz);
				pit = T.mix(0.3, 0.05, bite);
				want = Math.max(want, bite > 0 ? 1 - sm(0.7, 1, bite) * 0.55 : 0);
				sheet.u.back.value = 0.97;
			} else if (this.mode === 'fight' && this.place) {
				// over the road ahead, close enough to reach it. She rocks back when something hits her
				const [x, y, z, f] = this.place;
				s = 64;
				g.position.set(x + Math.sin(this.t * 47) * f * 2.2, y + Math.sin(this.t * 39) * f * 1.6, z - f * 14);
				pit = 0.16 - f * 0.22;
				want = Math.max(want, f > 0.5 ? 1 : 0);
				sheet.u.back.value = 0.97;
				sheet.u.melt.value = Math.min(0.75, f * 0.5);
			}
			this.burst = Math.max(0, (this.burst || 0) - dt * 0.62);
			sheet.u.burst.value = this.mode === 'fight' ? sm(0, 0.9, this.burst) : 0;
			if (this.mode !== 'fight') sheet.u.melt.value = 0;
			if (this.mode === 'fight') {
				gape = 0.25 + (this.place?.[3] || 0) * 0.5;
				dark = 0.12;
			} else if (this.mode === 'wave') {
				gape = bite * 0.9;
				dark = 0.25 * (1 - bite);
			}
			if (this.mode !== 'rush') this.turned = 0;
			V.dark.value += (dark - V.dark.value) * Math.min(1, dt * 9);
			V.gape.value += (gape - V.gape.value) * Math.min(1, dt * 20);
			// lips land on time: quick to open, quicker to shut
			this.open += (want - this.open) * (1 - Math.exp(-dt * (want > this.open ? 38 : 52)));
			this.wide += (wide - this.wide) * (1 - Math.exp(-dt * 24));
			V.jaw.value = REST - this.open * (REST + OPEN) - V.gape.value * 0.62;
			V.wide.value = this.open > 0.04 ? this.wide : 0.5;
			V.eyes.value += ((this.rage ? 1.5 : 0.9) - V.eyes.value) * Math.min(1, dt * 4);
			sheet.u.rage.value +=
				((this.mode === 'sky'
					? this.rage * 0.5
					: this.mode === 'wave'
						? 0.8
						: this.mode === 'rush'
							? 0.9
							: 0.35 + (this.place?.[3] || 0) * 0.5) -
					sheet.u.rage.value) *
				Math.min(1, dt * 4);
			const dx = c.x - g.position.x,
				dz = c.z - g.position.z,
				yaw = Math.atan2(dx, dz);
			g.scale.setScalar(s);
			g.rotation.set(
				pit + sway * 0.025 - this.open * 0.04,
				yaw + sway * 0.07 + (this.turned || 0) * 2.5,
				sway * 0.03 + this.tic * (this.mode === 'fight' ? 0.35 : this.mode === 'rush' ? 0.9 : 0.6),
				'YXZ'
			);
			for (let i = 0; i < N; i++) {
				const b = B[i];
				Qn.setFromEuler(
					Eu.set(
						Math.sin(this.t * 0.7 + b.p) * b.s,
						0,
						Math.sin(this.t * 0.55 + b.p * 2) * b.s + this.tic * 0.3
					)
				);
				M.compose(pos.set(b.x, b.y, b.z), Qn, scl.set(b.w, b.l, b.w));
				crown.setMatrixAt(i, M);
			}
			crown.instanceMatrix.needsUpdate = true;
		},
		paint(renderer, cam) {
			sheet.paint(renderer, cam, g, inner);
		},
	};
	return her;
}
