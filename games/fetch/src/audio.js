// Motor, wind and birds are synthesised. Hits, tyres, the collapse, rain and her voice are recordings, added when they have loaded.
import { LINES } from './lines.js';
import { SOUNDS } from './sounds.js';
import { url } from './files.js';
import { lips } from './lips.js';
const LOOPS = { agent: 2.05, roar: 7, tyre: 0.9, rain: 8.8, meadow: 13.6, embers: 5.5 };
export class Sound {
	constructor() {
		this.on = true;
		this.vol = { music: 1, fx: 1, voice: 1 };
		try {
			const v = JSON.parse(localStorage.getItem('fetch-sound')) || {};
			for (const k in this.vol) if (v[k] >= 0 && v[k] <= 1) this.vol[k] = v[k];
		} catch {}
		this.beat = 0;
		this.raw = {};
		this.buf = {};
		this.L = {};
		this.level = 0;
		this.now = null;
		this.last = {};
	}
	// fetch while the title is up, decode after the first tap
	fetch() {
		const kind = (this.kind = new Audio().canPlayType('audio/ogg; codecs=opus') ? 'opus' : 'mp3'),
			get = n => fetch(url(`${n}.${kind}`)).then(r => (r.ok ? r.arrayBuffer() : Promise.reject())),
			where = SOUNDS[kind].effects;
		get('effects')
			.then(b => {
				for (const k in where) {
					this.raw[k] = b.slice(...where[k]);
					if (this.c || this.set) this.decode(k);
				}
			})
			.catch(() => 0);
		get('voice')
			.then(b => {
				this.vox = b;
			})
			.catch(() => 0);
	}
	get codec() {
		return (
			this.c || (this.off ??= new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 48000))
		);
	}
	// everything that can be unpacked before the first tap, one at a time, so pressing Drive has nothing left to unpack
	early() {
		try {
			this.codec;
			this.set = true;
			this.noises(this.codec);
			for (const k in this.raw) this.decode(k);
			this.first = setInterval(() => {
				if (this.vox) {
					clearInterval(this.first);
					this.words('start').catch(() => 0);
				}
			}, 200);
		} catch {}
	}
	decode(k) {
		const b = this.raw[k];
		if (!b) return;
		delete this.raw[k];
		this.queue = (this.queue || Promise.resolve())
			.then(() => this.codec.decodeAudioData(b))
			.then(a => {
				this.buf[k] = a;
				if (LOOPS[k] && this.c) this.loopUp(k, a);
			})
			.catch(() => 0);
	}
	// one line of hers, unpacked when it is needed. The last few are kept
	async words(k) {
		const V = (this.said_ ??= new Map()),
			p = SOUNDS[this.kind]?.voice[k];
		if (V.has(k)) return V.get(k);
		if (!p || !this.vox) return null;
		const a = await this.codec.decodeAudioData(this.vox.slice(p[0], p[1]));
		V.set(k, a);
		if (V.size > 4) V.delete(V.keys().next().value);
		return a;
	}
	loopUp(k, a) {
		const c = this.c,
			s = c.createBufferSource(),
			g = c.createGain(),
			p = c.createStereoPanner?.(),
			pad = Math.min(0.12, (a.duration - LOOPS[k]) / 2);
		s.buffer = a;
		s.loop = true;
		s.loopStart = pad;
		s.loopEnd = pad + LOOPS[k];
		g.gain.value = 0;
		s.connect(g);
		p ? g.connect(p).connect(this.out) : g.connect(this.out);
		s.start(0, pad + Math.random());
		this.L[k] = { s, g, p };
	}
	// one recording. false when it is not there yet, so the caller can fall back to a synth
	play(k, gain = 1, rate = 1, pan = 0) {
		const b = this.buf[k];
		if (!b || !this.c) return false;
		const c = this.c,
			s = c.createBufferSource(),
			g = c.createGain();
		s.buffer = b;
		s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
		g.gain.value = gain;
		s.connect(g);
		if (pan && c.createStereoPanner) {
			const p = c.createStereoPanner();
			p.pan.value = Math.max(-1, Math.min(1, pan));
			g.connect(p).connect(this.out);
		} else g.connect(this.out);
		s.start();
		return true;
	}
	// Arlo. near: 1 beside you, 0 somewhere over the hills. He has his own way out, past everything else, and the song makes room for him
	woof(k = 'woof', near = 1, pan = 0, gain = 1, rate = 1) {
		const b = this.buf[k];
		if (!b || !this.c) return false;
		const c = this.c,
			t = c.currentTime,
			s = c.createBufferSource(),
			f = c.createBiquadFilter(),
			g = c.createGain(),
			p = c.createStereoPanner?.();
		if (!this.dogOut) {
			const o = (this.dogOut = c.createGain());
			o.gain.value = this.lv('fx');
			o.connect(this.bus);
		}
		s.buffer = b;
		s.playbackRate.value = rate * (0.97 + Math.random() * 0.05);
		f.type = 'lowpass';
		f.frequency.value = 650 + near * near * 11000;
		g.gain.value = gain * (0.3 + 0.95 * near);
		let last = g;
		s.connect(f).connect(g);
		if (p) {
			p.pan.value = Math.max(-1, Math.min(1, pan));
			g.connect(p);
			last = p;
		}
		last.connect(this.dogOut);
		if (near < 0.8 && c.createDelay) {
			const d = c.createDelay(1),
				e = c.createGain(),
				q = c.createBiquadFilter(),
				w = c.createGain();
			d.delayTime.value = 0.31;
			e.gain.value = 0.34;
			w.gain.value = 0.55 * (1 - near);
			q.type = 'lowpass';
			q.frequency.value = 900;
			last.connect(d);
			d.connect(q).connect(e).connect(d);
			q.connect(w).connect(this.dogOut);
			setTimeout(() => {
				try {
					w.disconnect();
					e.disconnect();
				} catch {}
			}, 3200);
		} /* the hills answer */
		if (this.dk && gain * near > 0.35) {
			this.dk.gain.cancelScheduledValues(t);
			this.dk.gain.setTargetAtTime(0.66, t, 0.02);
			this.dk.gain.setTargetAtTime(1, t + 0.22, 0.22);
		}
		s.start();
		return true;
	}
	// her. Returns the line if she speaks. A line only gives way to one at least as important
	line(keys, gap = 0) {
		if (this.hush) return null;
		const list = [].concat(keys),
			k =
				list.length > 1
					? list.filter(q => q !== this.last.k)[(Math.random() * (list.length - 1)) | 0] || list[0]
					: list[0],
			l = LINES[k],
			t = performance.now() / 1000;
		if (!l) return null;
		if (gap && t - (this.last[list[0]] || -99) < gap) return null;
		const n = this.now;
		if (n && t < n.end && l.pri < n.pri) return null;
		this.shut();
		this.last.k = l.pri > 1 ? k : this.last.k;
		this.last[list[0]] = t;
		this.now = { key: k, pri: l.pri, at: l.at, from: t, end: t + l.len * 0.92 };
		if (l.text) this.said?.(l.text, l.len);
		const me = this.now;
		if (this.vox && this.c)
			this.words(k)
				.then(b => {
					if (!b || this.now !== me) return;
					const c = this.c,
						held = performance.now() / 1000 - t;
					me.from += held;
					me.end += held;
					if (!this.vg) {
						const g = (this.vg = c.createGain());
						g.gain.value = 1.15 * this.lv('voice');
						g.connect(this.bus);
					}
					const s = (this.vs = c.createBufferSource()),
						e = (this.ve = c.createGain()),
						now = c.currentTime;
					s.buffer = b;
					s.connect(e).connect(this.vg);
					s.start(now);
					me.clock =
						now +
						(b.duration > l.len + 0.11
							? 0.025
							: 0); /* some decoders keep the silence that MP3 puts in front */
					if (this.dk && l.pri > 1) {
						this.dk.gain.cancelScheduledValues(now);
						this.dk.gain.setTargetAtTime(0.74, now, 0.08);
						this.dk.gain.setTargetAtTime(1, now + Math.max(0.3, l.len - 0.7), 0.35);
					}
				})
				.catch(() => 0);
		return l;
	}
	shut() {
		if (this.vs) {
			const t = this.c.currentTime;
			this.ve.gain.setTargetAtTime(0, t, 0.02);
			try {
				this.vs.stop(t + 0.12);
			} catch {}
			this.vs = null;
		}
		this.now = null;
	}
	// her mouth right now: how open, how wide. Read from the clock the sound is playing on, allowing for the delay to your speakers
	voice() {
		const n = this.now,
			t = performance.now() / 1000;
		if (!n || t > n.end + 0.6 || (n.pri <= 1 && !this.vs)) return [0, 0.5];
		const c = this.c,
			late = c ? c.outputLatency || c.baseLatency || 0 : 0,
			q = n.clock !== undefined ? c.currentTime - n.clock - late : t - n.from;
		return q < 0 || q > n.end - n.from + 0.7 ? [0, 0.5] : lips(n.at + q + 0.015);
	}
	// the song streams from its own file. It is fetched while the title is up, and must be started by a tap
	preload(url) {
		this.song =
			window.__tune.make(); /* there is only ever one: if the game is ready first, Play on the 404 wakes this same copy */
	}
	next() {
		window.__tune.next();
	}
	music(on) {
		const a = (this.song ||= window.__song);
		if (!a || !this.c) return;
		a.volume = 1;
		a.muted = false;
		if (!this.mg2) {
			try {
				const c = this.c,
					K = window.__wall,
					s = K?.s || c.createMediaElementSource(a),
					f = (this.mf2 = K?.a || c.createBiquadFilter()),
					f2 = (this.mf3 = K?.b || c.createBiquadFilter()),
					g = (this.mg2 = c.createGain()),
					n = (this.an = c.createAnalyser()),
					[wf, wg] = this.wallAt;
				if (K) {
					K.g.disconnect();
					s.disconnect();
					f.disconnect();
					f2.disconnect();
				}
				f.type = f2.type = 'lowpass';
				f.frequency.value = f2.frequency.value = wf;
				g.gain.value = wg; /* it carries on from behind the wall, so there is no clear moment in between */
				n.fftSize = 512;
				n.smoothingTimeConstant = 0.55;
				this.bins = new Uint8Array(n.frequencyBinCount);
				s.connect(f);
				f.connect(f2);
				f2.connect(g);
				s.connect(n);
				const m = (this.mOut = c.createGain());
				m.gain.value = this.lv('music');
				const dk = (this.dk = c.createGain());
				g.connect(dk).connect(m).connect(this.bus);
			} catch {}
		}
		a.playbackRate = 1;
		if (!on && !(a === window.__song && !a.paused && !this.led) && (a.paused || a.currentTime > 1)) {
			if (a.currentTime > 45) this.next(); /* going again: something else, unless this one had only just begun */
			else a.currentTime = 0;
		}
		this.led = true; /* the first drive picks the song up where the loading left it */
		if (document.hidden) this.away = true;
		else a.play()?.catch(() => 0);
	}
	// out of sight, out of earshot. A pause that was there before stays a pause
	leave(gone) {
		const a = this.song;
		if (!a) return;
		if (gone) {
			if (!a.paused) {
				this.away = true;
				a.pause();
				this.c?.suspend?.();
			}
		} else if (this.away) {
			this.away = false;
			this.c?.resume?.();
			a.play()?.catch(() => 0);
		}
	}
	// before a drive the song is playing somewhere behind a wall: only the thump gets through. A phone's speaker has no thump, so it lets a little more past
	get wallAt() {
		return matchMedia('(pointer:coarse)').matches ? [560, 0.45] : [340, 0.25];
	}
	wall(k = 0.5) {
		const [f, g] = this.wallAt;
		this.mood(g / 2.1, f, 1, k, f);
	}
	mood(gain, cut, rate = 1, k = 0.4, cut2 = 19000) {
		if (!this.mg2) return;
		const t = this.c.currentTime;
		this.mf3.frequency.setTargetAtTime(cut2, t, k);
		this.mg2.gain.setTargetAtTime(Math.min(1.15, gain * 2.1), t, k);
		this.mf2.frequency.setTargetAtTime(cut, t, k);
		try {
			this.song.preservesPitch = this.song.webkitPreservesPitch = false;
			this.song.playbackRate = rate;
		} catch {}
	}
	// everything you hear, as a stream, for the clip
	tap() {
		if (!this.c) return null;
		if (!this.rec) {
			const r = (this.rec = this.c.createMediaStreamDestination());
			this.cp?.connect(r);
			this.mOut?.connect(r);
		}
		return this.rec.stream;
	}
	hold(p) {
		if (p) this.song?.pause();
		else this.song?.play()?.catch(() => 0);
	}
	start() {
		if (this.c) {
			this.c.resume?.();
			return;
		}
		let c;
		try {
			c = this.c = window.__ac || new (window.AudioContext || window.webkitAudioContext)();
			if (c.state === 'suspended') c.resume?.();
		} catch {
			return;
		}
		const o = (this.out = c.createGain());
		o.gain.value = 0.56 * this.lv('fx');
		const cp = c.createDynamicsCompressor();
		cp.threshold.value = -16;
		cp.ratio.value = 5;
		this.cp = cp;
		const bus = (this.bus = c.createDynamicsCompressor());
		bus.threshold.value = -4;
		bus.knee.value = 3;
		bus.ratio.value = 14;
		bus.attack.value = 0.002;
		bus.release.value = 0.12;
		bus.connect(c.destination);
		o.connect(cp).connect(bus); // everything meets here, so the song can be loud without clipping
		if (!this.white) this.noises(c);
		const w = this.white,
			b = this.brown;
		const loop = (buf, type, f, q = 0.7) => {
			const s = c.createBufferSource();
			s.buffer = buf;
			s.loop = true;
			const F = c.createBiquadFilter();
			F.type = type;
			F.frequency.value = f;
			F.Q.value = q;
			const g = c.createGain();
			g.gain.value = 0;
			s.connect(F).connect(g).connect(o);
			s.start(0, Math.random() * 2);
			return { F, g };
		};
		this.wind = loop(w, 'bandpass', 700, 0.5);
		this.tyre = loop(w, 'bandpass', 1500, 2.2);
		this.roll = loop(b, 'lowpass', 320);
		this.rumble = loop(b, 'lowpass', 85, 1.2);
		this.bits = loop(w, 'bandpass', 2600, 9);
		{
			const l = c.createOscillator(),
				lg = c.createGain();
			l.type = 'square';
			l.frequency.value = 13.7;
			lg.gain.value = 1500;
			l.connect(lg).connect(this.bits.F.frequency);
			l.start();
			const dg = (this.drone = c.createGain());
			dg.gain.value = 0;
			dg.connect(o);
			for (const f of [41.2, 41.7, 61.8, 87.3]) {
				const s = c.createOscillator(),
					q = c.createBiquadFilter();
				s.type = 'sawtooth';
				s.frequency.value = f;
				q.type = 'lowpass';
				q.frequency.value = 340;
				s.connect(q).connect(dg);
				s.start();
			}
		}
		this.storm = loop(b, 'bandpass', 210, 0.6);
		this.grit = loop(w, 'bandpass', 2100, 0.55);
		this.hiss = loop(w, 'highpass', 3600, 0.4);
		this.air = loop(w, 'lowpass', 420, 0.8);
		// the inverter: the thin electric whine that climbs with speed, and drops a tone when you lift off and it starts to recover
		{
			const g = (this.vg2 = c.createGain()),
				f = (this.vf2 = c.createBiquadFilter());
			g.gain.value = 0;
			f.type = 'bandpass';
			f.frequency.value = 1400;
			f.Q.value = 1.1;
			f.connect(g).connect(o);
			this.inv = [
				[1, 0.5, 'triangle'],
				[1.498, 0.3, 'sine'],
				[2.007, 0.34, 'sine'],
				[3.01, 0.12, 'sine'],
			].map(([r, k, t]) => {
				const s = c.createOscillator(),
					G = c.createGain();
				s.type = t;
				G.gain.value = k;
				s.connect(G).connect(f);
				s.start();
				return { s, r };
			});
		}
		const mg = (this.mg = c.createGain());
		mg.gain.value = 0;
		const mf = (this.mf = c.createBiquadFilter());
		mf.type = 'lowpass';
		mf.frequency.value = 900;
		mf.connect(mg).connect(o);
		this.osc = [
			['sawtooth', 1, 0.2],
			['sawtooth', 1.006, 0.2],
			['triangle', 2.01, 0.28],
			['sine', 5.03, 0.1],
			['sine', 7.52, 0.05],
			['sine', 0.5, 0.5],
		].map(([t, r, g]) => {
			const s = c.createOscillator();
			s.type = t;
			const G = c.createGain();
			G.gain.value = g;
			s.connect(G).connect(mf);
			s.start();
			return { s, r };
		});
		const gg = (this.gate = c.createGain());
		gg.gain.value = 0;
		gg.connect(o);
		for (const f of [110, 164.8, 220, 329.6, 440.7]) {
			const s = c.createOscillator();
			s.type = 'sine';
			s.frequency.value = f;
			const l = c.createOscillator(),
				lg = c.createGain();
			l.frequency.value = 0.13 + f / 2100;
			lg.gain.value = f * 0.004;
			l.connect(lg).connect(s.frequency);
			l.start();
			s.connect(gg);
			s.start();
		}
		for (const k in this.raw) this.decode(k);
		for (const k in LOOPS) if (this.buf[k] && !this.L[k]) this.loopUp(k, this.buf[k]);
	}
	noises(c) {
		const len = c.sampleRate * 3,
			w = (this.white = c.createBuffer(1, len, c.sampleRate)),
			b = (this.brown = c.createBuffer(1, len, c.sampleRate)),
			W = w.getChannelData(0),
			B = b.getChannelData(0);
		let l = 0;
		for (let i = 0; i < len; i++) {
			const r = Math.random() * 2 - 1;
			W[i] = r;
			l = (l + 0.02 * r) / 1.02;
			B[i] = l * 3.5;
		}
		for (let i = 0; i < 4000; i++) {
			const k = i / 4000;
			W[i] = W[i] * k + W[len - 4000 + i] * (1 - k);
			B[i] = B[i] * k + B[len - 4000 + i] * (1 - k);
		}
	}
	bird() {
		const c = this.c,
			t = c.currentTime,
			p = c.createStereoPanner?.(),
			g = c.createGain(),
			s = c.createOscillator(),
			f = 2300 + Math.random() * 2200,
			n = 2 + ((Math.random() * 4) | 0),
			k = 0.01 + Math.random() * 0.016;
		s.type = 'sine';
		g.gain.value = 0;
		for (let i = 0; i < n; i++) {
			const a = t + i * 0.13;
			s.frequency.setValueAtTime(f * (1 + Math.random() * 0.2), a);
			s.frequency.exponentialRampToValueAtTime(f * (0.75 + Math.random() * 0.6), a + 0.08);
			g.gain.setValueAtTime(0, a);
			g.gain.linearRampToValueAtTime(k, a + 0.02);
			g.gain.linearRampToValueAtTime(0, a + 0.09);
		}
		if (p) {
			p.pan.value = Math.random() * 2 - 1;
			s.connect(g).connect(p).connect(this.out);
		} else s.connect(g).connect(this.out);
		s.start(t);
		s.stop(t + n * 0.13 + 0.1);
	}
	// how loud each part is, 0 to 1, kept for next time. 1 is the mix as it was made. Loudness is not heard in a straight line, hence the curve
	lv(k) {
		return this.on ? this.vol[k] ** 1.7 : 0;
	}
	gains() {
		if (!this.c) return;
		const t = this.c.currentTime,
			q = this.trying ? 0 : 1,
			set = (n, v) => {
				if (n) {
					n.gain.cancelScheduledValues(t);
					n.gain.setTargetAtTime(v, t, 0.03);
				}
			};
		set(this.out, 0.56 * this.lv('fx') * q);
		set(this.dogOut, this.lv('fx') * q);
		set(this.vg, 1.15 * this.lv('voice') * q);
		set(this.mOut, this.lv('music'));
	}
	volume(k, v) {
		this.vol[k] = Math.max(0, Math.min(1, v));
		try {
			localStorage.setItem('fetch-sound', JSON.stringify(this.vol));
		} catch {}
		this.gains();
	}
	toggle() {
		this.on = !this.on;
		this.gains();
		return this.on;
	}
	// the volume panel. With the drive paused only the song and the samples are let through, so the engine does not drone on behind it
	trial(open, paused) {
		if (!this.c) return;
		this.trying = open && paused;
		this.gains();
		if (paused) {
			if (open) this.c.resume?.();
			else this.c.suspend?.();
			this.hold(!open);
		}
		if (!open) this.unsample();
	}
	unsample() {
		this.asked = 0;
		const o = this.one;
		this.one = null;
		if (o)
			try {
				o.stop();
			} catch {}
	}
	async sample(k) {
		if (!this.c || k === 'music') return;
		this.unsample();
		const me = (this.asked = {}),
			b = k === 'fx' ? this.buf.boost : await this.words('run').catch(() => null);
		if (!b || this.asked !== me) return;
		const c = this.c,
			s = (this.one = c.createBufferSource()),
			g = c.createGain();
		s.buffer = b;
		g.gain.value = (k === 'fx' ? 0.56 * 1.2 : 1.15) * this.lv(k);
		s.connect(g).connect(k === 'fx' ? this.cp : this.bus);
		s.start();
	}
	update(s) {
		if (!this.c) return;
		if (s.run && this.song?.paused && !(this.nudge > performance.now())) {
			this.nudge = performance.now() + 2000;
			this.song.play()?.catch(() => 0);
		}
		if (this.an) {
			this.an.getByteFrequencyData(this.bins);
			const v = (this.bins[1] + this.bins[2]) / 510;
			this.avg = (this.avg || 0.5) * 0.97 + v * 0.03;
			this.beat = Math.max(this.beat * 0.86, Math.min(1, Math.max(0, v - this.avg) * 4));
		}
		const t = this.c.currentTime,
			set = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k),
			v = Math.abs(s.vf),
			f = 46 + v * 5.4 + (s.boost ? 34 : 0) + (s.air ? 40 : 0);
		this.osc.forEach(o => set(o.s.frequency, f * o.r, 0.05));
		{
			const lift = s.gas < 0.1 && v > 6 ? 1 : 0,
				w = (240 + v * 17.5) * (s.boost ? 1.16 : 1) * (lift ? 0.92 : 1) * (s.air ? 1.08 : 1);
			this.inv.forEach(o => set(o.s.frequency, w * o.r, s.boost ? 0.1 : 0.07));
			set(this.vf2.frequency, 700 + v * 34 + (s.boost ? 900 : 0));
			set(
				this.vg2.gain,
				s.run ? Math.min(1, v / 26) * (0.02 + s.gas * 0.03 + lift * 0.034 + (s.boost ? 0.035 : 0)) : 0,
				0.09
			);
		}
		{
			const down = s.run && !s.air ? 1 : 0,
				g = s.off || 0,
				j = 0.75 + Math.sin(t * 37) * 0.15 + Math.sin(t * 61) * 0.1;
			set(this.grit.g.gain, down * g * Math.min(0.34, v * 0.011) * j, 0.03);
			set(this.grit.F.frequency, 1300 + v * 26);
			set(this.hiss.g.gain, down * (s.rain || 0) * Math.min(0.13, v * 0.0026) * (1 - g * 0.6), 0.1);
			set(
				this.air.g.gain,
				s.run ? Math.min(0.42, Math.max(0, v - 34) ** 1.5 * 0.0011) * (s.boost ? 1.5 : 1) : 0,
				0.12
			);
		}
		set(this.mf.frequency, 380 + v * 34 + s.gas * 700 + (s.boost ? 1500 : 0));
		set(this.mg.gain, s.run ? 0.05 + s.gas * 0.07 + (s.boost ? 0.06 : 0) : 0, 0.12);
		set(this.wind.g.gain, Math.min(0.2, v * v * 0.00005));
		set(this.wind.F.frequency, 400 + v * 16);
		set(this.roll.g.gain, s.air || !s.run ? 0 : Math.min(0.5, v * 0.009) * (1 + s.off * 1.6) * 0.8);
		const L = this.L,
			sl = s.air ? 0 : Math.min(1, Math.max(0, s.slip - 2.2) * 0.15) * (s.off > 0.5 ? 0.2 : 1);
		set(this.tyre.g.gain, sl * (L.tyre ? 0.05 : 0.17));
		if (L.tyre) {
			set(L.tyre.g.gain, sl * 0.5);
			set(L.tyre.s.playbackRate, 0.86 + s.slip * 0.012);
		}
		set(this.tyre.F.frequency, 900 + s.slip * 45);
		const D = s.calm ? 0 : s.danger;
		set(this.rumble.g.gain, D * D * (L.roar ? 0.9 : 1.6), 0.2);
		if (L.roar) {
			set(L.roar.g.gain, D * D * 1.15, 0.2);
			set(L.roar.s.playbackRate, 0.82 + D * 0.25);
		}
		if (L.rain) set(L.rain.g.gain, s.dark ? 0 : (s.rain || 0) * 0.95, 0.4);
		if (L.embers) set(L.embers.g.gain, (s.gate || 0) ** 3 * 0.75, 0.15);
		if (L.meadow) set(L.meadow.g.gain, s.dark ? 0.85 : 0, 0.7);
		if (L.agent) {
			set(L.agent.g.gain, s.foe * 0.34, 0.1);
			set(L.agent.s.playbackRate, 0.72 + v * 0.006 + (s.flare || 0) * 0.35);
			if (L.agent.p) set(L.agent.p.pan, s.fpan || 0);
		}
		set(this.bits.g.gain, D * D * 0.16, 0.1);
		set(this.drone.gain, s.dark ? 0 : D * 0.07, 0.25);
		set(this.storm.g.gain, 0.045, 0.4);
		if (!s.quiet && Math.random() < 0.012 * (1 - D)) this.bird();
		set(this.gate.gain, s.gate * 0.05, 0.2);
	}
	thud(k = 1, low = 60) {
		if (!this.c) return;
		const c = this.c,
			t = c.currentTime,
			s = c.createOscillator(),
			g = c.createGain();
		s.frequency.setValueAtTime(low * 2, t);
		s.frequency.exponentialRampToValueAtTime(low * 0.45, t + 0.35);
		g.gain.setValueAtTime(0.7 * k, t);
		g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
		s.connect(g).connect(this.out);
		s.start();
		s.stop(t + 0.55);
		this.noise(k * 0.5, 900, 0.22);
	}
	noise(k, f, d, type = 'lowpass') {
		if (!this.c) return;
		const c = this.c,
			t = c.currentTime,
			s = c.createBufferSource(),
			F = c.createBiquadFilter(),
			g = c.createGain();
		s.buffer = this.white;
		F.type = type;
		F.frequency.setValueAtTime(f, t);
		F.frequency.exponentialRampToValueAtTime(Math.max(60, f * 0.2), t + d);
		g.gain.setValueAtTime(k, t);
		g.gain.exponentialRampToValueAtTime(0.001, t + d);
		s.connect(F).connect(g).connect(this.out);
		s.start(0, Math.random());
		s.stop(t + d);
	}
	boom(k = 1) {
		this.thud(k, 42);
		this.noise(0.55 * k, 700, 2.4);
		this.noise(0.3 * k, 160, 3.6);
	}
	// something close going past, fast
	whip(k = 0.5, pan = 0) {
		if (!this.c) return;
		const c = this.c,
			t = c.currentTime,
			s = c.createBufferSource(),
			F = c.createBiquadFilter(),
			g = c.createGain(),
			p = c.createStereoPanner?.();
		s.buffer = this.white;
		F.type = 'bandpass';
		F.Q.value = 1.1;
		F.frequency.setValueAtTime(500, t);
		F.frequency.exponentialRampToValueAtTime(2600, t + 0.09);
		F.frequency.exponentialRampToValueAtTime(260, t + 0.34);
		g.gain.setValueAtTime(0.001, t);
		g.gain.exponentialRampToValueAtTime(0.55 * k, t + 0.09);
		g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
		s.connect(F).connect(g);
		if (p) {
			p.pan.setValueAtTime(pan * 0.6, t);
			p.pan.linearRampToValueAtTime(pan, t + 0.3);
			g.connect(p).connect(this.out);
		} else g.connect(this.out);
		s.start(0, Math.random());
		s.stop(t + 0.38);
	}
	crash(k) {
		if (this.play('swipe', 0.35 + k * 0.7, 1.08 - k * 0.15)) {
			this.thud(k * 0.5, 80);
			return;
		}
		this.thud(k, 80);
		this.noise(0.5 * k, 4200, 0.3, 'bandpass');
		this.noise(0.25 * k, 2400, 0.5, 'highpass');
	}
	beep(f, d = 0.12, k = 0.16) {
		if (!this.c) return;
		const c = this.c,
			t = c.currentTime,
			s = c.createOscillator(),
			g = c.createGain();
		s.type = 'triangle';
		s.frequency.value = f;
		g.gain.setValueAtTime(k, t);
		g.gain.setValueAtTime(k, t + d * 0.6);
		g.gain.exponentialRampToValueAtTime(0.001, t + d);
		s.connect(g).connect(this.out);
		s.start();
		s.stop(t + d + 0.02);
	}
	agent() {
		[220, 208, 220, 208].forEach((f, i) => setTimeout(() => this.beep(f, 0.09, 0.09), i * 95));
	}
	kill() {
		this.play('dissolve', 0.95);
		this.boom(0.5);
		[880, 660, 440, 220, 110].forEach((f, i) => setTimeout(() => this.beep(f, 0.12, 0.08), i * 55));
	}
	smash() {
		if (!this.c) return;
		this.noise(0.4, 6500, 0.28, 'highpass');
		[1870, 1320, 940, 2350].forEach((f, i) => setTimeout(() => this.beep(f, 0.07, 0.05), i * 26));
	}
	arch() {
		[660, 990, 1320].forEach((f, i) => setTimeout(() => this.beep(f, 0.35, 0.06), i * 70));
	}
	through() {
		if (!this.c) return;
		this.noise(0.7, 5000, 2.2, 'bandpass');
		[440, 554.4, 659.3, 880].forEach((f, i) => setTimeout(() => this.beep(f, 1.8, 0.07), i * 120));
	}
}
