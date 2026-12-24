'use strict';

// Ribbon options 51 to 55 and 68 to 74: the three liked best, mixed, and more with code (experiment)
// ------------
// On the band kit (LIQUID_BAND in band-options.js). `hit` is only given where a spot shows something other than the live
// ribbon would.

const BAND_FLAT = { vertical: 0, stacked: 0 };

// The band with two more behind it, higher up, all standing on the floor. `under` sees them from below, reflected.
const bandLayers = coded => `
	vec4 layer(vec2 d, float near, float level, float go, float shift, float under) {
		vec3 m = meet(d, near);
		float y = d.y * m.z;
		if (under > .5) y = -2.07 * HALF - y;
		Spot s = spotAt(m.x / uPitch * (1. - near * .05) + .5 + uPosition * go + shift, y / HALF - level);
		float back = -near, far = step(.1, back), on = smoothstep(0., pixelAt(m.z) * 1.5 + back * .012 * kSoft, within(s.uv));
		s.band = far;
		vec3 clear = far > .5 ? mix(photo(s.index, s.uv), frost(s.index, s.uv), clamp((.4 + back * .1) * kSoft, 0., 1.)) : printed(s, m.z).rgb;
		${coded ? 'vec3 code = coded(s, 1. + back * .22); clear = far > .5 ? code * 1.5 : mix(clear, code, max(under, loosen(s, abs(m.x / uPitch), 1.)));' : ''}
		return vec4(clear * mix(1., .62 * kEcho / (1. + back * .12), far), on);
	}
	vec3 layers(vec2 d, float under) {
		vec3 colour = uPaper * .5;
		vec4 a = layer(d, -5.4 * kApart, 5.8, .4, .37 + uTime * .01, under), b = layer(d, -2.6 * kApart, 2.6, -.7, .2 - uTime * .014, under), c = layer(d, 0., 0., 1., 0., under);
		colour = mix(colour, a.rgb, a.a);
		colour = mix(colour, b.rgb, b.a);
		return mix(colour, c.rgb, c.a);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 look = (uPointer.xy - .5) * uPointer.z * .03, d = ray(here());
		vec3 m = meet(d, 0.);
		vec2 floorAt = stone(d, m.z);
		if (floorAt.x < 0.) return layers(d, 0.);
		vec2 wave = rolling(vec2(d.x * floorAt.y, floorAt.y) * vec2(1.3, .8), uTime * .5) * (.006 + .012 * uSpeed) * kWet;
		return granite(d, floorAt.y) + layers(d + wave * (.3 + floorAt.x * .3), 1.) * mix(.45, .95, exp(-floorAt.x * .75)) * exp(-floorAt.x * .1) * kMirror;
	}
`;

const BAND_MIXES = [
	{
		id: 51,
		name: 'Code floor',
		about: 'Code band on the polished floor: the reflection never leaves the code.',
		layout: BAND_FLAT,
		tint: '#619eff',
		without: ['kBlur'],
		dials: [
			['kFront', 'Clear in front', 0, 250],
			['kMirror', 'Reflection', 0, 200],
			['kWet', 'Water', 0, 500],
			['kRain', 'Rain on the wall', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec2 floorAt = stone(d, m.z);
		if (floorAt.x > 0.) {
			vec2 wave = rolling(vec2(d.x * floorAt.y, floorAt.y) * vec2(1.3, .8), uTime * .5) * (.008 + .016 * uSpeed) * kWet * (.4 + floorAt.x);
			Spot r = spotOn(m.x + wave.x * .5, FLIPPED(m.y) + wave.y * 1.5);
			vec3 seen = coded(r, 1.) * 1.7 * smoothstep(0., .02, within(r.uv)) * mix(1., .45, clamp(turned * .5, 0., 1.));
			return granite(d, floorAt.y) + seen * mix(.5, 1., exp(-floorAt.x * .75)) * exp(-floorAt.x * .1) * kMirror;
		}
		vec3 behind = uPaper * .7 + spill(m.x, m.y) * .12 + rain(sheet(m)) * .6 * kRain * smoothstep(1.02, 1.5, m.y);
		return mix(behind, mix(pic.rgb, coded(s, 1.), loosen(s, turned, 1.)), pic.a);
	}
`,
	},
	{
		id: 52,
		name: 'Code echo',
		about: 'The band in front stays clear; the ones behind it are only code.',
		layout: { stacked: 0 },
		tint: '#619eff',
		defaults: { kFront: 260 },
		dials: [
			['kEcho', 'Bands behind', 0, 250],
			['kApart', 'Distance', 50, 200],
			['kParallax', 'Follow the pointer', 0, 400],
			['kFront', 'Clear in front', 0, 400],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec2 look = (uPointer.xy - .5) * uPointer.z * .07 * kParallax;
		if (uVertical > .5) look = look.yx;
		vec3 colour = uPaper * .5;
		for (int i = 3; i >= 1; i--) {
			float deep = float(i), side = d.y < 0. ? -1. : 1., near = -2.3 * deep * kApart;
			vec3 far = meet(d + look * deep, near);
			float level = deep < 1.5 ? 2.45 : deep < 2.5 ? 4.9 : 7.6;
			Spot e = spotAt(far.x / uPitch * 1.25 - uPosition * (.75 / deep) * side + deep * .37 + side * .21 + uTime * .012 * side, far.y - side * level);
			e.band = side * deep;
			colour = mix(colour, coded(e, .8 + deep * .35) * 1.5 * kEcho / (.6 + deep * .55), smoothstep(-.01, .02, within(e.uv)));
		}
		colour *= 1. - .75 * exp(-max(0., abs(m.y) - 1.) * 3.4);
		return mix(colour, mix(pic.rgb, coded(s, 1.), loosen(s, turned, 1.)), pic.a);
	}
`,
	},
	{
		id: 53,
		name: 'Echo floor',
		about: 'Echo and Polished floor together: three bands and all of them in the stone.',
		layout: BAND_FLAT,
		dials: [
			['kEcho', 'Bands behind', 0, 200],
			['kApart', 'Distance', 50, 200],
			['kSoft', 'Out of focus', 0, 200],
			['kMirror', 'Reflection', 0, 130],
			['kWet', 'Water', 0, 500],
		],
		body: bandLayers(false),
	},
	{
		id: 54,
		name: 'All three',
		about: 'Code band, Echo and Polished floor in one.',
		layout: BAND_FLAT,
		tint: '#619eff',
		without: ['kBlur'],
		dials: [
			['kFront', 'Clear in front', 0, 250],
			['kEcho', 'Bands behind', 0, 250],
			['kApart', 'Distance', 50, 200],
			['kSoft', 'Soft edges', 0, 200],
			['kMirror', 'Reflection', 0, 200],
			['kWet', 'Water', 0, 500],
		],
		body: bandLayers(true),
	},
	{
		id: 55,
		name: 'Floor of letters',
		about: 'The floor is laid in letters that light up with whatever stands on it.',
		layout: BAND_FLAT,
		tint: '#619eff',
		dials: [
			['kGlyph', 'Letter size', 50, 300],
			['kMirror', 'Brightness', 0, 250],
			['kRing', 'Rings of light', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec2 floorAt = stone(d, m.z);
		if (floorAt.x < 0.) return mix(uPaper * .7 + spill(m.x, m.y) * .2, pic.rgb, pic.a);
		vec2 size = vec2(.1, .15) * kGlyph, world = vec2(d.x * floorAt.y, floorAt.y), grid = world / size, id = floor(grid), mid = (id + .5) * size, l = fract(grid);
		// What the middle of this letter's tile mirrors
		vec3 to = meet(vec2(mid.x, -1.035 * HALF) / mid.y, 0.);
		Spot r = spotOn(to.x, FLIPPED(to.y));
		vec3 lit = mix(photo(r.index, r.uv), frost(r.index, r.uv), .4) * step(0., within(r.uv)) * exp(-max(0., to.z - mid.y) * .12);
		float ring = pow(.5 + .5 * sin(length(mid - vec2(0., uBand.y)) * 2.6 - uTime * 1.6 - uPosition * 6.), 8.) * (.35 + uSpeed) * kRing;
		float mark = letter(r.index, id.x - id.y * 5. + floor(uTime * 3. * hash(id)) * step(.8, hash(id + 4.)), vec2(l.x, 1. - l.y));
		return uPaper * .4 + lit * (.16 + 2.9 * mark) * kMirror + COOL * mark * (.05 + .45 * ring);
	}
`,
	},
];

const BAND_CODE = [
	{
		id: 68,
		name: 'Typed',
		about: 'Each project types itself in as it reaches the front.',
		tint: '#619eff',
		defaults: { kDim: 40 },
		dials: [
			['kGlyph', 'Letter size', 60, 300],
			['kPace', 'Typing speed', 50, 250],
			['kFaint', 'Code still to come', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float size = 1.5 * kGlyph, done = clamp((1. - away(s)) * 1.25 * kPace, 0., 1.);
		vec2 n = lettersOf(size), id = floor(s.uv * n);
		float at = (id.y * n.x + id.x) / (n.x * n.y), typed = step(at, done), head = floor(done * n.x * n.y);
		vec3 code = coded(s, size) * .75 * kFaint;
		// The last letters in are still settling, behind a blinking cursor
		float fresh = smoothstep(.06, 0., done - at) * typed * step(done, .999);
		vec3 face = mix(code, mix(pic.rgb, coded(s, size) * 2., fresh), typed);
		float cursor = step(abs(id.y * n.x + id.x - head), .5) * step(done, .999) * step(.001, done);
		face = mix(face, COOL * 1.6, cursor);
		return mix(wall(m), face, pic.a);
	}
`,
	},
	{
		id: 69,
		name: 'Growing type',
		about: 'The further round the band, the bigger the letters it is made of.',
		tint: '#619eff',
		defaults: { kDim: 60 },
		without: ['kBlur'],
		dials: [
			['kFront', 'Clear in front', 0, 300],
			['kGrow', 'How fast they grow', 0, 250],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float far = max(0., turned - .5 * kFront + uSpeed * .9), size = pow(1.75, floor(far * 2.6 * kGrow + .35));
		vec3 code = coded(s, size) * 1.25;
		float gone = smoothstep(0., .1, far + (hash(floor(s.uv * lettersOf(1.)) + s.slide) - .5) * .16);
		return mix(uPaper * .8 + spill(m.x, m.y) * .16, mix(pic.rgb, code, gone), pic.a);
	}
`,
	},
	{
		id: 70,
		name: 'Blown letters',
		about: 'Scrolling blows the picture off the band as letters.',
		layout: { stacked: 0 },
		dials: [
			['kGlyph', 'Letter size', 60, 250],
			['kWind', 'Wind', 0, 250],
			['kMany', 'How many', 0, 250],
			['kIdle', 'Drift when still', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec2 at = sheet(m), size = vec2(.06, .068) * kGlyph, way = vec2(uSlosh < 0. ? 1. : -1., 0.);
		float blow = min(1., uSpeed + abs(uSlosh) * .5 + .16 * kIdle);
		vec3 colour = mix(wall(m), pic.rgb, pic.a);
		vec2 swirl = vec2(noise(at * .8 + uTime * .2), noise(at * .8 + 9. - uTime * .17)) - .5;
		for (int i = 1; i < 14; i++) {
			float t = float(i) / 14., up = at.y > 0. ? 1. : -1.;
			// Back along the wind to where a letter here would have set off from
			vec2 from = at - (way * t * 1.5 * blow + vec2(0., up * t * .85) + swirl * t * .9) * kWind, id = floor(from / size), l = fract(from / size);
			Spot o = onSheet((id + .5) * size);
			float luck = hash(id + 3.), age = fract(luck * 7. + uTime * .35);
			if (within(o.uv) < 0. || abs(age - t) > .045 || hash(id + 11.) > .55 * kMany * blow) continue;
			float mark = letter(o.index, floor(luck * 16.), vec2(l.x, 1. - l.y));
			colour = mix(colour, photo(o.index, o.uv) * 2. + COOL * .3, mark * (1. - t * t));
		}
		return colour;
	}
`,
	},
	{
		id: 71,
		name: 'Barcode',
		about: 'The sides collapse into bars that shoot out as you scroll.',
		layout: { stacked: 0 },
		defaults: { kDim: 50 },
		without: ['kBlur'],
		dials: [
			['kBars', 'Number of bars', 30, 250],
			['kFront', 'Clear in front', 0, 250],
			['kReach', 'Reach', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float n = floor(74. * kBars), bar = floor(s.uv.x * n), luck = hash(bar + s.slide * 13.), across = abs(uVertical > .5 ? fract(s.uv.y) - .5 : m.y * .5) * 2.;
		vec3 ink = photo(s.index, vec2((bar + .5) / n, .3 + .4 * luck)) * mix(1., .55, clamp(turned * .4 * kDim, 0., 1.));
		float thick = .3 + .65 * smoothstep(.02, .5, luma(ink)), line = smoothstep(thick, thick - .12, abs(fract(s.uv.x * n) * 2. - 1.));
		vec3 bars = ink * 1.5 * line + LAMP * line * .025;
		float loose = smoothstep(0., .1, turned - .46 * kFront + (luck - .5) * .35 + uSpeed * .9);
		vec3 colour = mix(wall(m), mix(pic.rgb, bars, loose), pic.a);
		// Past the band's own edges, on the way out
		if (uVertical < .5 && across > 1.) colour += bars * loose * step(across, 1. + (.08 + 1.5 * uSpeed * luck * luck) * kReach) * .8;
		// The number under it
		vec2 digit = vec2(s.uv.x * 1.6, across - 1.12) / vec2(.034, .09);
		if (uVertical < .5 && m.y < 0.) colour += COOL * letter(s.index, floor(digit.x) - 2., vec2(fract(digit.x), digit.y)) * step(2., digit.x) * step(digit.x, 14.) * .5 * loose * (1. - uSpeed);
		return colour;
	}
`,
	},
	{
		id: 72,
		name: 'Circuit',
		about: 'The wall is a circuit board, with the projects as its chips.',
		layout: { stacked: 0 },
		tint: '#619eff',
		dials: [
			['kTrace', 'Brightness of the lines', 0, 300],
			['kPulse', 'Pulses', 0, 300],
			['kLane', 'Spacing', 50, 200],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		// Lines run out from the band, all bending the same way within a bundle
		float x = (m.x / uPitch + uPosition) * mix(1.6, 1., uVertical), h = abs(m.y) * mix(.5, .8, uVertical) - mix(.5, .8, uVertical), lane = .05 * kLane, bundle = lane * 9., up = m.y < 0. ? 40. : 0.;
		float g = floor(x / bundle), jog = .1 + .35 * hash(g + up), dir = hash(g + up + 7.) < .5 ? -1. : 1.;
		float shifted = x - dir * clamp(h - jog, 0., lane * 3.), at = shifted / lane, id = floor(at), off = abs(fract(at) - .5) * lane;
		float near = step(.5, mod(id, 9.)) * step(0., h);
		float end = .16 + .75 * hash(id + up * 3.), px = pixelAt(m.z);
		float line = smoothstep(.0045 + px, .0045, off) * step(h, end), pad = smoothstep(px * 1.5, 0., abs(length(vec2(off, h - end)) - .012) - .004);
		float pulse = exp(-fract(h * .9 - uTime * (.35 + .3 * hash(id)) - uPosition * 1.5 - hash(id + 5.)) * 9.) * kPulse;
		vec3 from = frost(s.index, uVertical > .5 ? vec2(m.y < 0. ? .05 : .95, s.uv.y) : vec2(s.uv.x, m.y < 0. ? .95 : .05));
		vec3 ink = COOL * .16 + from * .5 + (COOL + from) * pulse * (1. + uSpeed * 2.);
		vec3 board = uPaper * .75 + COOL * .012 + spill(m.x, m.y) * .1 + ink * max(line, pad) * near * kTrace * smoothstep(1.7, .1, h) * mix(1., .4, clamp(turned * .5, 0., 1.));
		pic.rgb += COOL * smoothstep(px * 3., px, within(s.uv)) * .4;
		return mix(board, pic.rgb, pic.a);
	}
`,
	},
	{
		id: 73,
		name: 'Glitch',
		about: 'A bad signal: it tears as you scroll and never quite holds at the sides.',
		defaults: { kDim: 60 },
		dials: [
			['kTear', 'Tearing', 0, 300],
			['kSides', 'Trouble at the sides', 0, 300],
			['kLines', 'Scan lines', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here();
		vec3 m = meet(ray(q), 0.);
		float bad = smoothstep(.45, 1.5, abs(m.x / uPitch)) * .3 * kSides, tick = floor(uTime * 11.), power = uSpeed + bad;
		float strip = floor(q.y * 9. + hash(tick) * 5.), thin = floor(q.y * 46.);
		float tear = (hash(vec2(strip, tick)) - .5) * step(.55, hash(vec2(strip, tick + 3.))) * .9 + (hash(vec2(thin, tick)) - .5) * step(.8, hash(vec2(thin, tick + 5.))) * .5;
		tear *= power * uPitch * kTear * .6;
		float split = (.012 + .1 * power * hash(vec2(strip, tick + 9.))) * uPitch * kSplit * step(.02, power);
		Spot s = spotOn(m.x + tear, m.y), a = spotOn(m.x + tear + split, m.y), b = spotOn(m.x + tear - split, m.y);
		// Whole blocks of it freeze
		vec2 block = vec2(16., 10.), id = floor(s.uv * block);
		if (hash(id + tick * .37) < power * .28 * kTear) s.uv = a.uv = b.uv = (id + .5) / block;
		vec4 mid = printed(s, m.z);
		vec3 colour = mix(wall(m), vec3(printed(a, m.z).r, mid.g, printed(b, m.z).b), mid.a);
		colour *= 1. - (.12 + .3 * power) * step(.5, fract(gl_FragCoord.y / 4.)) * kLines * min(1., power * 3. + .15);
		return colour + (hash(gl_FragCoord.xy + uTime) - .5) * .25 * power;
	}
`,
	},
	{
		id: 74,
		name: 'Blueprint',
		about: 'Drawn as a plan at the sides, built in the middle.',
		tint: '#619eff',
		defaults: { kDim: 0 },
		dials: [
			['kFront', 'Built in front', 0, 300],
			['kInk', 'Line strength', 30, 300],
			['kSheet', 'Blue of the paper', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec2 e = vec2(1.6 / 900., 0.) * 1.6, w = sheet(m) + vec2(uVertical > .5 ? 0. : uPosition * 1.6, uVertical > .5 ? uPosition : 0.);
		float gx = luma(photo(s.index, s.uv + e.xy)) - luma(photo(s.index, s.uv - e.xy)), gy = luma(photo(s.index, s.uv + e.yx * 1.6)) - luma(photo(s.index, s.uv - e.yx * 1.6));
		float line = smoothstep(.02, .16, length(vec2(gx, gy)) * kInk);
		vec2 small = abs(fract(w * 10.) - .5), big = abs(fract(w * 2.) - .5);
		float px = pixelAt(m.z), grid = smoothstep(.5 - px * 10., .5, max(small.x, small.y)) * .05 + smoothstep(.5 - px * 2.5, .5, max(big.x, big.y)) * .1;
		vec3 paper = uPaper * .7 + COOL * vec3(.25, .5, .7) * .11 * kSheet, plan = paper + COOL * (grid + line * .95);
		plan += COOL * smoothstep(px * 2.5, px, within(s.uv)) * .8;
		float border = turned - .5 * kFront + uSpeed * .5, built = smoothstep(.012, -.012, border);
		vec3 face = mix(plan, pic.rgb, built) + COOL * exp(-abs(border) * 70.) * .9;
		// The sheet carries on past the drawing, with its measurements
		float out2 = abs(m.y) - 1., tick = smoothstep(px * 2.5, 0., abs(fract((uVertical > .5 ? w.y : w.x) * 10. + .5) - .5) * .1) * step(.06, out2) * step(out2, .06 + .06 * step(.5, fract((uVertical > .5 ? w.y : w.x) * 2.)) + .05);
		return mix(mix(uPaper, paper, .5) + COOL * (grid * .5 + tick * .35), face, pic.a);
	}
`,
	},
];
