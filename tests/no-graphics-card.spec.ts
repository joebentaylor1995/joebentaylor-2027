// Imports
// ------------
import { expect, test } from '@playwright/test';

// Constants
// ------------
// Under the loader's 15s limit on waiting for the hero's scene, which this page should never reach
const LOADED_WITHIN = 12_000;

// Tests
// ------------
// Protects visitors without a graphics card: the browser refuses the heroes their WebGL, so the loader opens
// straight onto the HTML portrait and text instead of waiting for a scene that will never draw.
for (const [device, viewport] of Object.entries({
	desktop: { width: 1440, height: 900 },
	phone: { width: 402, height: 874 },
})) {
	test(`home opens on its HTML hero without a graphics card on ${device}`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await page.addInitScript(() => {
			const original = HTMLCanvasElement.prototype.getContext;
			HTMLCanvasElement.prototype.getContext = function (
				this: HTMLCanvasElement,
				type: string,
				options?: WebGLContextAttributes
			) {
				return options?.failIfMajorPerformanceCaveat ? null : original.call(this, type, options);
			} as typeof original;
		});
		await page.goto('/');
		await expect(page.locator('[data-site-loader][data-complete="true"]')).toBeAttached({ timeout: LOADED_WITHIN });
		await expect(page.locator('[data-liquid-ready="failed"]')).toHaveCount(1);
		await expect(page.getByTestId('hero-depth')).toHaveAttribute('data-ready', 'false');
		await expect(page.getByTestId('hero-depth').locator('img')).toHaveCSS('opacity', '1');
		await expect(page.locator('[data-hero-content]')).toHaveCSS('opacity', '1');
	});
}
