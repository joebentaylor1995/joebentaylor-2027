'use strict';

// Ribbon options 11 to 20: refraction without water, the site's code rain, and other ideas (experiment)
// ------------
// One fragment shader per idea, on the shared kit in engine.js. The k… numbers are the option's dials (settings.js).

// 11 • Fluted. The strip slides behind a sheet of reeded glass. Every rib squeezes a wider slice of the picture into
// itself; the ribs relax to near flat over the project in front and wherever the pointer rests.
const FLUTED = `
	const float TALL = .6;
	vec4 strip(vec2 at) {
		float gap = TALL * 3.2 + .16, cell = floor(at.x / gap + uPosition + .5);
		return vec4(vec2(at.x - (cell - uPosition) * gap, -at.y) / vec2(TALL * 3.2, TALL * 2.) + .5, cell, 0.);
	}
	vec3 look(vec2 at) {
		vec4 s = strip(at);
		vec2 off = abs(s.xy - .5) - .5;
		float inside = smoothstep(.004, -.004, max(off.x * 1.6, off.y));
		vec3 glow = frost(s.z, s.xy) * .34 * exp(-max(off.x * 1.6, off.y) * 5.);
		return mix(uPaper + glow, photo(s.z, s.xy), inside);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float wide = .092 * kFlute, rib = floor(p.x / wide + .5), s = (p.x / wide - rib) * 2., x = rib * wide;
		float calm = (1. - smoothstep(.62, 1.12, abs(x))) * (1. - .92 * smoothstep(0., .5, uSpeed)) * kClear;
		vec2 finger = spot(uPointer.xy);
		calm = max(calm, uPointer.z * exp(-pow((x - finger.x) * 3.2, 2.)) * .9);
		float glass = mix(1., .022, clamp(calm, 0., 1.));
		vec2 stir = stirred(vUv);
		// The sheet flexes as the strip runs past, so each rib lifts its slice a little more than the last
		float lift = .1 * uSlosh * sin(rib * .55 + uTime * .5) * kFlex;
		float lens = s * (.45 + .55 * s * s) * wide * 2.6 * glass * kBend;
		vec2 at = vec2(p.x + lens + stir.x * .7, p.y + lift + stir.y * .5);
		float split = (.16 * kSplit) * lens;
		vec3 colour = vec3(look(at - vec2(split, 0.)).r, look(at).g, look(at + vec2(split, 0.)).b);
		vec3 n = normalize(vec3(s * .95 * glass, stir.y * 4., 1.));
		vec3 mirror = reflect(vec3(p.x * .12, p.y * .3, -1.), n);
		float edge = smoothstep(.55, 1., abs(s));
		colour *= 1. - .5 * edge * edge * (.12 + .88 * glass);
		colour += studio(mirror) * .22 * (.08 + glass);
		colour += mix(COOL, vec3(1.), .4) * smoothstep(.16, .0, abs(s + .58)) * (.012 + .055 * glass) * (.6 + .4 * p.y) * kShine;
		vec4 found = strip(at);
		vec2 out2 = abs(found.xy - .5);
		if (max(out2.x, out2.y) < .5) hit = answer(found.z, found.xy);
		return colour;
	}
`;

// 12 • Crystal. Each project is a slab of cut glass that turns as it passes. Its bevels throw rainbows, and the table
// breaks into facets while it moves, then heals into one clear picture.
const CRYSTAL = `
	const vec2 GEM = vec2(1.02, .66);
	// The picture through glass, one wavelength at a time
	vec3 spectrum(float cell, vec2 uv, vec2 bend, float soft) {
		vec3 sum = vec3(0.), weight = vec3(0.);
		bend *= kBend;
		for (int i = 0; i < 7; i++) {
			float t = float(i) / 6.;
			vec3 w = max(vec3(0.), 1. - abs(t * 2. - vec3(0., 1., 2.)));
			vec2 at = uv + bend * (1. + (t - .5) * .55 * kSplit);
			sum += mix(photo(cell, at), frost(cell, at), soft) * w;
			weight += w;
		}
		return sum / weight;
	}
	vec3 rainbow(float t) { return clamp(vec3(1.5) - abs(t * 4. - vec3(1., 2., 3.)), 0., 1.) * step(0., t) * step(t, 1.); }
	// Distance inside the cut-cornered outline (negative), and which way the nearest edge faces
	float gem(vec2 q, out vec2 face) {
		vec2 a = abs(q) - GEM, side = sign(q + 1e-5);
		float cut = .15 * kCut, corner = (a.x + a.y + cut) * .7071;
		float d = max(max(a.x, a.y), corner);
		face = d == corner ? side * .7071 : (a.x > a.y ? vec2(side.x, 0.) : vec2(0., side.y));
		return d;
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float middle = floor(uPosition + .5);
		vec3 colour = uPaper;
		// The spectrum each crystal throws on the dark below it
		for (int i = -1; i <= 1; i++) {
			float cell = middle + float(i), off = cell - uPosition;
			vec2 v = p - vec2(off * 2.2 - .5 - off * .4, -.5);
			float fan = v.x / max(.02, -v.y + .35) * .8 - .25, fade = exp(min(0., v.y) * 1.5) * smoothstep(0., -.14, v.y);
			colour += (rainbow(fan) * .16 + rainbow(fan * 1.8 - .6) * .06) * fade * kRainbow * (.55 + frost(cell, vec2(.5)));
		}
		for (int k = 0; k < 3; k++) {
			// Furthest first
			float side = uPosition > middle ? 1. : -1., cell = middle + (k == 0 ? -side : k == 1 ? side : 0.), off = cell - uPosition;
			float a = clamp(off, -1.4, 1.4) * -.75 * kTurning + uSlosh * .12 * kTurning, depth = abs(off) * .35, c = cos(a), s = sin(a);
			// Where the view ray meets the turned slab
			float cx = off * 2.2, far = 4.;
			float u = (p.x * (1. + depth / far) - cx) / (c - p.x * s / far), z = -depth + u * s;
			vec2 q = vec2(u, p.y * (1. - z / far)), face;
			float d = gem(q, face), aa = 1.5 / uView.y * 2.;
			if (d > aa) continue;
			float bev = .072 * max(kBevel, .01), ring = -d / bev;
			// Two rows of cut facets around the table: a zigzag splits each row into up and down triangles
			vec2 run = vec2(-face.y, face.x);
			float along = dot(q, run) / .34, tooth = abs(fract(along) - .5) * 2.;
			vec3 n = vec3(0., 0., 1.);
			float seed = floor(along) + dot(face, vec2(7., 13.));
			if (ring < 1.) {
				bool up = tooth > ring;
				n = normalize(vec3(face * (up ? 1.15 : .8) + run * (fract(along) - .5 > 0. ? .4 : -.4) * (up ? .4 : 1.), 1.));
				seed += up ? .3 : .6;
			} else if (ring < 1.9) {
				bool up = tooth > (ring - 1.) / .9;
				n = normalize(vec3(face * (up ? .42 : .2) + run * (fract(along) - .5 > 0. ? .2 : -.2), 1.));
				seed += up ? 1.3 : 1.6;
			} else {
				// The table: big triangles that open while it moves, and where the pointer presses
				vec2 g = mat2(1., 0., .577, 1.155) * turn(.38) * (q + vec2(.17, .09)) * 1.9, id = floor(g), f = fract(g);
				float half2 = step(1., f.x + f.y);
				vec2 tip = vec2(hash(id + half2 * 17.3), hash(id * 1.7 + half2 * 5.1)) - .5;
				float broken = clamp(uSpeed * 1.25 + length(stirred(vUv)) * 5., 0., 1.) * kShatter;
				n = normalize(vec3(tip * broken * .85, 1.));
				seed = hash(id + half2 * 3.) * 9. + 20.;
			}
			vec3 turned = normalize(vec3(n.x * c - n.z * s, n.y, n.z * c + n.x * s));
			vec2 table = vec2(1.6, 1.) * (GEM.x - bev * 1.9) / 1.6, uv = vec2(q.x, -q.y) / (table * 2.) + .5;
			float steep = min(1., length(n.xy) * 1.1);
			vec3 glass = spectrum(cell, uv, vec2(-n.x, n.y) * .34, ring < 1.9 ? steep * .85 : min(.5, steep));
			vec3 mirror = reflect(normalize(vec3(p * .3, -1.)), turned);
			float tilt = length(n.xy);
			glass *= mix(1., .7 + .75 * hash(seed + 3.), min(1., tilt * 1.6));
			glass += studio(mirror) * (.12 + .6 * tilt);
			// A facet flashes when it catches the light
			float flash = pow(max(0., sin(seed * 2.4 + a * 6. + uTime * .35)), 24.) * tilt;
			glass += mix(vec3(1.), rainbow(hash(seed)) * 1.6, .6) * flash * .5 * kShine;
			float line = min(abs(ring), min(abs(ring - 1.), abs(ring - 1.9)));
			glass += COOL * smoothstep(.07, .0, line) * .22 * kShine;
			float cover = smoothstep(aa, -aa, d);
			colour = mix(colour, glass, cover);
			if (cover > .5) hit = answer(cell, uv);
		}
		return colour;
	}
`;

// 13 • Mirage. Nothing but refraction: the project fills the screen and the picture itself turns to liquid, curling
// into the next one. No surface, no shine, just light being pushed about.
const MIRAGE = `
	vec2 curl(vec2 p, float t) {
		for (int i = 1; i < 6; i++) {
			float n = float(i);
			p += vec2(sin(p.y * n * .82 * kSwirl + t + n * 1.7), cos(p.x * n * .74 * kSwirl - t * .8 + n * 2.3)) * .52 / n;
		}
		return p;
	}
	// The picture carries on past its own edges as a mirror image, so pulling at them never tears
	vec2 within(vec2 uv) { return 1. - abs(1. - mod(uv, 2.)); }
	vec3 bent(float cell, vec2 uv, vec2 bend) {
		bend *= kBend;
		float split = .07 * kSplit;
		return vec3(photo(cell, within(uv + bend * (1. - split))).r, photo(cell, within(uv + bend)).g, photo(cell, within(uv + bend * (1. + split))).b);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float cell = floor(uPosition), f = uPosition - cell;
		// Holds each picture still for longer than it takes to turn into the next
		float e = smoothstep(.2, .8, f), mid = 4. * e * (1. - e);
		vec2 flow = curl(p * 1.15 + vec2(uPosition * .7, 0.), uTime * .22) - p * 1.15 - vec2(uPosition * .7, 0.);
		vec2 stir = stirred(vUv);
		float strength = (mid * .52 + uSpeed * .2) * kPull + .007 * kHaze;
		vec2 push = flow * strength + stir * 1.3;
		push.x -= uVelocity * .012 * (1. + flow.y);
		// The next picture arrives along the same curls, from the side it is coming from
		float across = onScreen(p).x + (flow.x + flow.y * .6) * .24;
		float next = smoothstep(-.12, .12, e * 1.7 - .35 - (1. - across));
		vec2 uv = fill(p);
		vec3 colour = vec3(0.);
		if (next < 1.) colour += bent(cell, uv, push * vec2(1., -1.) * .55) * (1. - next);
		if (next > 0.) colour += bent(cell + 1., uv, push * vec2(1., -1.) * -.55) * next;
		// Where the light is squeezed together it brightens a little
		float squeeze = clamp((flow.x * flow.y) * strength * 1.4, -.25, .5);
		colour *= 1. + squeeze * kShine;
		hit = answer(next > .5 ? cell + 1. : cell, uv);
		return colour;
	}
`;

// 14 • Kaleidoscope. The project sits at the end of a mirrored tube. Still, it is one clear picture among its own
// reflections; scroll and the mirrors close in and spin it into a star.
const KALEIDOSCOPE = `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 tile = vec2(.88, .55);
		float shut = smoothstep(.02, .7, uSpeed) * kFold, r = length(p);
		vec2 stir = stirred(vUv);
		p += stir * .8;
		// Fold the angle into one wedge, by as much as the mirrors have closed
		float wedge = PI / floor(kMirrors + .5), a = atan(p.y, p.x) + uSlosh * .9 * kSpin * shut;
		float folded = abs(mod(a, wedge * 2.) - wedge);
		vec2 star = vec2(cos(folded), sin(folded)) * r * (1. + .35 * shut) + vec2(.22 * sin(uPosition * 2.), -.12);
		vec2 q = mix(p, star, clamp(shut, 0., 1.));
		// Walls of mirror around the picture: every bounce flips it and costs some light
		vec2 room = q / (tile * 2.) + .5, bounce = floor(room), inside = fract(room);
		inside = mix(inside, 1. - inside, mod(bounce, 2.));
		float bounces = abs(bounce.x) + abs(bounce.y);
		vec2 join = abs(inside - .5);
		// The strip runs through the room, one project to the next with no gap
		float along = inside.x - .5 + uPosition, cell = floor(along + .5);
		vec2 uv = vec2(along - cell + .5, 1. - inside.y);
		vec2 lean = (inside - .5) * min(1., bounces) * .05;
		vec3 colour = prism(cell, uv, vec2(lean.x, -lean.y) + stir * vec2(.4, -.4));
		float keep = pow(clamp(.36 * kEcho, 0., .97), min(bounces, 4.) * (1. - .72 * shut));
		colour = mix(colour, mix(colour, COOL * dot(colour, vec3(.3, .59, .11)), .4), min(1., bounces) * (1. - shut));
		colour *= keep * mix(1., 1. - .3 * smoothstep(.9, 2., r), shut);
		// The seams between mirrors, and the seams of the wedges while they are closed
		float seam = smoothstep(.0045, .0, min(.5 - join.x, (.5 - join.y) * .62));
		colour += COOL * seam * .2 * kShine * (1. - shut);
		float ray = min(folded, wedge - folded) * r;
		colour += COOL * smoothstep(.006, 0., ray) * .22 * shut * kShine;
		if (bounces < .5 || shut > .3) hit = answer(cell, uv);
		return colour;
	}
`;

// 15 • Code rain. The site's own digital rain, falling across the whole screen in the letters of each project's name.
// Where a project hangs the letters take its colours; the one in front resolves out of the code into the picture.
const CODE_RAIN = `
	const float TALL = .56;
	// How lit a cell is: a bright head falling down its column with a fading tail above it
	float trail(vec2 id, float rows, float t) {
		float seed = hash(vec2(id.x, 1.));
		return pow(1. - fract(id.y / rows + t * (.08 + seed * .12) + seed), 5.);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 grid = vec2(.04, .046) * kGlyph, id = floor(p / grid), local = fract(p / grid), mid = (id + .5) * grid;
		float seed = hash(vec2(id.x, 1.)), gap = TALL * 3.2 + .2, cell = floor(mid.x / gap + uPosition + .5);
		vec2 q = vec2(p.x - (cell - uPosition) * gap, p.y), centre = vec2(mid.x - (cell - uPosition) * gap, mid.y);
		vec2 half2 = vec2(TALL * 1.6, TALL);
		// Columns drop out of the picture at different moments as it starts to move
		float loose = smoothstep(seed * .45, seed * .45 + .4, uSpeed * 1.25);
		float drop = loose * loose * (.25 + seed) * .55;
		vec2 uv = vec2(q.x, -q.y - drop) / (half2 * 2.) + .5, block = vec2(centre.x, -centre.y - drop) / (half2 * 2.) + .5;
		vec2 out2 = abs(block - .5);
		float on = step(max(out2.x, out2.y), .5);

		float glow = trail(id, 26., uTime * 1.55 * kFall + uPosition * .5), step2 = floor(uTime * 7. * (.2 + seed));
		vec2 l = vec2(local.x, 1. - local.y);
		float mark = letter(cell, floor(seed * 16.) - id.y + step2 * step(.72, hash(id)), l);
		// A second, smaller sheet of rain further back
		vec2 grid2 = grid * .62, id2 = floor(p / grid2 + 40.), l2 = fract(p / grid2);
		float far = letter(cell, floor(hash(id2.x) * 16.) - id2.y, vec2(l2.x, 1. - l2.y)) * trail(id2, 40., uTime * kFall);

		vec3 rain = mix(COOL, vec3(.8, .9, 1.), glow * glow) * mark * (glow * .95 + .05) + COOL * far * .22;
		vec3 colour = uPaper + rain * kRain * mix(1., .55, on);
		if (on > .5) {
			vec3 pic = photo(cell, block), code = pic * (.35 + 1.9 * mark) * (.55 + .7 * glow) + COOL * mark * (.06 + glow * .5);
			// Clear in front, code to either side; stirring it with the pointer swaps one for the other
			float clear = (1. - smoothstep(.12, .62, abs(cell - uPosition) + (seed - .5) * .2)) * (1. - loose);
			float wiped = texture2D(uPool, onScreen(mid)).b * kRipple;
			clear = mix(clear, 1. - clear, smoothstep(.2, .6, wiped)) * kClear;
			vec3 sharp = photo(cell, uv) + COOL * mark * pow(glow, 3.) * .3 * kRain;
			colour = mix(uPaper * .6 + code * 1.05, sharp, clamp(clear, 0., 1.));
			hit = answer(cell, uv);
		}
		return colour;
	}
`;

// 16 • Corridor. Inside the program: a square tunnel of streaming code with the projects hung across it. Scrolling
// flies you forward, through one picture as it breaks into letters, on to the next.
const CORRIDOR = `
	const float APART = 3.4, FRONT = 2.1;
	vec3 scene(vec2 p, inout vec4 hit) {
		float wide = max(1.5, spot(vec2(1.)).x * 1.02) * kWalls, high = 1.12 * kWalls;
		vec2 look2 = uPointer.z * (spot(uPointer.xy)) * .05 * kLook, stir = stirred(vUv);
		vec2 dir = (p - look2 + stir * .5) / FRONT, at0 = look2 * 1.2;
		// Which wall this ray meets, how far off, and where along it
		vec2 reach = (vec2(wide, high) - at0 * sign(dir)) / max(abs(dir), 1e-4);
		bool sides = reach.x < reach.y;
		float far = min(reach.x, reach.y), across = sides ? at0.y + dir.y * far : at0.x + dir.x * far;
		float middle = floor(uPosition + .5), z = far + uPosition * APART;
		float cell = middle;
		vec2 grid = vec2(.075, .088) * kGlyph, wall = vec2(across, z), id = floor(wall / grid), local = fract(wall / grid);
		float seed = hash(vec2(id.x, sides ? 3. : dir.y > 0. ? 5. : 9.));
		// The code runs along the walls towards you
		float glow = pow(1. - fract(id.y / 30. + uTime * (.12 + seed * .3) * kFall + seed), 4.);
		float mark = letter(cell, floor(seed * 16.) + id.y, vec2(sides && dir.x > 0. ? 1. - local.x : local.x, local.y));
		// Letters smaller than a pixel blur into an even glow instead of sparkling
		float fine = smoothstep(.0, 1., grid.y * FRONT / (far * far) * uView.y * .05);
		mark = mix(.3, mark, fine);
		float fog = exp(-max(0., far - 1.2) * .32 * kFog) * smoothstep(.3, 1.3, far);
		vec3 colour = uPaper * .75 + mix(COOL, vec3(.82, .91, 1.), glow) * mark * (.07 + 1.15 * glow) * fog * kRain;
		// Light from the picture ahead spills on to the walls around it
		float lit = exp(-pow((far - FRONT) * .8, 2.));
		vec2 near2 = vec2(at0 + dir * far) / vec2(wide, high);
		colour += frost(middle, vec2(near2.x, -near2.y) * .5 + .5) * lit * (.16 + .5 * mark);

		// The pictures, furthest first
		for (int i = 2; i >= -1; i--) {
			float n = middle + float(i), dist = (n - uPosition) * APART + FRONT;
			if (dist < .15 || dist > far + 6.) continue;
			vec2 q = at0 + dir * dist, half2 = vec2(.96, .6), uv = vec2(q.x, -q.y) / (half2 * 2.) + .5, away = abs(uv - .5);
			if (max(away.x, away.y) > .5) continue;
			// Close up it breaks into letters, which thin out as you pass between them
			float gone = smoothstep(FRONT - .12, .7, dist), haze = exp(-max(0., dist - FRONT) * .3 * kFog);
			vec2 fine2 = vec2(.04, .046) * kGlyph, spot2 = floor(q / fine2), l = fract(q / fine2);
			float chance = hash(spot2), here = step(gone * 1.15, chance + .12);
			float ink = letter(n, floor(chance * 16.) + floor(uTime * 6. * chance), vec2(l.x, 1. - l.y));
			vec3 pic = photo(n, uv), block = photo(n, (spot2 + .5) * fine2 * vec2(1., -1.) / (half2 * 2.) + .5);
			float broken = smoothstep(.0, .3, gone);
			vec3 face = mix(pic, block * 1.5 + COOL * .25, broken);
			float cover = mix(1., ink * here, broken) * haze;
			// An edge of light around the frame
			float frame = min(.5 - away.x, (.5 - away.y) * .625);
			face += COOL * smoothstep(.004, 0., frame) * .35 * (1. - broken);
			colour = mix(colour, face, cover);
			if (cover > .4 || (gone < .8 && gone > 0.)) hit = answer(n, uv);
		}
		return colour;
	}
`;

// 17 • Slats. A full-screen wall of turning slats, like an old departures board on its side. Each carries a strip of
// this project on its face and the next on its back, and they turn over in a wave.
const SLATS = `
	vec3 scene(vec2 p, inout vec4 hit) {
		float cell = floor(uPosition), f = uPosition - cell, edge = spot(vec2(1.)).x, wide = .2 * kSlat, far = 3.4;
		float home = floor(p.x / wide), nearest = -1e3;
		vec3 colour = uPaper * .45;
		// A click that falls between two slats still opens the project
		hit = answer(floor(uPosition + .5), fill(p));
		for (int i = -1; i <= 1; i++) {
			float slat = home + float(i), x = (slat + .5) * wide, where = x / edge * .5 + .5;
			// The wave runs in from the side the next project comes from
			float wave = kWave * .55, start = .12 + (1. - where) * wave * .76, a = PI * smoothstep(start, start + .76 * (1. - wave), f);
			a += stirredHeight(vec2(where, uPointer.y)) * 2.4 + .05 * uSlosh * sin(slat * .8) + .01 * kSway * sin(uTime * .8 + slat * .55);
			float c = cos(a), s = sin(a);
			float u = (p.x - x) / (c + p.x * s / far), z = u * s;
			if (abs(u) > wide * .492 || z < nearest) continue;
			nearest = z;
			bool front = c + p.x * s / far > 0.;
			vec2 at = vec2(x + (front ? u : -u), p.y * (1. - z / far)), uv = fill(at);
			float n = front ? cell : cell + 1.;
			vec3 face = photo(n, uv), normal = vec3(-s, 0., c) * (front ? 1. : -1.);
			// Satin metal: it darkens as it turns away and catches a strip of light on the way round
			float facing = abs(c), turning = 1. - facing;
			face *= mix(.34, 1., smoothstep(0., .95, facing));
			vec3 mirror = reflect(normalize(vec3(p.x * .35, p.y * .35, -1.)), normal);
			face += studio(mirror) * .5 * smoothstep(.0, .12, turning);
			face += COOL * smoothstep(.93, 1., dot(normal, normalize(vec3(-.62, 0., .78)))) * .22 * smoothstep(.01, .1, turning) * kShine;
			float lip = smoothstep(wide * .492, wide * .478, abs(u));
			face *= mix(.55, 1., lip);
			colour = face;
			hit = answer(n, uv);
		}
		return colour;
	}
`;

// 18 • Time lag. Every row of the picture shows the scroll as it was a moment ago, later the further it is from the
// pointer, and each colour later still. Still, it is a clean strip; move and it stretches, trails light and snaps back.
const TIME_LAG = `
	uniform float uPast[16];
	// Where the scroll was: 0 is now, 1 the longest delay
	float was(float t) {
		float x = clamp(t, 0., 1.) * 15., sum = 0.;
		for (int i = 0; i < 16; i++) sum += max(0., 1. - abs(x - float(i))) * uPast[i];
		return sum;
	}
	const float TALL = .62;
	vec4 strip(vec2 p, float when) {
		float gap = TALL * 3.2 + .07, cell = floor(p.x / gap + when + .5);
		vec2 uv = vec2(p.x - (cell - when) * gap, -p.y) / vec2(TALL * 3.2, TALL * 2.) + .5, away = abs(uv - .5) - .5;
		return vec4(uv, cell, smoothstep(.003, -.003, max(away.x * 1.6, away.y)));
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 stir = stirred(vUv);
		p += stir * .5;
		float rows = 12. / max(kBands, .01), y = kBands > .02 ? (floor(p.y * rows) + .5) / rows : p.y;
		float hold = mix(0., spot(uPointer.xy).y, uPointer.z), late = min(1., abs(y - hold) * .62 * kStretch);
		vec3 colour = vec3(0.), weight = vec3(0.);
		// Light painting: red arrives first, blue last
		for (int i = 0; i < 8; i++) {
			float t = float(i) / 7.;
			vec3 w = max(vec3(0.), 1. - abs(t * 2. - vec3(0., 1., 2.)));
			vec4 s = strip(p, was(late + t * .06 * kSplit));
			colour += mix(uPaper, photo(s.z, s.xy), s.w) * w;
			weight += w;
		}
		colour /= weight;
		// Older echoes of the strip hang in the dark above and below it
		float beyond = abs(p.y) - TALL;
		if (beyond > 0.) {
			vec4 s = strip(vec2(p.x, sign(p.y) * (TALL - beyond * 1.15)), was(late + .3));
			colour += frost(s.z, s.xy) * mix(COOL, vec3(1.), .5) * s.w * .3 * exp(-beyond * 4.5) * kEcho;
		}
		vec4 found = strip(p, was(late));
		if (found.w > .5) hit = answer(found.z, found.xy);
		return colour;
	}
`;

// 19 • Blocks. The wall is made of thousands of square pegs, each pushed out by how bright its bit of the picture is.
// They lie almost flat under the project in front, and surge when you scroll or run the pointer over them.
const BLOCKS = `
	const float TALL = .56;
	vec4 strip(vec2 at) {
		float gap = TALL * 3.2 + .22, cell = floor(at.x / gap + uPosition + .5);
		return vec4(vec2(at.x - (cell - uPosition) * gap, -at.y) / vec2(TALL * 3.2, TALL * 2.) + .5, cell, 0.);
	}
	// How far a peg stands out, and the colour of the picture under it
	float peg(vec2 mid, out vec3 paint, out vec4 s) {
		s = strip(mid);
		vec2 away = abs(s.xy - .5);
		bool on = max(away.x, away.y) < .5;
		paint = on ? photo(s.z, s.xy) : uPaper * (1.05 + .5 * hash(floor(mid * 40.)));
		s.w = on ? 1. : 0.;
		float light = dot(paint, vec3(.3, .59, .11)), off = min(1., abs(s.z - uPosition));
		float up = on ? .02 + light * (.008 + .24 * smoothstep(.12, .8, off) + .3 * uSpeed) * kHeight : .012;
		// A swell runs through the wall
		up += (.009 + .012 * smoothstep(.12, .8, off) + .06 * uSpeed) * (1. + sin(mid.x * 2.6 - uPosition * 5. + uTime * .7) * sin(mid.y * 3.1 + uTime * .5)) * kWaves;
		return max(.004, up - stirredHeight(onScreen(mid)) * .55);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		float size = .036 * kPeg, lean = uSlosh * .12;
		vec3 ray = normalize(vec3(p.x * .24 + .32 * kAngle + lean, p.y * .24 + .3 * kAngle, -1.));
		// p is where the ray would meet the tops of the front pegs, so the picture keeps its place
		float top = .55;
		vec3 at = vec3(p - ray.xy / -ray.z * (top - .05), top);
		vec2 id = floor(at.xy / size), way = sign(ray.xy + 1e-6), delta = size / max(abs(ray.xy), vec2(1e-5));
		vec2 next = ((id + max(way, 0.)) * size - at.xy) / (ray.xy + way * 1e-6);
		float t = 0.;
		vec3 paint, n = vec3(0., 0., 1.), colour = uPaper * .5;
		vec4 s;
		for (int i = 0; i < 40; i++) {
			vec2 mid = (id + .5) * size;
			float up = peg(mid, paint, s), leave = min(next.x, next.y), z = at.z + ray.z * t, end = at.z + ray.z * leave;
			bool wall = z < up;
			if (wall || end < up) {
				float hitAt = wall ? t : (up - at.z) / ray.z;
				vec3 where = at + ray * hitAt;
				if (!wall) n = vec3(0., 0., 1.);
				vec2 inside = abs(where.xy - mid) / size;
				// Pegs keep the fine picture on their tops
				vec4 fine = strip(where.xy);
				vec3 face = s.w > .5 && !wall ? mix(photo(s.z, fine.xy), paint, clamp(kMosaic - 1. + uSpeed * .8, 0., 1.)) : paint;
				float lamp = max(0., dot(n, normalize(vec3(-.5, .62, .75))));
				colour = face * ((wall ? .16 : .62) + .5 * lamp * LAMP);
				if (wall) colour *= .55 + .45 * clamp((where.z) / max(up, .01), 0., 1.);
				else {
					float rim = max(inside.x, inside.y);
					colour *= 1. - .3 * smoothstep(.43, .5, rim);
					colour += studio(reflect(ray, normalize(vec3((where.xy - mid) / size * .22, 1.)))) * .14;
				}
				if (s.w > .5) hit = answer(s.z, wall ? s.xy : fine.xy);
				break;
			}
			t = leave;
			if (next.x < next.y) { next.x += delta.x; id.x += way.x; n = vec3(-way.x, 0., 0.); }
			else { next.y += delta.y; id.y += way.y; n = vec3(0., -way.y, 0.); }
		}
		return colour;
	}
`;

// 20 • Concertina. One long strip of paper, pleated like a map. It opens flat for the project in front and folds away
// to either side; scrolling squeezes the pleats together and lets them spring back.
const CONCERTINA = `
	const float TALL = .58, FAR = 4.2;
	float fold;
	// Which way a crease stands: front and back in turn, by how tightly it is folded there
	float crease(float v, float s) {
		float tight = smoothstep(.5, 1.05, abs(v - s) / fold);
		float pinch = clamp(tight * .93 + uSpeed * .75 + abs(uSlosh) * .1, 0., 1.) * .47 * kPleat;
		return (mod(v, 2.) < .5 ? -1. : 1.) * min(pinch, .495);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		fold = max(2., floor(kFolds + .5));
		float panel = TALL * 3.2 / fold, s = (uPosition + .5) * fold, k0 = floor(s), nearest = 1e3, found = 0., u0 = 0.;
		vec3 normal = vec3(0., 0., 1.);
		float depth = 0., dense = 1.;
		p += stirred(vUv) * .2;
		// Walk outwards from the middle of the screen, pleat by pleat, in both directions
		for (int way = 0; way < 2; way++) {
			float x = 0.;
			for (int i = 0; i < 26; i++) {
				float k = way == 0 ? k0 + float(i) : k0 - float(i);
				float za = crease(k, s) * panel, zb = crease(k + 1., s) * panel, dx = sqrt(max(1e-5, panel * panel - (zb - za) * (zb - za)));
				if (i == 0) x = -(s - k0) * dx;
				float xa = way == 0 ? x : (i == 0 ? x : x - dx), xb = xa + dx;
				if (way == 0) x = xb; else x = xa;
				if (way == 1 && i == 0) continue;
				// Where the view ray crosses this pleat, seen from above
				vec2 a = vec2(xa, za), along = vec2(dx, zb - za);
				float across = along.x + p.x / FAR * along.y, u = (p.x * (1. - a.y / FAR) - a.x) / across;
				if (u < 0. || u > 1. || across < 0.) continue;
				float z = a.y + along.y * u, y = p.y * (1. - z / FAR);
				if (abs(y) > TALL + .004 || FAR - z > nearest) continue;
				nearest = FAR - z;
				found = k + 1e-3;
				u0 = u;
				depth = z / panel;
				dense = panel / across;
				normal = normalize(vec3(-along.y, 0., along.x));
			}
		}
		vec3 colour = uPaper;
		float middle = floor(uPosition + .5);
		// Its own soft light on the dark below
		float floor2 = length(vec2(p.x * .7, (p.y + TALL + .13) * 4.5));
		colour += frost(middle, vec2(.5, .8)) * .2 * exp(-floor2 * 1.8);
		if (nearest > 1e2) return colour;
		float k = floor(found), z = depth * panel, y = p.y * (1. - z / FAR), at = (k + u0) / fold, cell = floor(at);
		vec2 uv = vec2(at - cell, .5 - y / (TALL * 2.));
		// A white margin, as on a printed sheet
		vec2 trim = vec2(.007, .0112) * kMargin, in2 = min(uv, 1. - uv);
		vec2 on = (uv - trim) / (1. - 2. * trim);
		// Seen nearly edge-on the picture is squeezed too tight to draw sharply
		vec3 paper = vec3(.84, .85, .87), print = mix(photo(cell, on), frost(cell, on), smoothstep(1.8, 5., dense));
		float ink = smoothstep(0., .0015, in2.x - trim.x) * smoothstep(0., .0024, in2.y - trim.y);
		vec3 sheet = mix(paper, print, ink);
		float lamp = dot(normal, normalize(vec3(-.55, .0, .84)));
		float tilt = abs(normal.x);
		sheet *= mix(vec3(1.), .3 + .85 * max(0., lamp) * LAMP, smoothstep(0., .2, tilt) * kShade);
		// Valleys gather shadow, ridges catch the light
		sheet *= 1. - .45 * clamp(-depth * 1.6, 0., .9) * kShade;
		float line = min(u0, 1. - u0) * panel;
		sheet += (depth > 0. ? 1. : -.6) * smoothstep(.006, 0., line) * .1 * smoothstep(.02, .2, tilt);
		sheet += studio(reflect(normalize(vec3(p.x * .3, p.y * .3 + .35, -1.)), normal)) * .13 * (.25 + tilt);
		hit = answer(cell, uv);
		return mix(colour, sheet, smoothstep(TALL + .003, TALL - .001, abs(y)));
	}
`;
