// Opens the packed models. A trimmed port of meshoptimizer's reference decoder: just the vertex (v1) and triangle codecs this game uses.
// meshoptimizer is (C) 2016-2026 Arseny Kapoulkine, reference decoder by Jasper St. Pierre, MIT licence: https://github.com/zeux/meshoptimizer
const unzig = v => (v & 1 ? ~(v >>> 1) : v >>> 1);
const WIDTHS = [
	[0, 1, 2, 4],
	[1, 2, 4, 8],
];

// n points of `stride` bytes each
export function vertices(src, n, stride) {
	const out = new Uint8Array(n * stride),
		most = Math.min((0x2000 / stride) & ~15, 256),
		deltas = new Uint8Array(most * stride),
		tail = src.length - stride - stride / 4,
		last = src.slice(tail, tail + stride),
		modes = src.subarray(tail + stride);
	let at = 1;
	for (let from = 0; from < n; from += most) {
		const count = Math.min(n - from, most),
			groups = (count + 15) >>> 4,
			control = at;
		at += stride / 4;
		deltas.fill(0);
		for (let b = 0; b < stride; b++) {
			const base = b * count,
				mode = (src[control + (b >>> 2)] >>> ((b & 3) << 1)) & 3;
			if (mode === 2) continue;
			if (mode === 3) {
				deltas.set(src.subarray(at, at + count), base);
				at += count;
				continue;
			}
			const head = at;
			at += (groups + 3) >>> 2;
			for (let g = 0; g < groups; g++) {
				const bits = WIDTHS[mode][(src[head + (g >>> 2)] >>> ((g & 3) << 1)) & 3],
					to = base + (g << 4);
				if (!bits) continue;
				if (bits === 8) {
					for (let i = 0; i < 16; i++) deltas[to + i] = src[at + i];
					at += 16;
					continue;
				}
				const packed = at,
					all = (1 << bits) - 1,
					each = 8 / bits;
				at += 2 * bits;
				for (let i = 0; i < 16; i++) {
					const k = i % each,
						v = (src[packed + ((i / each) | 0)] >>> (bits === 1 ? k : 8 - bits - k * bits)) & all;
					deltas[to + i] = v === all ? src[at++] : v;
				}
			}
		}
		for (let e = 0; e < count; e++) {
			const to = (from + e) * stride;
			for (let c = 0; c < stride; c += 4) {
				const mode = modes[c >>> 2],
					D = b => deltas[(c + b) * count + e];
				if (!(mode & 3)) for (let b = 0; b < 4; b++) out[to + c + b] = last[c + b] += unzig(D(b));
				else if ((mode & 3) === 1)
					for (let b = 0; b < 4; b += 2) {
						const v = (last[c + b] | (last[c + b + 1] << 8)) + unzig(D(b) | (D(b + 1) << 8));
						out[to + c + b] = last[c + b] = v;
						out[to + c + b + 1] = last[c + b + 1] = v >>> 8;
					}
				else {
					const d = D(0) | (D(1) << 8) | (D(2) << 16) | (D(3) << 24),
						turn = mode >>> 4,
						v =
							(last[c] | (last[c + 1] << 8) | (last[c + 2] << 16) | (last[c + 3] << 24)) ^
							(turn ? (d >>> turn) | (d << (32 - turn)) : d);
					for (let b = 0; b < 4; b++) out[to + c + b] = last[c + b] = v >>> (b * 8);
				}
			}
		}
	}
	return out;
}

// n corners, three to a triangle
export function triangles(src, n, Out) {
	const out = new Out(n),
		edges = new Uint32Array(32),
		seen = new Uint32Array(16),
		tail = src.length - 16;
	let code = 1,
		at = 1 + n / 3,
		next = 0,
		last = 0,
		E = 0,
		S = 0;
	const edge = (a, b) => {
			edges[E] = a;
			edges[E + 1] = b;
			E = (E + 2) & 31;
		},
		see = v => {
			seen[S] = v;
			S = (S + 1) & 15;
			return v;
		};
	const far = () => {
			let v = 0,
				i = 0,
				b;
			do {
				b = src[at++];
				v |= (b & 127) << i;
				i += 7;
			} while (b > 127);
			return (last += unzig(v));
		},
		back = k => seen[(S - k) & 15];
	for (let o = 0; o < n; o += 3) {
		const c = src[code++],
			hi = c >>> 4,
			lo = c & 15;
		let x, y, z;
		if (hi < 15) {
			const k = (E - 2 - hi * 2) & 31;
			x = edges[k];
			y = edges[k + 1];
			z = !lo ? see(next++) : lo < 13 ? back(1 + lo) : see(lo === 13 ? --last : lo === 14 ? ++last : far());
			edge(z, y);
			edge(x, z);
		} else {
			const known = lo < 14,
				e = known ? src[tail + lo] : src[at++],
				p = e >>> 4,
				q = e & 15;
			if (!known && !e) next = 0;
			x = known || lo === 14 ? next++ : far();
			y = !p ? next++ : !known && p === 15 ? far() : back(p);
			z = !q ? next++ : !known && q === 15 ? far() : back(q);
			see(x);
			if (!p || (!known && p === 15)) see(y);
			if (!q || (!known && q === 15)) see(z);
			edge(y, x);
			edge(z, y);
			edge(x, z);
		}
		out[o] = x;
		out[o + 1] = y;
		out[o + 2] = z;
	}
	return out;
}
