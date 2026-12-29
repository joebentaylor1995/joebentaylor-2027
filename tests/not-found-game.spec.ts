// Imports
// ------------
import { expect, test } from '@playwright/test';

// Tests
// ------------
// Protects the game behind the 404: it costs a visitor nothing until they press Play, opens over the whole
// screen in its own frame with the sound the button woke, and hands everything back when it is closed.
test('404 Play opens the game on demand and closes back to the page', async ({ page }) => {
	test.slow(!!process.env.CI, 'Software WebGL is busy building the game, so the way out is slow to answer');
	const gameFiles: string[] = [];
	page.on('request', request => {
		if (new URL(request.url()).pathname.startsWith('/fetch/')) gameFiles.push(request.url());
	});
	await page.goto('/missing-game-page/');
	await page.getByRole('button', { name: 'Accept Necessary' }).click();
	await expect(page.locator('[data-site-loader]')).toBeHidden({ timeout: 15000 });
	const play = page.getByRole('button', { name: 'Play', exact: true });
	await expect(play).toBeInViewport();
	expect(gameFiles).toEqual([]);

	await play.click();
	const dialog = page.getByRole('dialog', { name: 'Fetch, a driving game' });
	await expect(dialog).toBeVisible();
	expect(await dialog.boundingBox()).toMatchObject({ x: 0, y: 0, ...page.viewportSize() });
	// The frame starts loading by itself, without asking for a second Play
	const game = page.frameLocator('iframe[title="Fetch, a driving game"]');
	await expect(game.locator('#load')).toHaveClass(/wait/);
	expect(await page.evaluate(() => window.fetchHost?.audio.state)).toBe('running');

	await game.getByRole('link', { name: 'Back to the site' }).click();
	await expect(dialog).toBeHidden();
	await expect(play).toBeFocused();
	expect(await page.evaluate(() => 'fetchHost' in window)).toBe(false);
});
