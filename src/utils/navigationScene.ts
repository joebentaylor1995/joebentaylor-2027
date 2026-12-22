// Imports
// ------------
import { landHeldRipple, type RippleSettings, readRippleSettings } from '@parts/NavigationWave/ripple';
import { mq } from '@tackl';

// Constants
// ------------
const NAVIGATION_RECOVERY_TIMEOUT = 10_000;
// NOTE • A page change onto the homepage or the projects page waits for that scene to be loaded
// and drawing before its ripple sets off: the page being left is held on screen, with a loading
// cursor (data-navigation-held, see _page-transitions.scss), so the wave always plays whole rather
// than the page fading to a scene that turns up later. This is the longest it waits for a scene
// that never loads; after it the page changes without the ripple.
export const SCENE_HOLD_LIMIT = 8000;

// State
// ------------
let releaseTimer = 0;
// Each WebGL scene's way of handing over the frame it is showing (null when it is not filling the viewport)
const frameCaptures = new Set<() => HTMLCanvasElement | null>();

// Exports
// ------------
// Whether an element covers the whole viewport: a scene's frame only lines up with the page that
// replaces it (and that page's with it) when both do
export function fillsViewport(element: Element) {
	const bounds = element.getBoundingClientRect();
	return (
		Math.abs(bounds.left) < 1 &&
		Math.abs(bounds.top) < 1 &&
		Math.abs(bounds.width - innerWidth) < 1 &&
		Math.abs(bounds.height - innerHeight) < 1
	);
}

// Whether a page change to `pathname` opens onto a WebGL scene that can reveal itself: the
// homepage's hero (only its desktop layout has the water reveal) or the projects ribbon
export function opensOntoScene(pathname: string) {
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
	const path = pathname.replace(/\/$/, '');
	if (path === '') return matchMedia(mq.up.hero).matches;
	return path === '/projects' && !matchMedia(mq.down.m).matches;
}

// NOTE • A page change to the homepage or the projects page plays that scene's own first-load
// reveal (the loader's), rippling out over the page being left: the incoming scene draws that
// page's last frame where the loader's reveal draws its dark cover, through the same lens, so the
// one ring bends both pages. Nothing bends a snapshot of a page, which is what made the old lens shake.
// - `reveal` is set at the click, so the incoming scene starts covered from its very first frame;
// - `backdrop` is the last frame of the scene being left, when that was a WebGL scene filling the
//   viewport (without one, the incoming scene opens from its dark cover as on a first load);
// - `active` keeps that scene drawing through the page change rather than freezing with the old one;
// - `settings` are the page ripple's, read at the click for whichever scene is revealed;
// - `progress` (0–1) drives the projects ribbon's reveal, which the host animates (the hero runs
//   its reveal on its own intro timeline).
export const pageWave = {
	reveal: false,
	backdrop: null as HTMLCanvasElement | null,
	active: false,
	progress: 1,
	settings: null as RippleSettings | null,
};

// Registers a scene's frame capture; returns the function that removes it
export function registerSceneCapture(capture: () => HTMLCanvasElement | null) {
	frameCaptures.add(capture);
	return () => {
		frameCaptures.delete(capture);
	};
}

// Flags a page change to `pathname` for its scene's reveal, taking the frame of whichever scene is
// on screen now for it to ripple over. Call it while the page being left is still showing.
export function flagSceneReveal(pathname: string) {
	pageWave.reveal = opensOntoScene(pathname);
	pageWave.backdrop = null;
	if (!pageWave.reveal) return;
	pageWave.settings = readRippleSettings();
	for (const capture of frameCaptures) {
		pageWave.backdrop = capture();
		if (pageWave.backdrop) return;
	}
}

// Unfreezes the scene (clears the pending flag and its recovery timer)
export function releaseNavigationScene() {
	window.clearTimeout(releaseTimer);
	delete document.documentElement.dataset.navigationPending;
}

// ANCHOR • Freeze the outgoing GPU scene as soon as Next accepts the navigation.
// Its last frame remains available to the native view-transition snapshot.
export function prepareNavigationScene(href: string) {
	// Same-page navigations never freeze anything
	const destination = new URL(href, location.href).pathname;
	if (destination.replace(/\/$/, '') === location.pathname.replace(/\/$/, '')) return;

	// Before the freeze: the frame taken is then the very one the transition's snapshot holds
	landHeldRipple();
	flagSceneReveal(destination);

	window.clearTimeout(releaseTimer);
	document.documentElement.dataset.navigationPending = 'true';

	// A failed navigation must not leave the current scene frozen, or the next one covered.
	releaseTimer = window.setTimeout(() => {
		pageWave.reveal = false;
		pageWave.backdrop = null;
		releaseNavigationScene();
	}, NAVIGATION_RECOVERY_TIMEOUT);
}

// New pages can show their native content while GPU uploads wait for the wave.
export function waitForNavigationScene(signal: AbortSignal) {
	const root = document.documentElement;

	// A page change held for its scene is waiting on this very work, and nothing is moving for it to disturb
	const paused = () =>
		root.matches('[data-navigation-pending], [data-navigation-wave]') && !root.hasAttribute('data-navigation-held');
	if (signal.aborted || !paused()) return Promise.resolve();

	return new Promise<void>(resolve => {
		const finish = () => {
			observer.disconnect();
			signal.removeEventListener('abort', finish);
			resolve();
		};
		const observer = new MutationObserver(() => {
			if (!paused()) finish();
		});

		observer.observe(root, {
			attributes: true,
			attributeFilter: ['data-navigation-pending', 'data-navigation-wave', 'data-navigation-held'],
		});
		signal.addEventListener('abort', finish, { once: true });
	});
}
