// Quick time events. Agents: a ring closes on a key while the world slows down; answer before it lands.
// A tap or a click anywhere counts from the moment the prompt is up, and so does the arrow key. The ring is only how long you have left.
const $ = id => document.getElementById(id),
	C = 2 * Math.PI * 52;
export const PAD = [4, 5]; // left and right bumper
export class QTE {
	constructor(touch) {
		this.touch = touch;
		this.q = null;
		this.el = $('qte');
		this.ring = $('qring');
		this.key = $('qkey');
		this.zone = $('qzone');
		this.was = [0, 0];
		this.fade = 0;
		this.pad = false;
		this.st = 0;
		this.held = 0;
		this.fresh = true;
	}
	// o: { side: 'l' | 'r', time (seconds the player feels), slow, open: 0..1, at(): 0..1 when the world sets the pace, mash: n, hit(), miss() }
	start(o) {
		this.q = { t: 0, n: 0, open: 0.62, slow: 0.3, side: Math.random() < 0.5 ? 'l' : 'r', ...o };
		const q = this.q,
			e = this.el;
		e.className = 'on' + (q.mash ? ' mash' : '');
		this.key.textContent = this.touch ? 'Tap' : q.side === 'l' ? '←' : '→';
		e.classList.toggle('word', this.touch);
		this.held = 0;
		e.style.setProperty('--x', q.mash ? 0 : q.side === 'l' ? -1 : 1);
		this.draw(0);
		return q;
	}
	get on() {
		return !!this.q;
	}
	get slow() {
		return this.q ? this.q.slow : 1;
	}
	press(side) {
		const q = this.q;
		if (!q) return;
		if (q.mash) {
			if (q.lastKey === side && side !== 'any' && !this.touch) return;
			q.lastKey = side;
			q.n++;
			this.el.classList.remove('tick');
			void this.el.offsetWidth;
			this.el.classList.add('tick');
			if (q.n >= q.mash) this.done(true);
			return;
		}
		if (side === 'any' || side === q.side) this.done(true);
	}
	done(ok) {
		const q = this.q;
		if (!q) return;
		this.q = null;
		this.el.className = ok ? 'on hit' : 'on miss';
		this.fade = 0.55;
		ok ? q.hit?.() : q.miss?.();
	}
	cancel() {
		this.q = null;
		this.fade = 0;
		this.el.className = '';
	}
	// dt is real time, not slowed. steer: what the keys or the stick say, -1..1
	update(dt, steer = 0) {
		if (!this.touch) {
			const d = steer < -0.5 ? 'l' : steer > 0.5 ? 'r' : 0;
			if (d !== this.st) {
				this.held = 0;
				if (d) this.press(d);
			} else if (d) {
				this.held += dt;
				const q = this.q;
				if (q && !q.mash && this.held > 0.12 && (q.k || 0) >= q.open)
					this.press(d); /* already turning that way when it came up */
			}
			this.st = d;
		}
		const gp = navigator.getGamepads?.()[0];
		if (gp)
			PAD.forEach((b, i) => {
				const v = gp.buttons[b]?.pressed;
				if (v) this.pad = true;
				if (v && !this.was[i]) this.press(i ? 'r' : 'l');
				this.was[i] = v;
			});
		if (this.fade > 0 && (this.fade -= dt) <= 0) this.el.className = '';
		const q = this.q;
		if (!q) return;
		q.t += dt;
		if (q.mash) {
			this.draw(q.n / q.mash);
			if (!this.touch) this.key.textContent = q.lastKey === 'l' ? '→' : '←';
			if (q.t > q.time) this.done(false);
			return;
		}
		q.k = q.at ? q.at() : q.t / q.time;
		this.draw(q.k);
		this.el.classList.add('now');
		const a = __HOOKS__ && window.__qte;
		if (a === 1 && q.k > (q.open + 1) / 2) this.done(true);
		else if (q.k >= (q.over || 1.12)) this.done(false);
	}
	draw(k) {
		const q = this.q;
		if (q?.mash) {
			this.ring.style.transform = 'none';
			this.ring.style.strokeDasharray = `${C * Math.min(1, k)} ${C}`;
		} else {
			this.ring.style.strokeDasharray = 'none';
			this.ring.style.transform = `scale(${2.15 - 1.15 * Math.min(1, k)})`;
		}
	}
}
