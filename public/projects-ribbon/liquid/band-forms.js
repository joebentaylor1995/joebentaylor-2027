'use strict';

// Ribbon options 89 to 100: the live band bent into another shape, or printed and lit another way (experiment)
// ------------
// On the band kit (LIQUID_BAND in band-options.js).

// Follows a ray to a strip that is turned about its own middle line. leaning(a) is how far, a projects round from the
// front (less of it on phones, where the band is much wider than it is far away). Gives (angle, height in half-heights, distance) as meet() does, and the lean in w; height 9 is a miss.
const BAND_LEANING = `
	vec4 lean(vec2 d) {
		float last = 0., lastHigh = 0., lastAngle = 0.;
		for (int i = 0; i < 26; i++) {
			float near = (1. - float(i) / 12.5) * 1.02;
			vec3 m = meet(d, near * HALF);
			float a = leaning(m.x / uPitch) * mix(1., .4, uVertical), off = m.y * sin(a) - near * cos(a), high = m.y * cos(a) + near * sin(a);
			if (i > 0 && off * last <= 0.) {
				float part = last / (last - off + 1e-6), at = mix(lastHigh, high, part);
				if (abs(at) < 1.) return vec4(mix(lastAngle, m.x, part), at, m.z, a);
			}
			last = off;
			lastHigh = high;
			lastAngle = m.x;
		}
		return vec4(0., 9., 0., 0.);
	}
	vec3 leant(vec2 q, inout vec4 hit) {
		vec2 d = ray(q);
		vec3 m = meet(d, 0.);
		vec4 on = lean(d);
		vec3 back = uPaper * .6 + spill(m.x, clamp(m.y, -1.8, 1.8)) * .12;
		if (on.y > 8.) return back;
		Spot s = spotAt(on.x / uPitch + .5 + uPosition, on.y);
		hit = shown(s);
		vec4 pic = printed(s, on.z);
		// Its back is plain and dark; its face catches the light as it turns
		float face = cos(on.w), glint = pow(max(0., 1. - abs(abs(sin(on.w)) - .72) * 2.2), 4.);
		pic.rgb = face > 0. ? pic.rgb * mix(.35, 1., face) : mix(uPaper * 1.6, frost(s.index, s.uv), .2) * (.4 - .6 * face);
		return mix(back, pic.rgb + LAMP * glint * .16 * kShine, pic.a);
	}
`;

const BAND_FORMS = [
	{
		id: 89,
		name: 'Twist',
		about: 'A real ribbon: flat in front, twisting over on itself at both sides.',
		tile: 1,
		layout: { stacked: 0 },
		defaults: { kDim: 40 },
		dials: [
			['kTwist', 'Twist at the sides', -200, 200],
			['kSpin', 'Twist on scroll', 0, 300],
		],
		body: `
	float leaning(float a) { return sign(a) * max(0., abs(a) - .42) * 2.3 * kTwist + uSlosh * (.22 + a * .5) * kSpin; }
	${BAND_LEANING}
	vec3 scene(vec2 p, inout vec4 hit) { return leant(here(), hit); }
`,
	},
	{
		id: 90,
		name: 'Banked',
		about: 'The band leans into the scroll like a track, and rights itself.',
		tile: 1,
		layout: { stacked: 0 },
		defaults: { kDim: 60 },
		dials: [
			['kBank', 'Lean on scroll', 0, 250],
			['kSides', 'Lean at the sides', -200, 200],
			['kRoll', 'Camera roll', 0, 300],
		],
		body: `
	float leaning(float a) { return -abs(uSlosh) * .85 * kBank - min(1.1, a * a * .36) * kSides; }
	${BAND_LEANING}
	vec3 scene(vec2 p, inout vec4 hit) { return leant(here() * turn(uSlosh * .11 * kRoll), hit); }
`,
	},
	{
		id: 91,
		name: 'Sliced',
		about: 'Cut lengthways: the strips race each other and line up when you stop.',
		tile: 1,
		dials: [
			['kSlices', 'Number of strips', 30, 300],
			['kRace', 'Spread on scroll', 0, 300],
			['kSides', 'Spread at the sides', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float n = max(2., floor(7. * kSlices + .5)), high = (m.y - s.band * 2.08) * .5 + .5, strip = floor(high * n), luck = hash(strip + 3.) * 2. - 1.;
		float a = m.x / uPitch, drift = uSlosh * luck * .42 * kRace + sign(a) * pow(max(0., abs(a) - .52), 2.) * luck * .5 * kSides;
		float loose = min(1., abs(uSlosh) * .5 + max(0., abs(a) - .5) * .5);
		Spot c = spotOn(m.x + drift * uPitch, m.y);
		hit = shown(c);
		pic = printed(c, m.z);
		// Each strip lies a little above or below the next, so a shadow falls between them
		float l = fract(high * n), edge = min(l, 1. - l);
		pic.rgb *= (1. - .22 * loose * (luck * .5 + .5)) * mix(1., smoothstep(0., .16, l), loose * .8);
		pic.a *= mix(1., smoothstep(.012, .03, edge), min(1., loose * 1.5));
		return mix(wall(m) * mix(1., .6, pic.a), pic.rgb, pic.a);
	}
`,
	},
	{
		id: 92,
		name: 'Billboard',
		about: 'The band stands still and its slats turn over to the next project, like a roadside sign.',
		tile: 1,
		without: ['kBlur'],
		dials: [
			['kSlats', 'Number of slats', 30, 300],
			['kWave', 'Delay across', 0, 170],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float first = floor(uPosition), a = m.x / uPitch + .5, cell = floor(a), x = a - cell, n = floor(18. * kSlats + .5), slat = floor(x * n), l = fract(x * n);
		// One slat after another, left to right, between one project and the next
		float late = (slat / n + clamp(cell * .25, -.5, .5) * .6 - .5) * .5 * kWave, go = smoothstep(.32, .68, uPosition - first - late), th = go * 1.5708;
		// A turning slat shows some of this face and some of the next one
		float wide = cos(th), next = sin(th), split = wide / (wide + next), show = step(split, l);
		float inside = show > .5 ? (l - split) / max(1. - split, .001) : l / max(split, .001);
		Spot b = s;
		float level = s.band;
		b.slide = first + cell + show;
		b.index = level == 0. ? b.slide : uCount - 1. - b.slide;
		float at = (slat + clamp(inside, 0., 1.)) / n;
		b.uv = uVertical > .5 ? vec2(s.uv.x, 1. - at) : vec2(at, s.uv.y);
		hit = shown(b);
		vec2 frame = uVertical > .5 ? vec2(s.uv.x, 1. - x) : vec2(x, s.uv.y);
		float lit = mix(1., .3, clamp(smoothstep(.25, 1.7, abs(a - .5) + abs(level)) * kDim, 0., 1.)), face = show > .5 ? next : wide;
		vec3 colour = photo(b.index, b.uv) * lit * mix(.25, 1., face) + LAMP * pow(max(0., 1. - abs(face - .8) * 5.), 2.) * step(.02, go) * step(go, .98) * .1 * kShine;
		float gap = smoothstep(0., .07, min(l, 1. - l)), turning = sin(go * 3.1416);
		colour *= mix(1., gap, .25 + .6 * turning);
		return mix(wall(m), colour, smoothstep(0., pixelAt(m.z) * 1.5, within(frame)));
	}
`,
	},
	{
		id: 93,
		name: 'Elastic',
		about: 'The band is rubber: it stretches thin while you pull, then twangs back.',
		tile: 1,
		dials: [
			['kStretch', 'Stretch', 0, 250],
			['kTwang', 'Twang', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 q = here(), d = ray(q);
		vec3 m = meet(d, 0.);
		float pull = abs(uSlosh), a = m.x / uPitch, mid = exp(-a * a * .9), stretch = 1. + pull * .62 * mid * kStretch;
		float level = spotOn(m.x, m.y).band * 2.08, high = m.y - level;
		high = high * (1. + pull * .34 * mid * kStretch) + sin(a * 5.5 - uTime * 21.) * .07 * min(1., pull) * kTwang * (1. - .5 * mid);
		// Its edges are held back by the air, so the pictures bow
		Spot s = spotOn((a / stretch + uSlosh * .1 * high * high * kStretch) * uPitch, level + clamp(high, -1.04, 1.04));
		hit = shown(s);
		vec4 pic = printed(s, m.z);
		float strain = pull * mid * kStretch;
		pic.rgb = pic.rgb * (1. - .12 * strain) + LAMP * smoothstep(.55, 0., abs(high - .55)) * .07 * min(1.5, strain) * kShine;
		return mix(wall(m), pic.rgb, pic.a);
	}
`,
	},
	{
		id: 94,
		name: 'Darkroom',
		about: 'Prints pegged on a line in red light, developing as they come round.',
		tile: 1,
		layout: BAND_FLAT,
		without: ['kGap', 'kRound', 'kDim', 'kBlur'],
		dials: [
			['kSwing', 'Swing on scroll', 0, 300],
			['kSafe', 'Red light', 0, 200],
			['kFront', 'Developed in front', 30, 250],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 d = ray(here());
		vec3 m = meet(d, 0.);
		float along = m.x / uPitch + .5 + uPosition, near = floor(along), px = pixelAt(m.z);
		const vec3 SAFE = vec3(1., .13, .07);
		vec3 colour = uPaper * .5 + SAFE * .055 * kSafe * exp(-abs(m.y - .4) * .5);
		vec2 at = vec2(along * 1.6, m.y * .5);
		// The line they hang from, sagging between the pegs
		float sag = .56 - .02 * sin(fract(along) * 3.1416) + .012 * uSlosh * sin(along * 3.1416);
		colour = mix(colour, SAFE * .3 * kSafe + .03, smoothstep(px * 2.4, px * .8, abs(at.y - sag)));
		for (int i = -1; i < 2; i++) {
			float slide = near + float(i), luck = hash(slide * 1.7);
			vec2 l = turn(uSlosh * (.13 + .07 * luck) * kSwing + sin(uTime * (.7 + luck * .4) + slide * 2.) * .008) * (at - vec2((slide + .5) * 1.6, .55)) + vec2(0., .55);
			float sheet2 = -box(l, vec2(.745, .5), .006), image = -box(l, vec2(.705, .4406), .002);
			vec2 uv = vec2(l.x / 1.41 + .5, .5 - l.y / .8812);
			colour *= 1. - .5 * smoothstep(-.07, .02, -box(l + vec2(-.025, .035), vec2(.745, .5), .02)) * step(sheet2, 0.);
			if (sheet2 > 0.) hit = answer(slide, uv);
			// Blank paper, then the shadows come up, then the rest
			float far = abs(slide - uPosition) / kFront, done = smoothstep(1.75, .25, far), white = smoothstep(.7, .2, far) + (1. - min(1., kSafe));
			vec3 ink = photo(slide, uv), light = mix(SAFE * .62 * kSafe, vec3(1.), clamp(white, 0., 1.));
			float up = smoothstep(0., .55, done * 1.5 - luma(ink) * .7 - noise(uv * 5. + slide) * .25);
			vec3 print = mix(vec3(.86), mix(vec3(luma(ink)), ink, clamp(white, 0., 1.)), smoothstep(0., px, image) * up) * light * mix(1., .97 + .3 * l.y, .5);
			colour = mix(colour, print, smoothstep(0., px * 1.5, sheet2));
			for (int j = 0; j < 2; j++) {
				float peg = -box(l - vec2(j == 0 ? -.55 : .55, .53), vec2(.014, .05), .004);
				colour = mix(colour, (SAFE * .5 * kSafe + .1) * (.6 + 20. * peg), smoothstep(0., px * 1.5, peg));
			}
		}
		return colour;
	}
`,
	},
	{
		id: 95,
		name: 'Tube lights',
		about: 'A neon tube round every project, which strikes as it reaches the front.',
		dials: [
			['kGlow', 'Glow', 0, 300],
			['kChase', 'Chasing on scroll', 0, 300],
			['kOff', 'Tubes at the sides', 0, 300],
		],
		body: `
	// How brightly a project's tube is lit: it flickers on its way to the front. And the colour of its gas.
	float lamp(Spot s) {
		float struck = smoothstep(.62, .3, away(s)), flick = struck > .02 && struck < .98 ? step(.42, hash(floor(uTime * 24.) + s.slide)) : 1.;
		return max(struck * flick, .16 * kOff);
	}
	vec3 gas(Spot s) {
		vec3 tint = frost(s.index, vec2(.5)) + frost(s.index, vec2(.25, .3)) * .5;
		return mix(COOL, tint / max(.08, max(tint.r, max(tint.g, tint.b))), .7);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float edge = within(s.uv) - .018, on = lamp(s);
		vec3 tint = gas(s);
		vec2 l = s.uv - .5;
		float round2 = atan(l.y, l.x * 1.6) / 6.2832, chase = mix(1., .25 + 1.5 * pow(.5 + .5 * sin((round2 * 3. - uPosition * 5.) * 6.2832), 4.), min(1., uSpeed * 1.4 * kChase));
		float light = on * chase, glass = smoothstep(.014, .006, abs(edge)), core = smoothstep(.008, .001, abs(edge));
		vec3 colour = mix(wall(m) * .7, pic.rgb * mix(.45, 1., on), pic.a);
		colour = mix(colour, colour * .5, glass * .6) + tint * glass * light * .9 + core * light * vec3(1.) * .75;
		colour += tint * light * kGlow * exp(-abs(edge) * 26.) * .42;
		for (int i = -1; i < 2; i++) {
			Spot n = s;
			float k = float(i);
			n.slide += k;
			n.index += s.band == 0. ? k : -k;
			n.uv += uVertical > .5 ? vec2(0., k) : vec2(-k, 0.);
			colour += gas(n) * lamp(n) * kGlow * exp(-abs(within(n.uv)) * 5.5) * .1;
		}
		return colour;
	}
`,
	},
	{
		id: 96,
		name: 'Backlight',
		about: 'A lamp behind the band throws the projects’ colours out in rays.',
		layout: { stacked: 0 },
		dials: [
			['kRays', 'Rays', 0, 300],
			['kReach', 'Reach', 30, 250],
			['kStreak', 'Streaks', 0, 200],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec3 light = vec3(0.);
		float jitter = hash(gl_FragCoord.xy + fract(uTime)), out2 = max(0., abs(m.y) - 1.);
		// Back along the ray towards the lamp, picking up the colour of the edge it grazed
		for (int i = 0; i < 10; i++) {
			float k = (float(i) + jitter) / 10., high = m.y * (1. - k * .8);
			Spot e = spotOn(m.x * (1. - k * .45), clamp(high, -.96, .96));
			light += frost(e.index, e.uv) * smoothstep(1.5, .8, abs(high));
		}
		light *= .1;
		float way = atan(q.y, q.x), thin = noise(vec2(way * 13. + uPosition * 2., uTime * .3)) * .65 + noise(vec2(way * 31. - uPosition * 3., uTime * .5)) * .35;
		float streak = mix(1., smoothstep(.15, .95, thin) * 1.8, .7 * kStreak);
		light = max(vec3(0.), mix(vec3(luma(light)), light, 1.7));
		vec3 rays = (light * .95 + LAMP * .02) * streak * exp(-out2 * 1.05 / kReach) * (1. + uSpeed) * kRays;
		float edge = smoothstep(.06, 0., within(s.uv));
		vec3 face = pic.rgb * (1.06 - .1 * uSpeed) + rays * .1 + (light * 1.5 + .12) * edge * .5 * kRays;
		return mix(uPaper * .45 + rays, face, pic.a);
	}
`,
	},
	{
		id: 97,
		name: 'Traffic',
		about: 'Head and tail lights stream along the wall above and below, faster as you scroll.',
		layout: { stacked: 0 },
		dials: [
			['kLanes', 'Lanes', 30, 250],
			['kMany', 'Traffic', 0, 200],
			['kGlow', 'Brightness', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float side = m.y < 0. ? -1. : 1., out2 = abs(m.y) - 1.1, pitch = .17 / kLanes, lane = floor(out2 / pitch), px = pixelAt(m.z) * 2.;
		vec3 colour = mix(uPaper * .6 + spill(m.x, m.y) * .16, pic.rgb, pic.a), lights = vec3(0.);
		for (int i = -1; i < 2; i++) {
			float n = lane + float(i);
			if (n < 0.) continue;
			float luck = hash(vec2(n, side)), x = m.x / uPitch * .55 + side * uTime * (.03 + .05 * luck) + uPosition * (.8 + 1.7 * luck);
			float car = floor(x * 1.3 + luck * 7.), at = fract(x * 1.3 + luck * 7.), there = step(1. - .62 * kMany, hash(vec2(car, n + side * 40.)));
			float tail = .1 + .8 * uSpeed + .2 * luck, head = side > 0. ? 1. - at : at;
			float trail = exp(-head / tail * 2.4) * smoothstep(0., .015, head) * there, off = abs(out2 - (n + .5) * pitch - (noise(vec2(x * 1.5, n)) - .5) * pitch * .7);
			vec3 tint = mix(side > 0. ? vec3(1., .16, .08) : vec3(1., .93, .8), frost(s.index, vec2(.5)) * 2.2, .3);
			lights += tint * trail * (smoothstep(px + .012, px * .4, off) * 1.2 + exp(-off * 26.) * .28) * (.4 + .8 * luck);
		}
		return colour + lights * kGlow * mix(1., .4, clamp(turned * .4 * kDim, 0., 1.)) * smoothstep(2.6, .4, out2) * (1. - pic.a);
	}
`,
	},
	{
		id: 98,
		name: 'Light box',
		about: 'The sides are film negatives on a light box, printed in colour as they pass the front.',
		tint: '#9fd0ff',
		defaults: { kDim: 0 },
		dials: [
			['kFront', 'Colour in front', 0, 300],
			['kLamp', 'Light box', 0, 200],
			['kFlicker', 'Flicker on scroll', 0, 300],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float tone = luma(photo(s.index, s.uv)), soft = luma(frost(s.index, s.uv)), tube = .93 + .07 * sin(uTime * 50.) * kFlicker * uSpeed;
		// Dense where the picture was bright, with the light creeping round the edges
		vec3 film = mix(COOL * 1.02, vec3(.004, .018, .04), pow(clamp(tone * 1.05 + soft * .1, 0., 1.), .42)) * (.62 + .24 * (1. - soft)) * kLamp * tube;
		film += COOL * pow(clamp(1. - within(s.uv) * 14., 0., 1.), 3.) * .25 * kLamp;
		float border = turned - .5 * kFront + uSpeed * .45, print = smoothstep(.02, -.02, border);
		vec3 face = mix(film, pic.rgb, print) + (COOL + .3) * exp(-abs(border) * 45.) * .7;
		vec3 behind = uPaper * .7 + COOL * .1 * kLamp * exp(-max(0., abs(m.y - s.band * 2.08) - 1.) * 2.4) * smoothstep(-.2, .5, border);
		return mix(behind, face, pic.a);
	}
`,
	},
	{
		id: 99,
		name: 'Halftone',
		about: 'Four inks and a coarse screen at the sides; the dots shrink to nothing in front.',
		defaults: { kDim: 40 },
		without: ['kBlur'],
		dials: [
			['kDot', 'Dot size', 40, 300],
			['kFront', 'Clear in front', 0, 250],
			['kMiss', 'Out of register', 0, 400],
		],
		body: `
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		float out2 = max(0., turned - .5 * kFront + uSpeed * .9), size = .021 * kDot * (1. + floor(min(2., out2 * 1.6)) * .55), mixed = smoothstep(0., .14, out2 + (hash(floor(s.uv * 26.) + s.slide) - .5) * .1);
		vec3 paper = vec3(.93, .92, .89);
		vec2 at = (s.uv - .5) * vec2(1.6, 1.);
		for (int i = 0; i < 4; i++) {
			// Each ink has its own angle, and lands a little off the others
			float a = i == 0 ? .26 : i == 1 ? 1.31 : i == 2 ? 0. : .785;
			mat2 lay = turn(a), back = turn(-a);
			vec2 slip = vec2(cos(a * 5.), sin(a * 5.)) * (.0025 + .012 * uSpeed) * kMiss, g = lay * (at + slip) / size, mid = back * ((floor(g) + .5) * size);
			vec3 ink = pow(mix(photo(s.index, clamp(mid / vec2(1.6, 1.) + .5, .005, .995)), frost(s.index, mid / vec2(1.6, 1.) + .5), .75), vec3(.72));
			float black = 1. - max(ink.r, max(ink.g, ink.b)), much = i == 3 ? black : (1. - black - (i == 0 ? ink.r : i == 1 ? ink.g : ink.b)) / max(.02, 1. - black);
			float dot2 = smoothstep(.1, -.1, length(fract(g) - .5) - sqrt(max(0., much)) * .72);
			paper *= mix(vec3(1.), i == 0 ? vec3(.02, .64, .87) : i == 1 ? vec3(.9, .08, .5) : i == 2 ? vec3(1., .9, .05) : vec3(.06), dot2);
		}
		float lit = mix(1., .3, clamp(smoothstep(.25, 1.7, away(s)) * kDim, 0., 1.));
		return mix(wall(m), mix(pic.rgb, paper * lit, mixed), pic.a);
	}
`,
	},
	{
		id: 100,
		name: 'Foil',
		about: 'Holographic foil: every turn of the band sends another colour across it.',
		defaults: { kDim: 40 },
		dials: [
			['kFoil', 'Foil', 0, 250],
			['kGrain', 'Glitter', 0, 300],
			['kFront', 'Clear in front', 0, 300],
			['kFacet', 'Pattern size', 40, 300],
		],
		body: `
	vec3 rainbow(float t) { return .62 + .38 * cos(6.2832 * (t + vec3(0., .33, .67))); }
	vec3 scene(vec2 p, inout vec4 hit) {
		LOOK
		vec2 at = (s.uv - .5) * vec2(1.6, 1.), g = at / (.16 * kFacet) * turn(.7854), id = floor(g), l = fract(g) - .5;
		// Pressed in a pattern of little pyramids, each side facing its own way
		float side = abs(l.x) > abs(l.y) ? (l.x > 0. ? 0. : 1.) : (l.y > 0. ? 2. : 3.), look = m.x * 1.4 + m.y * .22 + uPosition * .9 + uSlosh * .1;
		float amount = clamp((smoothstep(.36 * kFront, .36 * kFront + .6, turned) + uSpeed * .75) * kFoil, 0., 1.6);
		vec3 sheen = rainbow(look * .8 + side * .05 + at.x * .35 + at.y * .5 + noise(at * 2. + s.slide) * .4);
		float flash = pow(.5 + .5 * sin(look * 5. + side * 1.57 + hash(id) * 1.4), 3.);
		vec2 fleck = floor(s.uv * vec2(256., 160.));
		float spark = pow(max(0., 1. - abs(fract(hash(fleck + s.slide) + look * .8) - .5) * 9.), 2.) * step(.72, hash(fleck + 5.)) * kGrain;
		vec3 foil = pic.rgb * (.75 + sheen * .7) + sheen * (.05 + .2 * flash) * (.35 + luma(pic.rgb)) + sheen * spark * .55;
		// The cut edge is always foil
		float rim = smoothstep(.02, .008, within(s.uv));
		vec3 face = mix(pic.rgb, foil, min(1., amount)) + foil * max(0., amount - 1.) * .4;
		return mix(wall(m) + sheen * .02 * amount * exp(-max(0., abs(m.y) - 1.) * 2.), face + sheen * rim * .5 * kFoil, pic.a);
	}
`,
	},
];
