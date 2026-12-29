// The replay. Every run is written down thirty times a second, then the best moments are drawn again with other cameras
// and recorded, with the song, into a short clip.
import * as THREE from 'three/webgpu';
import * as T from './track.js';
import { U, GATE } from './world.js';
import { SLABS } from './boss.js';

const HZ = window.__phone ? 20 : 30,
	MAX = HZ * (window.__phone ? 120 : 200),
	A0 = 51,
	H0 = A0 + 60,
	K0 = H0 + 12,
	L0 = K0 + 9,
	B0 = L0 + T.HOLES.length * 8,
	ST = B0 + SLABS * 16;
const LABEL = {
	arlo: 'Found him',
	jump: 'Airborne',
	kill: 'Agent deleted',
	hole: 'Down the hole',
	boost: 'Straight through',
	pulse: 'Shockwave',
	slam: 'Slammed',
	hit: 'She felt that',
	won: 'She let go',
	slide: 'Power slide',
	exit: 'Out',
	end: 'Deleted',
};
const q1 = new THREE.Quaternion(),
	q2 = new THREE.Quaternion(),
	v = new THREE.Vector3(),
	M = new THREE.Matrix4();
export class Replay {
	constructor(o) {
		Object.assign(this, o);
		this.D = new Float32Array(MAX * ST);
		this.F = new Float32Array(ST);
		this.reset();
		const me = this;
		// particles and hits are logged as they happen, so they can be thrown again
		for (const [k, p] of [
			[0, this.fx.smoke],
			[1, this.fx.fire],
		]) {
			const e = p.emit.bind(p);
			p.emit = q => {
				if (me.live && me.ev.length < 26000) me.ev.push([me.t, k, q]);
				e(q);
			};
		}
		const pl = this.snd.play.bind(this.snd);
		this.snd.play = (...a) => {
			if (me.live && me.sfx.length < 900) me.sfx.push([me.t, a]);
			return pl(...a);
		};
	}
	reset() {
		this.n = 0;
		this.t = 0;
		this.next = 0;
		this.ev = [];
		this.sfx = [];
		this.marks = [];
		this.live = false;
		this.on = false;
	}
	mark(k, w) {
		if (this.live) this.marks.push({ t: this.t, k, w });
	}
	// called every frame of the run, after everything has moved
	write(dt) {
		this.live = true;
		this.t += dt;
		if (this.t < this.next || this.n >= MAX) return;
		this.next = this.n / HZ + 1 / HZ;
		if (this.t > this.next) this.next = this.t;
		const D = this.D,
			o = this.n++ * ST,
			{ P, G, C, car, her, boss, agents, pulse } = this,
			r = car.root,
			W = car.W;
		D.set(
			[
				this.t,
				G.time,
				G.front,
				G.seen,
				U.rain.value,
				U.night.value,
				U.wet.value,
				U.lift.value,
				G.quake,
				r.position.x,
				r.position.y,
				r.position.z,
				r.quaternion.x,
				r.quaternion.y,
				r.quaternion.z,
				r.quaternion.w,
				car.body.rotation.x,
				car.body.rotation.z,
				car.body.position.y,
				P.spin,
				W[0].hub.rotation.y,
				W[0].dy || 0,
				P.boosting ? 1 : 0,
				G.rush,
				C.beam.value,
				C.dmg.value,
				C.brake.value,
				pulse.t,
				P.d,
				P.chi,
				P.speed,
				P.gy,
				G.score,
				G.world === 'dusk' ? 1 : 0,
				C.portal.value,
				G.hit,
				U.eat.value.x,
				U.eat.value.y,
				G.forkN || 0,
				C.pack?.() || 0,
				C.pull.value,
				...T.RING.flatMap(q => [q.x, q.z, q.t, q.k, q.c]),
			],
			o
		);
		D.set(agents.rec, o + A0);
		const h = her.g,
			hv = her.V;
		D.set(
			[
				h.visible ? hv.show.value : 0,
				hv.jaw.value,
				h.position.x,
				h.position.y,
				h.position.z,
				h.quaternion.x,
				h.quaternion.y,
				h.quaternion.z,
				h.quaternion.w,
				h.scale.x,
				hv.eyes.value,
				hv.wide.value,
			],
			o + H0
		);
		const k = boss.hand;
		D.set(
			[
				k.visible ? k.userData.show.value : 0,
				k.position.x,
				k.position.y,
				k.position.z,
				k.quaternion.x,
				k.quaternion.y,
				k.quaternion.z,
				k.quaternion.w,
				Math.sign(k.scale.x),
			],
			o + K0
		);
		T.HOLES.forEach((h, i) =>
			D.set(
				[
					h.live ? 1 : 0,
					h.d,
					h.x,
					h.r,
					h.o,
					h.wait > 0 ? 1 : 0,
					h.fill ?? (h.warn ? 1 - h.wait / h.warn : 0),
					h.kind,
				],
				o + L0 + i * 8
			)
		);
		D.set(boss.slabs.instanceMatrix.array, o + B0);
	}
	// the best few moments, in the order they happened
	cut() {
		const got = [],
			L = this.t;
		for (const m of [...this.marks].sort((a, b) => b.w - a.w || b.t - a.t)) {
			if (got.length >= 5) break;
			if (m.t < 0.8 || got.some(q => Math.abs(q.t - m.t) < 2.5)) continue;
			got.push(m);
		}
		if (!got.length && L > 4) got.push({ t: L * 0.5, k: '', w: 1 }, { t: L - 1.2, k: '', w: 1 });
		return got
			.sort((a, b) => a.t - b.t)
			.map((m, i) => ({
				...m,
				a: Math.max(0.05, m.t - 1.25),
				b: Math.min(L - 0.05, m.t + (m.k === 'won' ? 1.7 : m.k === 'jump' ? 2.1 : 1.05)),
				cam: this.angle(m.k, i),
				side: i % 2 ? 1 : -1,
			}));
	}
	angle(k, i) {
		return (
			{
				jump: 'front',
				hit: 'wide',
				won: 'wide',
				boost: 'low',
				kill: 'low',
				hole: 'crane',
				pulse: 'crane',
				slam: 'front',
				slide: 'track',
				exit: 'gate',
				end: 'front',
			}[k] || ['track', 'low', 'front'][i % 3]
		);
	}
	begin() {
		this.live = false;
		this.clips = this.cut();
		this.i = -1;
		this.on = true;
		this.done = false;
		this.total = this.clips.reduce((s, c) => s + this.len(c), 0) + 2.6;
		this.run = 0;
		this.fx.clear();
		this.nextClip();
		return this.clips.length > 0;
	}
	rate(c, t) {
		const x = Math.abs(t - c.t);
		return T.mix(0.36, 1, T.smooth(0.22, 0.62, x));
	}
	len(c) {
		let s = 0;
		for (let t = c.a; t < c.b; t += 1 / 60) s += 1 / 60 / this.rate(c, t);
		return s;
	}
	nextClip() {
		this.i++;
		const c = (this.c = this.clips[this.i]);
		if (!c) {
			this.card = 0;
			return;
		}
		this.now = c.a;
		this.fx.clear();
		this.fresh = true;
		this.e = this.ev.findIndex(e => e[0] >= c.a - 0.5);
		this.s = this.sfx.findIndex(e => e[0] >= c.a);
		this.sample(c.t);
		v.set(this.F[9], this.F[10], this.F[11]);
		this.spot = v.clone();
		this.spotChi = this.F[29];
	}
	sample(t) {
		const D = this.D,
			F = this.F;
		let i = Math.min(this.n - 2, Math.max(0, Math.floor(t * HZ)));
		while (i > 0 && D[i * ST] > t) i--;
		while (i < this.n - 2 && D[(i + 1) * ST] <= t) i++;
		const a = i * ST,
			b = a + ST,
			jump = Math.abs(D[b + 28] - D[a + 28]) > 9,
			k = jump ? 0 : T.clamp((t - D[a]) / Math.max(1e-4, D[b] - D[a]));
		for (let j = 0; j < ST; j++) F[j] = D[a + j] + (D[b + j] - D[a + j]) * k;
		for (const j of [22, 33, 36, 38, 39]) F[j] = D[a + j];
		for (const o of [41, 46]) {
			for (const j of [0, 1, 3, 4]) F[o + j] = D[a + o + j];
			if (D[b + o + 2] < D[a + o + 2]) F[o + 2] = D[a + o + 2];
		}
		for (let q = 0; q < 3; q++) {
			const o = A0 + q * 20;
			F[o + 19] = D[a + o + 19];
			F[o + 15] = D[a + o + 15] && D[b + o + 15] ? 1 : D[a + o + 15];
			if (D[a + o + 15] !== D[b + o + 15]) for (let j = 0; j < 19; j++) if (j !== 15) F[o + j] = D[a + o + j];
		}
		for (let h = 0; h < T.HOLES.length; h++)
			for (const j of [0, 1, 2, 3, 5, 7]) F[L0 + h * 8 + j] = D[a + L0 + h * 8 + j];
		for (let s = 0; s < SLABS; s++) {
			const o = B0 + s * 16;
			if (
				!D[a + o + 15] ||
				!D[b + o + 15] ||
				Math.hypot(D[b + o + 12] - D[a + o + 12], D[b + o + 14] - D[a + o + 14]) > 14
			)
				for (let j = 0; j < 16; j++) F[o + j] = D[a + o + j];
		}
		F[K0 + 8] = D[a + K0 + 8];
		return F;
	}
	// move the clock and put everything where it was. Returns false when the film is over
	step(dt) {
		this.run += dt;
		if (!this.c) {
			this.card += dt;
			if (this.card > 2.6) {
				this.done = true;
				return false;
			}
			return true;
		}
		const c = this.c,
			r = (this.dtr = this.rate(c, this.now) * dt);
		this.now += r;
		if (this.now >= c.b) {
			this.nextClip();
			if (!this.c) return true;
		}
		const t = this.now,
			F = this.sample(t),
			{ P, G, C, car, her, boss, agents, pulse } = this;
		while (this.e >= 0 && this.e < this.ev.length && this.ev[this.e][0] <= t) {
			const e = this.ev[this.e++];
			(e[1] ? this.fx.fire : this.fx.smoke).emit(e[2]);
		}
		while (this.s >= 0 && this.s < this.sfx.length && this.sfx[this.s][0] <= t)
			this.snd.play(...this.sfx[this.s++][1]);
		this.fx.update(r);
		const w = F[33] ? 'dusk' : 'day';
		if (G.world !== w) this.world(w);
		G.time = F[1];
		G.front = F[2];
		G.seen = F[3];
		U.rain.value = F[4];
		U.night.value = F[5];
		U.wet.value = F[6];
		U.lift.value = F[7];
		{
			U.eat.value.set(-1, 0, 0, 1);
			C.unpack?.(F[39]);
		}
		G.quake = F[8];
		this.drops.visible = F[4] > 0.01;
		G.rush = F[23];
		G.shown = F[32];
		P.boosting = F[22] > 0.5;
		P.d = F[28];
		P.chi = F[29];
		P.speed = F[30];
		P.gy = F[31];
		P.x = F[9];
		P.y = F[10];
		P.z = F[11];
		C.beam.value = F[24];
		C.dmg.value = F[25];
		C.brake.value = F[26];
		C.portal.value = F[34];
		C.pull.value = F[40];
		C.gone.value = C.mat.value = C.eat.value = 0;
		T.RING.forEach((q, i) => {
			const o = 41 + i * 5;
			q.x = F[o];
			q.z = F[o + 1];
			q.t = F[o + 2];
			q.k = F[o + 3];
			q.c = F[o + 4];
		});
		const R = car.root;
		R.position.set(F[9], F[10], F[11]);
		R.quaternion.set(F[12], F[13], F[14], F[15]).normalize();
		car.body.rotation.set(F[16], 0, F[17]);
		car.body.position.y = F[18];
		for (const w of car.W) {
			w.hub.position.y = w.y + F[21];
			w.hub.rotation.y = w.steer ? F[20] : 0;
			w.spin.rotation.x = F[19];
		}
		car.blob.visible = car.glow.visible = F[10] - F[31] < 0.7;
		agents.put(F, A0);
		const h = her.g,
			hv = her.V;
		h.visible = F[H0] > 0.01;
		hv.show.value = F[H0];
		hv.jaw.value = F[H0 + 1];
		h.position.set(F[H0 + 2], F[H0 + 3], F[H0 + 4]);
		h.quaternion.set(F[H0 + 5], F[H0 + 6], F[H0 + 7], F[H0 + 8]).normalize();
		if (F[H0 + 9]) h.scale.setScalar(F[H0 + 9]);
		hv.eyes.value = F[H0 + 10];
		hv.wide.value = F[H0 + 11];
		const k = boss.hand;
		k.visible = F[K0] > 0.01;
		k.userData.show.value = F[K0];
		k.position.set(F[K0 + 1], F[K0 + 2], F[K0 + 3]);
		k.quaternion.set(F[K0 + 4], F[K0 + 5], F[K0 + 6], F[K0 + 7]).normalize();
		{
			const s = Math.abs(k.scale.y) || 10.5;
			k.scale.x = F[K0 + 8] < 0 ? -s : s;
		}
		T.HOLES.forEach((h, i) => {
			const o = L0 + i * 8;
			Object.assign(h, {
				live: F[o] > 0.5,
				d: F[o + 1],
				x: F[o + 2],
				r: F[o + 3],
				o: F[o + 4],
				wait: F[o + 5] > 0.5 ? 1 : 0,
				warn: 1,
				fill: F[o + 6],
				kind: F[o + 7],
			});
		});
		boss.draw();
		boss.slabs.instanceMatrix.array.set(F.subarray(B0, ST));
		boss.slabs.instanceMatrix.needsUpdate = true;
		boss.slabs.visible = true;
		pulse.pose(F[27], P, R.quaternion);
		return true;
	}
	camera(cam, st) {
		const c = this.c;
		if (!c) return;
		const { P } = this,
			tall = cam.aspect < 1,
			k = tall ? 1.45 : 1,
			s = c.side,
			a = P.chi,
			fx = -Math.sin(a),
			fz = -Math.cos(a),
			rx = Math.cos(a),
			rz = -Math.sin(a),
			at = (f, r, h) => cam.position.set(P.x + fx * f * k + rx * r, P.y + h, P.z + fz * f * k + rz * r),
			e = T.clamp((this.now - c.a) / (c.b - c.a));
		let ty = 0.75,
			tf = 0,
			fov = 44;
		if (c.cam === 'front') {
			at(8.4 - e * 1.6, s * (3.6 - e * 1.4), 0.75 + (c.k === 'jump' ? 0.5 : 0));
			fov = 46;
			tf = -1;
		} else if (c.cam === 'low') {
			at(-6.6, s * (3.1 - e * 1.1), 0.85);
			tf = 5;
			fov = 54;
		} else if (c.cam === 'crane') {
			at(-9.5 + e * 2, s * -4.2, 4.6 - e * 1.2);
			tf = 5;
			fov = 52;
		} else if (c.cam === 'wide') {
			at(-8.6, s * 2.2, 2.0);
			tf = 26;
			ty = 6.5;
			fov = 62;
		} else {
			const b = this.spotChi;
			cam.position.set(
				this.spot.x + Math.cos(b) * s * 7.6 - Math.sin(b) * 5,
				this.spot.y + 1.0,
				this.spot.z - Math.sin(b) * s * 7.6 - Math.cos(b) * 5
			);
			fov = T.clamp(420 / Math.max(6, cam.position.distanceTo(v.set(P.x, P.y, P.z))), 26, 58) * (tall ? 1.35 : 1);
		}
		// the exit is filmed from one spot, side on to the pull
		if (c.cam === 'gate') {
			const a = tall ? 0.62 : 1.24,
				r = tall ? 13.5 : 12,
				z = -T.END + 22;
			cam.position.set(GATE.x - Math.sin(a) * r, GATE.y - 20.8, z + Math.cos(a) * r);
			cam.up.set(0, 1, 0);
			cam.lookAt(GATE.x, GATE.y - 20.2, z - (tall ? 6 : 7.5));
			cam.fov = tall ? 74 : 64;
			return;
		}
		const g = T.groundAt(cam.position.x, -cam.position.z, st);
		if (g > P.y - 8 && cam.position.y < g + 0.5) cam.position.y = g + 0.5;
		cam.up.set(0, 1, 0);
		cam.lookAt(P.x + fx * tf, P.y + ty, P.z + fz * tf);
		cam.fov = fov * (tall && c.cam !== 'track' ? 1.12 : 1);
	}
	label() {
		const c = this.c;
		return c && Math.abs(this.now - c.t) < 0.75 && this.now > c.t - 0.1 ? LABEL[c.k] || '' : '';
	}
}
// what the clip looks like: the picture, a name, a score. Drawn on a plain canvas so it can be recorded
export class Film {
	constructor(canvas) {
		this.cv = canvas;
		this.x = canvas.getContext('2d', { alpha: false });
	}
	size(tall) {
		this.cv.width = tall ? 720 : 1280;
		this.cv.height = tall ? 1280 : 720;
	}
	open(snd) {
		this.blob = null;
		this.parts = [];
		this.rec = null;
		try {
			const st = this.cv.captureStream(30),
				au = snd.tap?.();
			if (au) for (const t of au.getAudioTracks()) st.addTrack(t);
			const type = [
				'video/mp4;codecs=avc1.4d0028,mp4a.40.2',
				'video/mp4',
				'video/webm;codecs=vp9,opus',
				'video/webm',
			].find(t => window.MediaRecorder?.isTypeSupported(t));
			if (!type) return false;
			this.type = type.split(';')[0];
			const r = (this.rec = new MediaRecorder(st, {
				mimeType: type,
				videoBitsPerSecond: 9e6,
				audioBitsPerSecond: 128e3,
			}));
			r.ondataavailable = e => {
				if (e.data.size) this.parts.push(e.data);
			};
			this.over = new Promise(
				k =>
					(r.onstop = () => {
						this.blob = this.parts.length ? new Blob(this.parts, { type: this.type }) : null;
						st.getVideoTracks().forEach(t => t.stop());
						k(this.blob);
					})
			);
			r.start(500);
			return true;
		} catch (e) {
			console.warn('No recording here', e);
			this.rec = null;
			return false;
		}
	}
	close() {
		if (this.rec && this.rec.state !== 'inactive') {
			this.rec.stop();
			return this.over;
		}
		return Promise.resolve(null);
	}
	draw(src, { score, label, card, final, sub }) {
		const x = this.x,
			W = this.cv.width,
			H = this.cv.height,
			u = Math.min(W, H) / 720,
			F = (s, w = 500) => (x.font = `${w} ${s * u * 0.8}px "PP Neue Montreal","Helvetica Neue",Arial,sans-serif`);
		if (card === null) {
			const a = src.width / src.height,
				b = W / H,
				sw = a > b ? src.height * b : src.width,
				sh = a > b ? src.height : src.width / b;
			x.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, W, H);
		} else {
			x.fillStyle = `rgba(4,9,16,${card < 0.4 ? 0.16 : 1})`;
			x.fillRect(0, 0, W, H);
		}
		x.textBaseline = 'alphabetic';
		x.fillStyle = '#f4f7fa';
		const p = 44 * u;
		if (card === null) {
			const g = x.createLinearGradient(0, H - 190 * u, 0, H);
			g.addColorStop(0, 'rgba(4,10,18,0)');
			g.addColorStop(1, 'rgba(4,10,18,.6)');
			x.fillStyle = g;
			x.fillRect(0, H - 190 * u, W, 190 * u);
			x.fillStyle = '#f4f7fa';
			x.textAlign = 'left';
			F(30);
			x.fillText('Fetch', p, H - p);
			x.textAlign = 'right';
			F(44);
			x.fillText(score.toLocaleString('en-GB'), W - p, H - p);
			if (label) {
				x.textAlign = 'left';
				F(64);
				x.fillText(label, p, H - p - 52 * u);
			}
		} else {
			x.globalAlpha = T.clamp((card - 0.2) * 3);
			x.textAlign = 'left';
			F(104);
			x.fillText(final.toLocaleString('en-GB'), p, H / 2 + 20 * u);
			F(30, 400);
			x.fillText(sub, p, H / 2 + 76 * u);
			F(30);
			x.fillText('Fetch', p, H - p);
			x.globalAlpha = 1;
		}
	}
}
