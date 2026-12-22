'use client';

// Imports
// ------------
import { GlobalContext } from '@parts/Contexts';
import { isLoaderSettled, LOADER_SETTLED } from '@parts/SiteLoader/events';
import { mq } from '@tackl';
import { lockProjectScroll } from '@utils/lockProjectScroll';
import {
	fillsViewport,
	flagSceneReveal,
	pageWave,
	releaseNavigationScene,
	SCENE_HOLD_LIMIT,
} from '@utils/navigationScene';
import { gsap } from 'gsap';
import { type ReactNode, use, useEffect, useMemo, useRef, useState, ViewTransition } from 'react';
import { waveEase } from './easing';
import { RIPPLE_CHANGED, RIPPLE_LAND, readRippleSettings, rippleTest } from './ripple';
import {
	holdWave,
	readWaveSettings,
	WAVE_SETTINGS_CHANGED,
	WAVE_TIMELINE,
	type WaveSettings,
	wavePreview,
	waveTimeline,
} from './settings';
import s from './styles.module.scss';
import { edgeGuardTexture, lensStrength, prepareTextures, waveTexture } from './texture';

// Constants
// ------------
// NOTE • Phones swap the wave for a plain crossfade, animated in CSS (src/css/_page-transitions.scss).
// Cleanup drops data-navigation-wave, which switches that CSS off, so keep the two durations in step.
const CROSSFADE_DURATION = 600;
const PROJECTS_RIBBON = 'iframe[title="Interactive projects"]';
const HERO_COVER = '[data-scene-cover]';
// NOTE • How long the old page takes to fade to the incoming scene's cover, when a page change opens
// onto a scene's own reveal (see playSceneReveal). That cover is the old page's own last frame when
// the scene has it, so only what is not in that frame (the old page's labels) is seen to fade. It
// is over by the time the wave sets off (the page ripple's `start`), but never takes longer than this.
const SCENE_FADE = 250;
const SCENE_FADE_MIN = 50;

// State
// ------------
// The projects ribbon's reveal in flight, so the next page change can stop it
let ribbonReveal: gsap.core.Tween | null = null;
// How far through its travel time that reveal is (0–1), eased into pageWave.progress, and whether
// one is under way: from a ripple setting off (or the tuner holding one) until it lands
const ribbonClock = { time: 1 };
let ribbonRevealing = false;

// Helpers
// ------------
// NOTE • Writes only real changes: every write to a filter primitive invalidates the filter, and
// re-setting an feImage's href makes it resolve its image again, each navigation, for nothing
function setAttributeIfChanged(element: Element | null, name: string, value: string) {
	if (element && element.getAttribute(name) !== value) element.setAttribute(name, value);
}

// The lens's images. Both are cached, so this is cheap unless the settings or viewport changed.
function prepareLens(settings: WaveSettings, map: SVGFEImageElement | null, guard: SVGFEImageElement | null) {
	setAttributeIfChanged(map, 'href', waveTexture(settings));
	setAttributeIfChanged(guard, 'href', edgeGuardTexture(settings, innerWidth, innerHeight));
	setAttributeIfChanged(guard, 'width', String(innerWidth));
	setAttributeIfChanged(guard, 'height', String(innerHeight));
}

// Runs the ribbon's reveal on from where its clock stands, with the page ripple's settings: after
// `delay` seconds and at the tuner's speed, or frozen at the point the tuner holds (see rippleTest)
function driveRibbon(delay = 0) {
	const ripple = pageWave.settings ?? readRippleSettings();
	const ease = gsap.parseEase(ripple.ease);
	ribbonReveal?.kill();
	ribbonReveal = null;
	ribbonRevealing = true;
	pageWave.settings = ripple;
	pageWave.active = true;
	if (rippleTest.hold !== null) ribbonClock.time = rippleTest.hold;
	pageWave.progress = ease(ribbonClock.time);
	if (rippleTest.hold !== null) return;
	ribbonReveal = gsap
		.to(ribbonClock, {
			time: 1,
			duration: (1 - ribbonClock.time) / ripple.speed,
			ease: 'none',
			delay,
			onUpdate: () => {
				pageWave.progress = ease(ribbonClock.time);
			},
			onComplete: () => {
				ribbonRevealing = false;
				pageWave.active = false;
				// The tuner holds on to the old page's frame, to ripple over it again
				if (!rippleTest.open) pageWave.backdrop = null;
			},
		})
		.timeScale(rippleTest.rate);
}

// NOTE • A page change onto the homepage or the projects page: the same reveal as a first load,
// rippling out over the page being left. The incoming scene covers itself with that page's last
// frame (see pageWave.backdrop; its dark cover when there is none), then opens through its own
// water ring, exactly as it does behind the site loader. The hero plays it on its intro timeline
// (it was told at the click, see pageWave.reveal); the ribbon's is driven from here, with the
// settings and timing the loader drives it with. Returns the transition's cancel function.
function playSceneReveal(name: string, pathname: string) {
	const root = document.documentElement;
	wavePreview.clear?.();
	// Set before the wave's attribute, so the incoming scene keeps drawing rather than freezing
	pageWave.active = true;
	root.dataset.navigationWave = 'running';
	root.dataset.navigationWaveLens = 'false';
	const releaseScroll = lockProjectScroll();

	ribbonReveal?.kill();
	ribbonReveal = null;
	const ribbon = document.querySelector<HTMLElement>(PROJECTS_RIBBON);
	const toProjects = /^\/projects\/?$/.test(pathname);
	// The scene the page change opens onto, and whether it is loaded and drawing
	const scene = toProjects ? ribbon : document.querySelector<HTMLElement>(HERO_COVER)?.parentElement;
	const sceneReady = () =>
		toProjects ? ribbon?.dataset.ribbonReady === 'true' : scene?.dataset.liquidReady === 'true';
	let drivesRibbon = toProjects && sceneReady();
	// A scene still loading: the page change waits for it (see SCENE_HOLD_LIMIT)
	const awaitsScene = !!scene && !sceneReady();
	// The old page's frame only lines up with a scene that fills the viewport
	if (!scene || !fillsViewport(scene)) pageWave.backdrop = null;
	const ripple = pageWave.settings ?? readRippleSettings();
	pageWave.settings = ripple;
	const fade = Math.max(SCENE_FADE_MIN, Math.min(SCENE_FADE, ripple.start * 1000));
	ribbonRevealing = false;
	// The ribbon's first frame under the page change must already be covered, so the reveal starts
	// from nothing whether it sets off now or once the ribbon is ready
	if (toProjects && scene) {
		ribbonClock.time = 0;
		pageWave.progress = 0;
	}
	if (drivesRibbon) driveRibbon(ripple.start);

	const animations = [
		root.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: fade,
			easing: 'ease-out',
			fill: 'both',
			pseudoElement: `::view-transition-new(${name})`,
		}),
		root.animate([{ opacity: 1 }, { opacity: 1 }], {
			duration: fade,
			pseudoElement: `::view-transition-old(${name})`,
		}),
	];

	// Hold the page being left, as the transition's own snapshot of it, until the scene can draw
	let stopWaiting = () => {};
	if (awaitsScene && scene) {
		for (const animation of animations) animation.pause();
		root.dataset.navigationHeld = 'true';
		const proceed = () => {
			stopWaiting();
			drivesRibbon = toProjects && sceneReady();
			if (drivesRibbon) driveRibbon(ripple.start);
			else if (!sceneReady()) {
				// No scene to ripple: it appears on its own, from its own cover, if it does load
				pageWave.backdrop = null;
				if (toProjects) pageWave.progress = 1;
			}
			for (const animation of animations) animation.play();
		};
		// The ribbon's `data-ready` alone is one that failed to load: nothing more to wait for.
		// The hero's flag is also cleared when its scene restarts, which is not it being ready.
		const observer = new MutationObserver(() => {
			if (toProjects || scene.dataset.liquidReady) proceed();
		});
		observer.observe(scene, {
			attributes: true,
			attributeFilter: toProjects ? ['data-ribbon-ready', 'data-ready'] : ['data-liquid-ready'],
		});
		const deadline = window.setTimeout(proceed, SCENE_HOLD_LIMIT);
		stopWaiting = () => {
			observer.disconnect();
			window.clearTimeout(deadline);
			delete root.dataset.navigationHeld;
		};
		// The hero's scene has already failed to start
		if (scene.dataset.liquidReady) proceed();
	}

	// Runs once, whether the fade finishes, fails, or React cancels the transition
	let cleaned = false;
	const cleanup = () => {
		if (cleaned) return;
		cleaned = true;
		stopWaiting();
		pageWave.reveal = false;
		// The ribbon's reveal outlives the fade: its tween lets the scene go when it lands
		if (!drivesRibbon) pageWave.active = false;
		releaseScroll();
		delete root.dataset.navigationWave;
		delete root.dataset.navigationWaveLens;
	};
	void animations[0].finished.then(cleanup, cleanup);
	return () => {
		cleanup();
		for (const animation of animations) animation.cancel();
	};
}

// One frame of the wave: the reveal mask and the lens, for a point (0–1) through it.
// The page transition and the settings panel's preview both draw with it. `ease` is
// settings.ease, resolved once by the caller rather than on every frame.
function paintWave(
	settings: WaveSettings,
	ease: (progress: number) => number,
	progress: number,
	map: SVGFEImageElement | null,
	displacement: SVGFEDisplacementMapElement | null,
	applyMask: (mask: string) => void
) {
	// The wave grows from (x, y): origin settings are percentages, with originY measured from the bottom
	const width = innerWidth,
		height = innerHeight;
	const x = (width * settings.originX) / 100,
		y = height * (1 - settings.originY / 100);

	// `feather` is the soft band at the wave's edge; the wave ends once it has cleared the farthest corner
	const feather = Math.max(1, height * 0.16 * settings.width * settings.softness);
	const end = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + feather;
	// Grow from zero immediately; a negative radius hides the first part
	// of the animation and feels like a delay after the click.
	const eased = ease(progress);
	const radius = end * eased;
	const edge = Math.min(feather, radius);

	// Reveal mask: opaque inside the wave, fading to transparent across the feathered edge
	applyMask(
		`radial-gradient(circle at ${x}px ${y}px, #000 ${Math.max(0, radius - edge)}px, transparent ${Math.max(0.01, radius + edge)}px)`
	);

	// Place the lens image so its ring (at 0.65 of the texture radius, see texture.ts) sits on the wave's edge
	const size = Math.max(1, radius) / 0.65;
	setAttributeIfChanged(map, 'x', String(x - size));
	setAttributeIfChanged(map, 'y', String(y - size));
	setAttributeIfChanged(map, 'width', String(size * 2));
	setAttributeIfChanged(map, 'height', String(size * 2));

	// Lens strength, from the same eased point as the radius and capped so it never folds the page (see lensStrength)
	setAttributeIfChanged(displacement, 'scale', String(lensStrength(settings, height, size, eased)));
}

// Component
// ------------
// Page transition: wraps the page in a React <ViewTransition> and, on a route change, reveals the
// new page through a growing circular mask while an SVG displacement filter (the "lens") bends the
// pixels at the wave's edge. Phones get a plain crossfade instead.
// Native snapshots retain canvases, video and font rendering without DOM rasterisation.
export default function NavigationWave({ children }: { children: ReactNode }) {
	// Context
	const { pagePath: pathname } = use(GlobalContext);

	// Route tracking: `shown` is the last route that was shown, so a render with a different pathname
	// is a navigation. State rather than a ref, so the page change is also over in the props below.
	const [shown, setShown] = useState(pathname);
	const routeChanged = shown !== pathname;
	// Streaming updates can invoke onUpdate again for the same navigation.
	const navigation = useMemo(() => ({ pathname, played: false }), [pathname]);

	// Remember the route that was just shown, and let the hero's WebGL resume
	useEffect(() => {
		setShown(pathname);
		releaseNavigationScene();
	}, [pathname]);

	// Back and forward have no click to flag a scene's reveal (see pageWave.reveal), so flag it as
	// the history entry changes, before the new page renders
	useEffect(() => {
		const flagReveal = () => flagSceneReveal(location.pathname);
		window.addEventListener('popstate', flagReveal);
		return () => window.removeEventListener('popstate', flagReveal);
	}, []);

	// The ripple tuner (?ripple) holding, scrubbing or retiming the projects ribbon's reveal: the
	// ribbon is driven from here (the hero follows the same event on its own timeline)
	useEffect(() => {
		const syncRippleTest = () => {
			const ribbon = document.querySelector<HTMLIFrameElement>(PROJECTS_RIBBON);
			if (!/^\/projects\/?$/.test(location.pathname) || ribbon?.dataset.ribbonReady !== 'true') return;
			// Nothing in flight, and nothing to hold
			if (!ribbonRevealing && rippleTest.hold === null) return;
			pageWave.settings = readRippleSettings();
			driveRibbon();
			// A resting ribbon only draws when asked to
			(ribbon.contentWindow as (Window & { requestRender?: () => void }) | null)?.requestRender?.();
		};
		// A held ripple finished at once, as the page is left (see landHeldRipple)
		const landRipple = () => {
			if (!ribbonRevealing) return;
			ribbonReveal?.kill();
			ribbonReveal = null;
			ribbonRevealing = false;
			ribbonClock.time = 1;
			pageWave.progress = 1;
			pageWave.active = false;
		};
		window.addEventListener(RIPPLE_CHANGED, syncRippleTest);
		window.addEventListener(RIPPLE_LAND, landRipple);
		return () => {
			window.removeEventListener(RIPPLE_CHANGED, syncRippleTest);
			window.removeEventListener(RIPPLE_LAND, landRipple);
		};
	}, []);

	// Refs to the SVG filter's nodes: the lens image, the edge guard image and the displacement map
	const map = useRef<SVGFEImageElement>(null);
	const guard = useRef<SVGFEImageElement>(null);
	const displacement = useRef<SVGFEDisplacementMapElement>(null);

	// Effects
	// Generate the lens images ahead of the first navigation, and again when settings change
	useEffect(() => {
		let cancelled = false;
		// Phones crossfade, so they never draw the lens
		const usesLens = () => !matchMedia(mq.down.m).matches;
		const prepare = () => {
			if (usesLens()) prepareLens(readWaveSettings(), map.current, guard.current);
		};
		// NOTE • The first maps are made in idle time: drawn and PNG-encoded synchronously, they
		// were one long task on the very frame the loader settles, as the header, cookie bar and
		// title entrances start. prepare() then finds them cached. A navigation before they are
		// ready draws them synchronously in onUpdate, exactly as it always could.
		const prepareWhenIdle = () => {
			if (!usesLens()) return;
			void prepareTextures(readWaveSettings(), innerWidth, innerHeight, () => cancelled).then(() => {
				if (!cancelled) prepare();
			});
		};

		if (isLoaderSettled()) prepareWhenIdle();
		else window.addEventListener(LOADER_SETTLED, prepareWhenIdle, { once: true });
		window.addEventListener(WAVE_SETTINGS_CHANGED, prepare);

		return () => {
			cancelled = true;
			window.removeEventListener(LOADER_SETTLED, prepareWhenIdle);
			window.removeEventListener(WAVE_SETTINGS_CHANGED, prepare);
		};
	}, []);

	// Expose paint/clear hooks so the settings panel can scrub the wave on the live page
	useEffect(() => {
		// The settings panel previews any point of the wave on the live page (CSS in
		// _page-transitions.scss), so its controls stay visible while tuning
		const root = document.documentElement;
		wavePreview.paint = progress => {
			const settings = readWaveSettings();
			prepareLens(settings, map.current, guard.current);
			root.dataset.navigationWavePreview = 'true';
			root.dataset.navigationWaveLens = String(settings.bend > 0 && settings.strength > 0);
			paintWave(settings, waveEase(settings.ease), progress, map.current, displacement.current, mask =>
				root.style.setProperty('--navigation-wave-mask', mask)
			);
		};
		wavePreview.clear = () => {
			delete root.dataset.navigationWavePreview;
			delete root.dataset.navigationWaveLens;
			root.style.removeProperty('--navigation-wave-mask');
			setAttributeIfChanged(displacement.current, 'scale', '0');
		};
		return () => {
			wavePreview.clear?.();
			wavePreview.paint = wavePreview.clear = null;
		};
	}, []);

	// Render
	return (
		<>
			<svg className={s.jacket} aria-hidden='true' width='0' height='0'>
				<defs>
					<filter
						id='navigation-wave-lens'
						x='0'
						y='0'
						width='100%'
						height='100%'
						colorInterpolationFilters='sRGB'
					>
						<feFlood floodColor='rgb(128,128,128)' result='neutral' />
						<feImage ref={map} result='lens' preserveAspectRatio='none' />
						<feImage ref={guard} result='guard' x='0' y='0' preserveAspectRatio='none' />
						<feMerge result='field'>
							<feMergeNode in='neutral' />
							<feMergeNode in='lens' />
							<feMergeNode in='guard' />
						</feMerge>
						<feDisplacementMap
							ref={displacement}
							in='SourceGraphic'
							in2='field'
							scale='0'
							xChannelSelector='R'
							yChannelSelector='G'
						/>
					</filter>
				</defs>
			</svg>
			<ViewTransition
				name='navigation-surface'
				// NOTE • Only a page change may start a transition: React drops clicks and typing while one
				// starts, and it would start one for every Suspense reveal or modal that opens.
				update={
					routeChanged ? { 'project-mesh': 'none', 'project-modal': 'none', default: 'pageWave' } : 'none'
				}
				default='none'
				onUpdate={(instance, types) => {
					// Only real page changes play the wave: project transitions have their own animation,
					// and each navigation plays once. Reduced-motion users get no transition.
					if (!routeChanged || types.includes('project-mesh') || types.includes('project-modal')) return;
					if (navigation.played) return;
					navigation.played = true;
					if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

					const settings = readWaveSettings();
					const crossfade = matchMedia(mq.down.m).matches;
					const duration = crossfade ? CROSSFADE_DURATION : settings.duration;
					const root = document.documentElement;

					// The homepage and the projects page open with their own loader reveal instead of the wave
					if (!crossfade && pageWave.reveal) return playSceneReveal(instance.name, pathname);
					pageWave.reveal = false;
					pageWave.backdrop = null;

					// These data attributes switch on the transition CSS in _page-transitions.scss
					wavePreview.clear?.();
					root.dataset.navigationWave = 'running';
					root.dataset.navigationWaveLens = String(!crossfade && settings.bend > 0 && settings.strength > 0);
					const releaseScroll = lockProjectScroll();
					if (!crossfade) prepareLens(settings, map.current, guard.current);

					// Gradients interpolate discretely in mask-image keyframes. Keep the
					// native animation as the clock, and move mask and lens together below.
					// The mask goes straight onto that animation: a variable on the root
					// would restyle the whole document every frame.
					const animations = crossfade
						? []
						: [
								root.animate([{ opacity: 1 }, { opacity: 1 }], {
									duration,
									fill: 'both',
									pseudoElement: `::view-transition-new(${instance.name})`,
								}),
								root.animate([{ opacity: 1 }, { opacity: 1 }], {
									duration,
									pseudoElement: `::view-transition-old(${instance.name})`,
								}),
							];
					const reveal = animations[0]?.effect;
					// NOTE • setKeyframes copies the frame, so one object serves both keyframes and every
					// frame. An unchanged mask (e.g. while the transition's clock hasn't started) is
					// skipped, since re-keying the effect restyles the pseudo-element for nothing.
					const frame = { opacity: 1, maskImage: '' };
					const applyMask = (mask: string) => {
						if (!(reveal instanceof KeyframeEffect) || mask === frame.maskImage) return;
						frame.maskImage = mask;
						reveal.setKeyframes([frame, frame]);
					};

					// Hand the clock to the tuner (?waveTuner): held at its playhead, or slowed down
					if (!crossfade) {
						for (const animation of animations) animation.playbackRate = waveTimeline.rate;
						waveTimeline.current = { animations, duration, ease: settings.ease };
						if (waveTimeline.hold !== null) holdWave(waveTimeline.hold);
						window.dispatchEvent(new Event(WAVE_TIMELINE));
					}

					// Redraw the wave each frame from the animation's own clock. A paused clock (the
					// tuner holding it) keeps drawing, even at the end, so scrubbing it back still shows.
					const ease = waveEase(settings.ease);
					let raf = 0;
					const tick = () => {
						const progress = Math.min(1, Number(animations[0]?.currentTime || 0) / duration);
						paintWave(settings, ease, progress, map.current, displacement.current, applyMask);
						if (progress < 1 || animations[0]?.playState === 'paused') raf = requestAnimationFrame(tick);
					};
					if (!crossfade) tick();

					// Runs once, whether the animation finishes, fails, or React cancels the transition
					let cleaned = false;
					const cleanup = () => {
						if (cleaned) return;
						cleaned = true;
						cancelAnimationFrame(raf);
						releaseScroll();
						setAttributeIfChanged(displacement.current, 'scale', '0');
						delete root.dataset.navigationWave;
						delete root.dataset.navigationWaveLens;
						if (waveTimeline.current?.animations !== animations) return;
						waveTimeline.current = null;
						window.dispatchEvent(new Event(WAVE_TIMELINE));
					};
					const finished = crossfade
						? new Promise(resolve => setTimeout(resolve, duration))
						: animations[0].finished;
					void finished.then(cleanup, cleanup);
					return () => {
						cleanup();
						for (const animation of animations) animation.cancel();
					};
				}}
			>
				{children}
			</ViewTransition>
		</>
	);
}
