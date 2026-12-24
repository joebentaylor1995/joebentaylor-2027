// Imports
// ------------
import { expect, test } from '@playwright/test';
import { defaultSettings } from '../src/components/Hero/Background/effect-settings';
import { marqueePhrases } from '../src/components/Hero/Background/marquee-decoration';
import { ScrollMotion } from '../src/components/Hero/Background/scroll-motion';

// Constants
// ------------
// Reading a uniform back is a synchronous round trip to the GPU process, so it queues behind every frame
// already submitted. With software WebGL (CI) a frame of the scroll effects takes 0.5-1.3s: one read can
// outlast the default 5s before it returns a single value.
const GL_READ_TIMEOUT = 30_000;
// Each gesture is 60 rendered frames. On CI's software WebGL one measured 33-49s, so two gestures and the
// pause between them need more than three times the default.
const SOFTWARE_WEBGL_TIMEOUT = 360_000;

// Tests
// ------------
// ScrollMotion unit tests: these run in Node with no page. They protect the wheel-gesture logic behind
// the hero marquee phrases, portrait pulse and colour switch.
// Marquee phrase advances once per gesture (a burst of wheel events), when direction reverses, and wraps.
test('marquee advances once per gesture, on reversal, and wraps through every phrase', () => {
	const motion = new ScrollMotion();
	expect(marqueePhrases[motion.gesture]).toBe('Trusted by');
	motion.add(10);
	motion.step(1 / 60);
	motion.add(10);
	expect(motion.gesture).toBe(1);
	expect(marqueePhrases[motion.gesture]).toBe('Loved by');
	motion.add(-10);
	expect(motion.gesture).toBe(2);
	// A pause longer than the gesture gap starts a new gesture
	for (let gesture = 3; gesture <= 7; gesture++) {
		motion.step(defaultSettings.gestureGap + 0.01);
		motion.add(-10);
		expect(motion.gesture).toBe(gesture);
	}
	expect(marqueePhrases[motion.gesture % marqueePhrases.length]).toBe('Trusted by');
});

// The colour only switches once velocity passes the configured maximum, in either direction.
test('colour waits for maximum velocity in either direction', () => {
	for (const direction of [-1, 1]) {
		const motion = new ScrollMotion();
		// Stay above 80% but below the configured maximum, then cross it.
		for (let i = 0; i < 180; i++) {
			motion.add((direction * defaultSettings.fastRate * 0.9) / 60);
			motion.step(1 / 60);
			expect(motion.colourTarget).toBe(0);
		}
		for (let i = 0; i < 60; i++) {
			motion.add((direction * defaultSettings.fastRate * 1.2) / 60);
			motion.step(1 / 60);
		}
		expect(motion.colourTarget).toBe(1);
	}
});

// Scrolling up and down are mirror images: same pulse, opposite marquee velocity.
test('upward and downward gestures produce the same portrait pulse and opposite marquee velocity', () => {
	const down = new ScrollMotion();
	const up = new ScrollMotion();
	let peak = 0;
	for (let i = 0; i < 180; i++) {
		down.add(400);
		up.add(-400);
		down.step(1 / 60);
		up.step(1 / 60);
		peak = Math.max(peak, up.pulse);
		expect(up.pulse).toBeCloseTo(down.pulse, 8);
		expect(up.velocity).toBeCloseTo(-down.velocity, 8);
		expect(up.colourTarget).toBe(down.colourTarget);
	}
	expect(peak).toBeGreaterThan(0.8);
	expect(up.pulse).toBeLessThan(0.001);
});

// Holding a fast scroll lets the depth pulse fall back to rest while the colour stays switched, and
// reversing switches it back.
test('sustained fast scroll releases the depth pulse and switches colour only once', () => {
	const motion = new ScrollMotion();
	let peak = 0;
	for (let i = 0; i < 180; i++) {
		motion.add(400);
		motion.step(1 / 60);
		peak = Math.max(peak, motion.pulse);
	}
	expect(peak).toBeGreaterThan(0.8);
	expect(motion.pulse).toBeLessThan(0.001);
	expect(motion.colourTarget).toBe(1);
	expect(motion.velocity).toBeGreaterThan(0.8);
	// Let it settle, then scroll the other way
	for (let i = 0; i < 40; i++) motion.step(1 / 60);
	for (let i = 0; i < 30; i++) {
		motion.add(-400);
		motion.step(1 / 60);
	}
	expect(motion.colourTarget).toBe(0);
	expect(motion.velocity).toBeLessThan(-0.8);
});

// Slow scrolling never triggers the colour switch, and velocity decays to a settled state at rest.
test('gentle scrolling preserves colour and velocity decays at rest', () => {
	const motion = new ScrollMotion();
	for (let i = 0; i < 60; i++) {
		motion.add(5);
		motion.step(1 / 60);
	}
	expect(motion.colourTarget).toBe(0);
	expect(motion.velocity).toBeGreaterThan(0);
	for (let i = 0; i < 180; i++) motion.step(1 / 60);
	expect(motion.settled).toBe(true);
});

// Browser check of the same behaviour: fast wheel gestures drive the colour portrait up and back down in
// the live shader, with no GL errors.
test('fast gestures alternate the rendered colour portrait and release sustained scroll', async ({
	page,
}, testInfo) => {
	// Both gestures are paced by rendered frames, and every frame of the scroll effects redraws the full liquid
	// stack: on a loaded machine or software WebGL a single gesture measured 10-50s, past the 60s default
	test.slow();
	if (process.env.CI) test.setTimeout(SOFTWARE_WEBGL_TIMEOUT);
	await page.goto('/');
	const effect = page.getByTestId('hero-depth');
	await expect(effect).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
	// Scroll once the loader has revealed the page, as a visitor would (it covers the hero until then)
	await expect(page.locator('[data-loader-overlay]')).toBeHidden({ timeout: 30_000 });
	const canvas = effect.locator('canvas');
	// One wheel event per animation frame, for at least 60 frames and 1.2s of continuous scrolling: on a fast
	// screen 60 frames alone end before the pulse has had time to fall back.
	// Paced by frames rather than 16ms timers: on a loaded runner the timers stretched to 100-250ms each,
	// which made one gesture take over 20s and split it into many gestures at the renderer's 0.35s gap.
	const gesture = async (delta: number) =>
		canvas.evaluate(async (element, amount) => {
			const start = performance.now();
			for (let i = 0; i < 60 || performance.now() - start < 1200; i++) {
				element.dispatchEvent(new WheelEvent('wheel', { deltaY: amount, bubbles: true }));
				await new Promise(requestAnimationFrame);
			}
		}, delta);
	// Waits 30 frames: the renderer advances its clock by at most 50ms a frame, so this always passes the
	// 0.35s gesture gap in the renderer's own time, however slow the frames are
	const pauseBetweenGestures = () =>
		page.evaluate(async () => {
			for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
		});
	// Reads colourMix and scrollVelocity from the live program
	const state = () =>
		canvas.evaluate(element => {
			const gl = (element as HTMLCanvasElement).getContext('webgl');
			if (!gl) throw new Error('WebGL unavailable');
			const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram;
			const colour = gl.getUniformLocation(program, 'colourMix');
			const pulse = gl.getUniformLocation(program, 'scrollVelocity');
			if (!colour || !pulse) throw new Error('Scroll uniforms missing');
			return {
				colour: gl.getUniform(program, colour) as number,
				pulse: gl.getUniform(program, pulse) as number,
				error: gl.getError(),
			};
		});

	// A fast downward gesture fully brings in the colour portrait and the pulse has already fallen back
	await gesture(500);
	await expect.poll(async () => (await state()).colour, { timeout: GL_READ_TIMEOUT }).toBeGreaterThan(0.95);
	expect((await state()).pulse).toBeLessThan(0.02);
	await page.screenshot({ path: testInfo.outputPath('colour-portrait.png') });

	// After a pause, a fast upward gesture takes it back out
	await pauseBetweenGestures();
	await gesture(-500);
	await expect.poll(async () => (await state()).colour, { timeout: GL_READ_TIMEOUT }).toBeLessThan(0.05);
	expect((await state()).error).toBe(0);
});
