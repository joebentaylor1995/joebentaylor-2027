'use strict';

// Ribbon options 75 to 88: the live band given depth, or something to be reflected in (experiment)
// ------------
// On the band kit (LIQUID_BAND in band-options.js). The band is a ring about 6 units in radius around the viewer, its
// front 7 units away; the floor is 1.035 of its half height below eye level.

const BAND_ROOMS = [
	{
		id: 75,
		name: 'Tower',
		about: 'Scrolling pulls you back from a whole tower of bands, laid like bricks.',
		tile: 1,
		dials: [
			['kPull', 'Pull back', 0, 250],
			['kTwist', 'Twist on scroll', 0, 300],
			['kFloors', 'Brightness of the others', 0, 250],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		float pull = 1. + (.08 + 1.15 * uSpeed) * kPull;
		vec2 q = here() * pull, d = ray(q);
		vec3 m = meet(d, 0.);
		float level = floor(m.y / 2.09 + .5), stagger = level * (.5 + uSlosh * .3 * kTwist);
		Spot s = spotAt(m.x / uPitch + .5 + uPosition + stagger, m.y - level * 2.09);
		s.band = level;
		vec4 pic = printed(s, m.z * pull);
		pic.rgb *= level == 0. ? 1. : kFloors * 1.7 / (.6 + abs(level) * .75);
		hit = shown(s);
		return mix(uPaper * .4, pic.rgb, pic.a);
	}
`,
	},
	{
		id: 76,
		name: 'Helix',
		about: 'The band is a coil: projects climb past you on a slope.',
		tile: 1,
		dials: [
			['kSlope', 'Slope', -200, 200],
			['kPull', 'Distance', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		float pull = 1. + (.16 + .5 * uSpeed) * kPull;
		vec3 m = meet(ray(here() * pull), 0.);
		float a = m.x / uPitch, high = m.y - a * (.5 + .12 * uSlosh) * kSlope, level = floor(high / 2.3 + .5);
		Spot s = spotAt(a + .5 + uPosition - level * 3.6, high - level * 2.3);
		s.band = level;
		vec4 pic = printed(s, m.z * pull);
		// The coil above throws its shadow on the one below
		pic.rgb *= (level == 0. ? 1. : 1.15) * (1. - .5 * smoothstep(.45, 1., high - level * 2.3));
		hit = shown(s);
		return mix(uPaper * .45 + spill(m.x, clamp(high, -1.6, 1.6)) * .06, pic.rgb, pic.a);
	}
`,
	},
	{
		id: 77,
		name: 'Crossing',
		about: 'Two more bands cross behind this one, and swing as you scroll.',
		tile: 1,
		layout: { stacked: 0 },
		dials: [
			['kCross', 'Angle', 0, 200],
			['kSwing', 'Swing on scroll', 0, 300],
			['kEcho', 'Brightness behind', 0, 250],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec3 colour = uPaper * .45;
		hit = shown(s);
		for (int i = 0; i < 2; i++) {
			float side = i == 0 ? -1. : 1., near = i == 0 ? -4.4 : -2.;
			vec2 e = turn(side * (.62 * kCross + uSlosh * .16 * kSwing) + uSlosh * .05) * d;
			vec3 far = meet(e, near);
			Spot c = spotAt(far.x / uPitch + .5 + side * uPosition * 1.4 + .4 + side * uTime * .015, far.y);
			c.band = 1.;
			vec4 other = printed(c, far.z);
			// Lit from the front, so the band in front shades it
			float shade = 1. - .8 * exp(-max(0., abs(m.y) - 1.) * 2.4);
			colour = mix(colour, other.rgb * shade * (i == 0 ? 1.4 : 2.3) * kEcho, other.a);
			if (within(c.uv) > 0. && within(s.uv) < 0.) hit = answer(c.index, c.uv);
		}
		return mix(colour, pic.rgb, pic.a);
	}
`,
	},
	{
		id: 78,
		name: 'Carousel',
		about: 'The same ring, seen from outside: you look over the front to the far side.',
		tile: 1,
		layout: BAND_FLAT,
		without: ['kCurve'],
		dials: [
			['kTilt', 'Look down', 0, 250],
			['kPull', 'Distance', 60, 220],
			['kMirror', 'Reflection', 0, 250],
		],
		body: `
	const float ROUND = 2.04, APART = .7854;
	// The ring from a point outside it: its near side, then the inside of its far side
	vec4 ring(vec3 o, vec3 d, float under, inout vec4 hit) {
		float a = dot(d.xz, d.xz), b = dot(o.xz, d.xz), c = dot(o.xz, o.xz) - ROUND * ROUND, h = b * b - a * c;
		if (h < 0.) return vec4(0.);
		h = sqrt(h);
		for (int i = 0; i < 2; i++) {
			float t = (-b + (i == 0 ? -h : h)) / a;
			vec3 at = o + d * t;
			Spot s;
			s.band = 0.;
			float along = atan(at.x, at.z) / APART + .5 + uPosition;
			s.slide = s.index = floor(along);
			s.uv = vec2(fract(along), .5 - at.y);
			float soft = t * .0022, on = smoothstep(-soft, soft, within(s.uv));
			if (t < 0. || on <= 0.) continue;
			if (under < .5 && hit.a < .5) hit = answer(s.index, s.uv);
			vec3 face = i == 0 ? smear(s) * mix(1., .42, clamp(smoothstep(.4, 2., away(s)) * kDim, 0., 1.)) : frost(s.index, s.uv) * .3 + photo(s.index, s.uv) * .12;
			return vec4(face, on);
		}
		return vec4(0.);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here() * FOCAL * kPull / kSize;
		float back = ROUND + max(1.32, 1.06 / WIDE) + uSpeed * .5, tilt = .2 * kTilt + uSlosh * .04;
		vec3 o = vec3(0., sin(tilt) * back, cos(tilt) * back), d = vec3(q, -1.);
		// Aimed so that the front picture stays in the middle
		float aim2 = atan(o.y, back - ROUND) * .82;
		d.yz = vec2(d.y * cos(aim2) + d.z * sin(aim2), d.z * cos(aim2) - d.y * sin(aim2));
		vec4 seen = ring(o, d, 0., hit);
		vec3 floorColour = uPaper * .7;
		if (d.y < 0.) {
			float t = (-.54 - o.y) / d.y;
			vec3 at = o + d * t, away2 = vec3(d.x, -d.y, d.z);
			away2.xz += rolling(at.xz * 3., 0.) * .012;
			vec4 low = ring(at, away2, 1., hit);
			floorColour = mix(uPaper * .3, uPaper * .75, smoothstep(5., 1., length(at.xz))) + low.rgb * low.a * .42 * kMirror * smoothstep(3.6, 1.8, length(at.xz));
		}
		return mix(floorColour, seen.rgb, seen.a);
	}
`,
	},
	{
		id: 79,
		name: 'Long exposure',
		about: 'The shutter stays open while you scroll, and the light spreads.',
		dials: [
			['kDelay', 'Exposure', 30, 300],
			['kSpread', 'Spread', 0, 300],
			['kGlow', 'Brightness', 0, 250],
		],
		body: `
	uniform float uPast[16];
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float moved = uPosition - uPast[15], going = smoothstep(.02, .5, abs(moved));
		vec3 light = vec3(0.);
		float jitter = hash(gl_FragCoord.xy + fract(uTime));
		for (int i = 0; i < 15; i++) {
			float k = (float(i) + jitter) / 15., then = mix(uPast[i], uPast[i + 1], jitter);
			// The older the light, the further it has run up and down the wall
			Spot e = spotOn(m.x + (then - uPosition) * uPitch, m.y / (1. + k * k * 1.6 * kSpread * going));
			vec3 ink = photo(e.index, e.uv) * smoothstep(0., .03, within(e.uv));
			light += ink * ink * (1.2 - k);
		}
		return mix(wall(m), pic.rgb, pic.a) * mix(1., .75, going) + min(light * .3, vec3(1.1)) * going * kGlow;
	}
`,
	},
	{
		id: 80,
		name: 'Infinity mirror',
		about: 'Each project is a mirrored light box that goes back for ever until it faces you.',
		tint: '#7fb2ff',
		without: ['kDim', 'kBlur'],
		dials: [
			['kDeep', 'Depth', 0, 250],
			['kLamps', 'Lamps', 0, 250],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float open = clamp(smoothstep(.12, 1., away(s)) + uSpeed * .9, 0., 1.) * kDeep, inside = within(s.uv), px = pixelAt(m.z);
		vec2 at = (s.uv - .5) * vec2(1.6, 1.), slant = vec2(uVertical > .5 ? 0. : s.slide - uPosition, uVertical > .5 ? uPosition - s.slide : 0.) * .1;
		vec3 colour = vec3(0.), tint = mix(COOL, frost(s.index, vec2(.5)) * 2., .45);
		for (int i = 0; i < 9; i++) {
			float k = float(i);
			vec2 e = at * (1. + k * .17 * open) + slant * k * open;
			float edge = -box(e, vec2(.8, .5) - .009 * kGap, .028 * kRound), fade = pow(.74, k);
			// The picture hangs at the very back, and comes forward as the box closes
			if (i == 8) colour += photo(s.index, e / vec2(1.6, 1.) + .5) * smoothstep(0., px * 2., edge) * mix(1., .55, min(1., open));
			colour += tint * (exp(-abs(edge - .012) * 130.) * 1.5 + exp(-abs(edge - .012) * 22.) * .3) * fade * min(1., open * 2.5) * kLamps * smoothstep(-.03, 0., inside);
		}
		colour = mix(colour, pic.rgb, 1. - smoothstep(0., .12, open));
		return mix(wall(m) + tint * exp(inside * 14.) * .12 * min(1., open) * kLamps, colour, pic.a);
	}
`,
	},
	{
		id: 81,
		name: 'Low cloud',
		about: 'Cloud rolls along the bottom of the band, and scrolling stirs it up.',
		layout: { stacked: 0 },
		dials: [
			['kFog', 'Cloud', 0, 250],
			['kRise', 'How high it comes', 0, 250],
			['kFront', 'Clear in front', 0, 300],
		],
		body: `
	float cloud(vec2 at) { return noise(at) * .5 + noise(at * 2.1 + 3.7) * .28 + noise(at * 4.3 - uTime * .1) * .15 + noise(at * 9.1 + 1.3) * .07; }
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec3 colour = mix(wall(m), pic.rgb, pic.a);
		float clear = exp(-turned * turned * 5. / (kFront * kFront + .01)) * (1. - uSpeed);
		for (int i = 0; i < 4; i++) {
			float k = float(i);
			vec3 n = meet(d, k * .75 - .4);
			vec2 at = sheet(n);
			float low = uVertical > .5 ? at.x + .1 : at.y;
			at += uPosition * vec2(1.6 - 1.6 * uVertical, uVertical) + vec2(uTime * (.03 + .02 * k), 0.) + k * 5.3;
			float puff = cloud(at * vec2(1.5, 2.3) + (cloud(at * 2.) - .5) * (.8 + uSpeed)), top = (-.42 + .62 * uSpeed + .12 * k) * kRise;
			float thick = smoothstep(.34, .72, puff + (top - low) * .75) * (1. - clear * smoothstep(-.62, -.35, low)) * .5 * min(1.6, kFog);
			vec3 lit = spill(n.x, clamp(n.y, -1.7, 1.7)) * (.5 + .6 * puff) + (COOL * .05 + .035) * (.4 + 1.4 * puff);
			colour = mix(colour, lit, clamp(thick, 0., 1.));
		}
		return colour;
	}
`,
	},
	{
		id: 82,
		name: 'Diorama',
		about: 'Away from the front the picture comes apart into cut-out layers, standing off the wall.',
		tile: 1,
		defaults: { kDim: 60 },
		dials: [
			['kDeep', 'Depth', 0, 250],
			['kShadow', 'Shadows', 0, 200],
			['kFront', 'Flat in front', 0, 300],
		],
		body: `
	const float CUTS = 6.;
	float tone(Spot s) { return luma(mix(photo(s.index, s.uv), frost(s.index, s.uv), .9)); }
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here(), d = ray(q);
		vec3 m = meet(d, 0.);
		float out2 = smoothstep(.3, 1.3, abs(m.x / uPitch) - .2 * (kFront - 1.)) + uSpeed * .8, deep = out2 * uBand.x * .3 * kDeep;
		vec3 colour = wall(m);
		// Brightest sheet in front, so look for it first
		for (int i = 0; i < 6; i++) {
			float level = (CUTS - 1. - float(i)) / CUTS;
			m = meet(d, level * deep);
			Spot s = spotOn(m.x, m.y);
			if (within(s.uv) < 0. || tone(s) < level * .62 - .001) continue;
			hit = shown(s);
			vec4 pic = printed(s, m.z);
			// Is there a taller sheet up and to the left, between this one and the light?
			vec2 to = vec2(-.012, .02) * min(1., deep);
			float over = 0.;
			for (int j = 1; j < 4; j++) {
				Spot n = spotOn(m.x + to.x * float(j), m.y + to.y * float(j) * 1.6);
				over += step((level + float(j) / CUTS) * .62, tone(n)) * step(0., within(n.uv));
			}
			return mix(colour, pic.rgb * (1. - .24 * over * kShadow * min(1., out2 * 2.)) * (1. + level * .25 * min(1., out2)), pic.a);
		}
		return colour;
	}
`,
	},
	{
		id: 83,
		name: 'Waterline',
		about: 'You are half under: the band runs down into the water, and scrolling makes it slop.',
		layout: { stacked: 0 },
		dials: [
			['kLevel', 'Water level', 0, 220],
			['kSlop', 'Slop on scroll', 0, 300],
			['kMurk', 'Murk', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float wave = (noise(vec2(q.x * 1.3 + uTime * .5, uTime * .3)) - .5) * (.07 + .22 * uSpeed) + (noise(vec2(q.x * 5. - uTime * 1.1, 4.)) - .5) * (.015 + .05 * uSpeed);
		float line = -.74 + .6 * kLevel + (uSlosh * q.x * .13 + wave) * kSlop, under = line - q.y;
		if (under < 0.) {
			// Just above it, the far surface seen edge on
			vec3 dry = room(q);
			float near = exp(under * 26.);
			return mix(dry, room(vec2(q.x, 2. * line - q.y) + rolling(vec2(q.x * 3., q.y * 24.), uTime) * .03) * .8 + COOL * .03, near * .75);
		}
		vec2 lean = rolling(q * vec2(2.2, 3.) + vec2(uPosition, 0.), uTime * .8) * (.35 + uSpeed), bend = lean * .045 * smoothstep(0., .1, under) + vec2(-q.x * .07, -.035);
		float dark = exp(-under * 1.35 * kMurk);
		vec3 wet = mix(fogged(q + bend * kBend), through(q, bend), exp(-under * 1.6 * kMurk)) * mix(vec3(.2, .55, .7), vec3(.75, .97, 1.02), dark) * mix(.6, 1.05, dark);
		wet += (COOL * .5 + .5) * (caustics(q * 2.6 + lean * .3 + vec2(uPosition, 0.), uTime * 1.2) * .5 + noise(vec2(q.x * 4. - q.y * 1.6 + uPosition, uTime * .3)) * .45) * .2 * dark * kShine + vec3(.012, .05, .07) * (.35 + dark);
		float skin = smoothstep(.022, 0., under);
		return mix(wet, wet * .35, skin) + LAMP * smoothstep(.006, 0., abs(under - .004)) * .5 * kShine;
	}
`,
	},
	{
		id: 84,
		name: 'Mirrored room',
		about: 'Polished floor and polished ceiling: the band goes on for ever, up and down.',
		layout: BAND_FLAT,
		dials: [
			['kMirror', 'Reflection', 0, 115],
			['kWet', 'Ripples', 0, 400],
			['kCold', 'Tint of the mirrors', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float bounce = floor((abs(m.y) + 1.035) / 2.07), side = sign(m.y);
		if (bounce < 1.) return mix(uPaper * .5 + spill(m.x, m.y) * .1, pic.rgb, pic.a);
		// Where on the floor or ceiling the light first turned
		float at = 1.035 * HALF / abs(d.y);
		vec2 wave = rolling(vec2(d.x * at, at) * vec2(1.4, .9) + side * 7., uTime * .5) * (.006 + .02 * uSpeed) * kWet * bounce;
		float high = m.y + wave.y * 2., turns = high + 1.035, folded = mod(turns, 4.14);
		high = (folded > 2.07 ? 4.14 - folded : folded) - 1.035;
		Spot r = spotOn(m.x + wave.x, high);
		vec3 seen = mix(photo(r.index, r.uv), frost(r.index, r.uv), clamp(.12 + bounce * .2, 0., 1.)) * smoothstep(0., .015, within(r.uv));
		seen *= mix(1., .35, clamp(smoothstep(.25, 1.7, away(r)) * kDim, 0., 1.));
		seen *= mix(vec3(1.), COOL * .6 + .4, min(1., .35 * bounce * kCold));
		// A thin seam of light where they meet the wall
		float seam = exp(-abs(abs(m.y) - 1.035) * 90.);
		return uPaper * .2 + seen * pow(.72 * min(1.15, kMirror), bounce) * step(.001, kMirror) + COOL * seam * .12;
	}
`,
	},
	{
		id: 85,
		name: 'Chrome balls',
		about: 'Steel balls roll along the floor with your scroll, and hold the whole ring.',
		layout: BAND_FLAT,
		dials: [
			['kBall', 'Size', 40, 170],
			['kMirror', 'Reflection in the floor', 0, 250],
		],
		body: `
	// Half their lap: just past both edges of the screen, so that none is seen to jump back
	#define LAP (WIDE * 4.2 + .9)
	#define GROUND (-1.035 * HALF)
	// The ring all round, from any point inside it
	vec3 around(vec3 o, vec3 d, float soft) {
		float c0 = uBand.y - uBand.x;
		vec2 a2 = vec2(o.x, o.z + c0);
		float a = dot(d.xz, d.xz) + 1e-5, b = dot(a2, d.xz), t = (-b + sqrt(max(0., b * b - a * (dot(a2, a2) - uBand.x * uBand.x)))) / a;
		vec3 at = o + d * t;
		float lost = 1.;
		if (at.y < GROUND) { at.y = 2. * GROUND - at.y; lost = .3; }
		Spot s = spotOn(atan(at.x, -(at.z + c0)), at.y / HALF);
		vec3 face = mix(photo(s.index, s.uv), frost(s.index, s.uv), soft) * smoothstep(-.01, .02, within(s.uv));
		return (uPaper * .4 + face) * lost;
	}
	// The balls, nearest first; low is their reflection. Kept round, where true perspective would stretch them to eggs.
	vec4 balls(vec2 d, float low) {
		for (int i = 0; i < 3; i++) {
			float k = float(i), r = (k < .5 ? .85 : k < 1.5 ? .5 : .32) * kBall, deep = 4.4 + k * .5;
			vec3 c = vec3(mod(k * 2.3 + LAP * .5 + uPosition * LAP * (k == 1. ? -1. : 1.), LAP * 2.) - LAP, GROUND + r, -deep);
			vec2 v = (d - vec2(c.x, low > .5 ? 2. * GROUND - c.y : c.y) / deep) / (r / deep);
			float l = dot(v, v), px = 2. * FOCAL / uView.y / uBand.z * deep / r;
			if (l > 1.) continue;
			if (low > .5) v.y = -v.y;
			vec3 n = vec3(v * .74, sqrt(1. - l * .5476)), back = reflect(normalize(vec3(d.x * .4, 0., -1.)), n);
			float rim = l * l * l;
			vec3 steel = around(c + n * r, back, .1) * mix(.95, .55, rim) + studio(reflect(vec3(0., 0., -1.), normalize(vec3(v, sqrt(1.02 - l))))) * .6;
			return vec4(steel, smoothstep(1., 1. - px * 3., sqrt(l)));
		}
		return vec4(0.);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec4 ball = balls(d, 0.);
		vec2 floorAt = stone(d, m.z);
		vec3 behind = mix(uPaper * .8 + spill(m.x, m.y) * .2, pic.rgb, pic.a);
		if (floorAt.x > 0.) {
			vec4 low = balls(d, 1.);
			vec3 seen = around(vec3(d, -1.) * floorAt.y, vec3(d.x, -d.y, -1.), .3);
			behind = granite(d, floorAt.y) + mix(seen * exp(-floorAt.x * .12), low.rgb, low.a) * .42 * kMirror;
		}
		return mix(behind, ball.rgb, ball.a);
	}
`,
	},
	{
		id: 86,
		name: 'Wet street',
		about: 'Tarmac after rain: sharp in the puddles, a smear of colour on the rest.',
		layout: BAND_FLAT,
		dials: [
			['kPuddles', 'Puddles', 0, 200],
			['kDrizzle', 'Rain', 0, 300],
			['kMirror', 'Reflection', 0, 250],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec2 floorAt = stone(d, m.z);
		// Streaks of rain in front of everything, blown over by the scroll
		vec2 fall = vec2(q.x + q.y * uSlosh * .1, q.y) * vec2(46., 1.5) + vec2(0., uTime * 4.5);
		fall.y += hash(floor(fall.x)) * 9.;
		float drop = step(.965, hash(floor(fall) + 2.)) * smoothstep(.5, .1, abs(fract(fall.x) - .5)) * smoothstep(0., .5, fract(fall.y)) * smoothstep(1., .8, fract(fall.y)) * .13 * kDrizzle;
		vec3 streak = (spill(m.x, clamp(m.y, -1.4, 1.4)) + .16) * drop;
		if (floorAt.x < 0.) return mix(uPaper * .7 + spill(m.x, m.y) * .25, pic.rgb, pic.a) + streak;
		vec2 at = vec2(d.x * floorAt.y + uPosition * 1.2, floorAt.y);
		float wet = smoothstep(.02, -.03, .5 - .24 * (kPuddles - .35) - noise(at * vec2(.5, .8)) * .62 - noise(at * 2.1) * .2 + .02);
		// Rings where drops land in the puddles
		vec2 cell = at * vec2(1.7, 1.9), id = floor(cell), l = fract(cell) - .5;
		float age = fract(uTime * .7 + hash(id)), far = length(l), ring = sin((far - age * .5) * 60.) * exp(-abs(far - age * .5) * 24.) * (1. - age) * step(.3, hash(id + 3.));
		vec2 lean = l / (far + .01) * ring * .035 * kDrizzle + rolling(at * 1.5, uTime) * (.002 + .01 * uSpeed);
		Spot r = spotOn(m.x + lean.x, FLIPPED(m.y) + lean.y * 2.);
		vec3 sharp = photo(r.index, r.uv) * smoothstep(0., .02, within(r.uv)) * .85, rough = vec3(0.);
		for (int i = 0; i < 5; i++) {
			Spot b = spotOn(m.x + (hash(at * 37. + float(i)) - .5) * .07, FLIPPED(m.y) + float(i) * .28 - .7);
			rough += frost(b.index, b.uv) * smoothstep(-.15, .15, within(b.uv)) * .2;
		}
		float grit = .35 + .9 * noise(at * 48.) * noise(at * 23. + 3.);
		vec3 tar = uPaper * .4 * grit * 1.6 + rough * grit * 1.15;
		return mix(tar, uPaper * .15 + sharp, wet) * mix(vec3(1.), vec3(kMirror), .85) * exp(-floorAt.x * .06) + streak;
	}
`,
	},
	{
		id: 87,
		name: 'Mirror tiles',
		about: 'Polished floor laid in tiles, no two of them quite level.',
		layout: BAND_FLAT,
		dials: [
			['kTile', 'Tile size', 40, 300],
			['kUneven', 'Unevenness', 0, 400],
			['kMirror', 'Reflection', 0, 200],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec2 floorAt = stone(d, m.z);
		if (floorAt.x < 0.) return mix(uPaper * .7 + spill(m.x, m.y) * .2, pic.rgb, pic.a);
		float size = .62 * kTile;
		vec2 at = vec2(d.x * floorAt.y, floorAt.y) / size * turn(.7854), id = floor(at), l = fract(at) - .5;
		vec2 lean = (vec2(hash(id), hash(id + 7.)) - .5) * .09 * kUneven;
		// They rock a little as the band goes by, one after another
		lean += sin(uTime * 7. - length(id) * .9) * .05 * uSpeed * vec2(1., .6) * kUneven + l * .05 * kUneven;
		Spot r = spotOn(m.x + lean.x, FLIPPED(m.y) + lean.y * 3.);
		float dull = step(.66, hash(id + 13.)), joint = smoothstep(.5, .5 - .02 - .006 * floorAt.y, max(abs(l.x), abs(l.y)));
		vec3 seen = mix(photo(r.index, r.uv), frost(r.index, r.uv), mix(.08, 1., dull)) * smoothstep(0., .02 + .1 * dull, within(r.uv)) * mix(.85, .4, dull);
		vec3 tile = uPaper * mix(.35, .7, dull) + seen * exp(-floorAt.x * .11) * kMirror + studio(normalize(vec3(d.x * .4 + lean.x * 5., .62 + lean.y * 5., .6))) * .12;
		return mix(uPaper * .2, tile, joint);
	}
`,
	},
	{
		id: 88,
		name: 'Mercury',
		about: 'The floor is liquid metal, and the band’s weight rolls through it.',
		layout: BAND_FLAT,
		dials: [
			['kWet', 'Swell', 0, 300],
			['kMirror', 'Reflection', 0, 200],
			['kMetal', 'Metal', 0, 300],
		],
		body: `
	float swell(vec2 at) {
		float roll = length(at - vec2(uSlosh * 1.6, uBand.y));
		return (noise(at * .55 + vec2(uPosition * .9, uTime * .22)) + .4 * noise(at * 1.2 - uTime * .16)) * (.5 + .4 * uSpeed) + sin(roll * 2.4 - uTime * 2.6) * exp(-roll * .22) * (.02 + .2 * uSpeed);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec2 floorAt = stone(d, m.z);
		if (floorAt.x < 0.) return mix(uPaper * .7 + spill(m.x, m.y) * .2, pic.rgb, pic.a);
		vec2 at = vec2(d.x * floorAt.y, floorAt.y), e = vec2(.06, 0.);
		vec2 lean = -vec2(swell(at + e.xy) - swell(at - e.xy), swell(at + e.yx) - swell(at - e.yx)) / .12 * kWet;
		// Out from the metal to the ring: the steeper it leans, the further round and up it looks
		Spot r = spotOn(m.x + lean.x * .55, FLIPPED(m.y) - lean.y * 1.5);
		vec3 seen = mix(photo(r.index, r.uv), frost(r.index, r.uv), .18) * smoothstep(-.01, .02, within(r.uv));
		vec3 sky = studio(normalize(vec3(d.x * .5 + lean.x * 1.5, .5 - lean.y * 1.5, .7)));
		float edge = .55 + .45 * smoothstep(-.6, .6, lean.x + lean.y);
		return uPaper * .25 + (seen * .8 * kMirror + (sky * .42 + COOL * .022 * edge) * kMetal) * edge;
	}
`,
	},
];
