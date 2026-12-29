// The way out. A ring of sparks the size of a building, torn open in a dead blue world, and on the other side of it: home.
import * as THREE from 'three/webgpu';
import {
	Fn,
	uniform,
	texture,
	positionWorld,
	positionGeometry,
	cameraPosition,
	uv,
	float,
	vec2,
	vec3,
	mix,
	clamp,
	sin,
	cos,
	exp,
	pow,
	abs,
	max,
	dot,
	normalize,
	length,
	fract,
	floor,
	step,
	atan,
	hash,
	instanceIndex,
	varying,
	renderGroup,
} from 'three/tsl';
import { U, assets as A, GATE, GATE_R as R, glyphs, smoothstep } from './world.js';
import { homeSky, homeSun } from './home.js';

// spin: how far the ring has turned. pull: how hard it is dragging everything in. snap: seconds since it swallowed the car. from, to: the line it pulls along
export const PU = {
	spin: uniform(0),
	pull: uniform(0),
	snap: uniform(9),
	flow: uniform(0),
	/* him, waiting on the other side. dog: how clearly you see him, yap: mid bark */ dog: uniform(0),
	yap: uniform(0),
	from: uniform(new THREE.Vector3()),
	to: uniform(new THREE.Vector3(0, 0, -1)),
};
for (const k in PU) PU[k].setGroup(renderGroup);
const SUN = vec3(homeSun.x, homeSun.y, homeSun.z),
	N = () => A.noise,
	BASE = GATE.y - 24,
	ADD = {
		transparent: true,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		fog: false,
		side: THREE.DoubleSide,
	};

// what you can see through it. A line of sight carries on into the other world: sky, hills, and the road away from here
const beyond = Fn(([dirIn]) => {
	const d = normalize(dirIn).toVar(),
		flat = max(length(d.xz), 0.02),
		e = d.y.div(flat).toVar(),
		az = atan(d.x, d.z.negate()).toVar(),
		n = (a, b) => texture(N(), vec2(a, b)),
		warm = pow(max(dot(d, SUN), 0), 4).toVar(),
		c = homeSky(d).toVar();
	const hill = (h, soft, dark, lit) => {
		const k = smoothstep(0, soft, h.sub(e)),
			t = h.sub(e);
		c.assign(mix(c, mix(dark, lit, clamp(smoothstep(0.06, 0, t).mul(0.75).add(warm.mul(0.6)), 0, 1)), k));
	};
	hill(n(az.mul(0.42).add(0.33), 0.55).z.mul(0.11).add(-0.008), 0.004, vec3(0.13, 0.26, 0.17), vec3(0.42, 0.5, 0.24));
	hill(n(az.mul(0.63).add(0.08), 0.21).z.mul(0.09).add(-0.028), 0.004, vec3(0.07, 0.17, 0.04), vec3(0.27, 0.38, 0.1));
	// the meadow itself, under a line of sight that points down
	const high = max(cameraPosition.y.sub(BASE), 0.6).add(1.2),
		t = high.div(max(e.negate(), 0.004)).min(900),
		at = cameraPosition.xz.add(d.xz.div(flat).mul(t)).toVar(),
		bend = sin(at.y.mul(0.011)).mul(t.mul(0.05)),
		side = abs(at.x.sub(GATE.x).sub(bend)),
		g1 = texture(N(), at.mul(0.021)).z,
		g2 = texture(N(), at.mul(0.16)).z,
		field = mix(vec3(0.035, 0.1, 0.012), vec3(0.17, 0.27, 0.045), g1.mul(0.8).add(g2.mul(0.45)).sub(0.12)).toVar();
	field.addAssign(
		vec3(0.55, 0.52, 0.38)
			.mul(smoothstep(0.7, 0.8, texture(N(), at.mul(0.55)).z))
			.mul(smoothstep(90, 20, t))
	);
	field.assign(mix(field, vec3(0.075, 0.072, 0.078).mul(g2.mul(0.5).add(0.8)), smoothstep(4.2, 3.6, side)));
	field.addAssign(
		vec3(0.55, 0.5, 0.4)
			.mul(smoothstep(0.16, 0.09, side))
			.mul(step(fract(at.y.div(6)), 0.45))
	);
	field.assign(mix(field, mix(vec3(0.3, 0.43, 0.4), vec3(0.8, 0.6, 0.36), warm), smoothstep(40, 700, t)));
	field.addAssign(vec3(1.0, 0.6, 0.2).mul(warm).mul(0.18));
	return mix(c, field, smoothstep(-0.001, -0.012, e));
});

export function buildGate(touch) {
	const g = new THREE.Group();
	g.position.copy(GATE);
	const t = U.time,
		p0 = uv().sub(0.5).mul(2.9),
		r = length(p0).toVar(),
		a = atan(p0.y, p0.x).toVar();
	// sampling round a circle has no seam
	const round = (turn, k, y, z = 1) => {
		const q = a.add(turn);
		return texture(
			N(),
			vec2(cos(q), sin(q))
				.mul(k)
				.add(vec2(y, y.mul(0.37).add(z)))
		);
	};
	const lick = round(PU.spin.mul(-0.35), 0.55, r.mul(0.35).add(t.mul(0.02))).toVar(),
		rim = r.sub(lick.z.sub(0.5).mul(0.055)).toVar(),
		out = max(rim.sub(0.985), 0).toVar(),
		off = rim.sub(0.985).toVar();
	const m = new THREE.MeshBasicNodeMaterial({
		transparent: true,
		side: THREE.DoubleSide,
		fog: false,
		depthWrite: false,
	});
	// near the ring the other world is bent round it like water round a stone, and the harder it pulls the further in that reaches
	const inside = smoothstep(0.985, 0.955, rim),
		V = normalize(positionWorld.sub(cameraPosition)).toVar(),
		near = exp(off.mul(mix(9, 3.2, PU.pull)))
			.min(1)
			.toVar(),
		tw = near
			.mul(near)
			.mul(mix(0.55, 1.5, PU.pull))
			.toVar(),
		rad = p0.div(max(r, 0.001));
	const see = normalize(
		V.add(vec3(rad.y.negate(), rad.x, 0).mul(tw.mul(0.55)))
			.sub(vec3(rad.x, rad.y, 0).mul(tw.mul(0.3)))
			.add(
				vec3(sin(p0.y.mul(7).add(t.mul(1.3))), sin(p0.x.mul(6).sub(t.mul(1.1))), 0).mul(
					near.mul(0.035).add(0.003)
				)
			)
	);
	const seen = beyond(see),
		rays = pow(round(PU.spin.mul(0.12), 1.5, float(0.31)).z, 3)
			.mul(1.9)
			.toVar(),
		heart = exp(r.mul(-2.4)).mul(PU.pull.mul(PU.pull)).toVar();
	const home = pow(max(seen, 0), vec3(1.5, 1.32, 1.28))
		.mul(vec3(0.38, 0.49, 0.54))
		.min(6)
		.add(vec3(1.7, 0.72, 0.18).mul(near.mul(near).mul(near)).mul(0.55))
		.add(vec3(3.2, 2.2, 1.2).mul(heart).mul(rays.add(0.2)).mul(0.26))
		.toVar();
	// the ring: threads of fire pulled round at different speeds, white where they are thickest
	const shear = out.mul(5.5),
		th = (sp, k, y, z) => round(PU.spin.mul(sp).add(shear), k, r.mul(y), z).z,
		fire = th(1, 1.7, 2.6, 0.1)
			.mul(0.55)
			.add(th(1.6, 3.6, 5.2, 0.5).mul(0.45))
			.toVar(),
		hot = smoothstep(0.36, 0.74, fire),
		body = exp(abs(off).mul(-46)).toVar(),
		wisps = exp(out.mul(-9))
			.mul(pow(max(fire.sub(0.34), 0).mul(1.9), 2.2))
			.mul(step(0.0, off))
			.toVar();
	const gold = mix(vec3(3.2, 0.95, 0.16), vec3(9, 6.2, 3.0), hot),
		glow = vec3(1.5, 0.62, 0.15)
			.mul(exp(abs(off).mul(-7.5)))
			.mul(0.55)
			.add(
				vec3(1.0, 0.48, 0.14)
					.mul(exp(out.mul(-4.2)))
					.mul(rays)
					.mul(step(0, off))
					.mul(0.55)
			);
	// two bands of the old world's letters, caught in the spin and turned to gold
	const band = (r0, w, n, sp, sd) => {
			const y = off.sub(r0).div(w),
				q = vec2(a.div(6.28318).add(PU.spin.mul(sp)).mul(n), y);
			return glyphs(q, sd)
				.mul(step(0, y))
				.mul(step(y, 1))
				.mul(3.2)
				.add(
					exp(abs(y).mul(-26))
						.add(exp(abs(y.sub(1)).mul(-26)))
						.mul(0.35)
				);
		},
		runes = band(0.085, 0.052, 72, 0.03, 3).add(band(0.185, 0.036, 112, -0.022, 9).mul(0.6));
	// and what goes out from it when it has swallowed something
	const from = length(p0.add(vec2(0, 0.33))),
		wave = PU.snap.mul(1.9),
		boom = exp(abs(from.sub(wave)).mul(mix(34, 12, clamp(wave, 0, 1)).negate()))
			.mul(smoothstep(0.75, 0.1, PU.snap))
			.mul(2.6)
			.add(
				exp(from.mul(-24))
					.mul(smoothstep(0.34, 0, PU.snap))
					.mul(6)
			)
			.toVar();
	m.colorNode = home
		.mul(inside)
		.add(gold.mul(body.mul(hot.mul(1.1).add(0.55))))
		.add(gold.mul(wisps).mul(1.4))
		.add(glow)
		.add(vec3(2.6, 1.35, 0.42).mul(runes))
		.add(vec3(3.2, 2.3, 1.4).mul(boom));
	m.opacityNode = clamp(
		inside
			.add(body)
			.add(exp(out.mul(-4.6)).mul(0.55))
			.add(wisps)
			.add(runes.mul(0.8))
			.add(boom),
		0,
		1
	).mul(smoothstep(1.45, 1.22, r));
	const disc = new THREE.Mesh(new THREE.PlaneGeometry(R * 2.9, R * 2.9), m);
	disc.renderOrder = 5;
	disc.frustumCulled = false;
	g.add(disc);
	// Arlo, sitting in the grass on the far side. He never comes through quite clean: strips of him slip out of place, and the ring's light catches his edges
	{
		const dm = new THREE.MeshBasicNodeMaterial({
				transparent: true,
				depthWrite: false,
				fog: false,
				side: THREE.DoubleSide,
			}),
			q = uv(),
			row = floor(q.y.mul(46)),
			beat = floor(t.mul(9)),
			slip = step(0.955, fract(sin(row.mul(91.7).add(beat.mul(17.3))).mul(4375.3)))
				.mul(fract(sin(row.mul(12.9).add(beat)).mul(981.7)).sub(0.5))
				.mul(0.16)
				.add(
					PU.dog
						.oneMinus()
						.mul(fract(sin(row.mul(47.1)).mul(733.1)).sub(0.5))
						.mul(0.9)
				),
			at = (dx = 0, dy = 0) =>
				texture(
					A.dog,
					vec2(
						clamp(q.x.add(slip).add(dx), 0.004, 0.996).add(PU.yap).mul(0.5),
						clamp(q.y.add(dy), 0.004, 0.996)
					)
				),
			c = at(),
			edge = c.a
				.sub(at(-0.022, 0.016).a)
				.max(0)
				.add(c.a.sub(at(0.022, 0.016).a).max(0));
		dm.colorNode = pow(c.rgb, vec3(1.12))
			.mul(vec3(1.22, 1.08, 0.92))
			.add(vec3(3.4, 1.9, 0.7).mul(edge))
			.add(vec3(0.1, 0.5, 1.3).mul(PU.dog.oneMinus().mul(2.2)));
		dm.opacityNode = c.a.mul(PU.dog).mul(smoothstep(0, 0.055, q.y));
		const h_ = R * 1.22,
			me = new THREE.Mesh(new THREE.PlaneGeometry((h_ * 450) / 640, h_), dm);
		me.position.set(R * 0.03, -R * 0.8 + h_ / 2, 0.6);
		me.renderOrder = 6;
		me.frustumCulled = false;
		g.add(me);
		g.userData.dog = me;
	}
	const many = (n, geo, mat, order) => {
			const o = new THREE.InstancedMesh(geo, mat, n),
				I = new THREE.Matrix4();
			for (let i = 0; i < n; i++) o.setMatrixAt(i, I);
			o.frustumCulled = false;
			o.renderOrder = order;
			g.add(o);
			return o;
		},
		h = (k, i = instanceIndex) => hash(i.add(k * 977)),
		quad = () => new THREE.PlaneGeometry(1, 1);
	// embers thrown off the ring, along the way it is turning
	{
		const sm = new THREE.MeshBasicNodeMaterial(ADD),
			sp = h(1).mul(0.55).add(0.45),
			run = PU.spin.mul(0.42).mul(sp).add(h(2)),
			l = fract(run),
			id = floor(run).mul(7.3),
			h2 = k => fract(sin(id.add(h(k).mul(91))).mul(437.5)),
			a0 = h2(3).mul(6.28318).sub(PU.spin),
			fling = h2(4)
				.mul(h2(5))
				.mul(0.55)
				.add(0.02)
				.mul(PU.pull.mul(0.6).add(1))
				.add(
					smoothstep(0.0, 0.5, PU.snap)
						.mul(smoothstep(2, 0.5, PU.snap))
						.mul(h2(4))
						.mul(0.9)
				),
			an = a0.sub(l.mul(0.55)),
			rr = l.mul(fling).add(h2(6).sub(0.5).mul(0.03)).add(0.99).mul(R),
			ra = vec2(cos(an), sin(an)),
			dir = normalize(
				vec2(ra.y, ra.x.negate())
					.mul(0.62)
					.add(ra.mul(fling.mul(1.3)))
			),
			fade = smoothstep(0, 0.06, l).mul(l.oneMinus()),
			len = h2(7).mul(3.2).add(0.9).mul(fade.mul(0.8).add(0.2)),
			w = h2(8).mul(0.17).add(0.07),
			c = ra.mul(rr).add(vec2(0, l.mul(l).mul(-7)));
		sm.positionNode = vec3(
			c.add(dir.mul(positionGeometry.y.mul(len))).add(vec2(dir.y, dir.x.negate()).mul(positionGeometry.x.mul(w))),
			h2(9).sub(0.35).mul(l).mul(13)
		);
		const vf = varying(fade),
			vl = varying(l);
		sm.colorNode = mix(vec3(13, 8.5, 3.6), vec3(7, 1.5, 0.18), smoothstep(0, 0.55, vl))
			.mul(vf)
			.mul(smoothstep(0.5, 0.1, abs(uv().x.sub(0.5))))
			.mul(smoothstep(0, 0.7, uv().y));
		g.userData.sparks = many(touch ? 300 : 900, quad(), sm, 6);
	}
	// pieces of road and wall lifting off and falling into it
	{
		const n = touch ? 90 : 210,
			bm = new THREE.MeshBasicNodeMaterial({ fog: false }),
			i = instanceIndex,
			l = fract(PU.flow.mul(h(1).mul(0.5).add(0.6)).add(h(2))),
			k = l.mul(l),
			a1 = h(3).mul(6.28318).sub(k.mul(3.4)),
			far = h(4).mul(55).add(24),
			rr = mix(far, h(5).mul(16).add(2), k),
			z = mix(h(6).mul(120).add(14), -1, k),
			s = h(7)
				.mul(h(7))
				.mul(2.6)
				.add(0.35)
				.mul(smoothstep(0, 0.12, l))
				.mul(
					mix(
						1,
						smoothstep(
							16,
							44,
							length(
								vec3(cos(a1).mul(rr), sin(a1).mul(rr), z)
									.add(vec3(GATE.x, GATE.y, GATE.z))
									.sub(cameraPosition)
							)
						),
						PU.pull
					)
				),
			sp = t.mul(h(8).mul(2).add(0.4)).add(h(9).mul(6)),
			q0 = positionGeometry.mul(vec3(1, h(10).mul(0.7).add(0.2), h(11).mul(0.8).add(0.4))).mul(s),
			q1 = vec3(q0.x.mul(cos(sp)).sub(q0.y.mul(sin(sp))), q0.x.mul(sin(sp)).add(q0.y.mul(cos(sp))), q0.z).toVar(),
			q = vec3(q1.x, q1.y.mul(cos(sp)).sub(q1.z.mul(sin(sp))), q1.y.mul(sin(sp)).add(q1.z.mul(cos(sp)))),
			stretch = k.mul(k).mul(PU.pull.mul(5).add(1.2));
		const low = float(BASE - GATE.y),
			c = vec3(cos(a1).mul(rr), max(sin(a1).mul(rr), mix(low.add(1), low.sub(14), k)), z);
		bm.positionNode = c.add(q.mul(vec3(1, 1, stretch.add(1))));
		const f = normalize(q),
			face = varying(clamp(f.z.negate().mul(0.6).add(0.3), 0, 1)),
			vk = varying(k),
			id = varying(h(12));
		bm.colorNode = mix(vec3(0.018, 0.026, 0.045), vec3(0.05, 0.2, 0.55), step(0.72, id).mul(0.6)).add(
			vec3(2.6, 1.15, 0.32).mul(face.mul(face)).mul(vk.mul(1.5).add(0.12))
		);
		g.userData.shards = many(n, new THREE.BoxGeometry(1, 1, 1), bm, 0);
	}
	// the pull made visible: threads of light drawn past the car and into the middle of it
	{
		const lm = new THREE.MeshBasicNodeMaterial(ADD),
			G0 = vec3(GATE.x, GATE.y, GATE.z),
			ax = PU.to.sub(PU.from),
			L = length(ax),
			x = ax.div(max(L, 0.01)),
			sx = normalize(vec3(x.z.negate(), 0, x.x)),
			up = vec3(0, 1, 0),
			l = fract(PU.flow.mul(h(1).mul(1.6).add(2.2)).add(h(2))),
			ang = h(3).mul(6.28318).add(l.mul(l).mul(2.2)),
			rr = pow(h(4), 0.6)
				.mul(8.5)
				.add(1.3)
				.mul(mix(1, 0.1, l.mul(l))),
			along = mix(-16, L, l.mul(l).mul(0.7).add(l.mul(0.3))),
			len = mix(1.2, 11, l.mul(PU.pull)),
			c = PU.from
				.add(x.mul(along))
				.add(sx.mul(cos(ang).mul(rr)))
				.add(up.mul(sin(ang).mul(rr))),
			eye = normalize(cameraPosition.sub(c)),
			wd = normalize(
				vec3(
					x.y.mul(eye.z).sub(x.z.mul(eye.y)),
					x.z.mul(eye.x).sub(x.x.mul(eye.z)),
					x.x.mul(eye.y).sub(x.y.mul(eye.x))
				)
			);
		lm.positionNode = c
			.add(x.mul(positionGeometry.y.mul(len)))
			.add(
				wd.mul(
					positionGeometry.x
						.mul(h(5).mul(0.05).add(0.03))
						.mul(max(length(cameraPosition.sub(c)).mul(0.075), 1))
				)
			)
			.sub(G0);
		const vl = varying(l),
			cold = varying(step(0.62, h(6)));
		lm.colorNode = mix(vec3(4.2, 2.5, 1.0), vec3(0.5, 1.8, 4.6), cold)
			.mul(smoothstep(0, 0.25, vl))
			.mul(smoothstep(1, 0.9, vl))
			.mul(smoothstep(0.5, 0, abs(uv().x.sub(0.5))))
			.mul(smoothstep(0, 0.8, uv().y))
			.mul(PU.pull.mul(1.3).min(1));
		g.userData.threads = many(touch ? 90 : 240, quad(), lm, 7);
	}
	g.userData.disc = disc;
	g.userData.update = dt => {
		PU.spin.value = (PU.spin.value + dt * (1.5 + PU.pull.value * 5)) % 628.318;
		PU.flow.value += dt * (0.1 + PU.pull.value * 0.75);
		g.userData.threads.visible = PU.pull.value > 0.01;
		g.userData.dog.visible = PU.dog.value > 0.01;
		PU.yap.value = (g.userData.yap = Math.max(0, (g.userData.yap || 0) - dt)) > 0 ? 1 : 0;
	};
	return g;
}
