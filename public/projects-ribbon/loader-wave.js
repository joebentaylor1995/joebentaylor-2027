'use strict';

// Loader wave
// ------------
// Full-screen post-process that reveals the ribbon with an expanding, lens-like wave.
// Created by app.js (`loaderWave`) with its WebGL context: app.js draws the scene into this
// pass's framebuffer between `begin()` and `end()`, and sets `progress` (0..1) and `settings`.
// GL resources are created lazily on first use and released by `dispose()`.

// A temporary screen-space pass: the live ribbon is refracted, not just masked.
class RibbonLoaderWave {
	constructor(gl) {
		this.gl = gl;
		this.progress = 0;
		this.resources = null;
		// The last frame of the page being left (a canvas), drawn outside the ring in place of the dark
		// cover on a page change, so the wave ripples that page into the ribbon. Null on a first load.
		this.backdrop = null;
		this.backdropFrame = null;
		this.backdropTexture = null;

		// Shader tuning. Every key except originX / originY is also a uniform of the same name;
		// origin is a percentage of the screen, the rest are multipliers (1 = neutral).
		this.settings = {
			originX: 50,
			originY: 50,
			width: 1,
			softness: 1,
			lensWidth: 1,
			lensFalloff: 1,
			strength: 1,
			bend: 1.2,
			lensChroma: 1,
			lensShadow: 1,
			rings: 0,
			frequency: 3.5,
			decay: 4.6,
			reflection: 1,
			caustic: 1,
		};

		// NOTE • Linked now without reading it back (gl-async.js), so the GPU process compiles it while the ribbon loads
		// its posters; create() reads the result in the first wave frame, which used to compile it there and then.
		this.linking = linkProgramAsync(gl, this.shaders());
	}

	// The wave's shaders, as [type, source] pairs.
	shaders() {
		const gl = this.gl;
		return [
			[
				gl.VERTEX_SHADER,
				`
				attribute vec2 position;
				varying vec2 uv;
				void main() {
					uv = position * .5 + .5;
					gl_Position = vec4(position, 0., 1.);
				}
			`,
			],
			[
				gl.FRAGMENT_SHADER,
				`
				precision highp float;
				varying vec2 uv;
				uniform sampler2D scene;
				uniform float progress, aspect, width, softness, lensWidth, lensFalloff, strength, bend, lensChroma, lensShadow, rings, frequency, decay;
				uniform vec2 origin;
				uniform sampler2D backdrop;
				uniform float backdropOn;
				void main() {
					// Distance from the wave origin, scaled by aspect so the wave is circular on screen.
					vec2 radial = (uv - origin) * vec2(aspect, 1.);
					float distance = length(radial);

					// Fade the effect in over the first 6% and out over the last 12% of progress.
					float envelope = smoothstep(0., .06, progress) * (1. - smoothstep(.88, 1., progress));

					// The wavefront grows from just inside the origin to just past the farthest corner.
					float feather = max(.001, .16 * width * softness);
					float radius = mix(-feather * 2., length(max(origin, 1. - origin) * vec2(aspect, 1.)) + feather * 2., progress);

					// Signed distance to the front, then a bell-shaped lens (meniscus) centred on it.
					float edge = (distance - radius) / (.22 * max(.01, width) * max(.1, lensWidth));
					float meniscus = exp(-pow(abs(edge), max(1., lensFalloff * 2.))) * envelope * strength;

					// Optional decaying ripples trailing behind the front.
					float trailing = min(edge, 0.);
					float ripple = sin(trailing * frequency) * exp(trailing * decay) * smoothstep(0., .4, -edge) * rings * envelope * strength;

					// Refraction: push the sample point radially, with a slight red/blue split.
					// NOTE • Kept in step with the homepage hero's wave (liquid-shaders.ts, display): half the bend it
					// had (.095), which stretched the picture to nearly twice its size inside the ring.
					vec2 normal = radial / max(distance, .001) * (meniscus * .85 + ripple) * bend;
					vec2 offset = normal / vec2(aspect, 1.) * .0475;
					// The bend eases off toward whichever border it is heading for, over the outer third of the screen,
					// so it never samples past the picture (which repeats the edge's pixels as long streaks).
					vec2 room = mix(uv, 1. - uv, step(0., offset));
					offset *= smoothstep(vec2(0.), vec2(.35 / aspect, .35), room);
					vec2 chroma = offset * .02 * lensChroma;
					vec3 colour = texture2D(scene, clamp(uv + offset, 0., 1.)).rgb;
					colour.r = texture2D(scene, clamp(uv + offset + chroma, 0., 1.)).r;
					colour.b = texture2D(scene, clamp(uv + offset - chroma, 0., 1.)).b;

					// Inside the front shows the scene; outside is flat dark grey (18/255), or the page being left
					// seen through the same lens, so the ring bends both pages as one sheet.
					float revealed = 1. - smoothstep(-feather, feather, distance - radius);
					vec3 outside = vec3(18. / 255.);
					if (backdropOn > .5)
						outside = vec3(
							texture2D(backdrop, clamp(uv + offset + chroma, 0., 1.)).r,
							texture2D(backdrop, clamp(uv + offset, 0., 1.)).g,
							texture2D(backdrop, clamp(uv + offset - chroma, 0., 1.)).b
						);
					colour = mix(outside, colour, revealed);

					// The wave's only shading is its own shadow: its reflection and caustic highlights each drew a
					// separate bright ring, which read as extra waves (as on the hero).
					colour *= 1. - clamp(meniscus * .035 * lensShadow, 0., .9);
					gl_FragColor = vec4(colour, 1.);
				}
			`,
			],
		];
	}

	// Reads the program's link result (throwing any compile or link error) and allocates the buffer, scene texture,
	// framebuffer and depth buffer.
	create() {
		const gl = this.gl;
		const linking = this.linking || linkProgramAsync(gl, this.shaders());
		this.linking = null;
		const program = checkProgram(gl, linking, true);

		// One oversized triangle that covers the whole viewport.
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

		// Offscreen target the scene is rendered into (sized in `begin()`).
		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
			gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
		for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
			gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
		const framebuffer = gl.createFramebuffer(),
			depth = gl.createRenderbuffer();

		const uniforms = {};
		for (const name of ['scene', 'progress', 'aspect', 'origin', 'backdrop', 'backdropOn', ...Object.keys(this.settings)])
			uniforms[name] = gl.getUniformLocation(program, name);

		this.resources = {
			program,
			buffer,
			texture,
			framebuffer,
			depth,
			uniforms,
			position: gl.getAttribLocation(program, 'position'),
			width: 0,
			height: 0,
		};
	}

	// Uploads the page being left's frame once per page change, and frees it when there is none.
	syncBackdrop() {
		const gl = this.gl,
			frame = this.backdrop;
		if (frame === this.backdropFrame) return;
		this.backdropFrame = frame;
		if (!frame) {
			gl.deleteTexture(this.backdropTexture);
			this.backdropTexture = null;
			return;
		}
		if (!this.backdropTexture) {
			this.backdropTexture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, this.backdropTexture);
			for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
				gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
			for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
				gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
		}
		gl.bindTexture(gl.TEXTURE_2D, this.backdropTexture);
		// A canvas's rows run top to bottom; this pass's uv runs bottom to top.
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
	}

	// Redirects drawing into the offscreen framebuffer, resizing it to the canvas when needed.
	// Returns false once the wave has finished (`progress` >= 1), when no pass is needed.
	begin() {
		if (this.progress >= 1) return false;
		if (!this.resources) this.create();
		this.syncBackdrop();

		const gl = this.gl,
			r = this.resources,
			w = gl.canvas.width,
			h = gl.canvas.height;

		gl.bindFramebuffer(gl.FRAMEBUFFER, r.framebuffer);

		if (r.width !== w || r.height !== h) {
			r.width = w;
			r.height = h;
			gl.bindTexture(gl.TEXTURE_2D, r.texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r.texture, 0);
			gl.bindRenderbuffer(gl.RENDERBUFFER, r.depth);
			gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r.depth);
			if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
				throw Error('Ribbon wave framebuffer unavailable');
		}
		return true;
	}

	// Draws the captured scene to the canvas through the wave shader.
	end() {
		const gl = this.gl,
			r = this.resources;

		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		gl.useProgram(r.program);
		gl.bindBuffer(gl.ARRAY_BUFFER, r.buffer);
		gl.enableVertexAttribArray(r.position);
		gl.vertexAttribPointer(r.position, 2, gl.FLOAT, false, 0, 0);

		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, r.texture);
		gl.uniform1i(r.uniforms.scene, 0);
		gl.uniform1f(r.uniforms.progress, this.progress);
		gl.uniform1f(r.uniforms.aspect, r.width / r.height);
		gl.uniform2f(r.uniforms.origin, this.settings.originX / 100, this.settings.originY / 100);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, this.backdropTexture);
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform1i(r.uniforms.backdrop, 1);
		gl.uniform1f(r.uniforms.backdropOn, this.backdropTexture ? 1 : 0);

		// originX / originY have no uniform of their own, so they are skipped here.
		for (const [key, value] of Object.entries(this.settings))
			if (r.uniforms[key]) gl.uniform1f(r.uniforms[key], value);

		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	// Frees every GL resource; `create()` runs again if the pass is needed later.
	dispose() {
		const gl = this.gl;
		// A wave that never drew still has its early link to release.
		if (this.linking) {
			gl.deleteProgram(this.linking.program);
			for (const shader of this.linking.shaders) gl.deleteShader(shader);
			this.linking = null;
		}
		gl.deleteTexture(this.backdropTexture);
		this.backdrop = this.backdropFrame = this.backdropTexture = null;
		const r = this.resources;
		if (!r) return;

		gl.deleteProgram(r.program);
		gl.deleteBuffer(r.buffer);
		gl.deleteTexture(r.texture);
		gl.deleteFramebuffer(r.framebuffer);
		gl.deleteRenderbuffer(r.depth);
		this.resources = null;
	}
}
