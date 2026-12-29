// What you keep between runs: your best medal, bits earned, upgrades and wraps. All of it stays on this device.
import { COLLARS, wear } from './arlo.js';
const K = 'fetch-garage',
	load = () => {
		try {
			return JSON.parse(localStorage.getItem(K)) || {};
		} catch {
			return {};
		}
	};
export const S = { bits: 0, medals: {}, up: {}, wrap: 'joe', own: ['joe'], balls: 0, collar: 'red', ...load() };
// every ball he gets back counts, for ever
export const fetched = n => {
		const was = S.balls;
		S.balls += n;
		keep();
		return COLLARS.filter(c => c.need > was && c.need <= S.balls);
	},
	collar = () => (COLLARS.find(c => c.k === S.collar && S.balls >= c.need) || COLLARS[0]).k;
const keep = () => {
	try {
		localStorage.setItem(K, JSON.stringify(S));
	} catch {}
};
// silver and gold are times, in seconds. Bronze is simply getting out
export const TIMES = [116, 100],
	NAMES = ['', 'Bronze', 'Silver', 'Gold'],
	PAY = [0, 200, 350, 700],
	COL = ['', '#d08a55', '#d5dde6', '#ffc93c'];
export const medalFor = t => (t <= TIMES[1] ? 3 : t <= TIMES[0] ? 2 : 1),
	medal = () => S.medals[0] || 0;
// every run pays something, a new medal pays a lot more
export function bank(score, m) {
	let got = Math.round(Math.min(900, score / 60)),
		fresh = 0;
	if (m > medal()) {
		for (let i = medal() + 1; i <= m; i++) got += PAY[i];
		S.medals[0] = fresh = m;
	}
	S.bits += got;
	keep();
	return { got, fresh };
}
export const UPS = [
	{
		k: 'boost',
		name: 'Bigger battery',
		says: ['Boost lasts 20% longer', 'Boost lasts 40% longer', 'Boost lasts 65% longer'],
		cost: [300, 700, 1400],
	},
	{
		k: 'pulse',
		name: 'Stronger shockwave',
		says: ['Reaches 2 metres further', 'Reaches 4 metres further', 'Starts every run charged'],
		cost: [300, 700, 1400],
	},
	{
		k: 'shell',
		name: 'Tougher shell',
		says: ['10% less damage', '20% less damage', '30% less damage'],
		cost: [400, 900, 1600],
	},
];
export const WRAPS = [
	{ k: 'joe', name: 'Neon blue', dot: '#19a4ff', cost: 0 },
	{
		k: 'white',
		name: 'Ghost white',
		dot: '#eef3f8',
		cost: 400,
		a: '#c9d3dd',
		b: '#e6edf4',
		fill: [0.5, 0.56, 0.62],
		see: [0.8, 0.95, 1.1],
		neon: 0.1,
	},
	{
		k: 'red',
		name: 'Signal red',
		dot: '#ff2b2b',
		cost: 600,
		a: '#c4060c',
		b: '#e0121a',
		fill: [1.25, 0.35, 0.4],
		see: [1.1, 0.5, 0.5],
		neon: 0.2,
	},
	{
		k: 'acid',
		name: 'Acid green',
		dot: '#a6f500',
		cost: 800,
		a: '#6cc400',
		b: '#8fe000',
		fill: [1, 1.05, 0.3],
		see: [0.7, 1.1, 0.4],
		neon: 0.18,
	},
	{
		k: 'violet',
		name: 'Ultraviolet',
		dot: '#7a35ff',
		cost: 1000,
		a: '#3d0fc9',
		b: '#5a22e8',
		fill: [1.1, 0.6, 1.05],
		see: [0.6, 0.5, 1.2],
		neon: 0.22,
	},
	{ k: 'carbon', name: 'Full carbon', dot: '#2a2d31', cost: 1600, weave: 1 },
	{
		k: 'code',
		name: 'Broken code',
		dot: '#0a1a33',
		cost: 0,
		need: 'Win a gold medal',
		a: '#01050d',
		b: '#031024',
		fill: [1, 1, 1],
		see: [0.35, 0.9, 1.4],
		neon: 0.1,
		code: 0.34,
	},
];
export const has = k => S.own.includes(k) || (k === 'code' && medal() === 3),
	lvl = k => S.up[k] || 0;
export const buyUp = k => {
	const u = UPS.find(u => u.k === k),
		n = lvl(k);
	if (n >= 3 || S.bits < u.cost[n]) return false;
	S.bits -= u.cost[n];
	S.up[k] = n + 1;
	keep();
	return true;
};
export const takeWrap = k => {
	const w = WRAPS.find(w => w.k === k);
	if (!has(k)) {
		if (w.need || S.bits < w.cost) return false;
		S.bits -= w.cost;
		S.own.push(k);
	}
	S.wrap = k;
	keep();
	return true;
};
export const wrapNow = () => WRAPS.find(w => w.k === S.wrap) || WRAPS[0];
// what the upgrades are worth on the road. The daily road is the same for everyone, so none of them count there
export const perks = day =>
	day
		? { drain: 1, reach: 0, core: 0, shell: 1 }
		: {
				drain: [1, 1 / 1.2, 1 / 1.4, 1 / 1.65][lvl('boost')],
				reach: [0, 2, 4, 4][lvl('pulse')],
				core: lvl('pulse') > 2 ? 1 : 0,
				shell: 1 - lvl('shell') * 0.1,
			};
const num = n => n.toLocaleString('en-GB'),
	el = (t, c, x) => {
		const e = document.createElement(t);
		if (c) e.className = c;
		if (x !== undefined) e.textContent = x;
		return e;
	};
export const pip = m => {
	const i = el('i', 'medal');
	i.style.background = m ? COL[m] : '';
	if (!m) i.classList.add('none');
	return i;
};
// the garage itself
export function draw(root, clock, changed) {
	const again = () => {
		const f = document.activeElement?.dataset?.k;
		draw(root, clock, changed);
		changed();
		if (f) root.querySelector(`[data-k="${f}"]`)?.focus({ preventScroll: true });
	};
	const head = el('p', 'bits');
	head.append(
		el('b', '', num(S.bits)),
		el('span', '', 'bits to spend. Every run earns more, and new medals earn the most.')
	);
	const med = el('div', 'meds'),
		m = medal(),
		d = el('div');
	d.append(
		pip(m),
		el('b', '', m ? `${NAMES[m]} medal` : 'No medal yet'),
		el(
			'span',
			'',
			m >= 3 ? 'The best there is' : `${NAMES[m + 1]}: ${m ? 'under ' + clock(TIMES[m - 1]) : 'get out'}`
		)
	);
	med.append(d);
	const ups = el('div', 'ups');
	UPS.forEach(u => {
		const n = lvl(u.k),
			b = el('button', 'up');
		b.dataset.k = u.k;
		const bars = el('span', 'lv3');
		for (let i = 0; i < 3; i++) {
			const q = el('i');
			if (i < n) q.className = 'on';
			bars.append(q);
		}
		b.append(
			el('b', '', u.name),
			bars,
			el('span', '', n < 3 ? u.says[n] : u.says[2] + '. Fully upgraded'),
			el('em', '', n < 3 ? num(u.cost[n]) : 'Max')
		);
		b.disabled = n >= 3 || S.bits < u.cost[n];
		b.onclick = () => {
			if (buyUp(u.k)) again();
		};
		ups.append(b);
	});
	const wr = el('div', 'wraps');
	WRAPS.forEach(w => {
		const b = el('button', 'wrap');
		b.dataset.k = w.k;
		const dot = el('i');
		dot.style.background = w.dot;
		const own = has(w.k),
			on = S.wrap === w.k;
		b.append(
			dot,
			el('b', '', w.name),
			el('span', '', on ? 'On the car' : own ? 'Put it on' : w.need || num(w.cost))
		);
		b.disabled = !own && (!!w.need || S.bits < w.cost);
		b.classList.toggle('on', on);
		b.setAttribute('aria-pressed', on);
		b.onclick = () => {
			if (takeWrap(w.k)) again();
		};
		wr.append(b);
	});
	const co = el('div', 'wraps'),
		nx = COLLARS.find(c => c.need > S.balls),
		say = el('p', 'bits');
	say.append(
		el('b', '', num(S.balls)),
		el(
			'span',
			'',
			nx
				? `tennis balls back to Arlo. ${num(nx.need - S.balls)} more for the ${nx.name.toLowerCase()} collar.`
				: 'tennis balls back to Arlo. He has every collar there is.'
		)
	);
	COLLARS.forEach(c => {
		const b = el('button', 'wrap'),
			dot = el('i'),
			own = S.balls >= c.need,
			on = collar() === c.k;
		b.dataset.k = 'c-' + c.k;
		dot.style.background = c.dot;
		b.append(dot, el('b', '', c.name), el('span', '', on ? 'On Arlo' : own ? 'Put it on' : `${c.need} balls`));
		b.disabled = !own;
		b.classList.toggle('on', on);
		b.setAttribute('aria-pressed', on);
		b.onclick = () => {
			S.collar = c.k;
			keep();
			wear(c.k);
			again();
		};
		co.append(b);
	});
	root.replaceChildren(head, med, ups, wr, say, co);
}
