// Every file the game downloads and how it opens. The build fills in FILES with each file's size and a short mark of what is in it,
// so a file that changes gets a new address and the rest can stay cached for good
import * as THREE from 'three/webgpu';
import { vertices, triangles } from './meshopt.js';

const LIST = FILES; // { 'car.bin': [bytes, mark] }
export const url = name => new URL(`assets/${name}?v=${LIST[name][1]}`, document.baseURI).href;

// ---------- progress: every size is known up front, and models report as they arrive ----------
export const lite = !!window.__phone;
const best = file => (lite && LIST['phone/' + file] ? 'phone/' + file : file),
	size = file => LIST[file][0];
const seen = {
	got: 0,
	all: Object.keys(LIST)
		.filter(f => /^[^/]+\.(bin|avif)$/.test(f))
		.reduce((n, f) => n + size(best(f)), 0),
	tell: null,
};
export const onBytes = f => {
	seen.tell = f;
	f(0, seen.all);
};
const arrived = n => {
	seen.got += n;
	seen.tell?.(Math.min(seen.got, seen.all), seen.all);
};

// ---------- pictures. A phone gets the half-size copy where there is one ----------
const loader = new THREE.TextureLoader();
export function tex(name, srgb, rep = true) {
	const file = best(name + '.avif');
	return loader.loadAsync(url(file)).then(t => {
		arrived(size(file));
		t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
		if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.anisotropy = 8;
		return t;
	});
}

// ---------- models: a header, then every list of points and triangles, coded with meshopt and deflated ----------
const KINDS = { i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array };
async function open(name) {
	const r = await fetch(url(name + '.bin'));
	if (!r.ok) throw new Error(name + ' did not load');
	const count = new TransformStream({
		transform(part, to) {
			arrived(part.length);
			to.enqueue(part);
		},
	});
	const b = await new Response(
			r.body.pipeThrough(count).pipeThrough(new DecompressionStream('deflate-raw'))
		).arrayBuffer(),
		at = 4 + new DataView(b).getUint32(0, true),
		part = (o, n) => new Uint8Array(b, at + o, n);
	return {
		head: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, at - 4))),
		points(n, kind, c, o, len) {
			const T = KINDS[kind],
				size = c * T.BYTES_PER_ELEMENT,
				stride = Math.ceil(size / 4) * 4,
				raw = vertices(part(o, len), n, stride);
			if (stride === size) return new T(raw.buffer);
			const out = new Uint8Array(n * size);
			for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) out[i * size + k] = raw[i * stride + k];
			return new T(out.buffer);
		},
		corners: (n, count, o, len) => triangles(part(o, len), count, n > 65535 ? Uint32Array : Uint16Array),
	};
}
// directions travel as two numbers, a sphere folded flat
function unfold(a) {
	const n = a.length / 2,
		out = new Float32Array(n * 3),
		k = a.BYTES_PER_ELEMENT > 1 ? 32767 : 127;
	for (let i = 0; i < n; i++) {
		let x = a[i * 2] / k,
			y = a[i * 2 + 1] / k;
		const z = 1 - Math.abs(x) - Math.abs(y),
			t = Math.max(0, -z);
		x += x < 0 ? t : -t;
		y += y < 0 ? t : -t;
		const l = Math.hypot(x, y, z) || 1;
		out[i * 3] = x / l;
		out[i * 3 + 1] = y / l;
		out[i * 3 + 2] = z / l;
	}
	return out;
}
// a set of named meshes, each where it belongs
export async function model(name) {
	const f = await open(name),
		scene = new THREE.Group();
	for (const m of f.head.m) {
		const g = new THREE.BufferGeometry();
		g.setIndex(new THREE.BufferAttribute(f.corners(m.v, ...m.i), 1));
		for (const [key, kind, c, how, ...at] of m.a) {
			const a = f.points(m.v, kind, c, ...at);
			g.setAttribute(
				key,
				how === 2 ? new THREE.BufferAttribute(unfold(a), 3) : new THREE.BufferAttribute(a, c, how === 1)
			);
		}
		const o = new THREE.Mesh(g);
		o.name = m.n;
		if (m.t) o.position.fromArray(m.t);
		if (m.r) o.quaternion.fromArray(m.r);
		if (m.s) o.scale.fromArray(m.s);
		scene.add(o);
	}
	return { scene };
}
// our own meshes, as plain lists: `lists` in the order they were packed, `index` for the triangles
const lists = (f, q) => {
	const { a, i, ...rest } = q;
	return { ...rest, lists: a.map(p => f.points(q.n, ...p)), index: f.corners(q.n, ...i) };
};
export const mesh = async name => {
	const f = await open(name);
	return lists(f, f.head);
};
export const kit = async name => {
	const f = await open(name);
	return Object.fromEntries(Object.entries(f.head).map(([k, q]) => [k, lists(f, q)]));
};
export const trees = async name => {
	const f = await open(name);
	return Object.fromEntries(
		Object.entries(f.head).map(([k, { size, ...lods }]) => [
			k,
			{ size, ...Object.fromEntries(Object.entries(lods).map(([l, q]) => [l, lists(f, q)])) },
		])
	);
};
