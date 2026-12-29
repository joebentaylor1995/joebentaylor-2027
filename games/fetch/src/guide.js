// Arlo, somewhere ahead, calling you home. Nothing is ever written down: you hear which side he is on.
//  one bark    come this way. The solid side of a broken road, a narrow lane, the half of the bridge she is not about to hit
//  two barks   something is coming at you from that side
// The rest of the time he is just out there, and the closer you get to the exit the closer he sounds.
import * as T from './track.js';
export class Guide {
	constructor(snd) {
		this.snd = snd;
		this.reset();
	}
	reset() {
		this.i = 0;
		this.wait = 3;
		this.idle = 5;
		this.told = new Set();
		this.n = 0;
		this.last = -9;
		this.log = [];
	}
	bark(kind, near, pan, why) {
		if (this.t - this.last < 0.55) return false;
		this.last = this.t;
		this.idle = 0;
		this.n++;
		this.log.push([why, kind, +near.toFixed(2), +pan.toFixed(2)]);
		if (this.log.length > 40) this.log.shift();
		this.snd.woof(kind, near, pan);
		return true;
	}
	// an agent is about to swing at you, or she is about to hit the road
	watch(side) {
		this.bark('woof2', 0.95, side * 0.85, 'ram');
	}
	come(side, why = 'her') {
		this.bark('woof', 0.9, side * 0.75, why);
	}
	update(dt, { P, u, on, busy, boss }) {
		this.t = (this.t || 0) + dt;
		if (!on) return;
		this.idle += dt;
		const v = Math.max(24, P.speed),
			pr = T.clamp(P.d / T.END),
			once = (k, f) => {
				if (this.told.has(k)) return;
				if (f()) this.told.add(k);
			};
		if (busy) return;
		// the narrow lane: twice, once with time to think and once more at the split
		if (!P.b)
			T.FORKS.forEach((f, i) => {
				const s = Math.sign(T.xOf(0, (f.a + f.b) / 2, 1) - T.xOf(0, (f.a + f.b) / 2, 0));
				for (const [k, q] of [
					[0, 2.9],
					[1, 1.35],
				])
					if (P.d > f.a - v * q && P.d < f.a + 12)
						once(`f${i}${k}`, () => this.bark('woof', 0.62 + k * 0.33, s * 0.9, 'lane'));
			});
		// half the road is about to be gone, and you are on that half
		if (!P.b)
			T.GAPS.forEach((g, i) => {
				if (g.side && P.d > g.d - v * 1.55 && P.d < g.d - v * 0.35 && u * g.side > -1.2 && !T.forkAt(g.d))
					once('g' + i, () => this.bark('woof', 0.92, -g.side * 0.85, 'gap'));
			});
		// and otherwise, now and then, from wherever the exit is
		const gap = P.d > 3900 ? 4.6 : T.mix(14, 8, pr);
		if (this.idle > gap && !boss) {
			const X = T.roadX(Math.min(T.END, P.d + 420)) - P.x,
				a = Math.atan2(X, 420) + P.chi;
			this.bark(
				Math.random() < 0.3 ? 'woof2' : 'woof',
				P.d > 3900 ? T.mix(0.4, 1, T.smooth(3900, T.END - 40, P.d)) : T.mix(0.1, 0.42, pr),
				T.clamp(a * 1.6, -0.6, 0.6),
				'home'
			);
		}
	}
}
