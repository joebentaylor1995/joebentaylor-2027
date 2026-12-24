'use strict';

// Ribbon options 1 to 10: liquid glass and water (experiment)
// ------------
// One fragment shader per idea, on the shared kit in engine.js. The k… numbers are the option's dials (settings.js).

// 1 • Meniscus
// The ribbon as it is, cast in thick liquid glass. At rest each project is its own slab; with speed the slabs melt
// into each other, and the whole strip rocks like water in a tray.
const MENISCUS = `
	float slabs(vec2 q, float k) {
		vec2 size = vec2(.8, .5) - vec2(.028, .022) * kGap;
		float round2 = min(.1 * kRound, .46);
		return melt(box(q, size, round2), melt(box(q + vec2(1.6, 0.), size, round2), box(q - vec2(1.6, 0.), size, round2), k), k);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		// The inside of today's cylinder (curve 74%, distance 100%), slightly smaller to leave room for the glass
		const float R = 6.3, D = 7., PITCH = 1.0471975512;
		vec2 ray = p * .8;
		float z = R - D, A = ray.x * ray.x + 1.;
		float t = (-z + sqrt(max(0., z * z + A * (R * R - z * z)))) / A;
		float angle = atan(t * ray.x, z + t), tall = R * PITCH / 1.6;
		float s = angle / PITCH + uPosition + .5;
		vec2 q = vec2(0., t * ray.y / tall);
		float along = s - uPosition - .5;
		q.y += sin(along * 2.4 - uTime * 1.1) * .008 + uSlosh * sin(along * 1.9 + .6) * .07;
		q.y *= 1. + uSpeed * .12 * cos(along * 2.);
		float cell = floor(s);
		q.x = (s - cell - .5) * 1.6;

		vec2 stir = stirred(vUv);
		vec2 wobble = rolling(vec2(s * 1.5, q.y * 2.) , uTime * .5) * (.006 + .02 * uSpeed);
		q += wobble;
		float k = .02 + .5 * uSpeed * kMelt;
		vec2 e = vec2(.004, 0.);
		float d = slabs(q, k);
		vec2 out2 = vec2(slabs(q + e.xy, k) - slabs(q - e.xy, k), slabs(q + e.yx, k) - slabs(q - e.yx, k)) / (2. * e.x);
		float pixel = 2. / uView.y * .8 * t / tall;
		float cover = smoothstep(pixel, -pixel, d);

		// Light the glass throws on the dark around it, in the project's own colours
		vec2 uv = vec2(q.x / 1.6 + .5, .5 - q.y);
		float side = q.x < 0. ? -1. : 1.;
		vec3 glow = mix(frost(cell, uv), frost(cell + side, vec2(uv.x - side, uv.y)), smoothstep(.45, .8, abs(q.x)) * .5);
		vec3 around = uPaper + glow * (.32 * exp(-max(d, 0.) * 9.) + .05 * exp(-max(d, 0.) * 2.5));
		if (cover <= 0.) return around;

		// A rounded rim: the closer to the edge, the harder it bends the picture inwards
		float inside = clamp(-d / (.15 * kEdge), 0., 1.), rim = pow(1. - inside, 2.6);
		vec2 bend = -out2 * rim * .13 * kEdge + stir * .34;
		vec2 shift = vec2(bend.x / 1.6, -bend.y);
		vec3 colour = prism(cell, uv, shift);
		// Where two slabs have run together their pictures mix
		float seam = smoothstep(.8 - .5 * k, .8, abs(q.x)) * .5;
		if (seam > 0.) colour = mix(colour, prism(cell + side, vec2(uv.x - side, uv.y), shift), seam);

		vec3 n = normalize(vec3(out2 * rim * 1.5 - stir * 5., 1.));
		vec3 look = normalize(vec3(ray, -1.6));
		vec3 light = studio(reflect(look, n));
		float glance = pow(1. - n.z, 1.4);
		colour *= 1. - .3 * smoothstep(.2, .9, rim);
		colour += light * (.1 + 1.1 * glance);
		// The bright hairline where the edge catches the light
		float line = smoothstep(.016, .004, abs(d + .009)) * (.25 + .75 * smoothstep(-.3, .9, dot(out2, normalize(vec2(-.5, .8)))));
		colour += mix(COOL, vec3(1.), .5) * line * .5;
		hit = answer(cell, uv);
		return mix(around, colour, cover);
	}
`;

// 2 • Loupe
// The ribbon fills the page, out of focus behind frosted glass. One big drop of clear water in the middle brings a
// project into focus; two beads hold the next and the last, and run into the lens as it scrolls.
const LOUPE = `
	vec3 blobs(vec2 p) {
		vec2 body = p * vec2(1. - .14 * uSpeed, 1. + .16 * uSpeed);
		body.x -= uSlosh * .12;
		float lens = box(body, vec2(1.02, .62), min(.34 * kRound, .62));
		float reach = 1.34 - .3 * abs(uSlosh);
		float beads = min(length(p - vec2(reach, .02 * sin(uTime))) - .15 * kBeads, length(p + vec2(reach, .02 * cos(uTime * .9))) - .15 * kBeads);
		return vec3(melt(lens, beads, .1 + .34 * uSpeed * kMelt), lens, beads);
	}
	vec3 bed(vec2 p, vec2 bend) {
		float s = (p.x + bend.x) / 3.52 + uPosition + .5, cell = floor(s), x = s - cell;
		float y = .5 - (p.y + bend.y) / 2.2;
		float side = x < .5 ? -1. : 1., seam = smoothstep(.12, 0., min(x, 1. - x)) * .5;
		return mix(frost(cell, vec2(x, y)), frost(cell + side, vec2(x - side, y)), seam);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 stir = stirred(vUv);
		vec2 water = rolling(p * 1.3, uTime * .5) * .012;
		vec2 finger = (uPointer.xy * 2. - 1.) * p / (vUv * 2. - 1. + 1e-5);
		vec3 shape = blobs(p + water);
		float drop = length(p + water - finger) - .17 * uPointer.z;
		float k = .22;
		float d = melt(shape.x, drop, k);
		vec2 e = vec2(.006, 0.);
		#define FIELD(q) melt(blobs(q + water).x, length(q + water - finger) - .17 * uPointer.z, k)
		vec2 edge = vec2(FIELD(p + e.xy) - FIELD(p - e.xy), FIELD(p + e.yx) - FIELD(p - e.yx)) / (2. * e.x);

		vec3 back = bed(p, stir * .9) * .62 * kBack + uPaper * .5;
		back *= 1. - .3 * smoothstep(.4, 1.1, abs(p.y));
		// The lens's shadow, and the light it gathers into it
		back *= 1. - .5 * exp(-max(d - .02, 0.) * 7.);
		float pixel = 2. / uView.y;
		float cover = smoothstep(pixel, -pixel, d);
		if (cover <= 0.) return back;

		float inside = clamp(-d / (.2 * kEdge), 0., 1.), rim = pow(1. - inside, 2.4);
		vec2 bend = -edge * rim * .34 * kEdge + stir * .4;
		// In focus: the strip at the lens's own scale
		float s = p.x / 2.1 + uPosition + .5, cell = floor(s);
		vec2 uv = vec2(s - cell, .5 - p.y / 1.31);
		vec2 shift = vec2(bend.x / 2.1, -bend.y / 1.31);
		vec3 colour = prism(cell, uv, shift);
		float next = uv.x < .5 ? -1. : 1., seam = smoothstep(.09, 0., min(uv.x, 1. - uv.x)) * .5;
		if (seam > 0.) colour = mix(colour, prism(cell + next, vec2(uv.x - next, uv.y), shift), seam);
		hit = answer(cell, uv);
		// The beads show their whole project, tiny
		float side = sign(p.x), near = floor(uPosition + .5) + side;
		vec2 local = (p - vec2(side * (1.34 - .3 * abs(uSlosh)), 0.)) / (.15 * kBeads);
		float bead = smoothstep(.1, -.02, shape.z) * smoothstep(-.1, .06, shape.y);
		if (bead > 0.) {
			vec2 tiny = .5 + vec2(local.x / 1.6, -local.y) * (.42 + .16 * dot(local, local));
			colour = mix(colour, photo(near, tiny), bead);
			if (bead > .5) hit = answer(near, tiny);
		}
		// Off the lens, the finger's drop just clears the frost
		float loose = smoothstep(.0, .12, shape.x);
		if (loose > 0.) {
			vec2 q = p + bend * 1.4;
			float far = q.x / 3.52 + uPosition + .5;
			colour = mix(colour, photo(floor(far), vec2(fract(far), .5 - q.y / 2.2)) * .85, loose);
		}
		vec3 n = normalize(vec3(edge * rim * 1.7 - stir * 5., 1.));
		vec3 light = studio(reflect(normalize(vec3(p * .7, -1.6)), n));
		colour *= 1. - .35 * smoothstep(.35, 1., rim);
		colour += light * (.08 + 1.25 * pow(1. - n.z, 1.3));
		colour += smoothstep(.014, .003, abs(d + .008)) * (.2 + .6 * smoothstep(-.2, .9, dot(edge, normalize(vec2(-.5, .8))))) * .7;
		return mix(back, colour, cover);
	}
`;

// 3 • Black Lake
// Night water. The projects stand in it as lit slabs on a slow curve, sunk to the ankle, and everything you see
// below the waterline is their reflection, broken up by the wake of the scroll.
const LAKE = `
	// The nearest slab along a ray: colour and coverage
	vec4 standing(vec3 from, vec3 ray, float grain, inout vec4 hit, out float reach) {
		vec4 found = vec4(0.);
		reach = 1e3;
		float base = floor(uPosition + .5);
		for (int i = -3; i <= 3; i++) {
			float cell = base + float(i), a = (cell - uPosition) * .46 * kGap;
			vec3 facing = vec3(sin(a), 0., cos(a));
			vec3 centre = vec3(facing.x * 5.6, .66 * kRise + .035 * sin(uTime * .8 + cell * 2.1) - .05 * abs(uSlosh), facing.z * 5.6 - 5.6);
			float t = dot(centre - from, facing) / dot(ray, facing);
			if (t < 0. || t > reach) continue;
			vec3 at = from + ray * t - centre;
			vec2 q = vec2(dot(at, vec3(facing.z, 0., -facing.x)), at.y);
			q *= turn(.02 * sin(uTime * .6 + cell) + uSlosh * .05);
			float d = box(q, vec2(1.24, .775), .07), soft = max(grain * t, .0006);
			float cover = smoothstep(soft, -soft, d);
			if (cover <= .002) continue;
			vec2 uv = vec2(q.x / 2.48 + .5, .5 - q.y / 1.55);
			vec3 colour = photo(cell, uv);
			colour += mix(COOL, vec3(1.), .5) * smoothstep(.02, .006, abs(d + .012)) * .28;
			// The curve turns the far ones away from the light
			colour *= mix(.42, 1., smoothstep(1.5, .1, abs(a)));
			found = vec4(mix(found.rgb, colour, cover), max(found.a, cover));
			if (cover > .5) { reach = t; hit = answer(cell, uv); }
		}
		return found;
	}
	vec3 night(vec3 ray) {
		vec3 glow = frost(floor(uPosition + .5), vec2(.5 + ray.x * .3, .4));
		return uPaper * .75 + (glow * .16 + COOL * .012) * exp(-abs(ray.y) * 5.) * smoothstep(1.3, .1, abs(ray.x));
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec3 from = vec3(0., .98, 3.15);
		vec3 ray = normalize(vec3(p.x * .66, p.y * .66 - .13, -1.35));
		float grain = 1.3 / uView.y, reach, under;
		vec4 above = standing(from, ray, grain, hit, reach);
		float water = ray.y < -.001 ? -from.y / ray.y : 1e3;
		vec3 sky = night(ray);
		if (water > reach && above.a > .99) return above.rgb;
		vec3 colour = sky;
		if (water < 60.) {
			vec3 at = from + ray * water;
			float calm = exp(-water * .12);
			vec2 slope = rolling(vec2(at.x * 1.1 + uPosition * .5, at.z * 2.2), uTime * .8) * (.02 + .07 * uSpeed) * calm * kWaves;
			slope += rolling(at.xz * 5., uTime * 1.2) * .006 * calm * kWaves;
			// The wake: rings off the feet of the slabs as they move
			slope.y += sin(length(at.xz - vec2(0., -.2)) * 9. - uTime * 5.) * .05 * uSpeed * calm * kWaves;
			slope += stirred(vUv) * vec2(.9, 1.6);
			vec3 n = normalize(vec3(-slope.x, 1., -slope.y));
			vec4 ignore = vec4(0.);
			vec3 up = reflect(ray, n);
			up.y = abs(up.y);
			vec4 mirrored = standing(at + vec3(0., .001, 0.), up, grain * 3., ignore, under);
			vec3 mirror = mix(night(up), mirrored.rgb, mirrored.a);
			vec3 down = refract(ray, n, .75);
			vec4 sunk = standing(at - vec3(0., .001, 0.), down, grain * 3., ignore, under);
			float depth = max(0., -(at.y + down.y * min(under, 9.)));
			float facing = clamp(dot(-ray, n), 0., 1.), shine = .12 + .88 * pow(1. - facing, 2.6);
			vec3 deep = vec3(.012, .02, .034);
			colour = mix(deep + sunk.rgb * sunk.a * vec3(.3, .42, .5) * exp(-depth * 5.) * .8, mirror, clamp(shine * kMirror, 0., .92));
			colour += COOL * pow(max(0., dot(up, normalize(vec3(-.35, .5, -.8)))), 60.) * .25;
			colour = mix(sky, colour, exp(-max(0., water - 6.) * .1));
			// Water climbs the foot of each slab: a thin bright line
			if (ignore.w < .5 || under > .05) {} else colour += COOL * .12;
		}
		// The slab in front of the water keeps its own soft edge
		return water < reach ? colour : mix(colour, above.rgb, above.a);
	}
`;

// 4 • Condensation
// One project fills the page behind a steamed-up window. Wipe it with the pointer and the glass clears, then slowly
// fogs again; its name is written in the steam, and beads of water run down, each holding the whole picture.
const CONDENSATION = `
	vec3 pane(vec2 p, float steam, out float cell, out vec2 uv) {
		float aspect = uView.x / uView.y * max(1., 1.12 * uView.y / uView.x), wide = 2. * aspect;
		float tall = max(2. * max(1., 1.12 * uView.y / uView.x), wide / 1.6);
		float s = p.x / wide + uPosition + .5;
		cell = floor(s);
		uv = vec2((s - cell - .5) * wide / (1.6 * tall), -p.y / tall) + .5;
		float x = s - cell, side = x < .5 ? -1. : 1., seam = smoothstep(.1, 0., min(x, 1. - x)) * .5;
		vec2 over = vec2(uv.x - side * wide / (1.6 * tall), uv.y);
		return mix(mix(photo(cell, uv), photo(cell + side, over), seam), mix(frost(cell, uv), frost(cell + side, over), seam), steam);
	}
	// One sheet of running drops: xy is how it bends the light, z how much water is here, w the trail it has cleared
	vec4 running(vec2 p, float seed, float scale) {
		p.x += p.y * uVelocity * .035;
		vec2 grid = vec2(p.x * scale, p.y * .42);
		float column = floor(grid.x), h = hash(column + seed);
		grid.y += h * 7.3;
		float row = floor(grid.y), h2 = hash(vec2(column + seed, row));
		vec2 q = vec2(fract(grid.x) - .5, fract(grid.y));
		if (h2 < 1. - .58 * kRain) return vec4(0.);
		// Slides, catches, slides again
		float life = fract(uTime * (.035 + .05 * h2) + h2 * 9.);
		float fall = life + sin(life * 6.283 * 3.) * .035 + sin(life * 6.283 * 7.) * .008;
		float y = 1.04 - fall * 1.1, sway = sin((p.y + h2) * 6.) * .1 + (h2 - .7) * .5;
		vec2 away = vec2((q.x - sway) / scale, (q.y - y) / .42);
		float size = (.028 + .03 * h2) * smoothstep(0., .06, life);
		away.y *= away.y > 0. ? .62 : 1.;
		float d = length(away) / size;
		float water = smoothstep(1., .82, d);
		float streak = smoothstep(size * .75, size * .45, abs(away.x)) * step(0., away.y) * smoothstep(1.02, .7, q.y) * smoothstep(.75, .0, away.y);
		// Beads left behind in the streak
		float bead = fract(p.y * 9. + h * 5.) - .5, small = length(vec2(away.x, bead / 9.)) / (size * .34);
		float left = smoothstep(1., .7, small) * step(size, away.y) * step(away.y, .5);
		vec2 bend = away / size * water + vec2(away.x, bead / 9.) / (size * .34) * left;
		return vec4(bend, max(water, left), max(streak, water));
	}
	// Still beads that swell and dry up
	vec3 beads(vec2 p, float scale) {
		vec2 grid = p * scale, cell = floor(grid), q = fract(grid) - .5;
		float h = hash(cell), h2 = hash(cell + 19.7), swell = fract(uTime * .03 * (1. + h) + h2);
		vec2 away = q - (vec2(h, h2) - .5) * .56;
		float size = (.06 + .19 * h * h) * smoothstep(0., .15, swell) * smoothstep(1., .85, swell);
		float d = length(away) / max(size, .001);
		return vec3(away / max(size, .001), 1.) * smoothstep(1., .75, d) * step(1. - .65 * kBeads, h2);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec4 a = running(p, 3.1, 4.2), b = running(p + 1.7, 11.7, 6.4);
		vec3 c = beads(p, 8.), d = beads(p + 5.2, 17.);
		vec4 pool = texture2D(uPool, vUv);
		float wiped = smoothstep(.12, .6, pool.b);

		// The name, drawn with a fingertip, running a little at the feet of its letters
		float wide = uView.x / uView.y * max(1., 1.12 * uView.y / uView.x);
		float s = p.x / (2. * wide) + uPosition + .5, page = floor(s);
		vec2 at = vec2((s - page - .5) * 2. * wide, p.y) + (vec2(noise(p * 7.), noise(p * 7. + 9.)) - .5) * .018;
		float across = min(wide * 1.66, 2.75), name = 0.;
		float title = floor(mod(page + .5, uCount));
		float running2 = noise(vec2(at.x * 26., title)), drip = pow(running2, 5.) * .5;
		for (int i = 0; i < 7; i++) {
			vec2 look = vec2(at.x / across + .5, .5 - (at.y - .02 + float(i) / 6. * drip) / (across / 4.));
			float ink = look.y > 0. && look.y < 1. && look.x > 0. && look.x < 1. && title < 8.
				? texture2D(uTitles, vec2(look.x, (title + look.y) / 8.)).a : 0.;
			name = max(name, ink * (1. - float(i) * .1));
		}
		name = smoothstep(.2, .7, name);

		float water = clamp(a.z + b.z + c.z + d.z * .7, 0., 1.);
		vec2 bend = a.xy + b.xy + c.xy + d.xy * .7;
		float clear = clamp(max(max(a.w, b.w), max(wiped, name * .94 * kName)), 0., 1.);
		float steam = (1. - clear) * (1. - water) * kFog;

		float cell;
		vec2 uv;
		vec2 stir = stirred(vUv) * .3;
		// Each drop is a tiny lens and shows the page upside down
		vec3 sharp = pane(p - bend * .42 + stir, 0., cell, uv);
		vec3 fogged = pane(p + stir, 1., cell, uv);
		hit = answer(cell, uv);
		float grit = hash(floor(vUv * uView * .5)) * .02 + noise(p * 3.) * .03;
		fogged = fogged * .66 + vec3(.2, .215, .23) + grit;
		vec3 colour = mix(sharp, fogged, steam);
		// Drops: dark at the rim, lit from the top left
		float edge = length(bend);
		colour *= 1. - .5 * water * smoothstep(.55, 1., edge);
		colour += water * pow(max(0., 1. - length(bend - vec2(-.35, .42)) * 2.4), 2.) * .9;
		// Water gathers along the edge of anything wiped
		float lip = smoothstep(.02, .2, steam) * smoothstep(.95, .4, steam) * (1. - water);
		colour += lip * .12;
		colour *= mix(1., .55, smoothstep(.35, 1.1, abs(p.y)));
		return colour;
	}
`;

// 5 • Swell
// Open sea at night with the projects lying on it like rafts, row after row, riding the swell. Scroll and the sea
// gets up.
const SWELL = `
	float swell() { return kWaves * (.11 + .17 * uSpeed + .05 * abs(uSlosh)); }
	float sea(vec2 x) {
		float t = uTime * .9, h = 0.;
		h += exp(sin(dot(x, vec2(.8, .6)) * 1.5 + t) - 1.) * .9;
		h += exp(sin(dot(x, vec2(-.45, .89)) * 2.3 + t * 1.25 + 1.7) - 1.) * .52;
		h += exp(sin(dot(x, vec2(.97, -.24)) * 3.6 - t * 1.5 + uPosition * 2.) - 1.) * .26;
		h += exp(sin(dot(x, vec2(-.7, -.71)) * 5.9 + t * 2.1) - 1.) * .1;
		return h * swell();
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec3 from = vec3(0., 1.95, 2.35);
		vec3 ray = normalize(vec3(p.x * .72, p.y * .72, -1.35));
		ray.yz = turn(-.6) * ray.yz;
		vec3 far = uPaper * .8 + frost(floor(uPosition + .5), vec2(.5, .3)) * .1 * exp(-abs(ray.y) * 9.);
		if (ray.y > -.02) return far;
		// March between the highest crest and the lowest trough, then close in
		float top = 1.8 * swell(), t = (top - from.y) / ray.y, end = min((0. - from.y) / ray.y, 26.);
		float step2 = (end - t) / 26., last = t;
		for (int i = 0; i < 27; i++) {
			vec3 at = from + ray * t;
			if (at.y < sea(at.xz)) break;
			last = t;
			t += step2;
		}
		for (int i = 0; i < 6; i++) {
			float half2 = (last + t) * .5;
			vec3 at = from + ray * half2;
			if (at.y < sea(at.xz)) t = half2; else last = half2;
		}
		vec3 at = from + ray * t;
		vec2 e = vec2(.02, 0.);
		vec2 slope = vec2(sea(at.xz + e.xy) - sea(at.xz - e.xy), sea(at.xz + e.yx) - sea(at.xz - e.yx)) / (2. * e.x);
		vec2 fine = rolling(at.xz * 3.4, uTime * 1.2) * .035 * exp(-t * .1) + stirred(vUv) * 2.4;
		vec3 n = normalize(vec3(-slope.x - fine.x, 1., -slope.y - fine.y));

		// The rafts, rows a brick's width out of step
		float row = floor(at.z / 1.2 + .5), z = at.z - row * 1.2;
		float s = at.x / 1.78 + uPosition + .5 + row * .5, cell = floor(s);
		float index = cell + row * 1.;
		vec2 q = vec2((s - cell - .5) * 1.78, z);
		q += (slope + fine) * .05;
		float d = box(q, vec2(.89, .6) - vec2(.07, .08) * kGap, min(.07 * kRound, .4)), soft = 1.6 / uView.y * t / max(.25, -ray.y);
		float raft = smoothstep(soft, -soft, d);
		vec2 uv = vec2(q.x / 1.64 + .5, q.y / 1.04 + .5);

		vec3 up = reflect(ray, n);
		up.y = abs(up.y);
		float facing = clamp(dot(-ray, n), 0., 1.), shine = .03 + .97 * pow(1. - facing, 4.);
		vec3 sky = studio(up.xzy * vec3(1., -1., 1.)) * .5 + mix(uPaper, COOL * .12, smoothstep(.0, .7, up.y));
		vec3 deep = vec3(.008, .02, .036) + frost(index, uv) * .1 * exp(-max(d, 0.) * 8.);
		deep += COOL * .05 * smoothstep(.0, 1.6, at.y / swell());
		vec3 water = mix(deep, sky, clamp(shine * 1.3, 0., 1.));
		// Under a film of water: the picture, its light net, and the sheen on top
		vec3 picture = prism(index, uv, (slope + fine) * vec2(.03, .045));
		picture *= .78 + .42 * clamp(dot(n, normalize(vec3(-.4, .8, .3))), 0., 1.);
		picture += picture * caustics(at.xz * 2.2, uTime * .7) * .22;
		picture = mix(picture, sky, clamp(shine * .45, 0., .45));
		// Rows behind and in front fall into the dark
		float focus = smoothstep(2.6 * kFar, .35, abs(at.z + .1)) * .85 + .15;
		vec3 colour = mix(water, picture * mix(.35, 1., focus), raft);
		colour += COOL * pow(max(0., dot(up, normalize(vec3(-.4, .62, -.68)))), 180.) * .8;
		// Foam laps the rafts when the sea is up
		float foam = smoothstep(.05, .0, abs(d - .012)) * (.08 + .4 * uSpeed) * smoothstep(.3, .8, noise(at.xz * 3.2 + uTime * .4));
		colour += foam * COOL * .3;
		if (raft > .5) hit = answer(index, uv);
		return mix(far, colour, exp(-max(0., t - 3.) * .2));
	}
`;

// 6 • Droplets
// Zero gravity. Every project lives inside a great wobbling bead of water; beads drift, throw off satellites, and
// merge as they pass through the middle.
const DROPLETS = `
	vec3 centre(float cell) {
		float off = cell - uPosition;
		return vec3(off * 1.92, .05 * sin(uTime * .7 + cell * 2.4), -.22 * off * off);
	}
	float bead(vec3 at, float cell) {
		vec3 q = at - centre(cell);
		float stretch = 1. + .16 * uSpeed;
		q.x /= 1.36 * stretch;
		q.y *= stretch;
		float wobble = sin(q.x * 4. + uTime * 1.6 + cell) * sin(q.y * 5. - uTime * 1.3) * (.016 + .03 * abs(uSlosh)) * kWobble;
		return length(q) - .68 * kDrop + wobble;
	}
	float beads(vec3 at) {
		float cell = floor(at.x / 1.92 + uPosition + .5);
		float k = .12 + .34 * uSpeed * kMelt;
		float d = melt(bead(at, cell), melt(bead(at, cell - 1.), bead(at, cell + 1.), k), k);
		// Satellites circling the gaps
		for (int i = 0; i < 4; i++) {
			float n = float(i), a = uTime * (.22 + .07 * n) + n * 1.9;
			vec3 moon = vec3(cos(a) * (1.25 + .3 * n), sin(a * 1.3) * (.62 + .08 * n), sin(a) * .7 + .2);
			moon.x += uSlosh * (.2 + .1 * n);
			d = melt(d, length(at - moon) - (.04 + .03 * hash(n)) * kMoons, .09);
		}
		return d;
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec3 from = vec3(0., 0., 4.4), ray = normalize(vec3(p * .92, -3.55));
		float t = 3., nearest = 1e3, cone = 1. / uView.y;
		bool touched = false;
		for (int i = 0; i < 44; i++) {
			float d = beads(from + ray * t);
			nearest = min(nearest, d / t);
			if (d < .0015) { touched = true; break; }
			t += d * .78;
			if (t > 7.) break;
		}
		float middle = floor(uPosition + .5);
		// The dark behind, tinted by what floats in front of it, with the light each bead focuses below itself
		vec3 back = uPaper;
		for (int i = -1; i <= 1; i++) {
			vec3 c = centre(middle + float(i));
			float below = length((p - vec2(c.x, -.92)) * vec2(.9, 4.2));
			vec3 tint = frost(middle + float(i), vec2(.5, .75));
			back += tint * (.3 * exp(-below * 2.1) + .5 * exp(-below * 6.)) + tint * .07 * exp(-length((p - c.xy) * vec2(.7, 1.)) * 1.4);
		}
		if (!touched) return back;

		vec3 at = from + ray * t;
		vec2 e = vec2(.004, 0.);
		vec3 n = normalize(vec3(
			beads(at + e.xyy) - beads(at - e.xyy),
			beads(at + e.yxy) - beads(at - e.yxy),
			beads(at + e.yyx) - beads(at - e.yyx)
		));
		vec2 stir = stirred(vUv);
		n = normalize(n - vec3(stir * 3., 0.) + vec3(rolling(at.xy * 2.4, uTime * .7) * .05, 0.));
		float facing = clamp(dot(-ray, n), 0., 1.);
		float cell = floor(at.x / 1.92 + uPosition + .5);
		vec3 c = centre(cell);
		// A fat lens: the middle is close to true, the rim swallows the edges of the picture
		vec2 q = (at.xy - c.xy) / vec2(1.36, 1.) / (.68 * kDrop);
		float r2 = dot(q, q);
		vec2 uv = vec2(q.x, -q.y) * (.3 + .16 * r2 + .1 * r2 * r2) * vec2(1., 1.18) + .5;
		vec2 bend = -n.xy * vec2(1., -1.) * pow(1. - facing, 2.) * .22;
		vec3 colour = prism(cell, uv, bend);
		float side = q.x > 0. ? 1. : -1., seam = smoothstep(.86, 1.04, abs(at.x - c.x) / .96) * .5;
		colour = mix(colour, frost(cell + side, vec2(.5 - side * .4, uv.y)), seam);
		// Small beads carry only light
		float body = bead(at, cell), own = smoothstep(.09, .02, min(body, min(bead(at, cell - 1.), bead(at, cell + 1.))));
		colour = mix(frost(cell, vec2(.5) + n.xy * vec2(.4, -.4)) * .55, colour, own);

		vec3 mirror = reflect(ray, n);
		float shine = .05 + .95 * pow(1. - facing, 3.2);
		colour *= 1. - .55 * smoothstep(.55, .12, facing);
		colour += studio(mirror) * (.16 + shine * .9) + frost(middle, vec2(.5, .8)) * shine * .35;
		// Light gathers at the bottom of the bead, opposite the key light
		colour += frost(cell, vec2(.5, .3)) * smoothstep(.35, 1., dot(n, normalize(vec3(.35, -.85, .35)))) * .55;
		if (own > .5) hit = answer(cell, uv);
		return mix(back, colour, smoothstep(0., .22, facing));
	}
`;

// 7 • Pour
// Full-bleed. The next project hangs over the top edge as thick liquid glass; scroll and it pours down over the one
// before, in long slow fingers with a fat lip that bends both pictures.
const POUR = `
	// The sheet of glass and the fingers running ahead of it. amount is how far it has poured; lip is how much of it
	// hangs over the top edge before it starts.
	float glass(vec2 p, float amount, float lip) {
		float middle = sin(amount * PI), base = 1.06 - .05 * lip - amount * 2.5 + .22 * middle;
		base += (noise(vec2(p.x * 1.4, uTime * .12)) - .5) * .1 * (lip + middle);
		float d = base - p.y, cell = floor(p.x / .3);
		for (int i = -2; i <= 2; i++) {
			float n = cell + float(i), h = hash(n + 3.7), h2 = hash(n + 51.3);
			float x = (n + .5 + (h - .5) * .5) * .3 + sin(p.y * 2.2 + n) * .02 + uSlosh * .05 * (1. + p.y);
			float wide = (.035 + .05 * h2) * kThick;
			float reach = ((.05 + .2 * h * h + .02 * sin(uTime * .7 + n * 2.)) * lip + (.12 + 1.25 * h * h) * middle) * kDrips;
			// A finger thins above its heavy tip
			float swollen = wide * (1. + .35 * smoothstep(.2, 0., p.y - (base - reach)) * middle);
			d = melt(d, length(vec2(p.x - x, min(p.y - (base - reach), 0.))) - swollen, .13);
		}
		return d;
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float grow = max(1., 1.12 * uView.y / uView.x);
		vec2 screen = p;
		p /= grow;
		float under = floor(uPosition + .0005), amount = clamp(uPosition - under, 0., 1.);
		vec2 stir = stirred(vUv);
		vec2 wave = rolling(p * 1.5, uTime * .45) * (.003 + .01 * uSpeed) + stir * .32;
		vec2 uv = fill(screen + wave * grow), e = vec2(.006, 0.);

		vec3 colour = prism(under, uv, vec2(wave.x, -wave.y) * .6);
		hit = answer(under, uv);
		// The sheet that is pouring, then, as it lands, the next one gathering over the top edge
		for (int layer = 0; layer < 2; layer++) {
			float a = layer == 0 ? amount : 0., lip = layer == 0 ? 1. - amount : smoothstep(.72, 1., amount);
			if (lip <= 0. && a <= 0.) continue;
			vec2 at = p + wave * .5;
			float d = glass(at, a, lip);
			if (d > .5) continue;
			vec2 outward = vec2(glass(at + e.xy, a, lip) - glass(at - e.xy, a, lip), glass(at + e.yx, a, lip) - glass(at - e.yx, a, lip)) / (2. * e.x);
			// The glass throws a shadow, and a line of gathered light, on what it is about to cover
			colour *= 1. - .6 * exp(-max(d, 0.) * 10.);
			colour += colour * exp(-pow((d - .035) * 45., 2.)) * .8;
			float inside = clamp(-d / (.15 * kEdge), 0., 1.), rim = pow(1. - inside, 2.1);
			vec2 bend = -outward * rim * .3 * kEdge;
			vec2 shift = vec2(bend.x / 3.2, -bend.y / 2.);
			float index = under + 1. + float(layer);
			vec3 over = prism(index, uv, shift);
			// Close to the lip you look through it at the picture underneath
			over = mix(over, prism(index - 1., uv, -shift * 1.3), .5 * pow(rim, 1.5));
			vec3 n = normalize(vec3(outward * rim * 1.8 - stir * 5., 1.));
			vec3 light = studio(reflect(normalize(vec3(p * .7, -1.6)), n));
			over *= 1. - .3 * smoothstep(.3, 1., rim);
			over += light * (.08 + 1.2 * pow(1. - n.z, 1.2));
			over += smoothstep(.012, .002, abs(d + .007)) * (.15 + .5 * smoothstep(-.3, .9, dot(outward, normalize(vec2(-.6, .5)))));
			float pixel = 2. / uView.y, cover = smoothstep(pixel, -pixel, d);
			colour = mix(colour, over, cover);
			if (cover > .5) hit = answer(index, uv);
		}
		// Room for the header and the labels
		return colour * mix(1., .42, smoothstep(.45, 1., -p.y)) * mix(1., .6, smoothstep(.62, 1., p.y));
	}
`;

// 8 • Torrent
// The ribbon closed into a ring of rushing water, seen from outside. The projects are carried round inside it;
// speed twists the current.
const TORRENT = `
	const float RING = 2.55, TUBE = .84;
	float twist(float a) { return a * .22 * uSlosh * kTwist; }
	float surface(vec3 at) {
		float a = atan(at.x, at.z), r = length(at.xz) - RING, m = atan(at.y, r);
		float flow = a * 9. + uPosition * 6.283;
		float waves = sin(flow + m * 2. - uTime * 1.6) * .018 + sin(flow * 2. - m * 3. - uTime * 2.3) * .009;
		waves += sin(m * 9. + sin(flow / 3.) * 1.4) * .006;
		return length(vec2(r, at.y)) - TUBE * kTube - waves * (.8 + 1.8 * uSpeed) * kWaves;
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		p.y -= .36;
		vec3 from = vec3(0., 0., 7.7), ray = normalize(vec3(p * .92, -3.05));
		float lean = .3 * kLean + .03 * sin(uTime * .4) + .06 * uSlosh, roll = -.13;
		ray.xy = turn(roll) * ray.xy;
		from.yz = turn(-lean) * from.yz;
		ray.yz = turn(-lean) * ray.yz;
		float t = 3.4;
		bool touched = false;
		for (int i = 0; i < 54; i++) {
			float d = surface(from + ray * t);
			if (d < .002) { touched = true; break; }
			t += d * .8;
			if (t > 12.) break;
		}
		vec3 glow = frost(floor(uPosition + .5), vec2(.5));
		vec3 back = uPaper + glow * .13 * exp(-dot(p * vec2(.5, 1.1), p * vec2(.5, 1.1)) * 1.6);
		if (!touched) return back;
		vec3 at = from + ray * t;
		vec2 e = vec2(.006, 0.);
		vec3 n = normalize(vec3(
			surface(at + e.xyy) - surface(at - e.xyy),
			surface(at + e.yxy) - surface(at - e.yxy),
			surface(at + e.yyx) - surface(at - e.yyx)
		));
		n = normalize(n - vec3(stirred(vUv) * 3., 0.));
		float facing = clamp(dot(-ray, n), 0., 1.);
		float a = atan(at.x, at.z), r = length(at.xz) - RING, m = atan(at.y, r);
		// Six projects round the ring, each a little under half the way round the tube
		m += twist(a);
		float s = a / (2. * PI) * 6. + uPosition + .5, cell = floor(s);
		vec2 uv = vec2(s - cell, .5 - m / 2.5);
		vec2 bend = vec2(dot(n, vec3(cos(a), 0., -sin(a))), -n.y) * vec2(.16, .1) * (.35 + pow(1. - facing, 1.5));
		vec3 colour = prism(cell, uv, -bend);
		float side = uv.x < .5 ? -1. : 1., seam = smoothstep(.035, 0., min(uv.x, 1. - uv.x));
		colour = mix(colour, mix(frost(cell, uv), frost(cell + side, vec2(uv.x - side, uv.y)), .5) * .55, seam);
		// Past the picture's edge, only tinted water
		float beyond = smoothstep(.47, .56, abs(uv.y - .5));
		colour = mix(colour, frost(cell, vec2(uv.x, .5)) * .4 + vec3(.01, .02, .035), beyond);
		// Inside faces and the far side sink into the dark
		float depth = smoothstep(9.4, 4.6, t);
		colour *= mix(.12, 1., depth);
		float shine = .04 + .96 * pow(1. - facing, 3.4);
		vec3 mirror = reflect(ray, n);
		colour *= 1. - .5 * smoothstep(.5, .1, facing);
		colour += (studio(mirror) * (.07 + shine) + glow * shine * .2) * mix(.25, 1., depth);
		if (beyond < .5 && depth > .4) hit = answer(cell, uv);
		return mix(back, colour, smoothstep(0., .2, facing));
	}
`;

// 9 • Beneath
// You are at the bottom, looking up. The world above squeezes into one bright circle of surface, as it does for a
// diver, and the projects slide over it; outside the circle the water only mirrors the deep.
const BENEATH = `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 stir = stirred(vUv);
		vec2 slope = (rolling(p * 2.1, uTime * .9) * (.022 + .045 * uSpeed) + rolling(p * 5.2, uTime * 1.4) * .005) * kWaves;
		slope += stir * 1.1;
		slope.x += uSlosh * .05 * sin(p.x * 3. + uTime * 2.);
		// Bend each line of sight through the moving surface; past the critical angle it mirrors instead
		vec3 ray = normalize(vec3(p * .98 / kWindow, 1.));
		vec3 n = normalize(vec3(slope, 1.));
		float sine = length(cross(ray, n)) * 1.333;
		float window = smoothstep(1.01, .965, sine);
		vec3 up = ray;
		if (sine < 1.) {
			vec3 across = ray - n * dot(ray, n);
			up = normalize(across * 1.333 + n * sqrt(max(0., 1. - sine * sine)));
		}

		// Deep water, lit from the window: shafts that turn slowly, and motes rising through them
		float r = length(p);
		vec3 lit = frost(floor(uPosition + .5), vec2(.5) + normalize(p + 1e-4) * vec2(.3, -.3));
		vec2 way = p / max(r, .001);
		float shafts = noise(way * 4.5 + uTime * .08) * noise(way * 9. - uTime * .11 + 5.);
		vec3 deep = mix(vec3(.012, .03, .055), uPaper * .55, smoothstep(.7, 2., r));
		deep += (lit * .55 + COOL * .2) * (shafts * 2.2 * kRays + .14) * exp(-max(0., r - .75) * 1.5);
		deep += lit * caustics(p * 2.6 + slope * 3., uTime) * .16 * exp(-max(0., r - .8) * 2.);
		for (int i = 0; i < 9; i++) {
			float h = hash(float(i) + 2.3), h2 = hash(float(i) + 41.);
			vec2 mote = vec2((h - .5) * 3.6 + sin(uTime * .5 + h * 20.) * .08, fract(h2 + uTime * (.02 + .03 * h)) * 2.6 - 1.3);
			float d = length(p - mote), size = .006 + .014 * h2;
			deep += COOL * (smoothstep(size, size * .7, d) * smoothstep(size * .2, size, d)) * .35;
		}
		if (window <= 0.) return deep;

		// The projects lie on a ceiling above the water, sliding past
		vec2 at = up.xy / max(up.z, .06) * 1.02;
		float s = at.x / 1.7 + uPosition + .5, cell = floor(s);
		vec2 q = vec2((s - cell - .5) * 1.7, at.y);
		float d = box(q, vec2(.82, .5125), .05), soft = .004 + .05 * smoothstep(.6, 1., sine);
		vec2 uv = vec2(q.x / 1.64 + .5, .5 - q.y / 1.025);
		vec3 sky = uPaper * 1.3 + frost(cell, uv) * .4 + COOL * .05;
		float fringe = .006 + .02 * smoothstep(.5, 1., sine);
		vec3 picture = prism(cell, uv, normalize(at + 1e-4) * vec2(1., -1.) * fringe);
		vec3 above = mix(sky, picture, smoothstep(soft, -soft, d));
		// Rows above and below, so the rim is full
		if (abs(at.y) > .56) {
			float row = floor(at.y / 1.12 + .5), s2 = s + row * .5, cell2 = floor(s2);
			vec2 q2 = vec2((s2 - cell2 - .5) * 1.7, at.y - row * 1.12), uv2 = vec2(q2.x / 1.64 + .5, .5 - q2.y / 1.025);
			above = mix(sky, mix(photo(cell2 + row, uv2), frost(cell2 + row, uv2), .3) * .8, smoothstep(soft, -soft, box(q2, vec2(.82, .5125), .05)));
			if (d > 0. && window > .5) hit = answer(cell2 + row, uv2);
		}
		if (d < 0. && window > .5) hit = answer(cell, uv);
		// Light rides the ripples, and floods the rim
		float glint = pow(clamp(length(slope) * 4.2, 0., 1.), 2.);
		above += COOL * glint * .22;
		above *= mix(1., .72, smoothstep(.75, 1., sine));
		above += COOL * .3 * smoothstep(.035, 0., abs(sine - .985));
		return mix(deep, above, window);
	}
`;

// 10 • Whirlpool
// The ribbon going down the drain: one unbroken strip of projects wound in a spiral on the wall of a whirlpool.
// Scrolling pulls it under.
const WHIRLPOOL = `
	float well(float r) { return -.34 * kDepth / (r + .16) + .05 * r; }
	vec3 scene(vec2 p, inout vec4 hit) {
		vec3 from = vec3(0., 2.35, 2.05), ray = normalize(vec3(p.x * .8, p.y * .8, -1.5));
		ray.yz = turn(-.84) * ray.yz;
		// Walk down to the wall of the funnel, then close in
		float t = 1., last = 1.;
		for (int i = 0; i < 40; i++) {
			vec3 at = from + ray * t;
			if (at.y < well(length(at.xz))) break;
			last = t;
			t += .1 + .02 * t;
		}
		for (int i = 0; i < 7; i++) {
			float half2 = (last + t) * .5;
			vec3 at = from + ray * half2;
			if (at.y < well(length(at.xz))) t = half2; else last = half2;
		}
		vec3 at = from + ray * t;
		float r = length(at.xz), a = atan(at.x, at.z);
		vec2 stir = stirred(vUv);
		// Swell running round the wall, faster further in
		float run = a * 3. + log(r) * 5. - uTime * 1.2 - uPosition * 2.;
		float wave = sin(run) * .5 + sin(run * 2.3 + 1.) * .3;
		vec2 wobble = vec2(cos(run), sin(run * 1.4)) * (.008 + .016 * uSpeed) * kWaves + stir * .5;

		// Log-polar: angle and the log of the radius scale together, so the pictures keep their shape all the way in
		float ROUND = kTurn;
		float tile = 2. * PI / ROUND, rise = tile / 1.6 * 1.05;
		float round2 = a / (2. * PI), climb = log(r * 1.02) / rise + .62 + wobble.y;
		float row = floor(climb - round2), s = (row + round2) * ROUND + uPosition + .5 + wobble.x;
		float cell = floor(s);
		vec2 q = vec2((s - cell - .5) * 1.6, (fract(climb - round2) - .5) * 1.05);
		float soft = 2. / uView.y * t / max(r, .05) / 1.6;
		float d = box(q, vec2(.775, .485), .06), cover = smoothstep(soft, -soft, d);
		vec2 uv = vec2(q.x / 1.55 + .5, .5 + q.y / .97);
		float inside = clamp(-d / .1, 0., 1.), rim = pow(1. - inside, 2.4);
		vec3 colour = prism(cell, uv, vec2(-sign(q.x) * step(.6, abs(q.x)), -sign(q.y) * step(.3, abs(q.y))) * rim * .05 + wobble * .6);
		// Small and far, the full picture shimmers: hand over to the frosted copy
		colour = mix(colour, frost(cell, uv), smoothstep(.34, .12, r));

		// The wall: normal from the funnel's slope and the running swell
		float down = (well(r + .02) - well(r - .02)) / .04;
		vec3 radial = vec3(at.x, 0., at.z) / max(r, .001), around = vec3(radial.z, 0., -radial.x);
		vec3 n = normalize(vec3(0., 1., 0.) - radial * (down - wave * .09 * kWaves) + around * cos(run) * .1 * kWaves + vec3(stir.x, 0., -stir.y) * 4.);
		float facing = clamp(dot(-ray, n), 0., 1.), shine = .04 + .96 * pow(1. - facing, 3.);
		vec3 mirror = reflect(ray, n);
		vec3 sky = studio(vec3(mirror.x, mirror.y, -mirror.z)) + COOL * .05 * max(0., mirror.y);
		vec3 water = vec3(.01, .022, .038) + frost(cell, uv) * .16;
		water += COOL * smoothstep(.55, 1., noise(at.xz / max(r, .05) * 5. + vec2(log(r) * 12. + uTime * .3, 0.))) * .06;
		colour = mix(water, colour, cover);
		colour = colour * (.72 + .28 * wave * .5 + .14) + sky * (.1 + shine * .8);
		if (cover > .5 && r > .2) hit = answer(cell, uv);
		// Swallowed at the bottom, lost in the dark at the brim
		colour *= smoothstep(.05, .5, r);
		colour += COOL * .1 * exp(-pow((r - .13) * 22., 2.));
		return mix(uPaper, colour, smoothstep(3.6, 1.7, r));
	}
`;
