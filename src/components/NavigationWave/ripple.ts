// Imports
// ------------
import { type IntroSettings, introEasings } from '@parts/Hero/Background/scene-intro';

// Constants
// ------------
export const RIPPLE_STORAGE_KEY = 'jbt-page-ripple-v1';
// Fired when the saved settings or the tuner's test controls (rippleTest) change
export const RIPPLE_CHANGED = 'page-ripple:change';
// Fired for a ripple the tuner is holding to finish at once (see landHeldRipple)
export const RIPPLE_LAND = 'page-ripple:land';

// NOTE • The page ripple is the wave a page change between the homepage and the projects page
// plays (see pageWave): the opening introduction's wave, rippling out over the page being left.
// It has its own settings for that wave, so it can be tuned without touching the intro.
// [key, label, min, max, step] for each numeric setting; saved values are clamped to these.
// `start` is seconds from the page change to the wave setting off; `speed` is 1 ÷ its seconds.
export const rippleRanges = [
	['start', 'Delay before the wave (s)', 0, 1.5, 0.05],
	['speed', 'Speed (1 ÷ seconds)', 0.2, 3, 0.05],
	['originX', 'Origin X (%)', 0, 100, 1],
	['originY', 'Origin Y (% from bottom)', 0, 100, 1],
	['width', 'Wave width', 0.1, 3, 0.05],
	['softness', 'Edge softness', 0.1, 3, 0.05],
	['lensWidth', 'Lens width', 0.1, 3, 0.05],
	['lensFalloff', 'Lens falloff', 0.5, 4, 0.05],
	['bend', 'Lens bend', 0, 6, 0.05],
	['strength', 'Distortion strength', 0, 3, 0.05],
	['lensChroma', 'Colour fringe', 0, 4, 0.05],
	['lensShadow', 'Shadow', 0, 8, 0.05],
	['rings', 'Trailing ripples', 0, 2, 0.05],
	['frequency', 'Trailing ripple spacing', 1, 12, 0.1],
	['decay', 'Trailing ripple fade', 0.5, 10, 0.1],
] as const;

// Types
// ------------
export type RippleSettings = Pick<IntroSettings, (typeof rippleRanges)[number][0] | 'ease'>;

// Defaults
// ------------
// NOTE • Tuned in the ripple tuner (?ripple). Against the introduction's wave: a tighter lens
// (lensWidth, lensFalloff) with a little more bend, and a crisper edge between the two pages.
export const rippleDefaults: RippleSettings = {
	ease: 'sine.out',
	start: 0.25,
	speed: 0.8,
	originX: 50,
	originY: 50,
	width: 1,
	softness: 0.75,
	lensWidth: 0.35,
	lensFalloff: 1.55,
	bend: 3,
	strength: 1,
	lensChroma: 1,
	lensShadow: 4.35,
	rings: 0,
	frequency: 3.5,
	decay: 4.6,
};

// Helpers
// ------------
// Defaults overlaid with any valid saved values; storage problems never block navigation
export function readRippleSettings(): RippleSettings {
	const settings = { ...rippleDefaults };
	if (typeof window === 'undefined') return settings;
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(RIPPLE_STORAGE_KEY) || 'null');
		if (!saved || typeof saved !== 'object') return settings;
		for (const [key, , min, max] of rippleRanges) {
			const value = key in saved ? Reflect.get(saved, key) : undefined;
			if (typeof value === 'number' && Number.isFinite(value))
				settings[key] = Math.min(max, Math.max(min, value));
		}
		const ease = 'ease' in saved ? saved.ease : undefined;
		if (typeof ease === 'string' && Object.hasOwn(introEasings, ease))
			settings.ease = ease as RippleSettings['ease'];
	} catch {
		// Unavailable storage or invalid settings should not prevent navigation.
	}
	return settings;
}

// Saves changes over what is stored (null clears it, back to the defaults); the next
// page change reads them, and so does a ripple the tuner is holding. The settings now in force, or
// null if storage is unavailable.
export function saveRippleSettings(changes: Partial<RippleSettings> | null) {
	try {
		if (changes) localStorage.setItem(RIPPLE_STORAGE_KEY, JSON.stringify({ ...readRippleSettings(), ...changes }));
		else localStorage.removeItem(RIPPLE_STORAGE_KEY);
	} catch {
		return null;
	}
	window.dispatchEvent(new Event(RIPPLE_CHANGED));
	return readRippleSettings();
}

// Store
// ------------
// NOTE • The ripple tuner's (?ripple) hand on the live ripple; never saved.
// - `open`: the tuner is showing, so scenes keep the old page's frame after a ripple lands, and
//   the tuner can hold the ripple over it again at any time;
// - `hold` (0–1): the point of the wave's travel time to freeze it at, or null to let it run;
// - `rate`: the speed a ripple plays at (1 is real time).
export const rippleTest = { open: false, hold: null as number | null, rate: 1 };

// NOTE • A page change takes the frame of the scene on screen for the next one to ripple over. A
// scene the tuner is holding mid-ripple is not that page yet, so it is landed first: the next page
// then starts held in its place, since the tuner's hold stays on.
export function landHeldRipple() {
	if (rippleTest.hold !== null) window.dispatchEvent(new Event(RIPPLE_LAND));
}

// Changes the tuner's test controls and tells the scenes
export function setRippleTest(changes: Partial<typeof rippleTest>) {
	Object.assign(rippleTest, changes);
	window.dispatchEvent(new Event(RIPPLE_CHANGED));
}
