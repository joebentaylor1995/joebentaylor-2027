// Imports
// ------------
import { expect, test } from '@playwright/test';

// Helpers
// ------------
// Globals of the standalone ribbon document, declared so the page.evaluate bodies type-check
declare const IdleMotion: new (
	wake: () => void
) => {
	mode: string;
	lastActivity: number;
	speed: number;
	timer: number;
	update(time: number, dt: number, mode: string, blocked: boolean): { delta: number };
};
declare const position: number;

// NOTE • The click-to-wave clock starts at the click. In CI it starts once the click has been handled:
// leaving the homepage first copies the hero's last frame, which the software renderer takes several
// hundred ms to draw. No visitor waits for that: without a graphics card the hero is plain HTML.
const TIME_FROM_CLICK = !process.env.CI;

// Tests
// ------------
// Protects navigation responsiveness: on repeat visits the transition wave starts within 300ms of the
// click and no frame during it takes 100ms or more. The frame budget is skipped in CI: there the
// view-transition, its SVG displacement lens and both WebGL scenes are rasterised in software
// (SwiftShader) on a 2-core runner, where frames of several hundred ms are the norm, not a stall.
test('home and projects respond promptly and keep the wave moving on repeat visits', async ({ page }) => {
	await page.goto('/projects/');
	await page.getByRole('button', { name: 'Accept Necessary' }).click();
	await expect(page.locator('[data-site-loader]')).toBeHidden({ timeout: 20_000 });
	await expect(page.locator('iframe[title="Interactive projects"]')).toHaveAttribute('data-ribbon-ready', 'true');
	// Per-navigation timings, logged at the end
	const measurements: { delay: number; longestFrame: number }[] = [];
	// Alternate between home and Projects
	for (const name of ['Go to home page', 'Projects', 'Go to home page', 'Projects']) {
		// Arm a one-shot click listener that samples animation frames while the wave runs; the result is
		// written to <html> so Playwright can wait on it
		await page.evaluate(capture => {
			const root = document.documentElement;
			delete root.dataset.testWaveFrames;
			window.addEventListener(
				'click',
				() => {
					const clicked = performance.now();
					let started = 0,
						previous = 0,
						longestFrame = 0;
					const sample = (now: number) => {
						if (root.dataset.navigationWave === 'running') {
							started ||= now;
							if (previous) longestFrame = Math.max(longestFrame, now - previous);
							previous = now;
						} else if (started) {
							root.dataset.testWaveFrames = JSON.stringify({ delay: started - clicked, longestFrame });
							return;
						}
						if (now - clicked < 15_000) requestAnimationFrame(sample);
					};
					requestAnimationFrame(sample);
				},
				{ capture, once: true }
			);
		}, TIME_FROM_CLICK);
		await page.getByRole('link', { name, exact: true }).click();
		await expect(page.locator('html')).toHaveAttribute('data-test-wave-frames', /longestFrame/);
		measurements.push(JSON.parse((await page.locator('html').getAttribute('data-test-wave-frames')) || '{}'));
		await expect(page.locator('html')).not.toHaveAttribute('data-navigation-pending');
	}
	console.log('Repeated navigation timing:', measurements);
	// Wave starts quickly, keeps rendering frames, and (with a GPU) no frame stalls
	for (const measurement of measurements) {
		expect(measurement.delay).toBeGreaterThan(0);
		expect(measurement.delay).toBeLessThan(300);
		expect(measurement.longestFrame).toBeGreaterThan(0);
		if (!process.env.CI) expect(measurement.longestFrame).toBeLessThan(100);
	}
});

// Protects the first Projects visit on a slow ribbon: the page change starts straight away, holds the
// page being left under a loading cursor while the ribbon loads, and ripples onto the ribbon the
// moment its first frame is rendered, rather than fading to a ribbon that turns up later.
test('navigation holds with a loading cursor while the ribbon loads, then ripples onto its first frame', async ({
	page,
}) => {
	// Runs in every frame. In the ribbon iframe, hold image src assignments until a test event releases them;
	// in the top document, measure the time from a Projects click to the wave starting.
	await page.addInitScript(capture => {
		// Delay the actual poster loads without disabling the browser's HTTP
		// cache (request interception makes Next's dev server bypass its caches).
		if (window !== window.parent && location.pathname === '/projects-ribbon/index.html') {
			const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
			if (!descriptor?.set) throw new Error('Image source setter unavailable');
			const setter = descriptor.set;
			const pending: (() => void)[] = [];
			let released = false;
			Object.defineProperty(HTMLImageElement.prototype, 'src', {
				...descriptor,
				set(value: string) {
					if (released) setter.call(this, value);
					else pending.push(() => setter.call(this, value));
				},
			});
			window.addEventListener(
				'test:release-posters',
				() => {
					released = true;
					for (const load of pending) load();
				},
				{ once: true }
			);
		}
		window.addEventListener(
			'click',
			event => {
				if (event.target instanceof Element && event.target.closest('a[href="/projects/"]')) {
					document.documentElement.dataset.testClickAt = String(performance.now());
				}
			},
			capture
		);
		new MutationObserver(() => {
			const root = document.documentElement;
			if (root.dataset.navigationWave === 'running' && root.dataset.testClickAt) {
				root.dataset.testWaveDelay = String(performance.now() - Number(root.dataset.testClickAt));
				delete root.dataset.testClickAt;
			}
		}).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-navigation-wave'] });
	}, TIME_FROM_CLICK);
	await page.goto('/');
	await page.getByRole('button', { name: 'Accept Necessary' }).click();
	await expect(page.locator('[data-site-loader]')).toHaveAttribute('data-complete', 'true', { timeout: 20_000 });

	// Click Projects while the ribbon is held back
	const frame = page.locator('iframe[title="Interactive projects"]');
	await page.getByRole('link', { name: 'Projects', exact: true }).click();
	await expect(page.locator('html')).toHaveAttribute('data-navigation-wave', 'running');
	const delay = Number(await page.locator('html').getAttribute('data-test-wave-delay'));
	console.log('Click to wave with ribbon still loading:', Math.round(delay), 'ms');
	expect(delay).toBeGreaterThan(0);
	expect(delay).toBeLessThan(300);

	// The page being left is held, under a loading cursor, for as long as the ribbon is loading
	await expect(page.locator('html')).toHaveAttribute('data-navigation-held', 'true');
	await expect(page.locator('html')).toHaveCSS('cursor', 'progress');
	await expect(frame).toHaveCSS('opacity', '0');
	await expect(frame).not.toHaveAttribute('data-ready', 'true');
	await page.waitForTimeout(1000);
	await expect(page.locator('html')).toHaveAttribute('data-navigation-held', 'true');
	await expect(page.locator('html')).toHaveAttribute('data-navigation-wave', 'running');

	// Release the posters; the ribbon is shown at once, already covered by the page being left, and
	// ripples out from there. Every frame's opacity is recorded from before the release, so a fade
	// can't slip between two of Playwright's polls.
	await page.evaluate(() => {
		const root = document.documentElement;
		const element = document.querySelector<HTMLIFrameElement>('iframe[title="Interactive projects"]');
		if (!element) throw new Error('Missing ribbon frame');
		const sample = () => {
			const opacity = Number(getComputedStyle(element).opacity);
			if (opacity > 0 && opacity < 1) root.dataset.testRibbonFaded = 'true';
			const wave = (element.contentWindow as (Window & { hostPageWave?: { active: boolean } }) | null)
				?.hostPageWave;
			if (opacity === 1 && wave?.active) root.dataset.testRibbonRippled = 'true';
			if (opacity < 1 || root.dataset.navigationWave) requestAnimationFrame(sample);
		};
		requestAnimationFrame(sample);
	});
	const renderer = page.frames().find(candidate => candidate.url().includes('/projects-ribbon/index.html'));
	if (!renderer) throw new Error('Missing ribbon');
	await renderer.evaluate(() => window.dispatchEvent(new Event('test:release-posters')));
	await expect(frame).toHaveAttribute('data-ribbon-ready', 'true', { timeout: 15_000 });
	await expect(frame).toHaveCSS('opacity', '1');
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-held', /.*/);
	await expect(page.locator('html')).toHaveAttribute('data-test-ribbon-rippled', 'true');
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-wave', 'running');
	await expect(page.locator('html')).not.toHaveAttribute('data-test-ribbon-faded', 'true');
	await expect(page.locator('html')).toHaveCSS('cursor', 'auto');
	await page.screenshot({ path: 'test-results/projects-late-ripple.png' });
});

// Protects the idle ribbon motion: drift speed is capped however long the page sits idle, and the
// ribbon stops moving once it is off screen.
test('idle ribbon drift stays slow after a long idle and stops off-page', async ({ page }) => {
	await page.goto('/projects/');
	await page.getByRole('button', { name: 'Accept Necessary' }).click();
	await expect(page.locator('iframe[title="Interactive projects"]')).toHaveAttribute('data-ribbon-ready', 'true', {
		timeout: 20_000,
	});
	const frame = page.frames().find(candidate => candidate.url().includes('/projects-ribbon/index.html'));
	if (!frame) throw new Error('Missing ribbon');
	// Feed the ribbon IdleMotion class idle times of 4s, 30s and 2min; the speed must never ramp up
	const speeds = await frame.evaluate(() => {
		// The runtime class is intentionally global in the standalone document.
		const motion = new IdleMotion(() => {});
		clearTimeout(motion.timer);
		motion.mode = 'featured';
		motion.lastActivity = 0;
		return [4000, 30_000, 120_000].map(time => motion.update(time, 1 / 60, 'featured', false).delta * 60);
	});
	expect(speeds).toEqual([0.08, 0.08, 0.08]);

	// After navigating home the ribbon is cached, and its position must not change
	await page.getByRole('link', { name: 'Go to home page' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator('html')).toHaveAttribute('data-navigation-wave', 'running');
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-wave', 'running');
	await expect(page.locator('section[aria-label="Projects"]')).toHaveAttribute('data-state', 'cached');
	const positions = await frame.evaluate(async () => {
		const before = position;
		await new Promise(resolve => setTimeout(resolve, 250));
		return [before, position];
	});
	expect(positions[1]).toBe(positions[0]);
});
