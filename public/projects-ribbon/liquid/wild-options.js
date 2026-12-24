'use strict';

// Ribbon options 21 to 40: the wild ones (experiment)
// ------------
// One fragment shader per idea, on the shared kit in engine.js. Between two projects n is the one being left and n + 1
// the one arriving, f runs 0 to 1 and g rises to 1 half way, so every one of these is a still, sharp picture at rest.
// The k… numbers are the option's dials (settings.js).

// 21 • Black hole. A hole opens in the middle of the picture, winds it up and swallows it; the next project is the sky
// behind, bent round the hole until it closes.
const BLACK_HOLE = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f);
		vec2 centre = spot(uPointer.xy) * uPointer.z * .22 * g, q = p - centre + stirred(vUv) * .7;
		float r = max(length(q), 1e-3), hole = .27 * g * kHole, ring = hole * 2.2;
		// Light passing close by is bent round to come from the other side
		vec2 bent = q * (1. - min(ring * ring / (r * r), 9.)), dir = q / r;
		float fall = smoothstep(0., .82, f);
		vec2 falling = turn(fall * 5.5 * kSwirl * exp(-r * 1.1)) * mix(q, bent, .35) / max(pow(1. - fall, 1.6), 1e-3);
		vec2 a = fill(falling + centre * (1. - fall)), b = mirrored(fill(bent + centre));
		vec2 out2 = abs(a - .5);
		float inside = 1. - smoothstep(.5 - .02 * fall, .5 + .001, max(out2.x, out2.y));
		vec3 sky = photo(n + 1., b) * mix(.22, 1., smoothstep(.25, 1., f));
		vec3 colour = mix(sky, photo(n, a) * (1. + fall * .9), inside);

		// The disc of light round the hole is made of the two projects' own colours
		vec3 glow = mix(frost(n, .5 + dir * vec2(.34, -.34)), frost(n + 1., .5 + dir * vec2(.34, -.34)), f);
		glow = glow / (luma(glow) + .12) * .75 + LAMP * .25;
		vec2 e = turn(.24) * q;
		e.y /= .2;
		float d = length(e) / max(hole, 1e-3), a2 = atan(e.y, e.x);
		vec2 whirl = turn(d * 1.6 - uTime * .9 - uPosition * 9.) * (e / max(length(e), 1e-3));
		float streak = .35 + 1.1 * noise(whirl * 2.6 + d * 5.) * noise(whirl * 7. - d * 9.) * 2.;
		float disc = smoothstep(1.35, 1.75, d) * exp(-max(0., d - 1.75) * .85) * streak * (1. + .65 * cos(a2));
		colour *= smoothstep(hole * .97, hole * 1.06, r);
		// Its far side is hidden behind the hole, its near side passes in front
		disc *= e.y < 0. ? 1. : smoothstep(hole * .98, hole * 1.05, r);
		float halo = exp(-pow((r - hole * 1.14) / (hole * .075 + 1e-3), 2.)) + .35 * exp(-abs(r - hole * 1.2) / (hole * .4 + 1e-3));
		colour += glow * (disc * 1.5 + halo * .9) * g * kGlow * kShine;
		hit = answer(inside > .5 ? n : n + 1., inside > .5 ? a : b);
		return colour;
	}
`;

// 22 • Tiny planet. The projects are one long wall. As you scroll it curls round on itself, conformally, so that nothing
// is squashed, until the wall is the ground of a small round world; then it unrolls at the next project.
const PLANET = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float f = fract(uPosition), g = hump(f) * kCurl, tall = fillHeight(), wide = tall * 1.6, k = 2. * PI / wide * max(g, 1e-3);
		p += stirred(vUv) * .6;
		p = turn(sin(2. * PI * f) * .7 * kRoll) * p * (1. + g * g * 3.5);
		// The complex logarithm unrolls the world back into a wall; at k = 0 it changes nothing
		vec2 w = vec2(1. + k * (p.y - wide * g * g / (2. * PI)), k * p.x);
		float r = length(w);
		vec2 at = vec2(atan(w.y, w.x), log(max(r, 1e-4))) / k;
		float along = at.x / wide + uPosition + .5, cell = floor(along);
		vec2 uv = vec2(along - cell, .5 - at.y / tall);
		vec3 colour = photo(cell, uv);
		// Deep inside there is more picture than there are pixels
		colour = mix(colour, frost(cell, uv), smoothstep(.45, .12, r) * smoothstep(.0, .3, g));
		// Above the picture is open sky, with stars
		float above = max(0., -uv.y);
		vec2 grid = p * 16., id = floor(grid);
		float star = smoothstep(.12, .0, length(fract(grid) - .5 - (vec2(hash(id), hash(id + 9.)) - .5) * .7)) * step(.86, hash(id + 3.));
		vec3 sky = uPaper * .5 + mix(frost(floor(uPosition), vec2(.5, .02)), frost(floor(uPosition) + 1., vec2(.5, .02)), f) * exp(-above * 9.) * .9 + COOL * exp(-above * 26.) * .35 * kShine + star * (.35 + .65 * hash(id + 5.));
		colour = mix(colour, sky, smoothstep(0., .012, above));
		colour *= mix(1., .35, smoothstep(1., 1.35, uv.y));
		hit = answer(cell, uv);
		return colour;
	}
`;

// 23 • Rabbit hole. Every project hangs inside the one before it. Scrolling is one endless zoom down through them.
const RABBIT_HOLE = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, tall = fillHeight();
		p += stirred(vUv) * .6;
		vec2 lean = spot(uPointer.xy) * uPointer.z * .12 * hump(f);
		vec3 colour = uPaper;
		float jitter = hash(gl_FragCoord.xy + fract(uTime));
		for (int i = 0; i < 4; i++) {
			float k = float(i), deep = max(0., k - f), z = pow(3.2 + 2.8 * kDepth, f - k);
			// The picture hanging in the middle is shut while you are at rest, and opens as you start to fall
			if (i > 0) z *= smoothstep(0., .2, f);
			if (i > 1) z *= 1. - smoothstep(.8, 1., f);
			if (z < .004) continue;
			vec2 q = turn((f - k) * .9 * kTwist) * (p - lean * deep) / z, uv = fill(q);
			float edge = box((uv - .5) * vec2(1.6, 1.), vec2(.8, .5), i > 0 ? .03 : 0.), px = onePixel() / (tall * z);
			if (i > 0) colour *= 1. - .75 * exp(-max(edge, 0.) * 9.);
			float on = i > 0 ? smoothstep(px, -px, edge) : 1.;
			if (on <= 0.) continue;
			// Rushing past, it blurs away from the middle
			vec3 face = vec3(0.);
			for (int j = 0; j < 5; j++) face += photo(n + k, (uv - .5) * (1. - (float(j) + jitter) * .035 * uSpeed * kRush) + .5);
			face = face / 5. / (1. + deep * .5);
			if (i > 0) face += LAMP * smoothstep(.012, .0, -edge) * .4 * kShine;
			colour = mix(colour, face, on);
			if (on > .5) hit = answer(n + k, uv);
		}
		return colour;
	}
`;

// 24 • Hyperspace. The project stretches into streaks as you jump, the stars go past in lines, and the next one drops
// out of light speed in front of you.
const HYPERSPACE = `
	const float TALL = .6;
	// A picture seen at size z, smeared outwards, with the colours pulled apart along the streak
	vec4 streak(float n, vec2 p, float z, float smear) {
		vec4 sum = vec4(0.);
		vec3 share = vec3(0.);
		float jitter = hash(gl_FragCoord.xy + fract(uTime));
		for (int i = 0; i < 12; i++) {
			float t = (float(i) + jitter) / 12.;
			vec2 uv = vec2(p.x, -p.y) / (z * exp(smear * (t - .25))) / vec2(TALL * 3.2, TALL * 2.) + .5, away = abs(uv - .5);
			float on = smoothstep(.503, .497, max(away.x, away.y));
			vec3 hue = mix(vec3(1.), max(vec3(0.), 1.5 - abs(t - vec3(.8, .5, .2)) * 5.) * 1.5, min(1., smear * .8 * kSplit));
			sum += vec4(photo(n, uv) * on * hue, on);
			share += hue;
		}
		return vec4(sum.rgb / share, sum.a / 12.);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f), r = length(p), a = atan(p.y, p.x) / (2. * PI);
		vec3 colour = uPaper * mix(1., .35, g);
		for (int i = 0; i < 4; i++) {
			float lanes = 70. + float(i) * 47., lane = floor(a * lanes), seed = hash(lane + float(i) * 313.);
			float z = fract(seed * 7. + uPosition * (.5 + .4 * seed) + uTime * .012), head = z * z * 2.6 + .02, tail = head * (1. - min(.94, .02 + uSpeed * .9 * kWarp));
			float side = abs(fract(a * lanes) - .5) / lanes * 2. * PI * r, wide = onePixel() * (.7 + 1.1 * z);
			float line = smoothstep(wide * 1.6, wide * .5, side) * smoothstep(tail - .012, tail + .004, r) * smoothstep(head + .012, head - .004, r);
			colour += mix(LAMP, vec3(1.), seed) * line * (.25 + z) * step(.35, hash(lane * 1.7 + float(i))) * kStars;
		}
		colour += COOL * exp(-r * 5.) * g * .55 * kShine;
		vec2 q = p + stirred(vUv) * .6;
		vec4 b = streak(n + 1., q, exp(-(1. - f) * 4.2), 1.5 * g * kWarp), c = streak(n, q, exp(f * 3.), 1.7 * g * kWarp);
		float here = smoothstep(.2, .6, f), gone = 1. - smoothstep(.2, .62, f);
		colour = mix(colour, b.rgb / max(b.a, .001) * (1. + g), b.a * here);
		colour = mix(colour, c.rgb / max(c.a, .001) * (1. + g), c.a * gone);
		float front = floor(uPosition + .5);
		vec2 uv = vec2(q.x, -q.y) / vec2(TALL * 3.2, TALL * 2.) + .5, away = abs(uv - .5);
		if (max(away.x, away.y) < .5) hit = answer(front, uv);
		return colour;
	}
`;

// 25 • Hologram. The picture is sorted by brightness into sheets of light. Flat on they add up to the photograph;
// turning, they come apart into a solid thing hanging in a projector's beam.
const HOLOGRAM = `
	const float TALL = .58, FAR = 3.2;
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f), a = (f < .5 ? f : f - 1.) * PI, c = cos(a), s = sin(a);
		if (f >= .5) n += 1.;
		float tear = step(.965, hash(floor(p.y * 26.) + floor(uTime * 11.))) * g * .09 * kFault;
		p += stirred(vUv) * .7 + vec2(tear, 0.);
		vec3 sum = vec3(0.);
		for (int i = 0; i < 14; i++) {
			float layer = float(i), z = (layer / 13. - .5) * .62 * g * kDepth;
			float u = (p.x * (1. - z * c / FAR) - z * s) / (c + p.x * s / FAR + 1e-4), v = p.y * (1. - (z * c - u * s) / FAR);
			vec2 uv = vec2(u, -v) / vec2(TALL * 3.2, TALL * 2.) + .5, away = abs(uv - .5);
			if (max(away.x, away.y) > .5) continue;
			vec3 pic = photo(n, uv);
			// These shares add up to exactly one, so with the sheets together this is the untouched picture
			sum += pic * max(0., 1. - abs(luma(pic) * 13. - layer)) * (1. + g * .5);
			hit = answer(n, uv);
		}
		float bright = luma(sum), lines = .72 + .28 * sin(p.y * 210. - uTime * 5.);
		vec3 ghost = (COOL * bright * 1.7 + sum * .35) * lines * (.9 + .1 * sin(uTime * 37.));
		vec3 colour = uPaper * mix(1., .6, g) + mix(sum, ghost, min(1., g * 1.25) * kBlue);
		// The projector's fan of light, from below
		vec2 lamp = p - vec2(0., -1.04);
		float fan = smoothstep(.03, -.05, abs(lamp.x) - lamp.y * .92 * max(abs(c), .25)) * step(0., lamp.y) * exp(-lamp.y * 1.7);
		colour += COOL * fan * (.06 + .4 * g) * (.7 + .5 * noise(vec2(p.x / (lamp.y + .1) * 9., uTime * .7))) * kShine;
		colour += COOL * exp(-length(lamp * vec2(1., 4.)) * 7.) * .8 * kShine;
		return colour;
	}
`;

// 26 • Projector. A lamp burns behind the strip and its light comes through the pictures in beams, across a dusty room.
// The beams swing as the slides change.
const PROJECTOR = `
	const float TALL = .54;
	vec4 slideAt(vec2 q) {
		float gap = TALL * 3.2 + .26, cell = floor(q.x / gap + uPosition + .5);
		return vec4(vec2(q.x - (cell - uPosition) * gap, -q.y) / vec2(TALL * 3.2, TALL * 2.) + .5, cell, 0.);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 lamp = vec2(-.75 * uSlosh, .16 + .05 * sin(uTime * .4)) * kSwing + spot(uPointer.xy) * uPointer.z * .35;
		vec2 stir = stirred(vUv);
		float jitter = hash(gl_FragCoord.xy + fract(uTime));
		vec3 beams = vec3(0.);
		float fade = 1.;
		for (int i = 0; i < 30; i++) {
			vec4 s = slideAt(mix(p, lamp, (float(i) + jitter) / 30. * .92) + stir * .4);
			vec2 away = abs(s.xy - .5);
			float on = step(max(away.x, away.y), .5);
			vec3 light = frost(s.z, s.xy);
			beams += light * light * on * fade;
			fade *= .955;
		}
		// Three layers turned against each other, so that the squares noise is made of never line up
		float dust = .55 + .5 * noise(turn(.5) * p * 2.1 + uTime * .05) + .35 * noise(turn(1.3) * p * 4.3 - uTime * .04) + .2 * noise(turn(2.2) * p * 8.7 + uTime * .06);
		vec2 grid = (p + vec2(uTime * .012, uTime * .02)) * 14., id = floor(grid);
		float mote = smoothstep(.09, .0, length(fract(grid) - .5 - (vec2(hash(id), hash(id + 4.)) - .5) * .8)) * step(.7, hash(id + 8.));
		beams *= .17 * kBeams * LAMP;
		vec3 colour = uPaper * .55 + beams * (dust + mote * 5.);
		vec4 s = slideAt(p + stir * .5);
		float edge = box((s.xy - .5) * vec2(1.6, 1.), vec2(.8, .5), .02), px = onePixel() / (TALL * 2.);
		if (edge < 0.) {
			colour = mix(colour, photo(s.z, s.xy) * (1. - .55 * uSpeed) + beams * .3 * dust, smoothstep(0., -px * 1.5, edge));
			hit = answer(s.z, s.xy);
		}
		return colour;
	}
`;

// 27 • Neon. Mid-scroll the picture goes dark and only its outlines are left, drawn in light and echoing into the
// distance. A bright line crosses the screen, and behind it the outlines are the next project's.
const NEON = `
	vec3 outline(float n, vec2 uv, float wide) {
		vec2 e = vec2(wide / 1.6, wide);
		vec3 a = photo(n, uv + vec2(e.x, 0.)) - photo(n, uv - vec2(e.x, 0.)), b = photo(n, uv + vec2(0., e.y)) - photo(n, uv - vec2(0., e.y));
		return sqrt(a * a + b * b);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f), edge = spot(vec2(1.)).x;
		float cut = p.x + p.y * .12 - mix(edge * 1.15, -edge * 1.15, f);
		if (cut > 0.) n += 1.;
		vec2 q = p + stirred(vUv) * .7, uv = fill(q);
		vec3 lines = vec3(0.);
		for (int i = 0; i < 4; i++) {
			float back = float(i);
			vec2 at = (uv - .5) * (1. + back * .085 * g * kEcho) + .5 + vec2(uSlosh * .012, 0.) * back;
			vec3 found = outline(n, at, .0022 * kLine);
			lines += max(vec3(0.), found - .06) / (1. + back * 1.4);
		}
		float bright = max(lines.r, max(lines.g, lines.b));
		// Even a grey outline picks up the light's own colour
		vec3 hue = mix(lines / (bright + .02), COOL, .45 - .35 * smoothstep(.1, .5, bright - min(lines.r, min(lines.g, lines.b))));
		vec3 neon = hue * pow(bright, .72) * 2.6 + pow(bright, 3.) * .8;
		neon *= .92 + .08 * sin(uTime * 31. + p.y * 3.);
		vec3 colour = photo(n, uv) * (1. - .97 * smoothstep(0., .55, g)) + neon * smoothstep(0., .6, g) * kShine;
		colour += frost(n, uv) * g * .18;
		float beam = exp(-abs(cut) * 55.) + .25 * exp(-abs(cut) * 7.);
		colour += (COOL + .25) * beam * smoothstep(0., .12, g) * kShine;
		hit = answer(n, uv);
		return colour;
	}
`;

// 28 • Burn. The print catches fire. A ragged line of embers eats across it, and the next project is underneath.
const BURN = `
	float ragged(vec2 p) {
		float sum = 0., size = .5;
		for (int i = 0; i < 5; i++) { sum += noise(p) * size; p = turn(.6) * p * 2.1 + 3.7; size *= .5; }
		return sum;
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f), edge = spot(vec2(1.)).x;
		vec2 q = p + stirred(vUv) * .6;
		// It starts on the side the next project comes from; the noise is re-dealt for each project
		float way = .5 - .5 * (p.x * .8 + p.y * .6) / (edge * .8 + .6);
		float field = mix(ragged(q * 2.1 * kRagged + n * 5.3) * 1.35 - .16, way, .5), left = field - (f * 1.36 - .18);
		vec2 shake = (vec2(noise(p * 9. + vec2(0., -uTime * 3.)), noise(p * 9. + vec2(7., -uTime * 3.))) - .5) * .02 * exp(-abs(left) * 16.) * g;
		vec2 uv = fill(q + shake);
		vec3 print = photo(n, uv), under = photo(n + 1., uv);
		// The paper browns, then blackens, as the fire gets near
		float near = smoothstep(.16 * kChar, 0., left);
		print = mix(print, luma(print) * vec3(.62, .34, .16), smoothstep(0., .6, near));
		print *= 1. - smoothstep(.45, 1., near) * .97;
		under *= mix(.3, 1., smoothstep(0., -.16, left));
		vec3 colour = mix(under, print, smoothstep(-.002, .003, left));
		float crackle = .45 + .9 * noise(q * 26. + vec2(0., uTime * 1.4)), heat = exp(-abs(left) * 95.) * crackle;
		colour += (vec3(1., .36, .07) * heat * 2.6 + vec3(1., .82, .45) * pow(heat, 3.) * 2.4 + vec3(1., .3, .06) * exp(-abs(left) * 15.) * .28) * smoothstep(0., .08, g) * kEmber;
		// Sparks, blown upwards
		for (int i = 0; i < 3; i++) {
			float size = 5. + float(i) * 3.;
			vec2 grid = (p + vec2(.06 * sin(uTime * 1.3 + p.y * 5.), -uTime * (.22 + .1 * float(i)) - uPosition * .7)) * size, id = floor(grid);
			vec2 at = fract(grid) - .5 - (vec2(hash(id), hash(id + 6.)) - .5) * .7;
			float alive = step(.72, hash(id + 2.)) * (.5 + .5 * sin(uTime * 9. + hash(id) * 40.));
			colour += vec3(1., .5, .16) * smoothstep(.05, .0, length(at * vec2(1.4, .8))) * alive * g * 1.7 * kEmber;
		}
		hit = answer(left > 0. ? n : n + 1., uv);
		return colour;
	}
`;

// 29 • Dust. The picture is made of grains. The wind takes them, and the next picture's blow in and settle.
const DUST = `
	// When a grain lets go (or, for the arriving picture, settles), 0 to 1 across the screen with some luck
	float turnAt(vec2 home, float edge) { return clamp(home.x / edge * .5 + .5, 0., 1.) * .62 + noise(home * 3.1) * .38; }
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, edge = spot(vec2(1.)).x, size = .0095 * kGrain;
		p += stirred(vUv) * .9;
		vec3 colour = uPaper * .7;
		hit = answer(floor(uPosition + .5), fill(p));
		float swirl = noise(p * 1.7 + uTime * .15), swirl2 = noise(p * 1.7 + 19. - uTime * .13);
		for (int i = 0; i < 18; i++) {
			float t = float(i) / 18.;
			vec2 blown = (vec2(-1.5, .42) * t * t + (vec2(swirl, swirl2) - .5) * t * 1.3) * kWind;
			for (int side = 0; side < 2; side++) {
				vec2 home = side == 0 ? p - blown : p + blown * vec2(1., -.7), id = floor(home / size), mid = (id + .5) * size;
				// Luck keeps grains that let go together from leaving as contour lines
				float luck = hash(id + float(side) * 17.), at = turnAt(mid, edge) * .7 + hash(id + float(side) * 17. + 5.) * .3, age = side == 0 ? (f * 1.9 - at) / .9 : ((1. - f) * 1.9 - (1. - at)) / .9;
				age = clamp(age, 0., 1.);
				if (i == 0) {
					if (age <= 0.) colour = photo(n + float(side), fill(home));
					continue;
				}
				// A grain is here if it has been flying for just as long as it takes to get here
				if (abs(age - t) > .032 || luck < t * 1.05 || length(home - mid) > size * (.62 - .4 * t)) continue;
				vec3 grain = photo(n + float(side), fill(mid));
				colour = grain * (1. + .5 * luck) + LAMP * .1 * luck * kShine;
			}
		}
		return colour;
	}
`;

// 30 • Oil paint. The projects are painted. Scrolling loads the brush: the dabs swell, follow the shapes in the picture,
// and are painted over one at a time with the next project.
const PAINT = `
	// One coat of dabs over what is already there
	void coat(vec2 p, float size, float part, inout vec3 colour, inout float relief) {
		vec2 home = floor(p / size);
		float top = -1.;
		for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
			vec2 id = home + vec2(float(x), float(y));
			float order = hash(id + size);
			if (order < top) continue;
			vec2 at = (id + .5 + (vec2(hash(id + 1.3), hash(id + 7.7)) - .5) * .9) * size, uv = fill(at);
			float n = floor(uPosition) + step(hash(id + 4.9) * .8 + .1, part);
			// Along the shapes, not across them; where there are none, wherever the hand happens to go
			float here = luma(frost(n, uv));
			vec2 slope = vec2(luma(frost(n, uv + vec2(.02, 0.))) - here, here - luma(frost(n, uv + vec2(0., .03))));
			float a = atan(slope.x + .012 * (noise(at * 2.) - .5), -slope.y + .006) + (order - .5) * .7;
			vec2 d = (p - at) * turn(a) / (size * vec2(1.15, .5));
			float bristle = noise(vec2(d.y * 7. + order * 40., d.x * 1.1 + order * 9.));
			if (length(d) + bristle * .28 > 1.08) continue;
			top = order;
			colour = photo(n, uv) * (.93 + .16 * hash(id + 2.2));
			relief = bristle - .5 + (1. - length(d)) * .3;
		}
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = max(hump(f), uSpeed * .5);
		vec2 q = p + stirred(vUv) * 1.4;
		vec3 colour = photo(floor(uPosition + .5), fill(q)), sharp = colour;
		float relief = 0.;
		coat(q, mix(.075, .2, g) * kDab, f, colour, relief);
		coat(q + .37, mix(.038, .1, g) * kDab, f, colour, relief);
		// Thick paint catches the light from the side
		colour *= 1. + relief * .42 * kThick;
		colour += LAMP * smoothstep(.28, .6, relief) * .1 * kThick * kShine;
		colour = mix(colour, sharp, (1. - smoothstep(0., .3, g)) * kClear);
		hit = answer(floor(uPosition + .5), fill(q));
		return colour;
	}
`;

// 31 • Curtain. The project is printed on a heavy stage curtain, which gathers into folds and parts on the next one.
const CURTAIN = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, edge = spot(vec2(1.)).x, tall = spot(vec2(1.)).y;
		vec2 stir = stirred(vUv);
		float low = .5 - .5 * p.y / tall, side = p.x < 0. ? -1. : 1., ax = abs(p.x);
		// The hem trails behind the rail, and swings on after it
		float open = edge * 1.16 * smoothstep(0., 1., f + (.5 - low) * .16 * sin(PI * f)) + side * uSlosh * .07 * low * low * hump(f) * kSway;
		vec3 colour = photo(n + 1., fill(p / mix(1.14, 1., f)));
		float lit = smoothstep(.0, .85, f);
		colour *= mix(.25, 1., lit) * mix(1. - .55 * length(p) / edge, 1., lit);
		colour *= 1. - .7 * exp(-max(0., open - ax) * 7.);
		hit = answer(n + 1., fill(p));
		if (ax > open) {
			float at = (ax - open) / max(edge * 1.02 - open, .02) * edge * 1.02, gather = open / (edge * 1.02);
			// Folds deepen as the cloth bunches up; a passing pointer pushes it about
			float deep = smoothstep(0., .22, f) + (abs(stir.x) + abs(stir.y)) * 3.;
			float way = at * 17. * kFolds + noise(vec2(at * 2.4, p.y * .7 + n)) * 5. + noise(vec2(at * 5., p.y * 1.7)) * 1.2 * gather;
			float fold = sin(way), slope = cos(way);
			vec2 cloth = vec2(side * (at + slope * .022 * deep), p.y + fold * .014 * deep * low);
			vec2 uv = fill(cloth);
			vec3 print = photo(n, uv);
			print *= mix(1., .3 + .5 * (fold * .5 + .5) + .42 * smoothstep(-.1, 1., slope * side), min(1., deep) * kDeep);
			print += LAMP * pow(max(0., slope * side * .6 + fold * .6), 5.) * .16 * min(1., deep) * kShine;
			// The leading edge of each half
			print *= mix(.35, 1., smoothstep(0., .035, ax - open + .035 * (1. - min(1., deep))));
			colour = print;
			hit = answer(n, uv);
		}
		return colour;
	}
`;

// 32 • Page turn. A stack of prints. Scrolling takes the top one by its edge and rolls it over.
const PAGE_TURN = `
	const float TALL = .66;
	bool onPage(vec2 at) { return abs(at.x) < TALL * 1.6 && abs(at.y) < TALL; }
	vec2 pageUv(vec2 at) { return vec2(at.x, -at.y) / vec2(TALL * 3.2, TALL * 2.) + .5; }
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, wide = TALL * 1.6, edge = spot(vec2(1.)).x, round2 = .15 * kRoll;
		vec2 q = p + stirred(vUv) * .5, dir = normalize(vec2(1., .34 * kSlant * (.3 + hump(f))));
		float end = -(max(edge, wide) + round2 * 3. + .3), start = wide + TALL * .4;
		float d = dot(q, dir) - mix(start, end, f);
		vec3 colour = uPaper;
		float off = box(p - vec2(.0, -.03), vec2(wide, TALL), .02);
		colour *= 1. - .6 * exp(-max(off, 0.) * 9.);
		float px = onePixel();
		// The stack: the next print, with the corners of a few more under it
		for (int i = 2; i >= 0; i--) {
			vec2 at = turn(float(i) * .012) * (q + vec2(0., .012) * float(i));
			float on = smoothstep(px, -px, box(at, vec2(wide, TALL), .004));
			vec3 sheet = i > 0 ? vec3(.5, .5, .48) * (.55 - .15 * float(i)) : photo(n + 1., pageUv(at));
			colour = mix(colour, sheet, on);
		}
		if (onPage(q)) hit = answer(n + 1., pageUv(q));
		// The rolling page throws its shadow ahead of it
		colour *= 1. - .62 * exp(-max(0., d - round2 * .7) * 6.) * step(0., d);
		vec2 under = q, over = q + dir * (PI * round2 - 2. * d);
		float a = 0.;
		bool roll = d > 0. && d < round2;
		if (roll) {
			a = asin(d / round2);
			under = q + dir * (a * round2 - d);
			over = q + dir * ((PI - a) * round2 - d);
		}
		if (d < round2) {
			if (onPage(under)) {
				vec3 face = photo(n, pageUv(under));
				face *= roll ? 1. - .45 * sin(a) : 1. - .5 * exp(d * 7.) * hump(f);
				colour = face;
				hit = answer(n, pageUv(under));
			}
			if (onPage(over)) {
				// The back of the sheet, with the print showing through
				vec3 back = mix(vec3(.84, .83, .8), frost(n, pageUv(over)), .22 * kGhost);
				float turned = roll ? cos(a) : 1.;
				back *= .42 + .5 * turned + .3 * smoothstep(.1, .75, sin(a) * step(.5, float(roll)));
				back += studio(vec3(-sin(a), .35, cos(a))) * .25;
				float lip = min(TALL - abs(over.y), wide - abs(over.x));
				colour = mix(colour, back, smoothstep(0., px * 1.5, lip));
				hit = answer(n, pageUv(under));
			}
		}
		return colour;
	}
`;

// 33 • Woven. Two projects on one loom: this one is the threads running across, the next is the threads running down.
// Scrolling pulls the threads through and swaps which lie on top.
const WOVEN = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = max(hump(f), uSpeed * .4), size = .05 * kThread;
		vec2 q = p + stirred(vUv) * .8, grid = q / size, id = floor(grid), l = fract(grid) - .5;
		float check = mod(id.x + id.y, 2.);
		float swap = .5 + (check - .5) * .4 + (hash(id) - .5) * .26 + (noise(id * .09 + n) - .5) * .3;
		float down = smoothstep(swap - .09, swap + .09, f * 1.2 - .1);
		// Threads slip along their own length while they are being pulled
		vec2 pull = (vec2(hash(id.y + 3.), hash(id.x + 90.)) - .5) * .5 * g * kPull;
		vec2 a = fill(q + vec2(pull.x, 0.)), b = fill(q + vec2(0., pull.y));
		float loose = mix(.16 * kCloth, 1., min(1., g * 1.3));
		// Each thread is round, and dives under its neighbours at both ends of a crossing
		vec2 round2 = sqrt(max(vec2(0.), 1. - l * l * 3.6)), dive = cos(l * PI);
		float hairA = noise(vec2(q.x * 26., q.y * 420.)), hairB = noise(vec2(q.x * 420., q.y * 26.));
		vec3 across = photo(n, a) * mix(1., (.25 + .85 * round2.y) * (.55 + .5 * dive.x) * (.78 + .44 * hairA), loose);
		vec3 along = photo(n + 1., b) * mix(1., (.25 + .85 * round2.x) * (.55 + .5 * dive.y) * (.78 + .44 * hairB), loose);
		across += LAMP * pow(max(0., round2.y * .8 - l.y * -.9), 7.) * .1 * loose * kShine;
		along += LAMP * pow(max(0., round2.x * .8 - l.x * .9), 7.) * .1 * loose * kShine;
		// The gaps between threads go dark
		float gap = smoothstep(.5, .4, abs(down > .5 ? l.x : l.y));
		vec3 colour = mix(across, along, down) * mix(1., .35 + .65 * gap, loose * .8);
		hit = answer(down > .5 ? n + 1. : n, down > .5 ? b : a);
		return colour;
	}
`;

// 34 • Departures. The wall is a station board. Its flaps clatter through the letters of the project's name and land on
// the next picture.
const DEPARTURES = `
	const float FLIPS = 6.;
	vec3 card(float k, vec2 id, vec2 l, vec2 size, float n) {
		vec2 uv = fill((id + l) * size);
		if (k < .5) return photo(n, uv);
		if (k > FLIPS - .5) return photo(n + 1., uv);
		float ink = letter(n + 1., floor(hash(id + k) * 16.), vec2((l.x - .5) * .92 + .5, .5 - (l.y - .5) * 1.05));
		return vec3(.055) + .02 * l.y + mix(COOL, vec3(1.), .55) * ink * (.55 + .45 * hash(id * 1.7 + k)) * kLetters + frost(n + 1., uv) * .22;
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f), edge = spot(vec2(1.)).x;
		vec2 size = vec2(.115, .15) * kFlap, q = p + stirred(vUv) * .25, grid = q / size, id = floor(grid), l = fract(grid);
		float where = .5 - .5 * (id.x + .5) * size.x / edge, start = clamp(where, 0., 1.) * .36 * kWave + hash(id) * .2;
		float along = clamp((f - start) / max(.06, 1. - .2 - .36 * kWave), 0., 1.) * FLIPS, k = min(floor(along), FLIPS - 1.), t = along - k;
		if (along <= 0.) { k = 0.; t = 0.; }
		// Falls faster and faster, then slaps down
		float a = PI * t * t, c = abs(cos(a)), y = l.y - .5;
		bool upper = y > 0., falling = a < PI * .5;
		vec3 colour = upper ? card(k + 1., id, l, size, n) * (.55 + .45 * t) : card(k, id, l, size, n) * (1. - .45 * t);
		if (t <= 0.) colour = card(k, id, l, size, n);
		else if (upper == falling && abs(y) < .5 * c) {
			vec2 at = vec2((l.x - .5) * (1. + .12 * (1. - c)) + .5, .5 + y / max(c, .01));
			colour = card(falling ? k : k + 1., id, at, size, n) * (falling ? mix(.45, 1., c) : mix(1.35, 1., c));
			colour += LAMP * smoothstep(.08, .0, abs(c - .82)) * .12 * kShine;
		}
		// The slit across the middle, and the gaps between flaps
		float px = onePixel(), slit = smoothstep(px * 1.6, px * .4, abs(y) * size.y);
		vec2 rim = (.5 - abs(l - .5)) * size;
		float gap = smoothstep(px * 2.4, px * .6, min(rim.x, rim.y)), shown = mix(.3 * kLines, .95, smoothstep(0., .15, g));
		colour *= 1. - max(slit * .75, gap) * shown;
		hit = answer(floor(uPosition + .5), fill(q));
		return colour;
	}
`;

// 35 • TV wall. A bank of old televisions showing one picture between them, and somebody is changing the channel.
const TV_WALL = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f);
		p *= 1. + p.x * uSlosh * .05;
		vec2 cell = vec2(.98, .735) * kSet * spot(vec2(1.)).y, id = floor(p / cell + .5), l = p / cell - id;
		float seed = hash(id + 2.), start = seed * .55, sw = clamp((f - start) / .45, 0., 1.), noisy = sin(PI * sw);
		if (sw > .5) n += 1.;
		// The glass bulges, so the picture does too
		float bulge = dot(l, l);
		vec2 tube = l * (1. + bulge * .16 * kTube), stir = stirred(vUv) * .9;
		float frame = box(tube, vec2(.482, .476), .07);
		vec2 at = tube;
		// Losing the signal: the picture rolls, tears and splits its colours
		at.y += fract(noisy * noisy * 1.4 * (seed + .5)) * step(.02, noisy);
		at.y = mod(at.y + .5, 1.) - .5;
		at.x += (hash(vec2(floor(l.y * 60.), floor(uTime * 18.))) - .5) * .14 * noisy * kFuzz + stir.x;
		at.y += stir.y;
		vec2 uv = fill((id + at) * cell), apart = vec2(.0012 + .016 * noisy + length(stir) * .1, 0.) * kSplit;
		vec3 pic = vec3(photo(n, uv - apart).r, photo(n, uv).g, photo(n, uv + apart).b);
		float snow = hash(floor(l * vec2(190., 140.)) + floor(uTime * 22.) * 7.);
		pic = mix(pic, vec3(snow * .75) * mix(vec3(1.), LAMP, .5), smoothstep(.1, .85, noisy) * .8 * min(1., kFuzz));
		// Scan lines, and a bright band drifting down the tube
		pic *= 1. - (.16 + .2 * g) * kScan * (.5 + .5 * cos(l.y * 2. * PI * 92.));
		pic *= 1.06 + .16 * smoothstep(.12, 0., abs(fract(l.y * .5 - uTime * .11 + seed) - .5)) * (.3 + g);
		pic *= 1. - .75 * smoothstep(.12, .5, bulge);
		// The next channel arrives as a flash
		pic += LAMP * smoothstep(.09, 0., abs(sw - .52)) * .55 * step(.001, noisy);
		pic += studio(normalize(vec3(l * 1.5, .75))) * .09 * smoothstep(.0, -.05, frame);
		float px = onePixel() / cell.y;
		vec3 set = vec3(.035) + LAMP * .05 * smoothstep(.02, .0, abs(frame - .008)) + frost(n, uv) * .13 * exp(-max(frame, 0.) * 40.);
		vec3 colour = mix(set, pic, smoothstep(px, -px, frame));
		vec2 light = l - vec2(.44, -.488);
		colour += vec3(1., .16, .1) * smoothstep(px * 3., 0., length(light * vec2(cell.x / cell.y, 1.))) * .8;
		hit = answer(floor(uPosition + .5), fill(p));
		return colour;
	}
`;

// 36 • LED wall. The picture is a stadium screen. Scrolling rushes you right up to it, among the red, green and blue
// lamps, and back out to the next one.
const LED_WALL = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f), zoom = exp(g * 2.75 * kZoom), size = .013 * kLamp;
		vec2 aim = spot(uPointer.xy) * uPointer.z * .8 + vec2(sin(n * 2.4) * .5, cos(n * 3.1) * .25) * (1. - uPointer.z);
		p = turn(g * .3 * kTilt * (mod(n, 2.) * 2. - 1.)) * p + stirred(vUv) * .8;
		vec2 q = (p - aim * g) / zoom + aim * g, grid = q / size, id = floor(grid), l = fract(grid) - .5;
		// Every lamp changes over in its own time
		float which = n + step(hash(id) * .3 + .35, f);
		vec3 lamp = photo(which, fill((id + .5) * size)), flat2 = photo(floor(uPosition + .5), fill(q));
		float open = smoothstep(.05, .4, g), px = onePixel() / zoom / size;
		vec3 lit = vec3(0.), shape = vec3(0.);
		for (int i = 0; i < 3; i++) {
			vec2 at = l - vec2((float(i) - 1.) * .29, 0.);
			float away = box(at, vec2(.115, .37), .1), on = smoothstep(px, -px, away) * (.75 + .5 * smoothstep(.0, -.1, away)) + exp(-max(away, 0.) * 13.) * .32 * kGlow;
			if (i == 0) shape.r = on; else if (i == 1) shape.g = on; else shape.b = on;
		}
		lit = lamp * shape * 2.3 + lamp * .16 * kGlow;
		// The black louvres of the panel, and a seam every sixteen lamps
		lit += vec3(.012) + LAMP * .02 * smoothstep(.06, .0, abs(l.y - .46)) * kShine;
		vec2 seam = abs(mod(grid + 8., 16.) - 8.);
		lit *= 1. - .6 * smoothstep(.07, .02, 8. - max(seam.x, seam.y));
		vec3 colour = mix(flat2, lit, open);
		hit = answer(floor(uPosition + .5), fill(q));
		return colour;
	}
`;

// 37 • Dial. The picture is cut into rings like the dial of a safe. They spin out of line, one after another, and click
// home on the next project.
const DIAL = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, wide = .165 * kRing;
		vec2 q = p + stirred(vUv) * .7;
		float r = length(q), ring = floor(r / wide), last = floor(length(spot(vec2(1.))) / wide), way = mod(ring, 2.) * 2. - 1.;
		// The middle moves first
		float late = .42 * kStagger, t = clamp((f - ring / max(last, 1.) * late) / (1. - late), 0., 1.);
		float eased = t * t * (3. - 2. * t), moving = sin(PI * t);
		eased += sin(PI * smoothstep(.72, 1., t) * 2.) * .012;
		float a = way * 2. * PI * eased * max(1., floor(kTurns + .5)) + uSlosh * .02 * way * moving;
		vec2 at = turn(a) * q, uv = mirrored(fill(at));
		vec3 colour = mix(photo(n, uv), photo(n + 1., uv), smoothstep(.42, .58, t));
		hit = answer(t > .5 ? n + 1. : n, uv);
		// Each ring is a machined step: one lip catches the light, the other throws a shadow
		float inner = fract(r / wide) * wide, outer = wide - inner, px = onePixel();
		float lift = mix(.22 * kGroove, 1., smoothstep(0., .25, moving)), facing = dot(q / max(r, 1e-3), normalize(vec2(-.5, .86)));
		colour *= 1. - .6 * lift * exp(-inner / .018) * step(.5, ring);
		colour += (LAMP * smoothstep(.2, 1., facing) + .12) * smoothstep(.009, .002, outer) * .5 * lift * kShine;
		colour *= 1. - lift * smoothstep(px * 1.6, px * .4, min(inner + step(ring, .5), outer));
		// Brushed metal sheen that turns with the ring
		float sheen = pow(abs(cos(atan(at.y, at.x) * 2. + 1.)), 14.);
		colour += LAMP * sheen * .1 * moving * kShine;
		colour *= 1. - .25 * moving;
		return colour;
	}
`;

// 38 • Datamosh. The video file is broken: this project's pixels are pushed about by the next one's movement, block by
// block, until the picture catches up.
const DATAMOSH = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f), size = .085 * kBlock;
		vec2 q = p + stirred(vUv) * 1.2, uv = fill(q), id = floor(q / size);
		// Some areas are split into finer blocks
		if (hash(floor(id / 2.) + n) > .55) { size *= .5; id = floor(q / size) + .25; }
		vec2 uvBlock = fill((floor(q / size) + .5) * size);
		float due = noise(id * size * 2.3 + n * 3.) * .5 + hash(id + n) * .3 + .1, done = step(due, f);
		// Follow the wrong movement back a few frames
		vec2 at = uv;
		float carry = f * (1. - done) + (1. - f) * .35 * done, run = 0.;
		for (int i = 0; i < 4; i++) {
			vec2 b = floor(at * vec2(1.6, 1.) / size * 1.2);
			vec2 push = vec2(noise(b * .21 + n * 7.), noise(b * .21 + 31. + n * 5.)) - .5;
			at -= push * vec2(.62, .85) * carry * kDrag * .5;
			run += dot(push, push);
		}
		// Whole columns hang, dragging one line of pixels down the screen
		float column = floor(q.x / (.012 * kBlock)), hang = step(.8 - .35 * g, hash(column + n * 13.)) * step(.02, g) * (1. - done);
		at.y = mix(at.y, floor(at.y * 5. + hash(column)) / 5., hang * min(1., kHang));
		vec3 pic = photo(n + done, mirrored(at));
		// Brightness is up to date, colour is not
		vec3 stale = frost(n + 1. - done, uvBlock);
		pic = mix(pic, luma(pic) * (.35 + stale / (luma(stale) + .12) * .75), smoothstep(.05, .5, carry) * .75 * kStale);
		vec2 l = fract(q / size), rim = min(l, 1. - l);
		pic += LAMP * smoothstep(.07, .0, min(rim.x, rim.y)) * .1 * g * hash(id + 5.) * kShine;
		vec3 colour = mix(photo(floor(uPosition + .5), uv), pic, smoothstep(0., .06, g));
		hit = answer(floor(uPosition + .5), uv);
		return colour;
	}
`;

// 39 • Line-up. The picture hangs in pieces at different depths, among falling letters, and only makes sense from one
// spot. Scrolling walks you to the spot where the next one does.
const LINE_UP = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = hump(f), size = .11 * kPiece;
		vec2 q = p + stirred(vUv) * .6, look = spot(uPointer.xy) * uPointer.z * .1 * g;
		vec3 colour = uPaper * mix(1., .45, g);
		hit = answer(floor(uPosition + .5), fill(p));
		for (int i = 0; i < 11; i++) {
			// Nearest first, so the first piece found is the one you see
			float depth = 1. - float(i) / 5., near = 1. + depth * .34 * g * kDepth;
			vec2 at = (q + look * depth * 3.) / near;
			for (int side = 0; side < 2; side++) {
				float away = side == 0 ? f : f - 1., piece = n + float(side);
				vec2 seen = at + vec2(away * depth * 2.1, away * away * depth * .7) * kDepth, grid = seen / size, id = floor(grid), l = fract(grid);
				float luck = hash(id + 41. * float(side));
				if (floor(hash(id * 1.3 + 7. * float(side)) * 11.) != float(i)) continue;
				// Between the two spots there are some of each, never all of either
				if (side == 0 ? luck < f * 1.25 - .08 : luck < (1. - f) * 1.25 - .08) continue;
				float open = min(1., abs(away) * 5.);
				vec2 rim = abs(l - .5);
				if (max(rim.x, rim.y) > .5 - .035 * open) continue;
				vec2 uv = fill(seen);
				vec3 face = photo(piece, uv) * mix(1., .62 + .42 * near, open);
				float ink = letter(piece, floor(luck * 16.) + floor(uTime * 5. * luck), vec2(l.x, 1. - l.y));
				// Some of the pieces are only code until you get there
				float code = step(.45, hash(id + 77.)) * open * min(1., kLetters);
				face = mix(face, face * .16 + (COOL * 1.1 + face * .6) * ink, code * .92);
				face += LAMP * smoothstep(.5 - .1 * open, .5 - .035 * open, max(rim.x, rim.y)) * .16 * open * kShine;
				hit = answer(piece, uv);
				return mix(face, colour, open * smoothstep(.2, -1., depth) * .6);
			}
		}
		return colour;
	}
`;

// 40 • Pulse. The picture is drawn on a hundred taut strings. Scrolling plucks them, and each one jumps wherever the
// picture is bright.
const PULSE = `
	float jump(float n, float x, float line, float gap, float f, float g) {
		vec2 uv = fill(vec2(x, line * gap));
		float a = luma(frost(n, uv)), b = luma(frost(n + 1., uv)), bright = mix(a, b, smoothstep(.3, .7, f));
		float hum = noise(vec2(x * 16. + uTime * 2., line * 3.7)) * .3 + noise(vec2(x * 5. - uTime * 1.2, line * 1.9)) * .5;
		return (bright * bright * .9 + bright * .35) * (.45 + hum) * g * .52 * kJump;
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float n = floor(uPosition), f = uPosition - n, g = max(hump(f), uSpeed * .45), gap = .034 * kString, px = onePixel();
		vec2 q = p + stirred(vUv) * .9;
		vec3 colour = uPaper * .4;
		float first = floor(q.y / gap), pick = floor(uPosition + .5), found = 0.;
		// The nearest string is the lowest, and its body hides what is behind it
		for (int i = 13; i >= 0; i--) {
			float line = first - float(i) + 1., y = line * gap, high = jump(n, q.x, line, gap, f, g), above = q.y - y - high;
			if (above > px * 1.5 || found > .5) continue;
			found = 1.;
			float next = jump(n, q.x + px * 2., line, gap, f, g), steep = sqrt(1. + pow((next - high) / (px * 2.), 2.));
			vec2 uv = fill(vec2(q.x, y + min(0., q.y - y)));
			vec3 ink = mix(photo(n, uv), photo(n + 1., uv), smoothstep(.35, .65, f)), body = ink * exp(above * 14.) * .3 * kFill;
			float string = smoothstep(px * 1.7, px * .4, abs(above) / steep), glow = exp(-abs(above) / steep * 85.) * .35;
			vec3 light = ink / (luma(ink) + .2) * (.25 + luma(ink) * 1.2) + LAMP * .1;
			colour = body + light * (string + glow) * 1.25 * kShine;
		}
		vec2 uv = fill(q);
		colour = mix(photo(pick, uv), colour, smoothstep(0., .14, g));
		hit = answer(pick, uv);
		return colour;
	}
`;
