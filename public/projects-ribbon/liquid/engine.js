'use strict';

// Ribbon options (experiment)
// ------------
// A hundred alternatives to the featured ribbon, tried at /projects/?ribbon=1 to ?ribbon=100. Loaded by app.js only when the
// address asks for it, so the live ribbon ships none of this. Each option (the …options.js files) is one full-screen
// fragment shader, with its dials listed in settings.js; this file owns what they share: the project images
// (app.js's atlas, so videos keep playing), a frosted copy of them, a pool of ripples stirred by the pointer and by
// scrolling, and picking.
// app.js keeps the scroll position, input, grid, page waves and the opening transition.

class LiquidRibbon {
	// Ripple pool: cells across, steps per second, and the most steps one frame may catch up on
	static POOL_WIDTH = 192;
	static POOL_RATE = 120;
	static POOL_MAX_STEPS = 4;
	// Frosted copy: pixels per project tile
	static FROST_WIDTH = 96;
	static FROST_HEIGHT = 60;
	// Titles drawn for the options that write them in the water
	static TITLE_WIDTH = 1024;
	static TITLE_HEIGHT = 256;
	static MAX_TITLES = 8;
	// Letters of those titles for the code rain: one row a project, its name repeated along it. Same letters and font as
	// the case studies' outro (src/components/ProjectOutro/Matrix/engine.ts).
	static GLYPH_CELL = 32;
	static GLYPH_COLUMNS = 16;
	// Where the scroll has been, for the option that shows the past: samples kept, spread over its delay
	static PAST_SAMPLES = 16;
	static PAST_SECONDS = 0.4;
	// The slosh: a spring driven by scroll speed, so the water keeps rocking after the scroll has stopped
	static SLOSH_STIFFNESS = 46;
	static SLOSH_DAMPING = 5;
	static FULL_SPEED = 6;
	// Reading a pixel back waits for the GPU, so hovering asks at most this often (a click always asks)
	static HOVER_PICK_MS = 120;

	constructor(gl) {
		this.gl = gl;
		this.option = null;
		this.programs = new Map();
		this.time = 0;
		this.lastFrame = 0;
		this.poolDebt = 0;
		this.slosh = { value: 0, speed: 0 };
		this.pointer = { x: 0.5, y: 0.5, lastX: 0.5, lastY: 0.5, active: 0, inside: false };
		this.hover = { at: 0, key: '', result: null };
		this.frostedFrom = null;
		this.titledFrom = null;
		this.history = [];
		this.past = new Float32Array(LiquidRibbon.PAST_SAMPLES);

		// One oversized triangle that covers the whole viewport
		this.triangle = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, this.triangle);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

		const halfFloat = gl.getExtension('OES_texture_half_float');
		gl.getExtension('OES_texture_half_float_linear');
		gl.getExtension('EXT_color_buffer_half_float');
		this.poolType = halfFloat?.HALF_FLOAT_OES ?? gl.UNSIGNED_BYTE;

		this.pixel = this.target(1, 1);
		this.poolProgram = this.link(LIQUID_POOL);
		this.frostProgram = this.link(LIQUID_FROST);
		this.copyProgram = this.link(LIQUID_COPY);
		this.listen();
		this.pane = new LiquidPane(this);
	}

	get active() {
		return !!this.option;
	}

	// GL helpers
	// ------------
	link(fragment) {
		const gl = this.gl;
		const program = checkProgram(
			gl,
			linkProgramAsync(gl, [
				[gl.VERTEX_SHADER, LIQUID_VERTEX],
				[gl.FRAGMENT_SHADER, fragment],
			]),
			true
		);
		const uniforms = {};
		const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < total; i++) {
			const { name } = gl.getActiveUniform(program, i);
			uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms, position: gl.getAttribLocation(program, 'aPosition') };
	}

	target(width, height, type = this.gl.UNSIGNED_BYTE) {
		const gl = this.gl;
		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
			gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
		for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
			gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, type, null);
		const framebuffer = gl.createFramebuffer();
		const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING);
		gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.clearColor(...LIQUID_PAPER, 1);
		gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
		return { texture, framebuffer, width, height };
	}

	release(target) {
		if (!target) return;
		this.gl.deleteTexture(target.texture);
		this.gl.deleteFramebuffer(target.framebuffer);
	}

	// Binds textures to units in order, naming each unit's sampler uniform
	bindTextures(uniforms, textures) {
		const gl = this.gl;
		Object.entries(textures).forEach(([name, item], unit) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, item);
			gl.uniform1i(uniforms[name] ?? null, unit);
		});
		gl.activeTexture(gl.TEXTURE0);
	}

	cover(item) {
		const gl = this.gl;
		gl.bindBuffer(gl.ARRAY_BUFFER, this.triangle);
		gl.enableVertexAttribArray(item.position);
		gl.vertexAttribPointer(item.position, 2, gl.FLOAT, false, 0, 0);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	// Shared inputs
	// ------------
	// The frosted copy of the projects: shrunk, then blurred each way inside its own tile
	frost() {
		const fresh = this.frostedFrom === texture && !(videoSlides.length && this.frames % 6 === 0);
		if (fresh) return;
		const gl = this.gl;
		const width = LiquidRibbon.FROST_WIDTH * atlasColumns,
			height = LiquidRibbon.FROST_HEIGHT * atlasRows;
		if (this.frosted?.[0].width !== width || this.frosted[0].height !== height) {
			this.frosted?.forEach(item => this.release(item));
			this.frosted = [this.target(width, height), this.target(width, height)];
		}
		const [first, second] = this.frosted;
		const { program, uniforms } = this.frostProgram;
		gl.useProgram(program);
		gl.uniform2f(uniforms.uAtlasGrid, atlasColumns, atlasRows);
		gl.viewport(0, 0, width, height);
		for (const [from, to, x, y] of [
			[texture, first, 0, 0],
			[first.texture, second, 1, 0],
			[second.texture, first, 0, 1],
		]) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, to.framebuffer);
			gl.uniform2f(uniforms.uAxis, x, y);
			this.bindTextures(uniforms, { uSource: from });
			this.cover(this.frostProgram);
		}
		this.frostedFrom = texture;
	}

	// Project names as white text, one row each, for the options that write them
	titles() {
		if (this.titledFrom === names) return;
		const gl = this.gl;
		const { TITLE_WIDTH, TITLE_HEIGHT, MAX_TITLES } = LiquidRibbon;
		const sheet = document.createElement('canvas');
		sheet.width = TITLE_WIDTH;
		sheet.height = TITLE_HEIGHT * MAX_TITLES;
		const context = sheet.getContext('2d');
		context.fillStyle = '#fff';
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		names.slice(0, MAX_TITLES).forEach((name, index) => {
			context.font = '400 230px "PP Neue Montreal", sans-serif';
			const size = Math.min(230, (230 * TITLE_WIDTH * 0.94) / context.measureText(name).width);
			context.font = `400 ${size}px "PP Neue Montreal", sans-serif`;
			context.fillText(name, TITLE_WIDTH / 2, TITLE_HEIGHT * (index + 0.52));
		});
		this.titleTexture ||= this.target(1, 1).texture;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.titleTexture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);

		const { GLYPH_CELL, GLYPH_COLUMNS } = LiquidRibbon;
		sheet.width = GLYPH_CELL * GLYPH_COLUMNS;
		sheet.height = GLYPH_CELL * MAX_TITLES;
		context.fillStyle = '#fff';
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		context.font = '25px monospace';
		names.slice(0, MAX_TITLES).forEach((name, row) => {
			const letters = Array.from(`${name.trim().toUpperCase()} `);
			for (let column = 0; column < GLYPH_COLUMNS; column++)
				context.fillText(letters[column % letters.length], GLYPH_CELL * (column + 0.5), GLYPH_CELL * (row + 0.5));
		});
		this.glyphTexture ||= this.target(1, 1).texture;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.glyphTexture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
		// How many letters along each row hold whole names
		this.nameSpans = names.map(name => {
			const long = Array.from(name.trim()).length + 1;
			return Math.max(1, Math.floor(GLYPH_COLUMNS / long)) * long;
		});
		this.titledFrom = names;
	}

	// Remembers the scroll position, and works out where it was at even steps back in time
	remember(now) {
		this.history.push({ now, position });
		while (this.history.length > 2 && now - this.history[1].now > 3000) this.history.shift();
		const span = LiquidRibbon.PAST_SECONDS * 1000 * (this.look.kDelay ?? 1);
		let at = this.history.length - 1;
		for (let i = 0; i < this.past.length; i++) {
			const then = now - (i / (this.past.length - 1)) * span;
			while (at > 0 && this.history[at].now > then) at--;
			const a = this.history[at],
				b = this.history[at + 1] || a;
			const part = b.now > a.now ? Math.max(0, Math.min(1, (then - a.now) / (b.now - a.now))) : 0;
			this.past[i] = reduced ? position : a.position + (b.position - a.position) * part;
		}
	}

	// Steps the ripple pool: r is the height, g the height before it, b how far the pointer has wiped a spot clear
	stir(dt, speed) {
		const gl = this.gl;
		const width = LiquidRibbon.POOL_WIDTH,
			height = Math.max(32, Math.round((width * innerHeight) / innerWidth));
		if (this.pool?.[0].height !== height) {
			this.pool?.forEach(item => this.release(item));
			this.pool = [this.target(width, height, this.poolType), this.target(width, height, this.poolType)];
		}
		this.poolDebt = Math.min(this.poolDebt + dt * LiquidRibbon.POOL_RATE, LiquidRibbon.POOL_MAX_STEPS);
		const steps = Math.floor(this.poolDebt);
		if (!steps) return;
		this.poolDebt -= steps;

		const pointer = this.pointer;
		const travel = Math.hypot(pointer.x - pointer.lastX, pointer.y - pointer.lastY);
		const { program, uniforms } = this.poolProgram;
		gl.useProgram(program);
		gl.viewport(0, 0, width, height);
		gl.uniform2f(uniforms.uTexel, 1 / width, 1 / height);
		gl.uniform1f(uniforms.uKeep, 0.9988 ** (this.look.kHeal ?? 1));
		gl.uniform1f(uniforms.uAspect, innerWidth / innerHeight);
		gl.uniform2f(uniforms.uFrom, pointer.lastX, pointer.lastY);
		gl.uniform2f(uniforms.uTo, pointer.x, pointer.y);
		for (let step = 0; step < steps; step++) {
			// Scrolling drops rain into the pool, at a random spot each step
			const raining = !reduced && !this.option.dry && Math.random() < speed * 0.3;
			gl.uniform3f(uniforms.uDrop, Math.random(), Math.random(), raining ? 0.12 * speed : 0);
			gl.uniform1f(uniforms.uForce, step || reduced ? 0 : Math.min(0.16, travel * 3.2) * this.look.kRipple);
			gl.uniform1f(uniforms.uWipe, step ? 0 : Math.min(1, travel * 90));
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.pool[1].framebuffer);
			this.bindTextures(uniforms, { uField: this.pool[0].texture });
			this.cover(this.poolProgram);
			this.pool.reverse();
		}
		pointer.lastX = pointer.x;
		pointer.lastY = pointer.y;
	}

	// Drawing
	// ------------
	setUniforms(uniforms, width, height, picking, opacity) {
		const gl = this.gl;
		const pace = reduced ? 0 : scrollVelocity * this.look.kReact;
		const speed = Math.min(1, Math.abs(pace) / LiquidRibbon.FULL_SPEED);
		gl.uniform2f(uniforms.uAtlasGrid ?? null, atlasColumns, atlasRows);
		gl.uniform2f(uniforms.uView ?? null, width, height);
		gl.uniform2f(uniforms.uScreen ?? null, innerWidth, innerHeight);
		gl.uniform1fv(uniforms['uPast[0]'] ?? null, this.past);
		for (const [key, value] of Object.entries(this.look))
			if (uniforms[key]) Array.isArray(value) ? gl.uniform3fv(uniforms[key], value) : gl.uniform1f(uniforms[key], value);
		gl.uniform2f(uniforms.uPoolTexel ?? null, 1 / this.pool[0].width, 1 / this.pool[0].height);
		gl.uniform1f(uniforms.uCount ?? null, count);
		gl.uniform1f(uniforms.uPosition ?? null, position);
		gl.uniform1f(uniforms.uVelocity ?? null, Math.max(-10, Math.min(10, pace)));
		gl.uniform1f(uniforms.uSpeed ?? null, speed * speed * (3 - 2 * speed));
		gl.uniform1f(uniforms.uSlosh ?? null, Math.max(-2.5, Math.min(2.5, this.slosh.value * this.look.kReact)));
		gl.uniform1f(uniforms.uTime ?? null, this.time);
		gl.uniform1f(uniforms.uPick ?? null, picking ? 1 : 0);
		gl.uniform1f(uniforms.uOpacity ?? null, opacity);
		gl.uniform3f(uniforms.uPointer ?? null, this.pointer.x, this.pointer.y, this.pointer.active);
		gl.uniform3f(uniforms.uPaper ?? null, ...LIQUID_PAPER);
		if (this.option.band) this.setBandUniforms(uniforms);
		this.bindTextures(uniforms, {
			uAtlas: texture,
			uFrost: this.frosted[0].texture,
			uPool: this.pool[0].texture,
			uTitles: this.titleTexture,
			uGlyphs: this.glyphTexture,
		});
	}

	// The live ribbon's own shape, for the options that keep it
	setBandUniforms(uniforms) {
		const gl = this.gl;
		const view = featuredView();
		const scroll = band => ribbonBandScroll(ribbonBandShift(band));
		gl.uniform4f(
			uniforms.uBand ?? null,
			ribbonRadius(view.curve),
			ribbonDistance(view.distance),
			view.scale / 100,
			(view.rotation * Math.PI) / 180
		);
		gl.uniform1f(uniforms.uPitch ?? null, ribbonPitch(state.vertical));
		gl.uniform1f(uniforms.uVertical ?? null, state.vertical);
		gl.uniform1f(uniforms.uStacked ?? null, state.stacked);
		gl.uniform2f(uniforms.uStack ?? null, scroll(-1), scroll(1));
		const spans = [-1, 0, 1, 2].map(step => this.nameSpans.at((Math.floor(position) + step) % count) ?? 0);
		gl.uniform4f(uniforms.uNameSpan ?? null, ...spans);
		gl.uniform1f(uniforms.uBlur ?? null, reduced ? 0 : featuredBlur(scrollVelocity, state.blurThreshold, state.blur));
	}

	// app.js asks for the ribbon's view through here, so the pane's size and curve reach picking and the opening too
	view(view) {
		if (!this.option?.band) return view;
		return { ...view, scale: view.scale * this.look.kSize, curve: Math.min(100, view.curve * this.look.kCurve) };
	}

	// How tall the front project stands on screen, in CSS pixels
	tileHeight() {
		const { tile, full, band } = this.option;
		if (band) {
			const view = featuredView();
			const picture = ribbonRadius(view.curve) * ribbonPitch(state.vertical) * (state.vertical ? 1 : 0.625);
			const grown = tile ** (this.look.kLift ?? 1);
			return (grown * picture * view.scale * innerHeight) / (200 * RIBBON_FOCAL * ribbonDistance(view.distance));
		}
		if (full) return this.look.kSize * Math.max(innerHeight, innerWidth / 1.6);
		return (this.look.kSize * tile * innerHeight) / Math.max(1, (1.12 * innerHeight) / innerWidth);
	}

	// Draws the chosen option in place of the ribbon strip. `opacity` fades it while the grid takes over.
	draw(opacity) {
		const gl = this.gl;
		const now = performance.now();
		const dt = Math.min((now - (this.lastFrame || now)) / 1000, 0.05);
		this.lastFrame = now;
		this.frames = (this.frames || 0) + 1;
		if (!reduced) this.time += dt * this.look.kFlow;
		this.remember(now);

		const { SLOSH_STIFFNESS, SLOSH_DAMPING, FULL_SPEED } = LiquidRibbon;
		const push = reduced ? 0 : Math.max(-1.4, Math.min(1.4, scrollVelocity / FULL_SPEED));
		this.slosh.speed += ((push - this.slosh.value) * SLOSH_STIFFNESS - this.slosh.speed * SLOSH_DAMPING) * dt;
		this.slosh.value += this.slosh.speed * dt;
		this.pointer.active += ((this.pointer.inside ? 1 : 0) - this.pointer.active) * (1 - Math.exp(-dt * 6));

		// The page waves draw the ribbon into their own framebuffer, so go back to whichever was bound
		const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		this.frost();
		this.titles();
		this.stir(dt, Math.min(1, Math.abs(scrollVelocity) / FULL_SPEED));

		// Heavier options draw at fewer pixels and are scaled up
		const { width, height } = canvas;
		const scale = Math.min(1, Math.sqrt((this.option.pixels ?? Infinity) / (width * height)));
		const item = this.programs.get(this.option.id);
		let small = null;
		if (scale < 1) {
			const w = Math.round(width * scale),
				h = Math.round(height * scale);
			if (this.small?.width !== w || this.small.height !== h) {
				this.release(this.small);
				this.small = this.target(w, h);
			}
			small = this.small;
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, small ? small.framebuffer : bound);
		gl.viewport(0, 0, small?.width ?? width, small?.height ?? height);
		gl.useProgram(item.program);
		this.setUniforms(item.uniforms, small?.width ?? width, small?.height ?? height, false, opacity);
		this.cover(item);
		if (small) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
			gl.viewport(0, 0, width, height);
			gl.useProgram(this.copyProgram.program);
			this.bindTextures(this.copyProgram.uniforms, { uSource: small.texture });
			this.cover(this.copyProgram);
		}
		gl.enable(gl.DEPTH_TEST);
	}

	// Which project is under a point: draws that single pixel with the shader answering { project, u, v } instead of a
	// colour, so picking always matches the picture however bent it is.
	pick(clientX, clientY, exact) {
		if (!this.pool || !this.frosted) return null;
		const now = performance.now();
		if (!exact && now - this.hover.at < LiquidRibbon.HOVER_PICK_MS) return this.hover.result;
		const gl = this.gl;
		const item = this.programs.get(this.option.id);
		const { width, height } = canvas;
		const x = Math.max(0, Math.min(width - 1, Math.floor((clientX / innerWidth) * width))),
			y = Math.max(0, Math.min(height - 1, Math.floor((1 - clientY / innerHeight) * height)));
		const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.pixel.framebuffer);
		gl.viewport(-x, -y, width, height);
		gl.useProgram(item.program);
		this.setUniforms(item.uniforms, width, height, true, 1);
		this.cover(item);
		const answer = new Uint8Array(4);
		gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, answer);
		gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
		gl.viewport(0, 0, width, height);
		gl.enable(gl.DEPTH_TEST);

		let result = null;
		// Half an answer: the band is seen undisturbed here, so the live ribbon's own maths can take over
		if (answer[3] > 127 && answer[3] < 200) result = 'live';
		else if (answer[3] > 127 && answer[0] < count) {
			// The opening transition starts from a flat tile lined up with the image at the pressed spot, measured from the
			// middle of the screen
			const tile = this.tileHeight();
			const size = { width: tile * 1.6, height: tile };
			result = {
				...featured[answer[0]],
				ribbonHit: {
					rect: {
						size,
						centre: {
							x: clientX - innerWidth / 2 - (answer[1] / 255 - 0.5) * size.width,
							y: clientY - innerHeight / 2 - (answer[2] / 255 - 0.5) * size.height,
						},
					},
				},
			};
		}
		this.hover = { at: now, result };
		return result;
	}

	// Options
	// ------------
	listen() {
		const move = event => {
			this.pointer.x = event.clientX / innerWidth;
			this.pointer.y = 1 - event.clientY / innerHeight;
			// The first touch or entry must not drag a wave in from where the pointer last was
			if (!this.pointer.inside || event.type === 'pointerdown') {
				this.pointer.lastX = this.pointer.x;
				this.pointer.lastY = this.pointer.y;
			}
			this.pointer.inside = true;
		};
		canvas.addEventListener('pointermove', move, { passive: true });
		canvas.addEventListener('pointerdown', move, { passive: true });
		canvas.addEventListener('pointerleave', () => {
			this.pointer.inside = false;
		});
	}

	// 0 is the ribbon as it is today
	select(id) {
		const option = LIQUID_OPTIONS.find(item => item.id === id) || null;
		if (option && !this.programs.has(id)) this.programs.set(id, this.link(option.fragment));
		// The worlds scroll sideways, on phones too; the bands keep the live layout unless they say otherwise
		this.layout ??= { vertical: state.vertical, stacked: state.stacked };
		Object.assign(state, this.layout, option && !option.band ? { vertical: 0, stacked: 0 } : option?.layout);
		syncDirection();
		this.option = option;
		this.hover.at = 0;
		this.restyle();
		const url = new URL(routeLocation.href);
		url.searchParams.set('ribbon', String(option?.id ?? 0));
		routeHistory.replaceState(routeHistory.state, '', url);
		this.pane.show(option);
		requestRender();
	}

	// Takes the option's dials as they stand (settings.js) as numbers for its shader
	restyle() {
		this.look = this.option ? this.pane.look(this.option) : {};
		requestRender();
	}
}

// Shaders shared by every option
// ------------
// The site's --brand-c1 dark, as the canvas's clear colour
const LIQUID_PAPER = [18 / 255, 18 / 255, 18 / 255];

const LIQUID_VERTEX = `
	attribute vec2 aPosition;
	varying vec2 vUv;
	void main() {
		vUv = aPosition * .5 + .5;
		gl_Position = vec4(aPosition, 0., 1.);
	}
`;

const LIQUID_COPY = `
	precision highp float;
	varying vec2 vUv;
	uniform sampler2D uSource;
	void main() {
		gl_FragColor = vec4(texture2D(uSource, vUv).rgb, 1.);
	}
`;

// uAxis 0,0 shrinks the full-size projects; 1,0 and 0,1 blur the small copy along that axis. Samples stay inside
// their own tile so neighbouring projects never bleed into each other.
const LIQUID_FROST = `
	precision highp float;
	varying vec2 vUv;
	uniform sampler2D uSource;
	uniform vec2 uAtlasGrid, uAxis;
	vec3 tap(vec2 tile, vec2 inside) {
		return texture2D(uSource, (tile + clamp(inside, .004, .996)) / uAtlasGrid).rgb;
	}
	void main() {
		vec2 grid = vUv * uAtlasGrid, tile = floor(grid), inside = fract(grid);
		vec3 sum = vec3(0.);
		float weight = 0.;
		if (uAxis.x + uAxis.y < .5) {
			for (int y = 0; y < 6; y++)
				for (int x = 0; x < 6; x++)
					sum += tap(tile, inside + (vec2(float(x), float(y)) - 2.5) / vec2(96., 60.) / 6.);
			gl_FragColor = vec4(sum / 36., 1.);
			return;
		}
		for (int i = -12; i <= 12; i++) {
			float at = float(i) / 12.;
			float w = exp(-at * at * 3.);
			sum += tap(tile, inside + uAxis * at * vec2(.11, .176)) * w;
			weight += w;
		}
		gl_FragColor = vec4(sum / weight, 1.);
	}
`;

// The wave equation on a small grid, plus drops from the pointer's path and from scrolling
const LIQUID_POOL = `
	precision highp float;
	varying vec2 vUv;
	uniform sampler2D uField;
	uniform vec2 uTexel, uFrom, uTo;
	uniform vec3 uDrop;
	uniform float uAspect, uForce, uWipe, uKeep;
	void main() {
		vec4 here = texture2D(uField, vUv);
		float around = texture2D(uField, vUv + vec2(uTexel.x, 0.)).r + texture2D(uField, vUv - vec2(uTexel.x, 0.)).r
			+ texture2D(uField, vUv + vec2(0., uTexel.y)).r + texture2D(uField, vUv - vec2(0., uTexel.y)).r;
		float height = (around * .5 - here.g) * .985;
		vec2 fit = vec2(uAspect, 1.), p = vUv * fit, a = uFrom * fit, b = uTo * fit, path = b - a;
		float along = clamp(dot(p - a, path) / (dot(path, path) + 1e-6), 0., 1.);
		float away = length(p - a - path * along);
		height -= uForce * exp(-away * away / .0011);
		float drop = length(p - uDrop.xy * fit);
		height -= uDrop.z * exp(-drop * drop / .0008);
		float wiped = max(here.b * uKeep, uWipe * (1. - smoothstep(.045, .075, away)));
		gl_FragColor = vec4(clamp(height, -1., 1.), here.r, wiped, 1.);
	}
`;

// Prepended to every option, which supplies `vec3 scene(vec2 p, inout vec4 hit)`. p is centred, y up, 1 at the top
// edge (a little more on tall screens, so a 16:10 slide still fits). hit is { project, u, v, 1 } for picking.
const LIQUID_HEAD = `
	precision highp float;
	varying vec2 vUv;
	uniform sampler2D uAtlas, uFrost, uPool, uTitles, uGlyphs;
	uniform vec2 uAtlasGrid, uView, uScreen, uPoolTexel;
	uniform vec3 uPointer, uPaper;
	uniform float uCount, uPosition, uVelocity, uSpeed, uSlosh, uTime, uPick, uOpacity;
	// The dials every option shares (settings.js)
	uniform float kSize, kBend, kSplit, kShine, kRipple;
	uniform vec3 kTint;

	const float PI = 3.14159265359;
	const vec3 WARM = vec3(1., .78, .56);
	#define COOL kTint
	// The lamp takes its colour from the pane, measured against the blue it was lit with
	#define LAMP (kTint / vec3(.62, .78, 1.))

	float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
	float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
	float noise(vec2 p) {
		vec2 i = floor(p), f = fract(p);
		f = f * f * f * (f * (f * 6. - 15.) + 10.);
		return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
	}
	mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
	float box(vec2 p, vec2 size, float radius) {
		vec2 q = abs(p) - size + radius;
		return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - radius;
	}
	// Smooth union: two shapes closer than k run together like drops
	float melt(float a, float b, float k) {
		float h = max(k - abs(a - b), 0.) / k;
		return min(a, b) - h * h * k * .25;
	}

	// Projects. index wraps; uv runs 0 to 1 with y down.
	vec2 tileUv(float index, vec2 uv) {
		index = floor(mod(index + .5, uCount));
		return (vec2(mod(index, uAtlasGrid.x), floor(index / uAtlasGrid.x)) + clamp(uv, vec2(.002), vec2(.998))) / uAtlasGrid;
	}
	vec3 photo(float index, vec2 uv) { return texture2D(uAtlas, tileUv(index, uv)).rgb; }
	vec3 frost(float index, vec2 uv) { return texture2D(uFrost, tileUv(index, clamp(uv, .01, .99))).rgb; }
	// Through glass: the bend splits red from blue
	vec3 prism(float index, vec2 uv, vec2 bend) {
		bend *= kBend;
		float split = .07 * kSplit;
		return vec3(photo(index, uv + bend * (1. - split)).r, photo(index, uv + bend).g, photo(index, uv + bend * (1. + split)).b);
	}
	vec4 answer(float index, vec2 uv) { return vec4(floor(mod(index + .5, uCount)), clamp(uv, 0., 1.), 1.); }

	// Screen (0 to 1, y up) to the scene's own units and back
	vec2 spot(vec2 at) {
		float aspect = uView.x / uView.y;
		return (at * 2. - 1.) * vec2(aspect, 1.) * max(1., 1.12 / aspect) / kSize;
	}
	vec2 onScreen(vec2 p) { return p / spot(vec2(1.)) * .5 + .5; }
	// Where p lands in a picture that fills the screen
	vec2 fill(vec2 p) {
		float tall = 2. * max(1., 1.12 * uView.y / uView.x), wide = tall * uView.x / uView.y, h = max(tall, wide / 1.6);
		return vec2(p.x / (1.6 * h), -p.y / h) + .5;
	}
	// That picture's height, and one screen pixel, in the scene's own units
	float fillHeight() {
		float tall = 2. * max(1., 1.12 * uView.y / uView.x);
		return max(tall, tall * uView.x / uView.y / 1.6);
	}
	float onePixel() { return spot(vec2(1.)).y * 2. / uView.y; }
	// Past its edges a picture carries on as its own reflection
	vec2 mirrored(vec2 uv) { return 1. - abs(mod(uv, 2.) - 1.); }
	float luma(vec3 colour) { return dot(colour, vec3(.299, .587, .114)); }
	// How far between two projects: 0 on either one, 1 half way
	float hump(float f) { float s = clamp(sin(PI * f), 0., 1.); return s * sqrt(s); }
	// One letter of a project's name; l runs 0 to 1 with y down
	float letter(float index, float at, vec2 l) {
		if (l.x < 0. || l.x > 1. || l.y < 0. || l.y > 1.) return 0.;
		float row = mod(floor(mod(index + .5, uCount)), 8.);
		return texture2D(uGlyphs, (vec2(floor(mod(at, 16.)), row) + clamp(l, .03, .97)) / vec2(16., 8.)).a;
	}

	// The stirred pool: its height, and its slope, at a point on screen
	float stirredHeight(vec2 uv) { return texture2D(uPool, uv).r; }
	vec2 stirred(vec2 uv) {
		return vec2(
			texture2D(uPool, uv + vec2(uPoolTexel.x, 0.)).r - texture2D(uPool, uv - vec2(uPoolTexel.x, 0.)).r,
			texture2D(uPool, uv + vec2(0., uPoolTexel.y)).r - texture2D(uPool, uv - vec2(0., uPoolTexel.y)).r
		);
	}
	// Slow rolling water: slope of two drifting layers of noise
	vec2 rolling(vec2 p, float t) {
		vec2 e = vec2(.08, 0.);
		vec2 a = p + vec2(t * .21, t * .13), b = p * 1.9 - vec2(t * .17, -t * .24);
		return (vec2(noise(a + e.xy) - noise(a - e.xy), noise(a + e.yx) - noise(a - e.yx))
			+ .5 * vec2(noise(b + e.xy) - noise(b - e.xy), noise(b + e.yx) - noise(b - e.yx))) / .16;
	}
	// A net of light, as on the bed of a pool
	float caustics(vec2 p, float t) {
		float a = noise(p + vec2(t * .3, -t * .2) + noise(p * 1.7 + t * .2)), b = noise(p * 1.3 - vec2(t * .22, t * .27) + 7.3);
		return pow(1. - abs(a - b), 14.);
	}
	// What the glass reflects: a dark studio with a cool key light, a strip light and a warm kick from below
	vec3 studio(vec3 d) {
		float key = smoothstep(.62, .97, dot(d, normalize(vec3(-.5, .72, .5))));
		float strip = smoothstep(.1, .02, abs(d.y - .62 - d.x * .12)) * smoothstep(.85, .3, abs(d.x));
		float kick = smoothstep(.8, .99, dot(d, normalize(vec3(.62, -.5, .6))));
		return (vec3(.86, .93, 1.) * LAMP * (key * .85 + strip * .5) + WARM * kick * .4 + COOL * .025) * kShine;
	}
`;

const LIQUID_FOOT = `
	void main() {
		vec2 p = spot(vUv);
		vec4 hit = vec4(0.);
		vec3 colour = scene(p, hit);
		if (uPick > .5) {
			gl_FragColor = vec4(hit.x / 255., hit.yz, hit.w);
			return;
		}
		// Fine noise hides banding in the dark gradients
		colour += (hash(vUv * uView + fract(uTime)) - .5) / 255.;
		gl_FragColor = vec4(mix(uPaper, colour, uOpacity), 1.);
	}
`;
