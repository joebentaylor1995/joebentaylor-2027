// When she comes, and how. She is hardly ever there. Something that is always in view stops being frightening, so most of the run she is only a voice.
//  the eyes   once or twice, behind the hills, gone before you are sure
//  the two    a pair of dogs sitting on the road. One of them is Arlo: he barks, his tail goes, the wet road shows him back. The other does none of that
//  the reach  her hand comes out of the collapse for the back of the car when you let it get close
//  the lunge  once, on a straight piece of road, after everything has gone quiet
import * as THREE from 'three/webgpu';
import * as T from './track.js';
import { U, obstacles } from './world.js';
const E = new THREE.Euler(),
	Q = new THREE.Quaternion();
// can you see the road at b, and something waist high standing on it, from the driving seat at a?
const sees = (a, b, tall = 0.9) => {
	const h0 = T.roadH(a) + 1.6,
		h1 = T.roadH(b) + tall,
		dir = Math.atan2(T.roadX(a + 12) - T.roadX(a), 12),
		to = Math.atan2(T.roadX(b) - T.roadX(a), b - a);
	if (Math.abs(dir - to) > 0.34) return false;
	for (let k = 0.1; k < 1; k += 0.1) if (T.roadH(a + (b - a) * k) > h0 + (h1 - h0) * k - 0.15) return false;
	return true;
};
const where = (from, to, r, ok) => {
	const c = [];
	for (let d = from; d < to; d += 6) if (ok(d)) c.push(d);
	return c.length ? c[(r() * c.length) | 0] : 0;
};
export const WIDE = 3.9;
export class Haunt {
	constructor(arlo, fake, runner, hand) {
		Object.assign(this, { arlo, fake, runner, hand });
		this.reset(1);
	}
	reset(level, seed = (Math.random() * 1e6) | 0, seen = false) {
		const r = T.rand(seed + 5);
		this.eyes = [330 + r() * 70, 2560 + r() * 90];
		// two places with clear road in front of them, where you can see both dogs from a long way back
		const open = d =>
			!T.tinyAt(d, 130) &&
			T.GAPS.every(g => d < g.d - 42 || d > g.d + g.len + (g.side ? 44 : 105)) &&
			T.FORKS.every(f => d < f.a - 34 || d > f.b + 62) &&
			obstacles.every(o => o.d < d - 48 || o.d > d + 12) &&
			sees(d - 118, d) &&
			sees(d - 78, d) &&
			sees(d - 45, d);
		this.pairs = [where(300, 1240, r, open), where(1580, 2100, r, open)]
			.filter(Boolean)
			.map(d => ({ d, side: r() < 0.5 ? -1 : 1, st: 0, t: 0, b: 0, k: 0 }));
		this.got = null;
		this.ran = -1;
		// the first time is certain. After that you never know
		const jump = d => T.GAPS.some(g => !g.side && g.d > d - 10 && g.d < d + 190),
			fork = d => T.FORKS.some(f => f.a < d + 170 && f.b > d - 20),
			near = d => this.pairs.some(p => Math.abs(p.d - d) < 260);
		this.lunge =
			!seen || r() < 0.55
				? where(
						1300,
						2860,
						r,
						d => !jump(d) && !fork(d) && !near(d) && sees(d + 40, d + 85, 3) && sees(d + 95, d + 140, 3)
					)
				: 0;
		this.lt = -1;
		this.grip = 0;
		this.gt = 0;
		this.side = 1;
		this.hush = 0;
		this.slow = 0;
		this.scare = false;
		this.pop = null;
		this.away();
	}
	away() {
		for (const a of [this.arlo, this.fake, this.runner]) {
			a.g.visible = false;
			a.g.scale.setScalar(1);
			a.u.false_.value = a.u.gone.value = 0;
			a.u.cut.value = -1e4;
			a.g.rotation.set(0, 0, 0);
			a.gust = 0;
			a.look = 0;
			a.mesh.castShadow = true;
		}
		this.arlo.still = false;
		this.arlo.smile = 1;
		U.spot.value.set(1e5, 1e5, 1e5, 1e5);
	}
	// the road is kept clear of everything else while you make up your mind
	// how far to lean in while time is slow, so you can really look at them
	get lean() {
		return this.slow && this.pair ? 1 : this.ran >= 0 && this.ran < 1.9 ? 0.55 : 0;
	}
	get choosing() {
		return this.pair && this.pair.st < 4;
	}
	get quiet() {
		return this.lt >= 0 && this.lt < 1.75;
	}
	// P, G, u, her, snd, dt, on: false while the villain fights or anything else needs the screen. calm: no sudden movement
	update(dt, { P, G, u, her, snd, on, calm, talk, jolt, freeze }) {
		if (this.eyes.length && P.d > this.eyes[0]) {
			this.eyes.shift();
			if (on) {
				her.show('sky', 4.6, 0);
				snd.play('breath', 0.55);
				talk(this.eyes.length ? 'arlo' : 'wait');
			}
		}
		// which one is he?
		const D =
				this.pairs.find(p => p.st && p.st < 5) ||
				this.pairs.find(p => !p.st && P.d > p.d - 235 && P.d < p.d - 60),
			A = this.arlo,
			F = this.fake;
		this.pair = D && D.st < 4 ? D : null;
		if (this.ran < 0) {
			this.slow = 0;
			this.scare = false;
		}
		if (D && !D.st) {
			if (on) {
				D.st = 1;
				A.t = F.t = 0;
				A.sm = A.smile = 1;
				F.sm = F.smile = 0;
				F.still = true;
				F.amp = 0;
				F.cock = F.lookX = 0;
			} else if (P.d > D.d - 70) D.st = 5;
		}
		if (D && D.st && D.st < 5) {
			const gap = D.d - P.d,
				big = T.mix(1.9, 4.2, T.smooth(8, 90, gap)),
				at = [
					[A, D.side],
					[F, -D.side],
				].map(([a, s]) => {
					const x = T.xOf(s * WIDE, D.d);
					a.g.position.set(x, T.groundAt(x, D.d, this.S), -D.d);
					a.g.rotation.y = Math.atan2(P.x - x, P.z + D.d);
					a.g.scale.setScalar(big);
					a.u.wind.value = 0.35;
					a.u.rim.value.set(1.3, 1.05, 0.75);
					a.u.fill.value = T.mix(0.9, 2.6, T.smooth(70, 40, gap));
					a.lod(gap / 2.6);
					return x;
				});
			if (D.st < 4) {
				A.g.visible = F.g.visible = true;
				F.mesh.castShadow = false;
				U.spot.value.set(at[0], -D.d, at[1], -D.d);
				U.eye.value.set(P.x, P.z + 5);
				A.mood = 1;
				D.b -= dt;
				if (gap < 175 && gap > 6 && D.b < 0) {
					D.b = gap < 125 ? 0.95 : 1.5;
					snd.woof('woof', T.smooth(215, 25, gap) * 0.75 + 0.25, D.side * 0.85);
					A.bark();
				}
				// he does not blink, he does not breathe, and as you reach him he turns his head the wrong way
				F.mood = 0;
				D.k = Math.max(D.k, T.smooth(24, 5, gap));
				F.u.false_.value = D.k;
				F.cock += (D.k * 1.9 * D.side - F.cock) * Math.min(1, dt * 14);
				F.want = F.cock;
				F.next = 1;
				const mine = Math.abs(u - D.side * WIDE),
					his = Math.abs(u + D.side * WIDE);
				this.scare = !calm && gap < 24 && gap > 1 && his < mine;
				this.slow = calm || gap > 104 || gap < 4 ? 0 : this.scare ? 0.55 : 0.74;
				if (gap < 5) {
					const k = mine < his ? 'real' : 'fake';
					this.got = Math.min(mine, his) < 3.4 ? k : 'none';
					D.st = 4;
					D.t = 0;
					this.slow = 0;
					this.scare = false;
					if (this.got === 'real') {
						this.ran = 0;
						this.rs = D.side;
						A.g.visible = false;
						this.runner.u.gone.value = 0;
						this.runner.g.scale.setScalar(1.45);
					} else if (this.got === 'fake') {
						this.pop = [at[1], F.g.position.y, -D.d];
						F.g.visible = false;
						A.smile = 0;
						snd.play('whine', 0.8, 1, D.side * 0.6);
					} else {
						A.smile = 0;
						snd.play('whine', 0.6, 1, D.side * 0.6);
					}
				}
			} else {
				D.t += dt;
				F.u.gone.value = Math.min(1, D.t * 1.6);
				if (D.t > 0.9 || gap < -26) {
					D.st = 5;
					A.g.visible = F.g.visible = false;
					F.mesh.castShadow = true;
					F.u.false_.value = F.u.gone.value = 0;
					A.g.scale.setScalar(1);
					F.g.scale.setScalar(1);
					U.spot.value.set(1e5, 1e5, 1e5, 1e5);
				}
			}
			if (A.g.visible) A.update(dt);
			if (F.g.visible) F.update(dt);
		}
		// you found him. For a moment he runs beside you, flat out, and then he is gone on ahead
		if (this.ran >= 0) {
			const R = this.runner,
				t = (this.ran += dt),
				k = T.smooth(0, 0.5, t),
				d = P.d + T.mix(5, 2.1, k) + T.smooth(1.7, 2.9, t) * 13,
				w = T.clamp(u + this.rs * T.mix(2.0, 2.75, k), -7.4, 7.4),
				x = T.xOf(w, d, P.b);
			R.g.visible = t < 2.9;
			R.g.position.set(x, T.groundAt(x, d, this.S), -d);
			R.g.rotation.y = Math.PI + Math.atan(-T.roadSlope(d, P.b));
			R.u.rim.value.set(1.5, 1.15, 0.7);
			R.u.fill.value = 0.55;
			R.u.gone.value = T.smooth(2.0, 2.85, t);
			R.lod(13);
			R.update(dt, { go: 1, fast: 3.6, turn: t > 0.5 && t < 1.6 ? -this.rs * 0.8 : 0 });
			if (t > 0.25 && !this.ra) {
				this.ra = 1;
				snd.play('paws', 0.7, 1.25, this.rs * 0.6);
			}
			if (t > 0.8 && this.ra < 2) {
				this.ra = 2;
				snd.woof('woof2', 1, this.rs * 0.7);
				R.bark();
			}
			if (t > 2.05 && this.ra < 3) {
				this.ra = 3;
				this.got = 'gift';
				snd.woof('woof', 0.55, this.rs * 0.3);
			}
			if (t > 2.9) {
				this.ran = -1;
				this.ra = 0;
				R.u.gone.value = 0;
				R.g.scale.setScalar(1);
			}
		}
		// the lunge
		if (this.lunge && on && !calm && !D && P.d > this.lunge && P.speed > 24 && !P.air) {
			this.lunge = 0;
			this.lt = 0;
			snd.shut();
			snd.mood(0.02, 260, 1, 0.35);
			snd.play('breath', 0.9, 1.25);
		}
		if (this.lt >= 0) {
			const w = this.lt;
			this.lt += dt;
			const at = q => w < q && this.lt >= q;
			if (at(0.75)) {
				her.show('rush', 6, 1);
				her.V.show.value = 1;
			}
			if (at(1.3)) snd.beep(38, 0.5, 0.2);
			if (at(1.92)) {
				snd.play('scream', 0.8) || snd.boom(1);
				jolt(0, 0.8, 3, 0, 30);
			}
			if (at(2.62)) {
				her.reset();
				snd.mood(0.5, 19000, 1, 0.9);
				snd.boom(0.7);
				jolt((Math.random() - 0.5) * 4, 1.5, -4, 0.6, -40);
				freeze(0.07);
				G.hit = Math.max(G.hit, 0.7);
				this.boom = 1;
			}
			if (this.lt > 3) this.lt = -1;
		}
		// the reach. How far it has you is how close you are to being caught
		const H = this.hand,
			UD = H.userData,
			near = on ? T.smooth(46, 16, G.gap) : 0;
		if (!this.busy) {
			this.grip += (near - this.grip) * Math.min(1, dt * 3.2);
			if (this.grip > 0.02) {
				this.gt += dt * (1 + this.grip * 1.5);
				if (this.gt > 2.6) {
					this.gt = 0;
					this.side *= -1;
					snd.play('swipe', 0.35 * this.grip, 0.7, this.side * 0.6);
				}
				const s = Math.sin(Math.min(1, this.gt / 2.3) * Math.PI) ** 0.8,
					si = Math.sin(P.chi),
					co = Math.cos(P.chi),
					back = T.mix(1.6, -0.4, s * this.grip),
					out = this.side * T.mix(5.4, 1.3, s * this.grip),
					claw = Math.sin(this.gt * 19) * 0.05 * s;
				H.visible = true;
				UD.show.value = this.grip * Math.min(1, s * 1.5);
				H.position.set(
					P.x + si * back + co * out,
					P.y + T.mix(2.0, 0.95, s) + claw,
					P.z + co * back - si * out
				);
				H.quaternion.setFromEuler(E.set(-0.25 + claw, P.chi + this.side * 0.35, -this.side * 1.05, 'YXZ'));
				H.scale.set(-this.side * 2.7, 2.7, 2.7);
				UD.hot.value = 0.35 + this.grip * 0.5;
				this.held = true;
			} else if (this.held) {
				this.held = false;
				H.visible = false;
				UD.show.value = 0;
			}
		}
	}
}
