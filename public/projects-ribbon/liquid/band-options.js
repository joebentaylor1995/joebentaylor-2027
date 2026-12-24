'use strict';

// Ribbon options 41 to 50: today's band, improved (experiment)
// ------------
// These keep the live ribbon's own curve, size, speed and phone layout (app.js, "Rendering"; project-transition.js,
// "Ribbon geometry") and change what it is made of. Each pixel is traced back to the curved strip instead of the strip
// being drawn as a mesh, so the band can swell, ripple, bend light and be reflected.

// Prepended to each of them. Along is the way the band runs and across is its height; on phones it runs upwards.
const LIQUID_BAND = `
	uniform vec4 uBand; // radius, viewing distance, scale, head tilt
	uniform vec2 uStack; // where the bands to either side have scrolled to, on phones
	uniform float uPitch, uVertical, uStacked, uBlur;
	uniform vec4 uNameSpan; // letters of the name to print for the project before the front one, the front one, and the next two
	const float FOCAL = .77;
	// Half the band's height, and the height of a picture on it
	#define HALF (uBand.x * uPitch * mix(.3125, .8, uVertical))
	#define PICTURE (uBand.x * uPitch * mix(.625, 1., uVertical))

	struct Spot { float slide, index, band; vec2 uv; };

	// The ray through a point on screen (0 to 1, y up) as (along, across) for every one step away from you
	vec2 rayAt(vec2 at) {
		vec2 d = (at * 2. - 1.) * vec2(uView.x / uView.y, 1.) * FOCAL / uBand.z * turn(uBand.w);
		return uVertical > .5 ? d.yx : d;
	}
	// Where it meets the band, drawn towards you by near: angle round the curve, height in half-heights, distance
	vec3 meet(vec2 d, float near) {
		float r = uBand.x - near, z = uBand.x - uBand.y, a = d.x * d.x + 1.;
		float t = (-z + sqrt(max(0., z * z + a * (r * r - z * z)))) / a;
		return vec3(atan(t * d.x, z + t), t * d.y / HALF, t);
	}
	Spot spotOn(float angle, float high) {
		Spot s;
		s.band = uStacked > .5 ? clamp(floor(high / 2.08 + .5), -1., 1.) : 0.;
		high = (high - s.band * 2.08) * .5;
		float along = angle / uPitch + .5 + (s.band == 0. ? uPosition : s.band < 0. ? uStack.x : uStack.y);
		s.slide = floor(along);
		s.index = s.band == 0. ? s.slide : uCount - 1. - s.slide;
		s.uv = uVertical > .5 ? vec2(.5 + high, 1. - along + s.slide) : vec2(along - s.slide, .5 - high);
		return s;
	}
	// How many projects away from the front one
	float away(Spot s) { return s.band == 0. ? abs(s.slide - uPosition) : 1.3; }
	// How far inside a picture's rounded outline, and one screen pixel; both in picture heights
	float within(vec2 uv) { return -box((uv - .5) * vec2(1.6, 1.), vec2(.8, .5) - .009 * kGap, .028 * kRound); }
	float pixelAt(float t) { return t * 2. * FOCAL / (uBand.z * uView.y) / PICTURE; }
	// The picture, smeared along the band by scrolling. Jitter hides the separate copies that today's blur shows.
	vec3 smear(Spot s) {
		float wide = uBlur * kBlur;
		if (wide < .0005) return photo(s.index, s.uv);
		vec2 way = uVertical > .5 ? vec2(0., wide) : vec2(wide, 0.);
		float jitter = hash(gl_FragCoord.xy + fract(uTime));
		vec3 sum = vec3(0.);
		for (int i = 0; i < 11; i++) sum += photo(s.index, s.uv + way * ((float(i) + jitter) / 11. - .5));
		return sum / 11.;
	}
	// The finished picture and how much of the pixel it covers, turned down as it leaves the front
	vec4 printed(Spot s, float t) {
		float lit = mix(1., .3, clamp(smoothstep(.25, 1.7, away(s)) * kDim, 0., 1.));
		return vec4(smear(s) * lit, smoothstep(0., pixelAt(t) * 1.5, within(s.uv)));
	}
	// Light the band throws on the wall around it, running smoothly from one project to the next
	vec3 spill(float angle, float high) {
		high = clamp(high, -3.1, 3.1);
		float side = spotOn(angle, high).band * 2.08, near = side + clamp(high - side, -.8, .8);
		// From the middle of one picture to the middle of the next, so that no edge shows
		Spot a = spotOn(angle - uPitch * .5, near), b = spotOn(angle + uPitch * .5, near);
		float part = uVertical > .5 ? 1. - a.uv.y : a.uv.x;
		a.uv = uVertical > .5 ? vec2(a.uv.x, a.uv.y * .5) : vec2(.5 + a.uv.x * .5, a.uv.y);
		b.uv = uVertical > .5 ? vec2(b.uv.x, .5 + b.uv.y * .5) : vec2(b.uv.x * .5, b.uv.y);
		return mix(frost(a.index, a.uv), frost(b.index, b.uv), smoothstep(.1, .9, part)) * exp(-max(0., abs(high) - 1.) * 1.5);
	}
	// What is reflected towards you by a surface leaning by lean from the band's own curve
	vec3 shine(vec2 d, float angle, vec2 lean) {
		vec3 r = reflect(normalize(vec3(d, -1.)), normalize(vec3(-sin(angle) + lean.x, lean.y, cos(angle))));
		return studio(uVertical > .5 ? r.yxz : r);
	}

	// For options 51 on
	// Where this pixel is on screen: x to the right and y up, 1 at the top edge
	#define WIDE (uView.x / uView.y)
	vec2 here() { return (vUv * 2. - 1.) * vec2(WIDE, 1.) + stirred(vUv) * .6; }
	vec2 ray(vec2 q) { q = q * (FOCAL / uBand.z) * turn(uBand.w); return uVertical > .5 ? q.yx : q; }
	// What most of them start from: the live band under this pixel, and how many slides round from the front it is
	#define LOOK vec2 q = here(), d = ray(q); vec3 m = meet(d, 0.); Spot s = spotOn(m.x, m.y); vec4 pic = printed(s, m.z); float turned = abs(m.x / uPitch) + (s.band == 0. ? 0. : .9);
	// Answers for picking: "as the live ribbon", and "whatever this spot shows"
	const vec4 LIVE = vec4(0., 0., 0., .6);
	vec4 shown(Spot s) { return answer(s.index, s.uv) * step(0., within(s.uv)); }
	vec4 aim(vec2 q) { vec3 m = meet(ray(q), 0.); return shown(spotOn(m.x, m.y)); }
	// A strip of its own: along in slides, high in half-heights
	Spot spotAt(float along, float high) {
		Spot s;
		s.band = 0.;
		s.slide = s.index = floor(along);
		s.uv = uVertical > .5 ? vec2(.5 + high * .5, 1. - along + s.slide) : vec2(along - s.slide, .5 - high * .5);
		return s;
	}
	// The curved wall laid flat, x to the right and y up in picture heights, and back
	vec2 sheet(vec3 m) { return uVertical > .5 ? vec2(m.y * .8, m.x / uPitch) : vec2(m.x / uPitch * 1.6, m.y * .5); }
	Spot onSheet(vec2 w) { vec2 at = uVertical > .5 ? vec2(w.y, w.x / .8) : vec2(w.x / 1.6, w.y * 2.); return spotOn(at.x * uPitch, at.y); }
	vec3 wall(vec3 m) { return uPaper + spill(m.x, m.y) * .2; }

	// Today's band on its wall, as seen from q; the same out of focus; and through glass that bends the view by bend
	vec3 room(vec2 q) {
		vec3 m = meet(ray(q), 0.);
		vec4 pic = printed(spotOn(m.x, m.y), m.z);
		return mix(wall(m), pic.rgb, pic.a);
	}
	vec3 fogged(vec2 q) {
		vec3 m = meet(ray(q), 0.);
		Spot s = spotOn(m.x, m.y);
		float lit = mix(1., .3, clamp(smoothstep(.25, 1.7, away(s)) * kDim, 0., 1.));
		return mix(wall(m), frost(s.index, s.uv) * lit, smoothstep(-.05, .06, within(s.uv)));
	}
	vec3 parted(vec2 q, vec2 by) { return vec3(room(q - by * kSplit).r, room(q).g, room(q + by * kSplit).b); }
	vec3 through(vec2 q, vec2 bend) { return parted(q + bend * kBend, bend * kBend * .16); }
	// What glass leaning by lean reflects
	vec3 gloss(vec2 lean) { return studio(reflect(vec3(0., 0., -1.), normalize(vec3(lean, 1.)))); }
	// Glass down the left and right of the browser: its width, and how far in q is (0 at the edge, 1 where it ends)
	#define SIDE (WIDE * .34 * kWidth)
	#define INWARD(q) ((WIDE - abs((q).x)) / SIDE)

	// The picture in the site's code, its letters falling, and how far each letter has come loose from the picture
	vec2 lettersOf(float size) { return floor(vec2(42., 23.) / size + .5); }
	vec3 coded(Spot s, float size) {
		vec2 n = lettersOf(size), grid = s.uv * n, id = floor(grid);
		float seed = hash(vec2(id.x + s.slide * 7., s.band + 1.)), luck = hash(id + s.slide * 3.);
		float glow = pow(1. - fract(seed - id.y / 24. + uTime * (.12 + seed * .19)), 5.);
		float mark = letter(s.index, floor(seed * 16.) + id.y + floor(uTime * 7. * (.2 + seed)) * step(.72, luck), fract(grid));
		return photo(s.index, (id + .5) / n) * (.3 + 2. * mark) * (.6 + .6 * glow) + COOL * mark * (.07 + glow * .5);
	}
	#define loosen(s, turned, size) letGo(s, (turned) - .42 * kFront, size)
	float letGo(Spot s, float past, float size) {
		return smoothstep(0., .22, past + (hash(floor(s.uv * lettersOf(size)) + s.slide * 3.) - .5) * .3 + uSpeed * .85);
	}
	// The same rain on a bare wall, at in picture heights with y up
	vec3 rain(vec2 at) {
		vec2 grid = at / vec2(.0381, .0435), id = floor(grid), l = fract(grid);
		float seed = hash(vec2(id.x, 1.)), glow = pow(1. - fract(id.y / 24. + uTime * (.12 + seed * .19) + seed), 5.);
		float mark = letter(floor(seed * 7.), floor(seed * 16.) - id.y, vec2(l.x, 1. - l.y));
		return mix(COOL, vec3(.8, .9, 1.), glow * glow) * mark * (glow * .95 + .05);
	}
	// A polished floor under the band: how much further on the band is where a ray meets it (below 0 is not floor), and
	// how far away that is. The band's reflection is then found at FLIPPED(m.y).
	vec2 stone(vec2 d, float t) { float at = d.y < 0. ? 1.035 * HALF / -d.y : 1e3; return vec2(t - at, at); }
	#define FLIPPED(high) (-2.07 - (high))
	vec3 granite(vec2 d, float at) { vec2 g = vec2(d.x * at, at); return uPaper * .42 * (.85 + .7 * noise(g * 34.) * noise(g * 90. + 5.)); }
`;

// 41 • Refined. Today's band, finished properly: space between projects, soft corners, the front one lit and its
// neighbours turned down, a clean blur, and a little of its light on the wall.
const REFINED = `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 d = rayAt(vUv), stir = stirred(vUv);
		if (uVertical > .5) stir = stir.yx;
		vec3 m = meet(d, 0.);
		Spot s = spotOn(m.x + stir.x * .16, m.y + stir.y * .3);
		vec4 pic = printed(s, m.z);
		float rim = within(s.uv), px = pixelAt(m.z);
		pic.rgb += LAMP * smoothstep(px * 2.6, px, rim) * (.12 + .2 * smoothstep(.2, -1., m.y)) * kShine;
		vec3 wall = uPaper + spill(m.x, m.y) * .3 * kGlow;
		return mix(wall, pic.rgb, pic.a);
	}
`;

// 42 • Bulge. Your Profile panel's bulge, on the ribbon: the band swells towards you with the speed of the scroll, and
// lifts slightly under the pointer.
const BULGE = `
	float lift, lean;
	vec3 finger;
	float swell(vec2 at) {
		float a = at.x / uPitch - lean, b = (at.x - finger.x) / uPitch, h = at.y - finger.y;
		return lift * exp(-(a * a * 1.1 + at.y * at.y * .2) / (kReach * kReach)) + .55 * kTouch * uPointer.z * exp(-(b * b * 7. + h * h * 1.1));
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		lift = (uSpeed * 1.7 + abs(uSlosh) * 1.3) * mix(1., .6, uVertical) * kBulge;
		lean = -.16 * uSlosh;
		finger = meet(rayAt(uPointer.xy), 0.);
		vec2 d = rayAt(vUv);
		vec3 m = meet(d, 0.);
		float near = 0.;
		for (int i = 0; i < 8; i++) {
			near = min(swell(m.xy), 4.4);
			m = meet(d, near);
		}
		// Nearer means larger both ways, so the pictures swell without stretching
		float a = m.x - (m.x - lean * uPitch) * near / uBand.y;
		Spot s = spotOn(a, m.y);
		vec4 pic = printed(s, m.z);
		vec2 e = vec2(.02, 0.), slope = vec2(swell(m.xy + e.xy) - swell(m.xy - e.xy), swell(m.xy + e.yx) - swell(m.xy - e.yx)) / .04 / vec2(uBand.x, HALF);
		vec2 tilt = uVertical > .5 ? -slope.yx : -slope;
		pic.rgb *= 1. + clamp(dot(tilt, vec2(-.35, .9)), -.7, .7) * .75 * kShade;
		pic.rgb += shine(d, m.x, -slope * 1.6) * .22 * smoothstep(.0, .35, length(slope)) * kShade;
		return mix(uPaper + spill(a, m.y) * .16, pic.rgb, pic.a);
	}
`;

// 43 • Step forward. The project in front comes off the band towards you, sharp and bright, with a shadow behind it.
// The others stay back, out of focus.
const STEP_FORWARD = `
	// The slide k, brought forward: the band seen through a magnifier centred on that slide
	vec3 forward(vec2 d, float k, float grow) {
		float a = (k - uPosition) * uPitch, t = uBand.x * cos(a) - uBand.x + uBand.y;
		vec2 middle = vec2(uBand.x * sin(a) / t, 0.);
		return meet(middle + (d - middle) / grow, 0.);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 d = rayAt(vUv), stir = stirred(vUv);
		d += (uVertical > .5 ? stir.yx : stir) * .06;
		vec3 m = meet(d, 0.);
		Spot s = spotOn(m.x, m.y);
		float gone = min(1., away(s) * 1.4), px = pixelAt(m.z);
		vec4 pic = printed(s, m.z);
		pic.rgb = mix(pic.rgb, frost(s.index, s.uv) * mix(1., .42, clamp(gone * kDim, 0., 1.)), clamp(gone * .82 * kFocus, 0., 1.));
		vec3 colour = mix(uPaper + spill(m.x, m.y) * .14, pic.rgb, pic.a);
		if (s.band == 0. && pic.a > 0.) hit = answer(s.index, s.uv);
		for (int i = -1; i <= 1; i++) {
			float k = floor(uPosition + .5) + float(i), out2 = smoothstep(.75, .1, abs(k - uPosition));
			if (out2 <= 0.) continue;
			float grow = pow(1.16, kLift * out2);
			vec3 f = forward(d, k, grow);
			Spot at = spotOn(f.x, f.y);
			if (at.band != 0.) at.uv += uVertical > .5 ? vec2(at.band * 1.04, 0.) : vec2(0., -at.band * 1.04);
			// Measured from this slide even past its edges, for the shadow
			at.uv += uVertical > .5 ? vec2(0., k - at.slide) * -1. : vec2(at.slide - k, 0.);
			vec2 fall = (at.uv - .5) * vec2(1.6, 1.) - vec2(0., .05);
			float shadow = exp(-max(0., box(fall, vec2(.78, .48), .06)) * 8.);
			colour *= 1. - .78 * shadow * out2 * min(1., kLift);
			float rim = within(at.uv), on = smoothstep(0., px * 1.5, rim);
			if (on <= 0.) continue;
			at.index = k;
			vec3 face = smear(at);
			face += LAMP * smoothstep(px * 3., px, rim) * .3 * out2 * kShine;
			colour = mix(colour, face, on * smoothstep(0., .25, out2));
			if (on > .5) hit = answer(k, at.uv);
		}
		return colour;
	}
`;

// 44 • Polished floor. The band stands on wet black stone, which carries its reflection.
const FLOOR = `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 d = rayAt(vUv);
		vec3 m = meet(d, 0.);
		Spot s = spotOn(m.x, m.y);
		vec4 pic = printed(s, m.z);
		vec3 wall = uPaper * mix(.75, .5, smoothstep(1., 3., m.y)) + spill(m.x, m.y) * .2;
		float down = 1.035 * HALF, t = d.y < 0. ? down / -d.y : 1e3;
		if (t < m.z) {
			// The ray hits the stone first and carries on up to the band
			float left = m.z - t;
			vec2 at = vec2(d.x * t, t), wave = rolling(at * vec2(1.3, .8), uTime * .5) * .008 * kWet + rolling(at * vec2(3.4, 1.7) + uPosition, uTime * .8) * .02 * uSpeed * kWet;
			wave += stirred(vUv) * .55;
			float angle = m.x + wave.x * (.4 + left) * .5, high = -2.07 - m.y + wave.y * (.4 + left) * 1.5;
			Spot r = spotOn(angle, high);
			float soft = clamp(left * .2 * kRough + .06, 0., 1.);
			vec3 seen = mix(smear(r), frost(r.index, r.uv), soft) * mix(1., .3, clamp(smoothstep(.25, 1.7, away(r)) * kDim, 0., 1.));
			float on = smoothstep(0., pixelAt(m.z) * 1.5 + soft * .05, within(r.uv));
			vec3 stone = uPaper * .42 + spill(angle, .0) * .1 * exp(-left * .7);
			// Stone mirrors more the shallower you look across it
			float mirror = mix(.5, 1., exp(-left * .75)) * exp(-left * .1) * kMirror;
			float speck = noise(at * 34.) * noise(at * 90. + 5.);
			return stone * (.85 + speck * .7) + seen * on * mirror * (.94 + speck * .2) + studio(normalize(vec3(wave * 9. + vec2(d.x * .3, .55), 1.))) * .05;
		}
		return mix(wall, pic.rgb, pic.a);
	}
`;

// 45 • Film. The band is a strip of cinema film with a lamp behind it.
const FILM = `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 d = rayAt(vUv);
		vec3 m = meet(d, 0.);
		// The strip shakes in the gate as it runs
		float shake = (noise(vec2(uTime * 14., 3.)) - .5) * .05 * uSpeed * kShake, high = m.y + shake;
		vec2 stir = stirred(vUv);
		Spot s = spotOn(m.x + stir.x * .1, high + stir.y * .2);
		float along = (m.x / uPitch + uPosition + .5) * mix(1.6, 1., uVertical), across = high * mix(.5, .8, uVertical), edge = mix(.5, .8, uVertical), out2 = abs(across) - edge;
		float px = pixelAt(m.z), flick = 1. - .07 * kFlick * noise(vec2(uTime * 9., 1.)) - .35 * kFlick * uSpeed * step(.5, fract(uPosition * 6.));
		vec3 lamp = (LAMP * .5 + WARM * .5) * flick;
		vec4 pic = printed(s, m.z);
		// Light comes through the pictures, brightest in the middle of the lamp
		float beam = 1.12 - .3 * smoothstep(0., 1.6, abs(m.x / uPitch));
		pic.rgb = pic.rgb * beam * flick + frost(s.index, s.uv) * .1 * kLeak;
		float grain = hash(gl_FragCoord.xy + floor(uTime * 24.) * 3.7) - .5, lane = hash(vec2(floor(across * 260.), floor(uTime * 8.)));
		pic.rgb *= 1. + grain * .16 * kGrain;
		pic.rgb += lamp * step(.9985, lane) * .16 * kGrain;
		vec3 base = vec3(.075, .042, .026) * beam + grain * .012 * kGrain;
		// Names printed along the edge, as film stock has
		float wide = mix(1.6, 1., uVertical), k = s.slide - floor(uPosition), span = k < -.5 ? uNameSpan.x : k < .5 ? uNameSpan.y : k < 1.5 ? uNameSpan.z : uNameSpan.w;
		vec2 cell = vec2(.034, .046), l = vec2(along - s.slide * wide - .06, (out2 - .016) * sign(across)) / cell;
		if (uVertical > .5) l.y = -l.y;
		float row = out2 > .016 && out2 < .062 ? 1. : 0., ink = letter(s.index, floor(l.x), vec2(fract(l.x), fract(-l.y)));
		base += vec3(1., .56, .16) * ink * row * .75 * step(0., l.x) * step(floor(l.x), span - .5);
		// The perforations, with the bare lamp behind
		vec2 hole = vec2((fract(along * 6.) - .5) / 6., out2 - .118);
		float cut = box(hole, vec2(.036, .026), .011);
		base = mix(base + lamp * exp(-max(cut, 0.) * 42.) * .5 * kLeak, lamp * 1.25, smoothstep(px, -px, cut));
		vec3 film = mix(base, pic.rgb, out2 < 0. ? pic.a : 0.);
		vec3 wall = uPaper * .7 + (spill(m.x, m.y / 1.3) * .22 + lamp * .1 * exp(-abs(out2 - .12) * 9.) * step(0., out2)) * kLeak;
		return mix(wall, film, smoothstep(px, -px, out2 - .175));
	}
`;

// 46 • Glass band. The pictures are set in one long bar of curved glass, thick at the edges, and a light runs along it
// as it turns.
const GLASS_BAND = `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 d = rayAt(vUv), stir = stirred(vUv);
		if (uVertical > .5) stir = stir.yx;
		vec3 m = meet(d, 0.);
		Spot s = spotOn(m.x, m.y);
		float rim = within(s.uv), px = pixelAt(m.z), wide = .085 * kEdge;
		vec2 e = vec2(.004, 0.), out2 = vec2(within(s.uv - e.xy) - within(s.uv + e.xy), within(s.uv - e.yx) - within(s.uv + e.yx));
		out2 /= max(length(out2), 1e-4);
		float bevel = pow(clamp(1. - rim / max(wide, 1e-3), 0., 1.), 1.7);
		vec2 flow = uVertical > .5 ? vec2(-stir.y, -stir.x) : vec2(stir.x, -stir.y);
		// The bevel gathers the picture from further in, and splits its colours
		vec2 bend = -out2 * bevel * .2 * vec2(.7, 1.) + flow * .35;
		vec3 pic = prism(s.index, s.uv, bend);
		if (uBlur > .0005) pic = mix(pic, smear(s), 1. - bevel);
		pic *= mix(1., .3, clamp(smoothstep(.25, 1.7, away(s)) * kDim, 0., 1.));
		vec2 lean = uVertical > .5 ? vec2(-out2.y, out2.x) : vec2(out2.x, -out2.y);
		lean = lean * bevel * 1.15 + stir * 1.6 + vec2(uSlosh * .4 * sin(m.x * 2. + uPosition * 4.), 0.);
		vec3 gleam = shine(d, m.x, lean);
		pic = pic * (1. - bevel * .35) + gleam * (.1 + .8 * bevel);
		// A streak of light that slides along the bar as it moves
		float run = fract(m.x / uPitch * .42 + uPosition * .5 + uTime * .02) - .5 + m.y * .06;
		pic += LAMP * smoothstep(.09, .0, abs(run)) * (.05 + .16 * uSpeed) * kStreak * kShine;
		pic += LAMP * smoothstep(px * 3.5, px, rim) * .5 * kShine;
		// Light that comes through the edges lands on the wall as a thin spectrum
		float past = max(0., abs(m.y) - 1.);
		vec3 bow = clamp(1.5 - abs(vec3(past) - vec3(.1, .17, .24)) * 14., 0., 1.);
		vec3 wall = uPaper + spill(m.x, m.y) * (.16 + bow * .9 * kSplit) * (uStacked > .5 ? .3 : 1.);
		return mix(wall, pic, smoothstep(0., px * 1.5, rim));
	}
`;

// 47 • Silk. The band is cloth. It hangs still in front of you, drifts at its ends, and ripples along its length when
// you pull it.
const SILK = `
	float wind;
	float wave(vec2 at) {
		float calm = smoothstep(.45, 1.7, abs(at.x / uPitch)), size = .42 * calm * kDrift + wind;
		float a = at.x * 3.1 * kWaves + at.y * .35 - uTime * .55 + uPosition * 2.2;
		return size * (sin(a) * .62 + sin(a * 1.83 + at.y * .7 + 1.7) * .3 + sin(a * 3.7 - at.y * 1.1) * .1);
	}
	vec3 scene(vec2 p, inout vec4 hit) {
		wind = (uSpeed * .75 + abs(uSlosh) * .22) * kWind;
		vec2 d = rayAt(vUv), stir = stirred(vUv);
		if (uVertical > .5) stir = stir.yx;
		vec3 m = meet(d, 0.);
		float rise = 0.;
		for (int i = 0; i < 8; i++) {
			rise = wave(vec2(m.x - .5, 0.)) * .3;
			m = meet(d, wave(vec2(m.x, m.y - rise)));
			m.y -= rise;
		}
		Spot s = spotOn(m.x + stir.x * .14, m.y + stir.y * .3);
		vec4 pic = printed(s, m.z);
		vec2 e = vec2(.03, 0.), slope = vec2(wave(m.xy + e.xy) - wave(m.xy - e.xy), wave(m.xy + e.yx) - wave(m.xy - e.yx)) / .06 / vec2(uBand.x, HALF) * 2.4 - stir * 2.;
		// Satin: broad soft light on the folds and a bright line along each crest
		float light = clamp(slope.x * .9 - slope.y * .5, -.75, .75);
		pic.rgb *= 1. + light * kFolds;
		vec2 warp = vec2(m.x / uPitch * 900., m.y * 380.);
		pic.rgb *= 1. + (sin(warp.x) * sin(warp.y)) * .03 * kFolds;
		pic.rgb += shine(d, m.x, -slope * 1.5) * .3 * smoothstep(.0, .3, abs(slope.x) + abs(slope.y));
		vec3 wall = uPaper + spill(m.x, m.y) * .16;
		wall *= 1. - .3 * exp(-abs(m.y + 1.12) * 9.) * (uStacked > .5 ? 0. : 1.);
		return mix(wall, pic.rgb, pic.a);
	}
`;

// 48 • Spotlight. The front project gets its full width and the others close up like books on a shelf, so you see more
// of them. Scrolling opens each one as it arrives.
const SPOTLIGHT = `
	float curveOf(float x) { float e = exp(clamp(x * 2., -30., 30.)); return (e - 1.) / (e + 1.); }
	// Where a slide's edge sits on the band, in full slide widths, u slides from the front
	float place(float u) { float slim = .23 * kSpine; return slim * u + (1. - slim) * .5 * curveOf(u * 3.4) / curveOf(1.7); }
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 d = rayAt(vUv), stir = stirred(vUv);
		if (uVertical > .5) stir = stir.yx;
		vec3 m = meet(d, 0.);
		float band = uStacked > .5 ? clamp(floor(m.y / 2.08 + .5), -1., 1.) : 0., at = band == 0. ? uPosition : (band < 0. ? uStack.x : uStack.y) - .5;
		float x = m.x / uPitch + stir.x * .12, low = -30., high = 30.;
		for (int i = 0; i < 18; i++) {
			float mid = (low + high) * .5;
			if (place(mid) < x) low = mid; else high = mid;
		}
		float slide = floor(low + at + .5), a = place(slide - .5 - at), b = place(slide + .5 - at), off = abs(slide - at);
		// Each keeps its own proportions; a closed one is a slice from the middle
		float tall = mix(1., 1. - .2 * kStagger, smoothstep(.15, .9, off)), h = (m.y - band * 2.08) * .5, along = x - (a + b) * .5;
		vec2 uv = uVertical > .5 ? vec2(.5 + h, .5 - along) : vec2(.5 + along, .5 - h);
		vec2 q = uVertical > .5 ? vec2(along, h * 1.6) : vec2(along * 1.6, h), half2 = vec2((b - a) * .5, .5 * tall) * (uVertical > .5 ? vec2(1., 1.6) : vec2(1.6, 1.));
		float rim = -box(q, half2 - .009 * kGap, min(.028 * kRound, (b - a) * .4)), px = pixelAt(m.z);
		Spot s;
		s.slide = slide; s.band = band; s.index = band == 0. ? slide : uCount - 1. - slide; s.uv = uv;
		vec3 pic = smear(s);
		pic *= mix(1., .34, clamp(smoothstep(.2, 1.1, off + abs(band)) * kDim, 0., 1.));
		// Closed ones are rounded like spines
		float spine = along / max((b - a) * .5, .01), shut = smoothstep(.7, .3, b - a);
		pic *= 1. - shut * spine * spine * .55 * kSpineShade;
		pic += LAMP * shut * exp(-pow((spine + .55) * 5., 2.)) * .12 * kShine;
		pic += LAMP * smoothstep(px * 2.6, px, rim) * .14 * kShine;
		vec3 wall = uPaper + spill(0., m.y) * .14 * exp(-abs(m.x) * .9);
		float on = smoothstep(0., px * 1.5, rim);
		if (on > .5) hit = answer(s.index, uv);
		return mix(wall, pic, on);
	}
`;

// 49 • Echo. More of the band, further off and out of focus, runs the other way above and below it, so it hangs in a
// deep space instead of on a flat page.
const ECHO = `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec2 d = rayAt(vUv), stir = stirred(vUv), look = (uPointer.xy - .5) * uPointer.z * .07 * kParallax;
		if (uVertical > .5) { stir = stir.yx; look = look.yx; }
		vec3 colour = uPaper * .55;
		for (int i = 2; i >= 1; i--) {
			float deep = float(i), side = d.y < 0. ? -1. : 1.;
			vec3 m = meet(d + look * deep, -2.7 * deep * kApart);
			float high = m.y - side * mix(2.5, 5.05, deep - 1.) * mix(1., (uBand.y + 2.7 * deep * kApart) / (uBand.y + 2.7 * deep), .8);
			float along = m.x / uPitch * 1.25 - uPosition * (.75 / deep) * side + deep * .37 + side * .21 + uTime * .012 * side, slide = floor(along);
			vec2 uv = uVertical > .5 ? vec2(.5 + high * .5, 1. - along + slide) : vec2(along - slide, .5 - high * .5);
			float soft = .035 * deep * kSoft + .004, on = smoothstep(-soft * .5, soft, within(uv));
			vec3 pic = mix(photo(slide, uv), frost(slide, uv), clamp((.62 + .2 * deep) * kSoft, 0., 1.));
			colour = mix(colour, mix(uPaper * .55, pic, .42 / deep * kEcho), on);
		}
		vec3 m = meet(d + (uVertical > .5 ? stir : stir) * .05, 0.);
		Spot s = spotOn(m.x, m.y);
		// The band in front throws a soft shadow over the ones behind
		colour *= 1. - .7 * exp(-max(0., abs(m.y) - 1.) * 3.4);
		vec4 pic = printed(s, m.z);
		pic.rgb += LAMP * smoothstep(pixelAt(m.z) * 2.6, pixelAt(m.z), within(s.uv)) * .22 * kShine;
		return mix(colour, pic.rgb, pic.a);
	}
`;

// 50 • Code band. The band is written in the site's own code. It resolves into the picture in front of you and falls
// back into letters as it curves away, inside a drum of the same rain.
const CODE_BAND = `
	vec3 scene(vec2 p, inout vec4 hit) {
		vec3 m = meet(rayAt(vUv), 0.);
		float along = m.x / uPitch + uPosition + .5, px = pixelAt(m.z);
		Spot s = spotOn(m.x, m.y);
		// The wall's own flat grid, x across the pictures and y up, in picture heights
		float shift = s.band == 0. ? uPosition : s.band < 0. ? uStack.x : uStack.y;
		along += shift - uPosition;
		float h = m.y - s.band * 2.08;
		vec2 q = uVertical > .5 ? vec2(h * .8, along) : vec2(along * 1.6, h * .5), cell = vec2(.0381, .0435) * kGlyph;
		cell = vec2(1.6 / floor(1.6 / cell.x + .5), 1. / floor(1. / cell.y + .5));
		vec2 grid = q / cell + (uVertical > .5 ? vec2(.5, 0.) : vec2(0., .5)) * vec2(mod(floor(1.6 / cell.x + .5), 2.), mod(floor(1. / cell.y + .5), 2.)), id = floor(grid), l = fract(grid);
		vec2 block = uVertical > .5 ? vec2(clamp(.5 + (id.x + .5 - .5 * mod(floor(1.6 / cell.x + .5), 2.)) * cell.x / 1.6, 0., 1.), 1. - fract((id.y + .5) * cell.y))
			: vec2(fract((id.x + .5) * cell.x / 1.6), clamp(.5 - (id.y + .5 - .5 * mod(floor(1. / cell.y + .5), 2.)) * cell.y, 0., 1.));
		float seed = hash(vec2(id.x, 1. + s.band)), luck = hash(id), glow = pow(1. - fract(id.y / 24. + uTime * (.12 + seed * .19) * kFall + uPosition * .4 + seed), 5.);
		float mark = letter(s.index, floor(seed * 16.) - id.y + floor(uTime * 7. * (.2 + seed)) * step(.72, luck), vec2(l.x, 1. - l.y));
		vec3 rain = mix(COOL, vec3(.8, .9, 1.), glow * glow) * mark * (glow * .95 + .05);
		// Around the band the rain falls down the inside of the drum
		float past = max(0., abs(h) - 1.);
		vec3 colour = uPaper * .9 + rain * kRain * .62 * exp(-past * .4) * smoothstep(.02, .3, past);
		vec4 pic = printed(s, m.z);
		vec3 dull = photo(s.index, block);
		vec3 code = dull * (.3 + 2. * mark) * (.6 + .6 * glow) + COOL * mark * (.07 + glow * .5) * kRain;
		float turned = abs(m.x / uPitch) + (s.band == 0. ? 0. : .9), wiped = texture2D(uPool, vUv).b * kRipple;
		float loose = smoothstep(.0, .22, turned - .42 * kFront + (luck - .5) * .3 + uSpeed * .85);
		loose = mix(loose, 1. - loose, smoothstep(.2, .6, wiped));
		vec3 face = mix(pic.rgb + rain * glow * .25 * kRain, code, loose);
		return mix(colour, face, pic.a);
	}
`;
