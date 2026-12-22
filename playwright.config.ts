// Playwright Configuration
// ------------
// NOTE • One smoke test keeps `bun run test` honest — it boots the real
// production build and fails on anything broken enough to show at first
// paint. Grow suites in tests/ as the project grows.
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PLAYWRIGHT_PORT || 3000);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
	testDir: './tests',
	timeout: 60_000,
	// NOTE • A page change holds the old page for up to 8s while the next scene loads (SCENE_HOLD_LIMIT), so
	// the default 5s can run out on a page that is working: on a slow CI machine the homepage's scene took
	// about that long. A wait still ends as soon as its state is reached.
	expect: { timeout: process.env.CI ? 15_000 : 5_000 },
	// NOTE • One retry on CI: the runner draws WebGL in software on shared cores, so a frame can
	// occasionally stall long enough to fail a timing check. A retried pass is still reported as
	// flaky in the run summary, so a test that needs it stays visible.
	retries: process.env.CI ? 1 : 0,
	// NOTE • One worker on CI. Above 500ms a frame the site's lag smoothing (frameClock) moves every tween on
	// by 33ms a frame, so animations run in slow motion and the specs' waits on them run out. A second worker
	// roughly doubles the software renderer's frame times and puts whichever spec sits beside a heavy scene
	// past that line: measured on the runner, the same suite went from 10 failed and 11 flaky with two workers
	// (35 minutes) to none failed and 3 flaky with one (41 minutes).
	workers: process.env.CI ? 1 : undefined,
	use: {
		baseURL,
		launchOptions: {
			// NOTE • The test browser has no graphics card, and without one the heroes stay plain HTML
			// (failIfMajorPerformanceCaveat). Asking for the software renderer by name makes Chrome count
			// it as one, so the WebGL heroes are still tested.
			args: ['--disable-gpu', '--use-angle=swiftshader'],
			// NOTE • Sandboxed environments (agent containers, locked-down CI) often
			// ship a system Chromium instead of allowing downloads — point
			// PLAYWRIGHT_CHROMIUM_PATH at it to skip `playwright install` entirely
			executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
		},
	},
	webServer: {
		// CI builds in an earlier step; locally, build fresh so the test
		// always exercises what would actually ship
		command: process.env.CI ? `bun run start --port ${port}` : `bun run build && bun run start --port ${port}`,
		url: baseURL,
		reuseExistingServer: !process.env.CI,
		timeout: 180_000,
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
});
