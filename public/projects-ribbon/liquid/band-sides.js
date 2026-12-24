'use strict';

// Ribbon options 56 to 67: glass down the left and right of the browser (experiment)
// ------------
// The live band runs behind a different glass each time and is seen through it at both sides, while the middle of the
// screen stays clear. Each works out where on screen a spot of glass is really looking (bend, or `to`), then asks the
// band kit for the view from there; SIDE and INWARD (band-options.js) place the glass.

const SIDE_WIDTH = ['kWidth', 'Width of the glass', 30, 220];

const BAND_SIDES = [
	{
		id: 56,
		name: 'Glass edges',
		about: 'The browser is one slab of glass with thick, rounded sides.',
		tile: 1,
		defaults: { kDim: 30 },
		dials: [SIDE_WIDTH],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float b = clamp(1. - INWARD(q) / (1. + .4 * abs(uSlosh)), 0., 1.), s = sign(q.x);
		if (b <= 0.) { hit = LIVE; return room(q); }
		// Hardly at all where the curve starts, then right back into the page at the rim
		vec2 bend = vec2(-s * SIDE * 2.1 * b * b * b, -q.y * .12 * b * b);
		hit = b > .2 ? aim(q + bend * kBend) : LIVE;
		float lean = b / sqrt(1.03 - b * b);
		vec3 colour = through(q, bend) * mix(1., .6, b * b * b * b);
		colour += gloss(vec2(s * lean * .8, q.y * .25)) * (.05 + .75 * b * b);
		return colour + LAMP * (smoothstep(.06, 0., abs(b - .03)) * .035 + smoothstep(.965, 1., b) * .3) * kShine;
	}
`,
	},
	{
		id: 57,
		name: 'Fluted sides',
		about: 'Reeded glass at both sides, clearing towards the middle.',
		tile: 1,
		defaults: { kDim: 30 },
		dials: [SIDE_WIDTH, ['kFlute', 'Flute size', 40, 300]],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), amount = smoothstep(1.35, .45, INWARD(q)), flute = SIDE * .15 * kFlute;
		if (amount <= 0.) { hit = LIVE; return room(q); }
		float f = -s * (fract((WIDE - abs(q.x)) / flute) * 2. - 1.);
		vec2 bend = vec2(-f * flute * (2.2 + 2.6 * uSpeed) * amount, 0.);
		hit = amount > .2 ? aim(q + bend * kBend) : LIVE;
		float rim = f * f * f * f;
		vec3 colour = through(q, bend) * (1. - .55 * amount * rim * rim);
		return colour + gloss(vec2(f * 1.5, q.y * .2 + .12)) * amount * (.1 + .35 * rim);
	}
`,
	},
	{
		id: 58,
		name: 'Glass columns',
		about: 'A solid twisted glass column stands at each side and turns the band inside out.',
		tile: 1,
		defaults: { kDim: 25 },
		dials: [SIDE_WIDTH, ['kTwist', 'Twist', 0, 300]],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), r = SIDE * .56, c = WIDE - r * 1.12, f = (abs(q.x) - c) / r;
		if (abs(f) >= 1.) { hit = LIVE; return room(q) * (1. - .55 * exp(-(abs(f) - 1.) * 4.)); }
		float z = sqrt(1. - f * f), thread = sin((q.y * 2.2 - s * uPosition * 2.4 - uSlosh * .5 + asin(f) * .55 * s) * 5.);
		// A column is a strong lens: left and right change places
		vec2 to = vec2(s * (c - f * r * 2.9 - r * .4), q.y * mix(1.25, 1., z)) + vec2(cos(asin(f)) * thread * .035 * s, thread * .05 * z) * kTwist;
		hit = aim(q + (to - q) * kBend);
		vec3 colour = parted(q + (to - q) * kBend, vec2(-s * f * r * .16, thread * .008)) * mix(.25, 1.05, sqrt(z));
		vec2 lean = vec2(s * f, thread * .22 * kTwist * z) / max(z, .12);
		colour += gloss(lean * .9) * (.2 + .6 * (1. - z)) + LAMP * smoothstep(.9, 1., thread) * z * .1 * kShine * kTwist;
		return colour + LAMP * smoothstep(.16, .02, z) * .25 * kShine;
	}
`,
	},
	{
		id: 59,
		name: 'Prisms',
		about: 'A prism each side splits the band into its colours and throws them across the wall.',
		tile: 1,
		pixels: 3.4e6,
		defaults: { kDim: 20 },
		dials: [SIDE_WIDTH, ['kFan', 'Light on the wall', 0, 300]],
		body: `
	vec3 hue(float w) { return clamp(1.5 - abs(w * 4. - vec3(1., 2., 3.)), 0., 1.); }
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), e = INWARD(q) + q.y * .16;
		if (e > 1.) {
			hit = LIVE;
			float x = e - 1., t = (q.y * 1.1 + .42 + x * .5 + uSlosh * .15) / (.05 + x * .32);
			return room(q) + hue(t) * step(0., t) * step(t, 1.) * exp(-x * .75) * smoothstep(0., .08, x) * .34 * kFan * kSplit;
		}
		// Two faces meeting in a ridge, each sending the light its own way
		float ridge = .52 - q.y * .1, face = step(e, ridge);
		vec2 bend = vec2(-s, .16) * SIDE * mix(.75, 1.7, face) * (1. + .25 * uSlosh);
		hit = aim(q + bend * kBend);
		vec3 sum = vec3(0.);
		float jitter = hash(gl_FragCoord.xy + fract(uTime));
		for (int i = 0; i < 7; i++) {
			float w = (float(i) + jitter) / 7.;
			sum += room(q + bend * kBend * (1. + (w - .5) * .5 * kSplit)) * hue(w);
		}
		vec3 colour = sum / 3.3 * mix(.95, .75, face) + gloss(vec2(s * mix(-.5, .75, face), .3 + q.y * .5)) * .35;
		return colour + LAMP * (smoothstep(.014, 0., abs(e - ridge)) * .5 + smoothstep(.02, 0., 1. - e) * .4) * kShine;
	}
`,
	},
	{
		id: 60,
		name: 'Glass blocks',
		about: 'Walls of glass brick close in from both sides as you scroll.',
		tile: 1,
		defaults: { kDim: 25 },
		dials: [SIDE_WIDTH, ['kBlock', 'Block size', 40, 220], ['kClose', 'Closing in on scroll', 0, 250]],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), size = min(SIDE * .46, .34) * kBlock;
		vec2 g = vec2((WIDE - abs(q.x)) / size, q.y / size + .5), id = floor(g), l = fract(g) * 2. - 1.;
		l.x *= -s;
		float key = hash(id + s * 40.), rows = SIDE / size;
		float reach = rows - .6 + hash(vec2(id.y, s)) * 1.1 + uSpeed * (.6 + 2.6 * key) * kClose;
		if (id.x + .5 > reach) { hit = LIVE; return room(q) * (1. - .35 * smoothstep(1., 0., g.x - ceil(reach - .5))); }
		vec2 pillow = l * l * l * l * l, wave = rolling(q * 5. + id * 3., 0.) * .012;
		vec2 bend = -(l * .78 + pillow * .7) * size + wave;
		hit = aim(q + bend * kBend);
		float edge = max(abs(l.x), abs(l.y)), joint = smoothstep(.93, .965, edge);
		vec3 colour = through(q, bend) * (1. - .45 * smoothstep(.6, .95, edge)) + gloss(pillow * 1.3 + wave * 8.) * .4;
		colour += LAMP * smoothstep(.05, 0., abs(edge - .9)) * .12 * kShine;
		return mix(colour, uPaper * .55 + LAMP * .02, joint);
	}
`,
	},
	{
		id: 61,
		name: 'Cut crystal',
		about: 'The sides are cut in facets, and every one shows a different piece of the band.',
		tile: 1,
		defaults: { kDim: 20 },
		dials: [SIDE_WIDTH, ['kFacet', 'Facet size', 40, 300], ['kTurn', 'Turn on scroll', 0, 300]],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), size = min(SIDE * .5, .36) * kFacet;
		// A grid of triangles, leaning so that its lines are not level
		mat2 lay = mat2(1., .32, -.45, .9);
		vec2 g = lay * vec2(WIDE - abs(q.x), q.y) / size + s * 7., id = floor(g), l = fract(g);
		float upper = step(l.x, l.y), key = hash(id + upper * .37), other = hash(id + upper * .71 + 5.);
		float e = INWARD(q) + (key - .5) * .75;
		if (e > 1.) { hit = LIVE; return room(q); }
		vec2 lean = (vec2(key, other) - .5) * 1.5;
		lean = turn((uPosition * .8 + uSlosh * .5) * kTurn * (other - .3) * 2.) * lean;
		vec2 bend = -lean * SIDE * .85 - vec2(s * SIDE * .45, 0.);
		hit = aim(q + bend * kBend);
		float edge = min(min(min(l.x, l.y), min(1. - l.x, 1. - l.y)), abs(l.x - l.y) * .7);
		vec3 colour = through(q, bend) * (.72 + .5 * other) + gloss(lean * .9 + vec2(l.x - .5, l.y - .3) * .7) * .42;
		return colour + LAMP * smoothstep(.028, 0., edge) * (.12 + .4 * key) * kShine;
	}
`,
	},
	{
		id: 62,
		name: 'Liquid edges',
		about: 'Water clings to both sides, swells as you scroll and lets go of drops.',
		tile: 1,
		defaults: { kDim: 25 },
		dials: [SIDE_WIDTH, ['kDrops', 'Drops', 0, 250], ['kSwell', 'Swell on scroll', 0, 300]],
		body: `
	// How far inside the water a point is; below 0 is dry
	float wet(vec2 q) {
		float s = sign(q.x), e = WIDE - abs(q.x), y = q.y + uPosition * .8 * s, body = SIDE * (.22 + .5 * noise(vec2(y * 1.6, s * 5. + uTime * .16)) + (.35 * uSpeed + .12 * abs(uSlosh)) * kSwell);
		float away2 = e - body;
		for (int i = 0; i < 4; i++) {
			float k = float(i), at = mod(k * .73 + s * .4 + uPosition * .8 * s + uTime * .02 * (k + 1.), 2.8) - 1.4;
			vec2 mid = vec2(SIDE * (.62 + .22 * sin(k * 2.4 + uTime * .35 + s)), at);
			away2 = melt(away2, length(vec2(e, q.y) - mid) - SIDE * (.1 + .055 * k) * kDrops, SIDE * .42);
		}
		return -away2;
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here(), e = vec2(.008, 0.);
		float deep = wet(q);
		if (deep < 0.) { hit = LIVE; return room(q) * (1. - .3 * exp(deep * 14.)); }
		vec2 out2 = -vec2(wet(q + e.xy) - wet(q - e.xy), wet(q + e.yx) - wet(q - e.yx)) / .016;
		float k = clamp(1. - deep / (SIDE * .42), 0., 1.), slope = k * k;
		vec2 bend = -out2 * slope * SIDE * 1.15 + vec2(-sign(q.x) * SIDE * .3 * (1. - k), 0.);
		hit = aim(q + bend * kBend);
		vec3 colour = through(q, bend) * (1. - .3 * slope) + gloss(out2 * slope * 2.) * (.35 + .5 * slope);
		return colour + LAMP * smoothstep(.012, 0., deep) * .3 * kShine;
	}
`,
	},
	{
		id: 63,
		name: 'Mirror walls',
		about: 'Mirrors down both sides pass the band back and forth between them.',
		tile: 1,
		defaults: { kDim: 0 },
		dials: [SIDE_WIDTH, ['kPanel', 'Panel width', 40, 300], ['kFade', 'Darker each time', 0, 250]],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), c = WIDE - SIDE, u = (abs(q.x) - c) / (SIDE * .34 * kPanel);
		if (u < 0.) { hit = LIVE; return room(q); }
		float n = floor(u), f = fract(u), odd = mod(n, 2.);
		// Each panel shows the last one's view the other way round, a little smaller and further off
		vec2 to = vec2(s * (c - mix(f, 1. - f, odd) * SIDE * (.95 + .2 * uSlosh)), q.y * (1. + (n + f) * .13));
		hit = aim(to);
		vec3 colour = room(to) * pow(mix(1., .72, min(1., kFade)), (n + 1.) * max(1., kFade)) * mix(vec3(1.), COOL * 1.1, .12);
		colour += gloss(vec2(s * (.35 + .3 * odd), q.y * .3)) * .1;
		return colour + LAMP * smoothstep(.022, 0., min(f, 1. - f) / kPanel) * .35 * kShine;
	}
`,
	},
	{
		id: 64,
		name: 'Rolled edges',
		about: 'The screen rolls away at both sides, and the band runs over the edge.',
		tile: 1,
		defaults: { kDim: 0 },
		dials: [SIDE_WIDTH, ['kRoll', 'How far it rolls', 0, 250]],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), b = clamp(1. - INWARD(q) / (1. + .3 * uSpeed), 0., .985);
		if (b <= 0.) { hit = LIVE; return room(q); }
		// Round a cylinder: the same width of band in less and less width of screen
		float over = b / sqrt(1. - b * b) - b;
		vec2 bend = vec2(s * SIDE * over * .8 * kRoll, q.y * b * b * .12);
		hit = b > .25 ? aim(q + bend * kBend) : LIVE;
		vec3 colour = through(q, bend) * (1. - pow(b, 7.) * .92);
		float line = exp(-pow((b - .74 - uSlosh * .08) * 11., 2.));
		return colour + LAMP * line * (.09 + .05 * smoothstep(-1., 1., q.y)) * kShine + gloss(vec2(s * b * 1.1, q.y * .2)) * b * .18;
	}
`,
	},
	{
		id: 65,
		name: 'Stacked panes',
		about: 'Sheets of glass overlap at the sides, and each one shifts the view a step further.',
		tile: 1,
		defaults: { kDim: 25 },
		dials: [SIDE_WIDTH, ['kStep', 'Shift in each sheet', 0, 300], ['kSlide', 'Slide on scroll', 0, 300]],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), e = INWARD(q), total = 0., rim = 0., lit = 1., shade = 0.;
		for (int i = 0; i < 6; i++) {
			float k = float(i), border = 1.12 - k * .18 + uSlosh * s * (.05 + .035 * k) * kSlide + q.y * (mod(k, 2.) < .5 ? .05 : -.07);
			float on = step(e, border);
			total += on * (mod(k, 3.) < 1.5 ? 1. : -1.4);
			rim += smoothstep(.012, 0., abs(e - border)) * (1.2 - .12 * k);
			shade += step(border, e) * exp(-(e - border) * 16.) * .16;
			lit *= 1. - on * .045;
		}
		vec2 bend = vec2(-s * total * SIDE * .2, total * .035) * kStep;
		hit = e < 1.2 ? aim(q + bend * kBend) : LIVE;
		if (e > 1.6) return room(q);
		vec3 colour = through(q, bend) * lit * (1. - shade);
		return colour + (COOL * .6 + LAMP * .4) * rim * .34 * kShine + gloss(vec2(s * .4, q.y * .5 + total * .1)) * .12 * (1. - lit) * 4.;
	}
`,
	},
	{
		id: 66,
		name: 'Frosted doors',
		about: 'Etched glass doors slide shut while you scroll and open on the next project.',
		tile: 1,
		defaults: { kDim: 20, kWidth: 80 },
		dials: [SIDE_WIDTH, ['kClose', 'Closing on scroll', 0, 150], ['kGrain', 'Blur of the glass', 0, 300], ['kFrosted', 'White in the glass', 0, 400]],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), edge = SIDE + (WIDE - SIDE) * smoothstep(0., .85, uSpeed * kClose) * .985, x = WIDE - abs(q.x);
		if (x > edge) { hit = LIVE; return room(q) * (1. - .45 * exp(-(x - edge) * 9.)); }
		// Etched glass scatters the view: a few looks in random directions, wider the further from the door's edge. The
		// grain belongs to the door, so it slides with it.
		vec2 on = vec2(s * (x - edge), q.y), grain = floor(on * uView.y * .5 / max(1., uView.y / 900.)), lean = rolling(on * vec2(1.1, .8), 0.) * .06;
		float wide = (.05 + .1 * smoothstep(0., SIDE, edge - x)) * kGrain;
		vec2 bend = vec2(s * SIDE * .12, 0.) - lean;
		hit = aim(q + bend * kBend);
		vec3 colour = vec3(0.);
		for (int i = 0; i < 6; i++) {
			float k = float(i), way = hash(grain + k * 7.3) * 6.2832, far = sqrt(hash(grain + k * 3.1 + 40.)) * wide;
			colour += room(q + bend * kBend + vec2(cos(way), sin(way)) * far);
		}
		colour = colour / 6. * .9 + LAMP * (.022 + .02 * hash(grain)) * kFrosted + gloss(vec2(s * .25, q.y * .35 + .1) + lean * 3.) * .1;
		// Its polished edge, and the bar you would pull
		float rail = smoothstep(.02, .008, abs(edge - x - .012)), bar = smoothstep(.012, .004, abs(edge - x - .085)) * smoothstep(.3, .28, abs(q.y));
		return colour + LAMP * (rail * .35 + bar * .6) * kShine;
	}
`,
	},
	{
		id: 67,
		name: 'Crystal balls',
		about: 'Two great glass balls at the sides hold the whole band upside down.',
		tile: 1,
		defaults: { kDim: 10 },
		dials: [SIDE_WIDTH, ['kFloat', 'Bob on scroll', 0, 300]],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		float s = sign(q.x), r = min(SIDE * 1.02, .8);
		vec2 c = vec2(s * (WIDE - r * .72), (.05 * sin(uTime * .5 + s) + uSlosh * .22 * s) * kFloat), v = (q - c) / r;
		float l = length(v);
		if (l >= 1.) { hit = LIVE; return room(q) * (1. - .6 * exp(-(l - 1.) * 5.)); }
		float z = sqrt(1. - l * l);
		vec2 to = vec2(c.x * .52, 0.) - v * r * (1.55 + 1.6 * pow(l, 5.));
		hit = aim(q + (to - q) * kBend);
		vec3 colour = parted(q + (to - q) * kBend, -v * l * l * r * .12) * mix(.2, 1.1, smoothstep(0., .55, z));
		colour += gloss(v / max(z, .1) * .85) * (.22 + .55 * (1. - z));
		return colour + LAMP * (smoothstep(.2, .03, z) * .3 + pow(max(0., 1. - length(v - vec2(-.38, .48)) * 3.2), 3.) * .7) * kShine;
	}
`,
	},
];
