// A body made of characters. A sculpt is lit and drawn very small, off screen, then every pixel of that picture becomes
// one character on a sheet that stands in the world: hidden by hills, lit by nothing, never quite solid.
import * as THREE from 'three/webgpu';
import {
	Fn,
	uniform,
	texture,
	uv,
	vec2,
	vec3,
	vec4,
	float,
	floor,
	fract,
	step,
	mix,
	max,
	abs,
	clamp,
	atan,
	select,
	pow,
	mod,
} from 'three/tsl';
import { U, h3, smoothstep } from './world.js';
import { tex } from './files.js';

let ATLAS;
export const loadAscii = async () => {
	ATLAS = await tex('ascii', 0, false);
	ATLAS.anisotropy = 4;
};
const right = new THREE.Vector3(),
	up = new THREE.Vector3(),
	dir = new THREE.Vector3(),
	UP = new THREE.Vector3(0, 1, 0),
	M = new THREE.Matrix4(),
	mid = new THREE.Vector3();
export class Ascii {
	// w, h: half size of the frame around the sculpt, in its own units. cols: characters across
	constructor(w, h, cols, centre = [0, 0, 0]) {
		this.w = w;
		this.h = h;
		this.cols = cols;
		this.rows = Math.round(((cols * h) / w) * 0.64);
		this.c = new THREE.Vector3(...centre);
		this.scene = new THREE.Scene();
		this.cam = new THREE.OrthographicCamera(-w, w, h, -h, 0.1, 40);
		const rt = (this.rt = new THREE.RenderTarget(cols * 2, this.rows * 2, {
			type: THREE.HalfFloatType,
			samples: 0,
		}));
		rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
		rt.texture.generateMipmaps = false;
		const u = (this.u = {
				show: uniform(0),
				rage: uniform(0),
				gain: uniform(1),
				back: uniform(0.8),
				hot: uniform(0),
				melt: uniform(0),
				burst: uniform(0),
			}),
			N = vec2(cols, this.rows),
			m = (this.mat = new THREE.MeshBasicNodeMaterial({
				transparent: true,
				depthWrite: true,
				side: THREE.DoubleSide,
				fog: false,
				alphaTest: 0.04,
			}));
		const pic = q => texture(rt.texture, vec2(q.x, q.y.oneMinus())).level(0);
		m.colorNode = Fn(() => {
			const p = uv().mul(N).toVar(),
				id = floor(p).toVar(),
				f = fract(p),
				t = U.time,
				tick = floor(t.mul(12));
			// now and then a row slips sideways
			const slip = step(0.965, h3(vec3(id.y, floor(t.mul(5)), 3))).mul(
					floor(
						h3(vec3(id.y, tick, 9))
							.mul(7)
							.sub(3)
					)
				),
				bk = floor(id.div(vec2(7, 5))),
				away = bk.add(0.5).mul(vec2(7, 5)).div(N).sub(0.5),
				br = h3(vec3(bk, 5)),
				c = id
					.add(vec2(slip, 0))
					.add(0.5)
					.div(N)
					.sub(away.mul(u.burst).mul(br.mul(0.75).add(0.22)))
					.sub(
						vec2(h3(vec3(bk, 8)).sub(0.5), h3(vec3(bk, 6)).sub(0.5))
							.mul(u.burst)
							.mul(0.22)
					)
					.toVar(),
				e = vec2(1).div(N),
				s = pic(c).toVar();
			const L = pic(c.sub(vec2(e.x, 0))).toVar(),
				R = pic(c.add(vec2(e.x, 0))).toVar(),
				D = pic(c.sub(vec2(0, e.y))).toVar(),
				T = pic(c.add(vec2(0, e.y))).toVar(),
				gx = R.r.sub(L.r),
				gy = T.r.sub(D.r),
				g = vec2(gx, gy).length();
			const lum = clamp(s.r.mul(u.gain), 0, 1).toVar(),
				a = s.a.toVar(),
				r1 = h3(vec3(id, 1)),
				born = u.show.mul(1.25).sub(r1.mul(0.25)).toVar(),
				on = step(0.02, born)
					.mul(step(0.35, a))
					.mul(step(u.burst.mul(0.38), h3(vec3(bk, 3))))
					.toVar(),
				young = smoothstep(0.75, 0.12, born).max(u.melt.mul(step(r1, u.melt)));
			// density for tone, a stroke where there is an edge, noise while a character is still arriving
			const ramp = clamp(
					max(pow(lum, 0.9), max(smoothstep(0.1, 0.5, s.g).mul(0.8), s.b.mul(1.2))).mul(15.99),
					1,
					15
				),
				an = atan(gy, gx).div(Math.PI).add(1).mul(4).add(0.5),
				stroke = mod(floor(an), 4).add(16),
				rnd = floor(h3(vec3(id, tick)).mul(12)).add(20),
				idle = step(0.985, h3(vec3(id, floor(t.mul(6)))));
			const k = floor(
					select(
						young.max(idle).greaterThan(0.4),
						rnd,
						select(
							max(abs(R.a.sub(L.a)), abs(T.a.sub(D.a)))
								.greaterThan(0.5)
								.or(g.greaterThan(0.62)),
							stroke,
							ramp
						)
					)
				).toVar(),
				gl = texture(
					ATLAS,
					vec2(
						mod(k, 8).add(f.x.mul(0.98).add(0.01)),
						float(3)
							.sub(floor(k.div(8)))
							.add(f.y.mul(0.98).add(0.01))
					).div(vec2(8, 4))
				).r.toVar();
			const cold = mix(vec3(0.02, 0.2, 0.85), vec3(0.62, 1.0, 1.35), smoothstep(0.12, 0.75, lum)),
				red = mix(vec3(1.1, 0.05, 0.03), vec3(2.2, 1.0, 0.7), smoothstep(0.2, 0.9, lum)),
				ink = mix(cold, red, max(u.hot, u.rage.mul(0.6)))
					.mul(lum.mul(0.95).add(0.22))
					.mul(smoothstep(0.55, 0.1, s.g))
					.add(
						vec3(1.7, 0.07, 0.1)
							.mul(smoothstep(0.12, 0.5, s.g))
							.mul(lum.mul(1.6).add(0.75))
					)
					.add(mix(vec3(6, 7.5, 9), vec3(13, 1.6, 0.7), u.rage).mul(smoothstep(0.1, 0.5, s.b)))
					.add(vec3(0.1, 0.7, 2).mul(young))
					.toVar();
			const edge = max(max(R.a.sub(L.a).abs(), T.a.sub(D.a).abs()), 0)
				.mul(u.back.sub(0.88).mul(11))
				.clamp(0, 1)
				.toVar();
			ink.addAssign(
				mix(vec3(0.25, 0.75, 1.5), vec3(1.7, 0.35, 0.22), u.rage)
					.mul(edge)
					.mul(0.8)
			);
			const back = mix(
				vec3(0.002, 0.008, 0.022).add(vec3(0.003, 0.02, 0.07).mul(lum)),
				vec3(0.03, 0.004, 0.008),
				u.rage.mul(0.6)
			);
			return vec4(mix(back, ink, smoothstep(0.18, 0.55, gl)), max(gl.mul(1.2), u.back).mul(on).clamp(0, 1));
		})();
		const o = (this.quad = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h * 2), m));
		o.frustumCulled = false;
		o.visible = false;
		o.renderOrder = 3;
		o.castShadow = false;
	}
	// body: where the sculpt stands (position, quaternion, scale). The sheet turns to face you and the sculpt turns inside it
	paint(renderer, cam, body, inner) {
		const on = body.visible && this.u.show.value > 0.01;
		this.quad.visible = on;
		if (!on) return;
		const s = Math.abs(body.scale.y);
		mid.copy(this.c);
		mid.x *= Math.sign(body.scale.x);
		mid.multiplyScalar(s).applyQuaternion(body.quaternion).add(body.position);
		dir.copy(cam.position).sub(mid).normalize();
		right.crossVectors(UP, dir).normalize();
		up.crossVectors(dir, right);
		M.makeBasis(right, up, dir);
		const q = this.quad;
		q.quaternion.setFromRotationMatrix(M);
		q.position.copy(mid);
		q.scale.setScalar(s);
		inner.position.set(0, 0, 0);
		inner.quaternion.copy(body.quaternion);
		inner.scale.set(Math.sign(body.scale.x) || 1, 1, 1);
		mid.copy(this.c);
		mid.x *= inner.scale.x;
		mid.applyQuaternion(body.quaternion);
		this.cam.position.copy(mid).addScaledVector(dir, 12);
		this.cam.quaternion.copy(q.quaternion);
		this.cam.updateMatrixWorld();
		const was = renderer.getRenderTarget(),
			sh = renderer.shadowMap.enabled;
		renderer.setRenderTarget(this.rt);
		renderer.render(this.scene, this.cam);
		renderer.setRenderTarget(was);
	}
}
