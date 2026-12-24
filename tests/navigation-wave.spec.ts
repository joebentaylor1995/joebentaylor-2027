// Imports
// ------------
import { expect, type Page, test } from '@playwright/test';

// Constants
// ------------
// The hero's scene and entrance, on a runner that draws WebGL in software
const SCENE_READY_TIMEOUT = 20_000;

// Types
// ------------
// The ribbon's window, as the site sets it up (see ProjectsRibbon)
type RibbonWindow = Window & {
	hostPageWave?: { active: boolean; progress: number; backdrop: HTMLCanvasElement | null };
};

// Helpers
// ------------
// The state the page ripple shares between the site and the projects ribbon (see pageWave), read
// through the ribbon's iframe, which is the one place the site hands it out
const readPageWave = (page: Page) =>
	page.evaluate(() => {
		const ribbon = document.querySelector<HTMLIFrameElement>('iframe[title="Interactive projects"]');
		const wave = (ribbon?.contentWindow as RibbonWindow | null)?.hostPageWave;
		if (!wave)
			throw new Error(
				ribbon
					? `The projects ribbon (${ribbon.contentWindow?.location.pathname}, ${ribbon.contentDocument?.readyState}) was not given the page wave`
					: 'The projects ribbon is not on the page'
			);
		return { active: wave.active, progress: wave.progress, backdropWidth: wave.backdrop?.width ?? 0 };
	});

// Tests
// ------------
// Protects the desktop page change between Home and Projects: the incoming scene ripples out over
// the last frame of the page being left, in WebGL, rather than through the older mask and lens
// filter. The header moves with the page rather than fading separately, the ripple advances
// smoothly, and the projects ribbon iframe survives the round trip without reloading.
test('navigation between Home and Projects ripples the next scene over the page being left', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', error => errors.push(error.message));

	// Start on /projects and wait for the ribbon iframe to boot
	await page.goto('/projects/');
	await page.getByRole('button', { name: 'Accept Necessary' }).click();
	await expect(page.frameLocator('iframe[title="Interactive projects"]').locator('#stage')).toBeVisible();
	const renderer = page.frames().find(frame => frame.url().includes('/projects-ribbon/index.html'));
	if (!renderer) throw new Error('Projects renderer did not mount');
	const originalDocument = await renderer.evaluate(() => performance.timeOrigin);
	expect(
		page
			.frames()
			.find(frame => frame.url().includes('/projects-ribbon/index.html'))
			?.url()
	).not.toContain('entrance=cascade');

	// Navigate home and inspect the transition while it is running: the scene draws the ripple
	// itself, so the page is neither masked nor put through the lens filter
	await page.getByRole('link', { name: 'Go to home page' }).click();
	await page.waitForFunction(() => document.documentElement.dataset.navigationWave === 'running');
	const captured = await page.evaluate(() => ({
		mask: getComputedStyle(document.documentElement, '::view-transition-new(navigation-surface)').maskImage,
		filter: getComputedStyle(document.documentElement, '::view-transition-image-pair(navigation-surface)').filter,
		lens: document.documentElement.dataset.navigationWaveLens,
		header: document.querySelector('header')?.style.viewTransitionName,
		fades: document.getAnimations().filter(a => a instanceof CSSAnimation && a.animationName === 'vt-fade').length,
	}));
	expect(captured.mask).toBe('none');
	expect(captured.filter).not.toContain('navigation-wave-lens');
	expect(captured.lens).toBe('false');
	expect(captured.header || '').not.toContain('site-header');
	expect(captured.fades).toBe(0);
	// The hero has not loaded yet: the ribbon's frame is kept for it to ripple out over once it has
	expect((await readPageWave(page)).backdropWidth).toBeGreaterThan(0);

	// The transition ends and the header takes the home page's tone
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-wave', 'running');
	await expect(page.locator('header')).toHaveAttribute('data-tone', 'dark');

	// Only a settled hero hands over its frame, so let its entrance finish before leaving
	await expect(page.locator('[data-liquid-ready="true"]')).toHaveCount(1, { timeout: SCENE_READY_TIMEOUT });
	await expect(page.locator('[data-hero-content]')).toHaveAttribute('data-entrance', 'complete', {
		timeout: SCENE_READY_TIMEOUT,
	});

	// Go back to Projects: the ribbon ripples out over the hero's last frame
	await page.getByRole('link', { name: 'Projects', exact: true }).click();
	await page.waitForFunction(() => document.documentElement.dataset.navigationWave === 'running');
	const leaving = await readPageWave(page);
	expect(leaving.active).toBe(true);
	expect(leaving.backdropWidth).toBeGreaterThan(0);

	// Nearby frames must move the ring on, rather than hold it while the page change finishes
	await expect.poll(async () => (await readPageWave(page)).progress).toBeGreaterThan(0);
	const travelling = await readPageWave(page);
	expect(travelling.progress).toBeLessThan(1);
	await page.evaluate(
		() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
	);
	expect((await readPageWave(page)).progress).toBeGreaterThan(travelling.progress);

	// The ripple lands on the projects page and lets the old page's frame go
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-wave', 'running');
	await expect(page.locator('header')).toHaveAttribute('data-tone', 'light');
	await expect.poll(() => readPageWave(page)).toEqual({ active: false, progress: 1, backdropWidth: 0 });

	// The ribbon is the same document (not reloaded)
	const ribbon = page.frameLocator('iframe[title="Interactive projects"]');
	await expect(ribbon.locator('#intro-status')).toContainText('Ready. Replay', { timeout: 15000 });
	expect(await renderer.evaluate(() => performance.timeOrigin)).toBe(originalDocument);
	await expect(ribbon.locator('#intro-effect')).toHaveCount(0);

	// Home again, now that its hero is already drawing: it ripples out over the ribbon's last frame
	await page.getByRole('link', { name: 'Go to home page' }).click();
	await page.waitForFunction(() => document.documentElement.dataset.navigationWave === 'running');
	expect((await readPageWave(page)).backdropWidth).toBeGreaterThan(0);
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-wave', 'running');
	await expect(page.locator('header')).toHaveAttribute('data-tone', 'dark');

	// Next's history restore does not issue the same snapshot callback as link navigation.
	await page.goBack();
	await expect(page).toHaveURL(/\/projects\/$/);
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-wave', 'running');

	// The ribbon's intro can still be replayed after the round trips
	await expect(ribbon.locator('#intro-status')).toContainText('Ready. Replay', { timeout: 15000 });
	await ribbon.locator('#intro-replay').evaluate((button: HTMLButtonElement) => button.click());
	await expect(ribbon.locator('#intro-status')).toContainText('Playing');
	expect(errors).toEqual([]);
});

// Protects the gate on the first page change of a visit: the ribbon only boots once the homepage's entrance has
// played, so a visitor who heads to Projects sooner reaches it before it can draw. The page being
// left is held until it can, and the ripple still plays, rather than the page fading to a ribbon
// that appears on its own.
test('an early page change from Home to Projects waits for the ribbon and still ripples', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', error => errors.push(error.message));

	// Leave as soon as the loader has gone, before the ribbon has booted
	await page.goto('/');
	await expect(page.locator('html')).not.toHaveAttribute('data-loader-pending', /.*/, {
		timeout: SCENE_READY_TIMEOUT,
	});
	const ribbon = page.locator('iframe[title="Interactive projects"]');
	await expect(ribbon).not.toHaveAttribute('data-ribbon-ready', 'true', { timeout: 1 });
	// Note the cursor the moment the page change is held for the ribbon
	await page.evaluate(() => {
		const root = document.documentElement;
		new MutationObserver(() => {
			if (root.dataset.navigationHeld) root.dataset.testHeldCursor = getComputedStyle(root).cursor;
		}).observe(root, { attributes: true, attributeFilter: ['data-navigation-held'] });
	});
	await page.getByRole('link', { name: 'Projects', exact: true }).click();

	// The page change is still under way when the ribbon reports ready, and the ribbon ripples out
	await expect(ribbon).toHaveAttribute('data-ribbon-ready', 'true', { timeout: SCENE_READY_TIMEOUT });
	await expect(page.locator('html')).toHaveAttribute('data-test-held-cursor', 'progress');
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-held', /.*/);
	const arriving = await readPageWave(page);
	expect(arriving.active).toBe(true);
	expect(arriving.progress).toBeLessThan(1);
	await expect.poll(async () => (await readPageWave(page)).progress).toBeGreaterThan(arriving.progress);

	// It lands on the projects page
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-wave', 'running');
	await expect(page.locator('header')).toHaveAttribute('data-tone', 'light');
	await expect.poll(() => readPageWave(page)).toEqual({ active: false, progress: 1, backdropWidth: 0 });
	expect(errors).toEqual([]);
});

// Protects phone navigation (crossfade runs and finishes) and the reduced-motion preference
// (navigation still lands on the page, with no wave started).
test('mobile navigation completes and reduced motion bypasses the wave', async ({ page }) => {
	await page.setViewportSize({ width: 440, height: 780 });
	await page.goto('/projects/');
	await page.getByRole('button', { name: 'Accept Necessary' }).click();
	await expect(page.locator('[data-site-loader]')).toBeHidden({ timeout: 15000 });

	// With motion allowed, the transition starts and then finishes
	await page.getByRole('link', { name: 'Go to home page' }).click();
	await page.waitForFunction(() => document.documentElement.dataset.navigationWave === 'running');
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-wave', 'running');

	// With reduced motion, navigation completes without the wave
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.getByRole('link', { name: 'Projects', exact: true }).click();
	await expect(page).toHaveURL(/\/projects\/$/);
	await expect(page.locator('html')).not.toHaveAttribute('data-navigation-wave', 'running');
});

// Protects clicks and typing: React ignores both while a view transition starts, so nothing but a page
// change may start one. Loading the page and opening its modals used to, and swallowed the next click.
// With reduced motion it also shows that the page is not thrown away and rebuilt, which starts one.
for (const reducedMotion of ['no-preference', 'reduce'] as const) {
	test(`loading the page and opening its modals start no page transition (motion: ${reducedMotion})`, async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion });
		await page.addInitScript(() => {
			if (!document.startViewTransition) return;
			document.startViewTransition = new Proxy(document.startViewTransition, {
				apply(start, target, args) {
					const root = document.documentElement;
					root.dataset.testTransitions = String(Number(root.dataset.testTransitions ?? 0) + 1);
					return Reflect.apply(start, target, args);
				},
			});
		});
		await page.goto('/');
		await page.getByRole('button', { name: 'Accept Necessary' }).click();
		await expect(page.locator('[data-site-loader]')).toHaveAttribute('data-complete', 'true', {
			timeout: SCENE_READY_TIMEOUT,
		});
		const root = page.locator('html');
		await expect(root).not.toHaveAttribute('data-test-transitions');

		await page.getByRole('button', { name: 'Open Booking Form' }).click();
		await page.getByRole('button', { name: 'Close booking form' }).click();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await page.getByRole('button', { name: 'Open Profile', exact: true }).click();
		await expect(page.getByRole('button', { name: 'Press mechanical keycap' })).toHaveAttribute(
			'data-state',
			'ready'
		);
		await expect(root).not.toHaveAttribute('data-test-transitions');

		// A page change still starts one
		await page.getByRole('button', { name: 'Close profile', exact: true }).press('Escape');
		await page.getByRole('link', { name: 'Projects', exact: true }).click();
		await expect(root).toHaveAttribute('data-test-transitions');
	});
}
