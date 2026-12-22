// Imports
// ------------
import { mq } from '@tackl';

// Defaults
// ------------
// NOTE • The profile panel's tunables, grouped by section (matrix rain, toolkits, awards,
// keycap, globe, about) or shared by all of it (bulge). Units are shown beside each control in the settings panel.
export const defaults = {
	// On: the bulge below. Off: the one being tried out in the settings panel.
	bulgeDefault: true,
	bulgeHold: false,
	bulgeMax: 0.25,
	bulgePerSpeed: 0.08,
	bulgeStiffness: 120,
	bulgeDamping: 14,
	bulgeEdge: 50,
	bulgeRoundness: 2,
	bulgeX: 0,
	bulgeY: 0,
	matrixSpeed: 1.9,
	matrixBrightness: 0.95,
	matrixGlow: 0.8,
	matrixFace: 2.3,
	matrixDepth: 0,
	matrixBend: 0.2,
	matrixPortraitSize: 0.95,
	designToolkitSize: 100,
	developmentToolkitSize: 100,
	mobileFaceSmall: true,
	mobileFaceSize: 1.15,
	awardSize: 85,
	awardZoom: 1,
	awardSpeed: 2.4,
	awardDragEasing: 0.18,
	awardScrollBoost: 2,
	awardHoverIntensity: 0.1,
	awardFocusDuration: 0.6,
	keycapX: 11.2,
	keycapY: 23.3,
	keycapSize: 107.3,
	keycapRotation: -2.2,
	keycapTilt: false,
	keycapSound: true,
	globeZoom: 1.29,
	globeLatitude: 4.2,
	globeLongitude: 37.3,
	globeX: 8.6,
	globeY: 3.6,
	globeFollow: true,
	globeIntro: 3.2,
	globeFade: 1.1,
	globeDotSize: 10,
	globePulse: true,
	globePulseDuration: 2.4,
	globePulseScale: 3,
	aboutScrollDistance: 400,
	aboutStartZoom: 150,
	aboutFinalOpacity: 40,
	aboutIntroParallax: -50,
	aboutExitParallax: 50,
	aboutPreviousZoom: 25,
};

export type ModalSettings = typeof defaults;

// Phones start from the desktop values with these overrides
export const mobileDefaults: ModalSettings = {
	...defaults,
	designToolkitSize: 90,
	developmentToolkitSize: 90,
	mobileFaceSize: 0.75,
	awardSize: 89,
	awardZoom: 1.55,
	keycapX: 22.9,
	keycapY: 14,
	keycapSize: 81.8,
	globeZoom: 2.02,
};

// Ranges
// ------------
export type NumberSetting = {
	[K in keyof ModalSettings]: ModalSettings[K] extends number ? K : never;
}[keyof ModalSettings];

// [min, max, step] for each numeric setting; values are clamped to these when applied
export const ranges: Record<NumberSetting, [number, number, number]> = {
	bulgeMax: [-0.6, 0.6, 0.01],
	bulgePerSpeed: [0, 0.4, 0.005],
	bulgeStiffness: [10, 400, 5],
	bulgeDamping: [2, 60, 1],
	bulgeEdge: [0, 100, 1],
	bulgeRoundness: [1, 6, 0.1],
	bulgeX: [-80, 80, 1],
	bulgeY: [-80, 80, 1],
	matrixSpeed: [0, 5, 0.1],
	matrixBrightness: [0, 2, 0.05],
	matrixGlow: [0, 2, 0.05],
	matrixFace: [0, 4, 0.1],
	matrixDepth: [0, 2, 0.05],
	matrixBend: [0, 2, 0.05],
	matrixPortraitSize: [0.5, 2, 0.05],
	designToolkitSize: [40, 130, 1],
	developmentToolkitSize: [40, 130, 1],
	mobileFaceSize: [0.6, 1.45, 0.05],
	awardSize: [50, 150, 1],
	awardZoom: [0.5, 3, 0.05],
	awardSpeed: [0, 5, 0.1],
	awardDragEasing: [0.02, 0.8, 0.01],
	awardScrollBoost: [0, 3, 0.1],
	awardHoverIntensity: [0, 2, 0.05],
	awardFocusDuration: [0.2, 3, 0.05],
	keycapX: [-100, 100, 0.1],
	keycapY: [-100, 100, 0.1],
	keycapSize: [20, 200, 0.1],
	keycapRotation: [-180, 180, 0.1],
	globeZoom: [0.5, 2.5, 0.01],
	globeLatitude: [-85, 85, 0.1],
	globeLongitude: [-180, 180, 0.1],
	globeX: [-100, 100, 0.1],
	globeY: [-100, 100, 0.1],
	globeIntro: [0.1, 10, 0.1],
	globeFade: [0.1, 5, 0.1],
	globeDotSize: [4, 24, 0.5],
	globePulseDuration: [0.5, 6, 0.1],
	globePulseScale: [1.5, 5, 0.1],
	aboutScrollDistance: [100, 1200, 10],
	aboutStartZoom: [100, 250, 1],
	aboutFinalOpacity: [0, 100, 1],
	aboutIntroParallax: [-100, 0, 1],
	aboutExitParallax: [0, 100, 1],
	aboutPreviousZoom: [0, 100, 1],
};

// Store
// ------------
export const STORAGE_KEY = 'jbt-modal-settings-v2';
export type SettingsTarget = 'mobile' | 'desktop';

// Desktop and mobile each keep their own profile; the active one follows the breakpoint
let desktopSettings = { ...defaults };
let mobileSettings = { ...mobileDefaults };

// Subscribers (for useSyncExternalStore) are told after every change or breakpoint switch
const subscribers = new Set<() => void>();
let desktopQuery: MediaQueryList | undefined;
const notify = () => {
	for (const callback of subscribers) callback();
};

export const getSettingsTarget = (): SettingsTarget => {
	if (typeof window === 'undefined') return 'mobile';
	desktopQuery ??= window.matchMedia(mq.up.l);
	return desktopQuery.matches ? 'desktop' : 'mobile';
};
export const getSettingsFor = (target: SettingsTarget) => (target === 'mobile' ? mobileSettings : desktopSettings);
export const getSettings = () => getSettingsFor(getSettingsTarget());
// The bulge to draw. “Default bulge” shows the original and leaves the one being tried out alone.
export const getBulge = () => {
	const settings = getSettings();
	return { ...(settings.bulgeDefault ? defaults : settings), bulgeHold: settings.bulgeHold };
};
export const getSavedSettings = () => ({ desktop: desktopSettings, mobile: mobileSettings });

// The breakpoint listener is attached only while someone is subscribed
export const subscribe = (callback: () => void) => {
	if (!subscribers.size && typeof window !== 'undefined') {
		desktopQuery ??= window.matchMedia(mq.up.l);
		desktopQuery.addEventListener('change', notify);
	}
	subscribers.add(callback);
	return () => {
		subscribers.delete(callback);
		if (!subscribers.size && desktopQuery) {
			desktopQuery.removeEventListener('change', notify);
			desktopQuery = undefined;
		}
	};
};

// Merges known, in-range values into a profile; anything else is ignored
export function updateSettings(values: Partial<ModalSettings>, target: SettingsTarget = 'desktop') {
	const next = { ...getSettingsFor(target) };
	for (const key of Object.keys(defaults) as (keyof ModalSettings)[]) {
		const value = values[key];
		if (typeof defaults[key] === 'boolean' && typeof value === 'boolean') {
			Object.assign(next, { [key]: value });
		} else if (typeof value === 'number' && Number.isFinite(value)) {
			const range = ranges[key as NumberSetting];
			if (range) Object.assign(next, { [key]: Math.min(range[1], Math.max(range[0], value)) });
		}
	}
	if (target === 'mobile') mobileSettings = next;
	else desktopSettings = next;
	notify();
}

// Applies saved settings: the current { desktop, mobile } shape, or the older single profile
export function restoreSettings(saved: unknown) {
	if (!saved || typeof saved !== 'object') return;
	if ('desktop' in saved && 'mobile' in saved) {
		if (saved.desktop && typeof saved.desktop === 'object') updateSettings(saved.desktop, 'desktop');
		if (saved.mobile && typeof saved.mobile === 'object') updateSettings(saved.mobile, 'mobile');
	} else {
		// Existing shared settings become the starting point for both independent profiles.
		updateSettings(saved, 'desktop');
		updateSettings(saved, 'mobile');
	}
}
