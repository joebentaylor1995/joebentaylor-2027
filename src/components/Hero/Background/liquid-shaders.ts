// Shaders
// ------------
// Full-screen passes, compatible with the existing WebGL 1 portrait renderer.
// Each fragment body is appended to `header`, so `uv`, `px` (one texel of the sim grid)
// and `source` (the input texture) are always available.
// Passes run in the order the fluid sim needs: curl, vorticity, divergence, pressure,
// gradient and advect, then composite and display.
export const liquidVertex = `
	attribute vec2 position;
	varying vec2 uv;
	void main() {
		uv = position * .5 + .5;
		gl_Position = vec4(position, 0., 1.);
	}
`;

export const header = `
	precision highp float;
	varying vec2 uv;
	uniform vec2 px;
	uniform sampler2D source;
`;

// Moves `source` along the `flow` velocity field, fading by `decay`
export const advect = `
	uniform sampler2D flow;
	uniform float dt, decay;
	void main() {
		gl_FragColor = texture2D(source, uv - dt * texture2D(flow, uv).xy * px) * decay;
	}
`;

// Adds a Gaussian blob along the pointer segment from `previous` to `point`
export const splat = `
	uniform vec2 point, previous, aspect;
	uniform vec3 amount;
	uniform float radius;
	void main() {
		vec2 p = uv * aspect, a = previous * aspect, b = point * aspect, d = b - a;
		float t = clamp(dot(p - a, d) / (dot(d, d) + .000001), 0., 1.);
		float r = length(p - a - t * d);
		gl_FragColor = texture2D(source, uv) + vec4(amount * exp(-r * r / radius), 0.);
	}
`;

// How much the velocity field spreads out from each cell
export const divergence = `
	void main() {
		float l = texture2D(source, uv - vec2(px.x, 0.)).x, r = texture2D(source, uv + vec2(px.x, 0.)).x;
		float b = texture2D(source, uv - vec2(0., px.y)).y, t = texture2D(source, uv + vec2(0., px.y)).y;
		gl_FragColor = vec4(.5 * (r - l + t - b), 0., 0., 1.);
	}
`;

// How much the velocity field rotates at each cell
export const curl = `
	void main() {
		float l = texture2D(source, uv - vec2(px.x, 0.)).y, r = texture2D(source, uv + vec2(px.x, 0.)).y;
		float b = texture2D(source, uv - vec2(0., px.y)).x, t = texture2D(source, uv + vec2(0., px.y)).x;
		gl_FragColor = vec4(.5 * (r - l - t + b), 0., 0., 1.);
	}
`;

// Pushes velocity to keep swirls alive, scaled by `swirl`
export const vorticity = `
	uniform sampler2D rotation;
	uniform float dt, swirl;
	void main() {
		float l = texture2D(rotation, uv - vec2(px.x, 0.)).x, r = texture2D(rotation, uv + vec2(px.x, 0.)).x;
		float b = texture2D(rotation, uv - vec2(0., px.y)).x, t = texture2D(rotation, uv + vec2(0., px.y)).x;
		vec2 f = .5 * vec2(abs(t) - abs(b), abs(r) - abs(l));
		f /= length(f) + .0001;
		f *= swirl * texture2D(rotation, uv).x;
		f.y *= -1.;
		gl_FragColor = vec4(clamp(texture2D(source, uv).xy + f * dt, vec2(-700.), vec2(700.)), 0., 1.);
	}
`;

// One Jacobi iteration of the pressure solve
export const pressure = `
	uniform sampler2D divergence;
	void main() {
		float l = texture2D(source, uv - vec2(px.x, 0.)).x, r = texture2D(source, uv + vec2(px.x, 0.)).x;
		float b = texture2D(source, uv - vec2(0., px.y)).x, t = texture2D(source, uv + vec2(0., px.y)).x;
		gl_FragColor = vec4((l + r + b + t - texture2D(divergence, uv).x) * .25, 0., 0., 1.);
	}
`;

// Subtracts the pressure gradient so the velocity stays divergence-free
export const gradient = `
	uniform sampler2D pressure;
	void main() {
		float l = texture2D(pressure, uv - vec2(px.x, 0.)).x, r = texture2D(pressure, uv + vec2(px.x, 0.)).x;
		float b = texture2D(pressure, uv - vec2(0., px.y)).x, t = texture2D(pressure, uv + vec2(0., px.y)).x;
		gl_FragColor = vec4(texture2D(source, uv).xy - vec2(r - l, t - b) * .5, 0., 1.);
	}
`;

// Phone composite: just the portrait over the background, with a dark scrim toward the bottom
export const mobileComposite = `
	uniform vec3 background;
	void main() {
		vec4 person = texture2D(source, uv);
		vec3 col = person.rgb + background * (1. - person.a);
		col *= 1. - .96 * smoothstep(0., 1., (.65 - uv.y) / .65);
		gl_FragColor = vec4(col, 1.);
	}
`;

// Builds the `scene` texture: scrolling logo strip, marquee label, then (in front mode)
// the portrait and hero text on top.
// In front mode the portrait joins the scene before refraction.
export const composite = `
	uniform sampler2D logos, decoration, content;
	uniform vec3 background;
	uniform vec2 screen, strip;
	uniform float bottom, phase, inFront;
	uniform float logoBlur, mobile;
	void main() {
		vec2 p = uv * screen;
		float y = (p.y - bottom) / strip.y;
		vec2 logoUV = vec2(p.x / strip.x + phase, clamp(y, 0., 1.));
		// NOTE • Outside the strip (0 <= y <= 1) the logo was always multiplied by
		// step(0., y) * step(y, 1.) = 0, so it's left at 0 there without sampling; inside, that
		// factor was exactly 1. Most of the screen skips its 1 to 9 logo taps. Checked
		// bit-identical against the old shader.
		vec4 logo = vec4(0.);
		if (y >= 0. && y <= 1.) {
			logo = texture2D(logos, vec2(fract(logoUV.x), logoUV.y));
			// Average premultiplied samples so transparent logos blur without dark halos.
			if (logoBlur > .00001) {
				logo = vec4(0.);
				for (int i = 0;i < 9;i++) {
					vec4 tap = texture2D(logos, vec2(fract(logoUV.x + (float(i) - 4.) * .25 * logoBlur), logoUV.y));
					logo += vec4(tap.rgb * tap.a, tap.a) / 9.;
				}
				logo.rgb /= max(logo.a, .0001);
			}
		}
		vec3 col = mix(background, logo.rgb, logo.a);
		vec4 detail = texture2D(decoration, uv);
		col = mix(col, detail.rgb, detail.a);
		if (mobile > .5)col = background;
		if (inFront > .5) {
			vec4 person = texture2D(source, uv);
			col = person.rgb + col * (1. - person.a);
			// Mobile overlays belong above the portrait and its readability scrim.
			if (mobile > .5) {
				col *= 1. - .96 * smoothstep(0., 1., (.65 - uv.y) / .65);
				col = mix(col, logo.rgb, logo.a);
				col = mix(col, detail.rgb, detail.a);
			}
			vec4 text = texture2D(content, uv);
			col = mix(col, text.rgb, text.a);
		}
		gl_FragColor = vec4(col, 1.);
	}
`;

// Final screen pass. The intro wave is an analytic ring (meniscus) that bends the scene and
// reveals it from `revealDark`; the pointer fluid adds a height field that refracts it.
// Behind mode composites the premultiplied portrait after water shading,
// retaining its translucent scroll trails and soft edges.
export const display = `
	uniform sampler2D scene, portrait, content;
	uniform float strength, refraction, dispersion, iridescence, inFront;
	uniform float waterReveal, revealAspect, fluidActive, introColour, introZoom;
	uniform vec3 revealDark;
	// The last frame of the page being left, in place of the dark cover on a page change, so the
	// wave ripples that page into this one (backdropOn: 1 while there is one)
	uniform sampler2D backdrop;
	uniform float backdropOn;
	uniform float rippleStrength, rippleWidth;
	uniform vec2 waveOrigin;
	uniform float waveSoftness, waveBend, waveRings, waveFrequency, waveDecay;
	uniform float waveLensWidth, waveLensFalloff, waveLensChroma, waveLensShadow;
	float field(vec2 p) {
		return texture2D(source, p).r * .4 + (texture2D(source, p + vec2(px.x, 0.)).r + texture2D(source, p - vec2(px.x, 0.)).r + texture2D(source, p + vec2(0., px.y)).r + texture2D(source, p - vec2(0., px.y)).r) * .15;
	}

	void main() {
		if (waterReveal >= 1. && fluidActive < .5 && inFront > .5) {
			// Mobile intro only: zoom the cached scene in the cheap display pass,
			// settling at its exact configured size before the colour fade finishes.
			vec2 introUV = (uv - vec2(.5)) / introZoom + vec2(.5);
			vec3 settled = texture2D(scene, introUV).rgb;
			if (introColour > 0.)settled = mix(vec3(dot(settled, vec3(.299, .587, .114))), settled, introColour);
			gl_FragColor = vec4(settled, 1.);
			return;
		}
		float l = 0., r = 0., b = 0., t = 0.;
		// The intro wave is analytical; only pointer-driven fluid needs height sampling.
		if (fluidActive > .5) {
			l = field(uv - vec2(px.x, 0.));
			r = field(uv + vec2(px.x, 0.));
			b = field(uv - vec2(0., px.y));
			t = field(uv + vec2(0., px.y));
		}
		// A single rounded water meniscus reveals the scene in this same optical pass.
		vec2 radial = (uv - waveOrigin) * vec2(revealAspect, 1.);
		float distanceFromCentre = length(radial);
		float envelope = smoothstep(0., .06, waterReveal) * (1. - smoothstep(.88, 1., waterReveal));
		float feather = .16 * rippleWidth * waveSoftness;
		float radius = mix(-feather * 2., length(max(waveOrigin, 1. - waveOrigin) * vec2(revealAspect, 1.)) + feather * 2., waterReveal);
		float edge = (distanceFromCentre - radius) / (.22 * rippleWidth * max(.1, waveLensWidth));
		float meniscus = exp(-pow(abs(edge), max(1., waveLensFalloff * 2.))) * envelope * rippleStrength;
		float trailing = min(edge, 0.);
		float rings = sin(trailing * waveFrequency) * exp(trailing * waveDecay) * smoothstep(0., .4, -edge) * waveRings * envelope * rippleStrength;
		// A broad, single-direction lens shoulder avoids the folded double ridge.
		float lens = (meniscus * .85 + rings) * waveBend;
		vec2 lensNormal = radial / max(distanceFromCentre, .001) * lens;
		// NOTE • Half the bend it had (.095): at the default refraction that one stretched the picture
		// to nearly twice its size inside the ring and squashed it to a sliver at the edge
		vec2 revealBend = lensNormal / vec2(revealAspect, 1.) * .0475;
		// The bend eases off toward whichever border it is heading for, over the outer third of the
		// screen, so it never samples past the picture. Past an edge the sampler repeats the edge's
		// last row of pixels, which dragged hair and fingers into long streaks as the wave passed.
		vec2 room = mix(uv, 1. - uv, step(0., revealBend));
		revealBend *= smoothstep(vec2(0.), vec2(.35 / revealAspect, .35), room);
		// Only the pointer fluid lights the surface: lit by the intro lens too, its pearl and shine
		// drew a bright band of their own riding just behind the wave
		vec2 slope = vec2(r - l, t - b) * 3.4, bend = slope * refraction + revealBend;
		vec3 n = normalize(vec3(-slope, 1.));
		// Sample the scene through the combined bend, splitting red and blue for dispersion
		vec3 col = texture2D(scene, uv + bend).rgb;
		vec2 chromaticBend = (bend - revealBend) * dispersion + revealBend * dispersion * waveLensChroma;
		col.r = texture2D(scene, uv + bend + chromaticBend).r;
		col.b = texture2D(scene, uv + bend - chromaticBend).b;

		// Lighting on the water surface: pearl tint, highlights and a slight darkening
		float ridge = clamp(length(slope) * 2.6, 0., 1.), light = dot(n, normalize(vec3(-.45, .65, .7)));
		float shine = pow(max(0., dot(n, normalize(vec3(-.35, .5, 1.)))), 28.);
		float opposite = pow(max(0., dot(n, normalize(vec3(.5, -.35, 1.)))), 22.);
		vec3 pearl = mix(vec3(.52, .69, .96), vec3(1., .76, .52), smoothstep(-.18, .2, slope.x + slope.y * .65));
		col += ridge * strength * ((pearl - .78) * iridescence + vec3((light - .76) * .10));
		col = mix(col, vec3(1.), clamp(shine * ridge * .78 * strength, 0., .95));
		col += vec3(.035, .065, .08) * opposite * ridge * strength;
		col -= vec3(.015, .012, .008) * ridge * strength;
		col = clamp(col, 0., 1.);
		if (inFront < .5) {
			vec4 person = texture2D(portrait, uv + revealBend);
			col = person.rgb + col * (1. - person.a);
			vec4 text = texture2D(content, uv + bend);
			col = mix(col, text.rgb, text.a);
		}
		// Refract the dark/light boundary too: it belongs to the glass, not a CSS cutout.
		float revealed = 1. - smoothstep(-feather, feather, distanceFromCentre - radius);
		if (waterReveal >= 1.) revealed = 1.;
		vec3 outside = revealDark;
		if (backdropOn > .5) {
			// Seen through the same lens as this scene, so the ring bends both pages as one sheet
			vec2 fringe = revealBend * dispersion * waveLensChroma;
			outside = vec3(
				texture2D(backdrop, uv + revealBend + fringe).r,
				texture2D(backdrop, uv + revealBend).g,
				texture2D(backdrop, uv + revealBend - fringe).b
			);
		}
		col = mix(outside, col, revealed);

		// The wave's only shading is its own shadow. Its reflection and caustic highlights each drew
		// a separate bright ring (the caustic a fixed distance behind the edge), which read as extra waves.
		col *= 1. - clamp(meniscus * .035 * waveLensShadow, 0., .9);
		gl_FragColor = vec4(col, 1.);
	}
`;
