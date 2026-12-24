'use strict';

// Projects ribbon
// ------------
// Main script of the standalone WebGL ribbon, which runs inside an iframe on the portfolio. It owns the
// featured ribbon (a subdivided two-sided cylinder drawn by one shader pair), the tuning panel, input,
// the poster/video atlas, catalogue loading and the frame loop. Plain scripts share one global scope, so
// every top-level name here is public: later scripts (export.js) and the tests reach in by name.
// Loaded after the helper scripts in index.html (navigation, gl-async, grid, video-atlas, frame-meter, intro, idle,
// mouse-tilt, velocity-shape, project-transition, loader-wave) and uses their classes directly.
//
// Frame loop: input and host messages call `requestRender()`, which schedules `render()`. Each frame
// `renderScene()` advances the intro, idle drift, tilt, scroll easing and grid, uploads video frames,
// sets the uniforms and draws the ribbon (then the grid on top). While a case study is open the frame is
// handed to `projectTransition.draw()` instead.

// Host integration
// ------------
const canvas = document.querySelector('#stage');
// Share the host's brand background with the opaque WebGL canvas.
try {
	for (const token of ['--brand-c1', '--brand-c4', '--brand-c5']) {
		const colour = getComputedStyle(window.parent.document.documentElement).getPropertyValue(token).trim();
		if (colour) document.documentElement.style.setProperty(token, colour);
	}
} catch {}

// Phone layout below 768 px; the `change` listener under Resize swaps layouts live.
const mobileViewport = matchMedia('(width < 768px)');
let mobile = mobileViewport.matches;

// `hostActive` follows the host's `projects:active` message (standalone, or on /projects). `hostPrepared` flips once
// the first frame has painted, which is when the host is told the page wave can start.
let hostActive = window.parent === window || /^\/projects\/?$/.test(window.parent.location.pathname),
	hostPrepared = false;
// True while the host page is navigating or running its page wave (flags set on the parent's <html>).
const hostTransition = () =>
	window.parent !== window &&
	window.parent.document.documentElement.matches('[data-navigation-pending], [data-navigation-wave]');
// The host's page change while it is opening onto this ribbon with the loader's reveal (the host hands
// `hostPageWave` over, see ProjectsRibbon): the ribbon then keeps drawing, and reveals itself. Null otherwise.
const hostReveal = () => (window.hostPageWave?.active ? window.hostPageWave : null);
// The host wrapper around this iframe; it sets `data-scene-paused` while the scene is covered.
const hostScene = window.frameElement?.closest('[data-profile-scene]');
const scenePaused = () => hostScene?.dataset.scenePaused === 'true';
// Phones keep drawing through the page crossfade, so the ribbon is already moving as it fades in
const hostSuspended = () =>
	!hostActive || scenePaused() || document.hidden || (!mobile && hostTransition() && !hostReveal());
// One off-page frame repaints the gallery after a case study takes over, so the host's page wave
// returns to the resting ribbon rather than replaying the project from its last expanded frame
let restingFrame = false;
const canRender = () => !scenePaused() && !document.hidden && (!hostPrepared || restingFrame || !hostSuspended());

// Pauses or resumes the frame loop, idle drift, grid and videos to match `hostSuspended()`. Called on host
// messages, host attribute changes and tab visibility.
function syncHostActivity() {
	clearTimeout(snapTimer);
	if (hostSuspended()) idleMotion.reset(false);
	else idleMotion.drift();
	gridView?.setPaused(hostSuspended());
	if (hostSuspended()) {
		cancelAnimationFrame(raf);
		raf = 0;
		for (const item of videoSlides) {
			item.video.pause();
			if (item.callback && item.video.cancelVideoFrameCallback)
				item.video.cancelVideoFrameCallback(item.callback);
			item.callback = 0;
		}
	} else {
		lastTime = 0;
		resumeVideos();
	}
	// Finish the single off-page warm frame if opening Profile interrupted it.
	requestRender();
}

// Resolves once the host scene is no longer paused (straight away if it is not).
function waitForUncoveredScene() {
	if (!scenePaused()) return Promise.resolve();
	return new Promise(resolve => {
		const observer = new MutationObserver(() => {
			if (!scenePaused()) {
				observer.disconnect();
				resolve();
			}
		});
		observer.observe(hostScene, { attributes: true, attributeFilter: ['data-scene-paused'] });
	});
}

// Host message: activate or deactivate the ribbon. Going inactive also closes any open case-study
// transition and paints one resting frame so the page returns to the ribbon, not the project.
window.addEventListener('message', event => {
	if (!fromHost(event) || event.data?.type !== 'projects:active') return;
	hostActive = event.data.active === true;
	clearTimeout(snapTimer);
	target = position;
	scrollVelocity = 0;
	syncHostActivity();
	if (!hostActive && (projectTransition.active || projectTransition.loading)) {
		projectTransition.cancelReturn();
		projectTransition.close();
		restingFrame = true;
		requestRender();
	}
});

// Re-sync whenever the host starts or ends a navigation, or pauses this scene.
if (window.parent !== window)
	new MutationObserver(syncHostActivity).observe(window.parent.document.documentElement, {
		attributes: true,
		attributeFilter: ['data-navigation-pending', 'data-navigation-wave'],
	});
if (hostScene)
	new MutationObserver(syncHostActivity).observe(hostScene, {
		attributes: true,
		attributeFilter: ['data-scene-paused'],
	});
// Context and settings
// ------------
let settingsKey = mobile ? 'ribbon-settings-mobile' : 'ribbon-settings';
const gl = canvas.getContext('webgl', { alpha: false, antialias: true, preserveDrawingBuffer: false });
// Site-loader wave overlay (see loader-wave.js); only exists when the URL has `loaderWave`.
let loaderWave = new URL(location.href).searchParams.has('loaderWave') && gl ? new RibbonLoaderWave(gl) : null;
// NOTE • The same reveal for a page change onto the ribbon: the host animates `progress` on `hostPageWave` with the
// loader's settings, and the ribbon reads it in its own frame callback. Linked up front, so the first page
// change does not compile it; it rests at 1 (revealed), where the pass is skipped.
const pageReveal = window.parent !== window && gl ? new RibbonLoaderWave(gl) : null;
if (pageReveal) pageReveal.progress = 1;
// The host drives the wave with `progress` (0..1) and optional tuning values; at 1 the overlay is disposed.
window.addEventListener('message', event => {
	if (!fromHost(event) || event.data?.type !== 'projects:loader-wave' || !loaderWave) return;
	const progress = event.data.progress;
	if (!Number.isFinite(progress)) return;
	loaderWave.progress = Math.max(0, Math.min(1, progress));
	for (const key of Object.keys(loaderWave.settings))
		if (Number.isFinite(event.data.settings?.[key])) loaderWave.settings[key] = event.data.settings[key];
	if (loaderWave.progress >= 1) {
		loaderWave.dispose();
		loaderWave = null;
	}
	requestRender();
});

// Default tuning. Units match the panel sliders: degrees for rotation/tilt/amount, percent for the rest.
// stacked, vertical, twist and the velocity/mouse toggles are 0/1 flags.
const desktopDefaults = {
	rotation: 0,
	mouseTilt: 0,
	mouseTiltMin: -6,
	mouseTiltMax: 6,
	velocityTilt: 0,
	velocityCurve: 0,
	velocityTiltAmount: 12,
	velocityCurveAmount: 20,
	distance: 100,
	curve: 74,
	scale: 100,
	speed: 106,
	blur: 65,
	blurThreshold: 30,
	twist: 0,
	stacked: 0,
	vertical: 0,
	amount: 180,
	spread: 48,
};

// Phone overrides: a vertical, stacked ribbon that is larger, more curved and faster than desktop.
const mobileDefaults = {
	vertical: 1,
	stacked: 1,
	rotation: 0,
	distance: 100,
	curve: 95,
	scale: 112,
	speed: 136,
	blur: 24,
};
const defaults = { ...desktopDefaults, ...(mobile ? mobileDefaults : {}) };
// Live settings. Edited by the panel and persisted to localStorage.
const state = { ...defaults };
// Preserve the approved 576 × 991 mobile composition using width-based projection.
const mobileReferenceAspect = 576 / 991;
// Settings as drawn this frame: `state` plus the velocity-driven tilt/curve and mouse tilt (raw `state` while
// the intro plays). On phones `scale` is multiplied by the viewport aspect over the reference aspect.
function featuredView() {
	const view = introduction.active ? { ...state } : velocityShape.view({ ...state, rotation: mouseTilt.rotation });
	if (mobile) view.scale *= innerWidth / innerHeight / mobileReferenceAspect;
	return liquid?.view(view) ?? view;
}

// Restore saved settings; only finite numbers under known keys are accepted.
try {
	const saved = JSON.parse(localStorage.getItem(settingsKey) || '{}');
	for (const key of [
		'velocityTilt',
		'velocityCurve',
		'velocityTiltAmount',
		'velocityCurveAmount',
		'mouseTilt',
		'mouseTiltMin',
		'mouseTiltMax',
		'rotation',
		'distance',
		'curve',
		'scale',
		'speed',
		'blur',
		'blurThreshold',
		'stacked',
		'vertical',
		'amount',
		'spread',
	])
		if (Number.isFinite(saved[key])) state[key] = saved[key];
} catch {}
// Persists `state`. Skipped in `?capture` mode.
function saveSettings() {
	if (new URLSearchParams(location.search).has('capture')) return;
	try {
		localStorage.setItem(settingsKey, JSON.stringify(state));
	} catch {}
}
// Migrations run once per browser, each guarded by a localStorage flag, so later panel changes persist.
// Apply the requested mobile tuning once, including on phones with saved settings.
function migrateMobileSettings() {
	if (mobile) {
		if (new URLSearchParams(location.search).has('capture')) {
			Object.assign(state, mobileDefaults);
			return;
		}
		try {
			if (localStorage.getItem('ribbon-mobile-tuning') !== '4') {
				Object.assign(state, mobileDefaults);
				saveSettings();
				localStorage.setItem('ribbon-mobile-tuning', '4');
			}
		} catch {
			Object.assign(state, mobileDefaults);
		}
	}
}
migrateMobileSettings();
// Restore the desktop's horizontal view once; subsequent GUI choices persist.
function restoreDesktopOrientation() {
	if (!mobile) {
		try {
			if (localStorage.getItem('ribbon-desktop-orientation') !== '1') {
				state.vertical = 0;
				saveSettings();
				localStorage.setItem('ribbon-desktop-orientation', '1');
			}
		} catch {
			state.vertical = 0;
		}
	}
}
restoreDesktopOrientation();
// One-off reset of desktop rotation, distance and curve, then of tilt.
function migrateDesktopSettings() {
	if (!mobile) {
		const tuning = { rotation: 0, distance: 100, curve: 74 };
		try {
			if (localStorage.getItem('ribbon-desktop-tuning') !== '2') {
				Object.assign(state, tuning);
				saveSettings();
				localStorage.setItem('ribbon-desktop-tuning', '2');
			}
			if (localStorage.getItem('ribbon-zero-tilt') !== '1') {
				state.rotation = 0;
				saveSettings();
				localStorage.setItem('ribbon-zero-tilt', '1');
			}
		} catch {
			Object.assign(state, tuning);
		}
	}
}
migrateDesktopSettings();

// State
// ------------
// `featured` is the slide list in atlas order. `featuredProjects` and `allProjects` are the CMS lists, and
// `catalogRevision` lets a newer catalogue load supersede an older one still in flight.
let featured = [];
let featuredProjects = [],
	allProjects = [],
	catalogRevision = 0;
// Poster-load promises by URL, reused when the catalogue is applied again.
const posterCache = new Map();
let names = Array.from({ length: 12 }, (_, i) => `Featured ${String(i + 1).padStart(2, '0')}`);
// `position` is the eased scroll in slides and `target` where it is heading. Both are unbounded and wrapped
// with `mod(.., count)`. `ready` is set once the atlas texture exists.
let count = names.length,
	position = 0,
	target = 0,
	lastTime = 0,
	raf = 0,
	snapTimer,
	texture,
	ready = false;
// Smoothed slide velocity in slides per second; drives motion blur and VelocityShape.
let scrollVelocity = 0;
// 0..1 progress of the stacked bands flying away while the grid is showing.
let stackedDeparture = 0;
// When non-zero, overrides the device pixel ratio used to size the canvas (set by export.js).
let exportPixelRatio = 0;
// Video slides, plus atlas tile size in px and the tile grid layout (columns by rows).
let videoSlides = [],
	atlasWidth = 1024,
	atlasHeight = 640,
	videoUploader = null;
let atlasColumns = 12,
	atlasRows = 1;
const numberLabel = document.querySelector('#slide-number'),
	titleLabel = document.querySelector('#slide-title');
// Last label state written by `updateUI`, so unchanged frames skip the DOM.
let uiKey = '';
const frameMeter = new FrameMeter();
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduced) position = 0;
// Panel controls
// ------------
// Slider definitions as [state key, label, min, max, unit]; each becomes a row in the tuning panel.
const controls = [
	['rotation', 'Head tilt', -45, 45, '°'],
	['distance', 'Viewing distance', 0, 100, '%'],
	['curve', 'Curvature', 0, 100, '%'],
	['scale', 'Ribbon size', 60, 150, '%'],
	['speed', 'Scroll sensitivity', 25, 200, '%'],
	['blur', 'Motion blur', 0, 150, '%'],
	['blurThreshold', 'Blur threshold', 0, 100, '%'],
	['amount', 'Twist amount', 0, 180, '°'],
	['spread', 'Twist spread', 20, 160, '%'],
];
for (const [key, label, min, max, unit] of controls) {
	const row = document.createElement('div');
	row.className = 'control';
	row.innerHTML = `<div class="control-top"><label for="${key}">${label}</label><output for="${key}" id="${key}-value">${state[key]}${unit}</output></div><input id="${key}" type="range" min="${min}" max="${max}" value="${state[key]}">`;
	document.querySelector('#controls').append(row);
	row.querySelector('input').addEventListener('input', e => {
		state[key] = +e.target.value;
		document.getElementById(key + '-value').textContent = state[key] + unit;
		saveSettings();
		requestRender();
	});
}
const velocityShape = new VelocityShape();
const velocityControls = document.createElement('div');
document.querySelector('#controls').before(velocityControls);

// Velocity tilt and curvature: a toggle plus a "maximum added" slider each. Desktop only.
for (const [toggle, key, label, max, unit] of [
	['velocityTilt', 'velocityTiltAmount', 'Velocity tilt', 30, '°'],
	['velocityCurve', 'velocityCurveAmount', 'Velocity curvature', 100, '%'],
]) {
	const section = document.createElement('div');
	section.innerHTML = `<label class="switch-row">${label}<input id="${toggle}" type="checkbox"></label><div class="control"><div class="control-top"><label for="${key}">${toggle === 'velocityTilt' ? 'Maximum added tilt' : 'Maximum added curvature'}</label><output id="${key}-value"></output></div><input id="${key}" type="range" min="0" max="${max}" step="1"></div>`;
	section.querySelector('#' + toggle).onchange = e => {
		state[toggle] = e.target.checked ? 1 : 0;
		syncVelocityControls();
		saveSettings();
		requestRender();
	};
	section.querySelector('#' + key).oninput = e => {
		state[key] = +e.target.value;
		syncVelocityControls();
		saveSettings();
		requestRender();
	};
	velocityControls.append(section);
}
// Mirrors `state` into the velocity controls.
function syncVelocityControls() {
	velocityControls.hidden = mobile;
	velocityControls.style.display = mobile ? 'none' : '';
	for (const [toggle, key, unit] of [
		['velocityTilt', 'velocityTiltAmount', '°'],
		['velocityCurve', 'velocityCurveAmount', '%'],
	]) {
		document.getElementById(toggle).checked = !!state[toggle];
		const input = document.getElementById(key);
		input.value = state[key];
		input.disabled = !state[toggle];
		document.getElementById(key + '-value').textContent = state[key] + unit;
	}
}

// Mouse-controlled tilt (desktop only): a toggle plus min/max sliders for the top and bottom of the viewport.
const mouseTilt = new MouseTilt(state.rotation);
const mouseTiltRow = document.createElement('div');
mouseTiltRow.className = 'switch-row';
mouseTiltRow.innerHTML = '<label for="mouse-tilt">Mouse-controlled tilt</label><input type="checkbox" id="mouse-tilt">';
document.querySelector('#controls').before(mouseTiltRow);
const mouseTiltToggle = mouseTiltRow.querySelector('input');
const mouseTiltLimits = document.createElement('div');
mouseTiltRow.after(mouseTiltLimits);
for (const [key, label, min, max] of [
	['mouseTiltMin', 'Minimum tilt (top)', -45, 0],
	['mouseTiltMax', 'Maximum tilt (bottom)', 0, 45],
]) {
	const row = document.createElement('div');
	row.className = 'control';
	row.innerHTML = `<div class="control-top"><label for="${key}">${label}</label><output id="${key}-value" for="${key}"></output></div><input id="${key}" type="range" min="${min}" max="${max}" step="1">`;
	row.querySelector('input').oninput = e => {
		state[key] = +e.target.value;
		syncMouseTilt();
		saveSettings();
		requestRender();
	};
	mouseTiltLimits.append(row);
}
// Mirrors `state` into the mouse-tilt controls; the manual head-tilt slider is disabled while the mouse owns rotation.
function syncMouseTilt() {
	syncVelocityControls();
	mouseTiltRow.hidden = mobile;
	mouseTiltRow.style.display = mobile ? 'none' : '';
	mouseTiltLimits.hidden = mobile;
	for (const key of ['mouseTiltMin', 'mouseTiltMax']) {
		const input = document.getElementById(key);
		input.value = state[key];
		input.disabled = mobile || !state.mouseTilt;
		document.getElementById(key + '-value').textContent = state[key] + '°';
	}
	mouseTiltToggle.checked = !!state.mouseTilt;
	mouseTiltToggle.disabled = mobile;
	document.querySelector('#rotation').disabled = !mobile && !!state.mouseTilt;
}
mouseTiltToggle.onchange = () => {
	state.mouseTilt = mouseTiltToggle.checked ? 1 : 0;
	syncMouseTilt();
	saveSettings();
	requestRender();
};
// Pointer height as 0..1 (top to bottom) feeds MouseTilt.
window.addEventListener(
	'pointermove',
	e => {
		if (e.pointerType !== 'mouse' || mobile) return;
		mouseTilt.y = Math.max(0, Math.min(1, e.clientY / Math.max(1, innerHeight)));
		if (state.mouseTilt) requestRender();
	},
	{ passive: true }
);
syncMouseTilt();
const stackedToggle = document.querySelector('#stacked');
stackedToggle.checked = !!state.stacked;
stackedToggle.onchange = () => {
	state.stacked = stackedToggle.checked ? 1 : 0;
	saveSettings();
	requestRender();
};
const verticalToggle = document.querySelector('#vertical');
verticalToggle.checked = !!state.vertical;
// Sets the hint arrow and prev/next arrows for the scroll axis.
function syncDirection() {
	if (!gridView?.target) {
		const arrow = document.querySelector('.hint span');
		if (arrow) arrow.textContent = state.vertical ? '↕' : '↔';
	}
	document.querySelector('#prev').textContent = state.vertical ? '↑' : '←';
	document.querySelector('#next').textContent = state.vertical ? '↓' : '→';
}
verticalToggle.onchange = () => {
	state.vertical = verticalToggle.checked ? 1 : 0;
	drag = null;
	saveSettings();
	syncDirection();
	requestRender();
};

// Twist amount and spread only apply while twist is on.
const twistToggle = document.querySelector('#twist');
function syncTwist() {
	syncMouseTilt();
	twistToggle.checked = !!state.twist;
	for (const key of ['amount', 'spread']) document.getElementById(key).disabled = !state.twist;
}
twistToggle.onchange = () => {
	state.twist = twistToggle.checked ? 1 : 0;
	syncTwist();
	saveSettings();
	requestRender();
};
syncTwist();

// Labels and navigation
// ------------
// Positive modulo (JS `%` keeps the sign of the dividend).
const mod = (v, n) => ((v % n) + n) % n;
// Updates the slide number, title, tags and dots for the slide at the rounded `position`, or the hovered
// project while the grid is showing. Does nothing if the state key has not changed.
function updateUI() {
	if (!gridView?.target) refreshFeaturedTooltip();
	const key = gridView?.target
		? 'grid:' + (gridView.hover?.index ?? 'none') + ':' + gridView.projects.length
		: 'featured:' + mod(Math.round(position), count);
	if (key === uiKey) return;
	uiKey = key;
	const currentProject = gridView?.target ? gridView.hover?.project : featured[mod(Math.round(position), count)];
	const tags = (currentProject?.tags || []).filter(tag => typeof tag === 'string' && tag.trim()).join(', ');
	// Host integration: the tags line always keeps its height (a non-breaking space when a project has no
	// tags) so the name above it never jumps as different projects are highlighted.
	const tagsLabel = document.querySelector('.project-services');
	tagsLabel.textContent = tags || '\u00a0';
	if (gridView && gridView.target) {
		const hover = gridView.hover;
		numberLabel.textContent = hover
			? `${String(hover.index + 1).padStart(2, '0')} / ${gridView.projects.length}`
			: `${gridView.projects.length} projects`;
		titleLabel.textContent = hover ? hover.project.name : 'Explore all projects';
		return;
	}
	const index = mod(Math.round(position), count);
	numberLabel.textContent = `${String(index + 1).padStart(2, '0')} / ${String(count).padStart(2, '0')}`;
	titleLabel.textContent = names[index];
	document.querySelectorAll('#dots button').forEach((b, i) => {
		b.classList.toggle('active', i === index);
		b.setAttribute('aria-current', i === index ? 'true' : 'false');
	});
}
// One dot per slide. A click moves `target` the shortest way round the loop.
function buildDots() {
	uiKey = '';
	document.querySelector('#dots').replaceChildren();
	names.forEach((name, i) => {
		const b = document.createElement('button');
		b.setAttribute('aria-label', 'Go to ' + name);
		b.onclick = () => {
			if (returningToFeatured()) return;
			clearTimeout(snapTimer);
			target += mod(i - mod(Math.round(target), count) + count / 2, count) - count / 2;
			target = Math.round(target);
			requestRender();
		};
		document.querySelector('#dots').append(b);
	});
	updateUI();
}
// True while a case-study transition or the grid's return to the ribbon is running; input is ignored then.
function returningToFeatured() {
	return (
		projectTransition.active ||
		projectTransition.loading ||
		projectTransition.returning ||
		(gridView?.returning && !gridView.target && gridView.mix > 0)
	);
}
// Steps one slide from the nearest whole slide, so repeated presses always land on a slide.
function move(direction) {
	if (returningToFeatured()) return;
	clearTimeout(snapTimer);
	target = Math.round(target) + direction;
	requestRender();
}

// Input
// ------------
document.querySelector('#prev').onclick = () => move(-1);
document.querySelector('#next').onclick = () => move(1);
// Escape dismisses the tooltip. Enter or Space on the focused canvas opens the project at the viewport centre.
// Arrows pan the grid, or step the ribbon (up/down only in vertical mode).
window.addEventListener('keydown', e => {
	if (returningToFeatured()) return;
	if (/INPUT|BUTTON|SELECT/.test(e.target.tagName)) return;
	if (e.key === 'Escape') {
		tooltipDismissed = true;
		clearProjectTooltip();
		return;
	}
	if (e.target === canvas) {
		tooltipInput = 'keyboard';
		tooltipDismissed = false;
		requestRender();
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			projectKeyboardClick();
			return;
		}
	}
	if (gridView?.isActive()) {
		const GRID_KEY_STEP_PX = 150;
		if (e.key === 'ArrowLeft') gridView.goal.x += GRID_KEY_STEP_PX;
		else if (e.key === 'ArrowRight') gridView.goal.x -= GRID_KEY_STEP_PX;
		else if (e.key === 'ArrowUp') gridView.goal.y += GRID_KEY_STEP_PX;
		else if (e.key === 'ArrowDown') gridView.goal.y -= GRID_KEY_STEP_PX;
		else return;
		e.preventDefault();
		requestRender();
		return;
	}
	if (
		e.key === 'ArrowRight' ||
		e.key === 'ArrowLeft' ||
		(state.vertical && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))
	) {
		e.preventDefault();
		move(e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1);
	}
});
// With Snap on, rounds `target` to a whole slide shortly after scrolling stops.
function scheduleSnap() {
	const SNAP_DELAY_MS = 160;
	clearTimeout(snapTimer);
	if (projectTransition.loading || projectTransition.active) return;
	if (document.querySelector('#snap').checked)
		snapTimer = setTimeout(() => {
			target = Math.round(target);
			requestRender();
		}, SNAP_DELAY_MS);
}
// Wheel: delta is normalised from lines (x16) or pages (x viewport height) to pixels, clamped to +-250 and
// converted to slides at 0.0025 per pixel, scaled by the speed setting.
canvas.addEventListener(
	'wheel',
	e => {
		e.preventDefault();
		if (returningToFeatured()) return;
		if (gridView?.isActive()) {
			gridView.wheel(e);
			return;
		}
		const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
		target +=
			(Math.max(-250, Math.min(250, delta * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1))) *
				0.0025 *
				state.speed) /
			100;
		scheduleSnap();
		requestRender();
	},
	{ passive: false }
);
// Touch paging: with Snap on, one touch swipe moves exactly one slide, however far or fast the finger travels.
// The drag follows the finger up to one slide either side of where it began (resisting beyond that); on release
// a flick, or a drag past `threshold` of a slide, steps one slide that way, otherwise it springs back.
// Speeds are in slides per second, measured over the last `sampleMs` of movement so a held finger has no flick.
const TOUCH_PAGING = { threshold: 0.3, flickSpeed: 1.2, overdrag: 0.2, sampleMs: 100, flickDeadZone: 0.05 };
// Damps travel past one slide so the finger can't drag a second slide into view.
function resistOverdrag(travel) {
	const excess = Math.abs(travel) - 1;
	return excess <= 0 ? travel : Math.sign(travel) * (1 + excess * TOUCH_PAGING.overdrag);
}
// Finger speed over the recent samples, or 0 when it has been still (or there is only one sample).
function flickVelocity(samples, now) {
	const recent = samples.filter(sample => now - sample.time <= TOUCH_PAGING.sampleMs);
	if (recent.length < 2) return 0;
	const first = recent[0],
		last = recent[recent.length - 1];
	const seconds = (last.time - first.time) / 1000;
	return seconds > 0 ? (last.travel - first.travel) / seconds : 0;
}
// -1, 0 or 1 slides from the anchor. A flick against the drag's direction cancels it rather than reversing.
function pageStep(travel, velocity) {
	if (Math.abs(velocity) > TOUCH_PAGING.flickSpeed)
		return Math.abs(travel) < TOUCH_PAGING.flickDeadZone || Math.sign(velocity) === Math.sign(travel)
			? Math.sign(velocity)
			: 0;
	return Math.abs(travel) > TOUCH_PAGING.threshold ? Math.sign(travel) : 0;
}
// Ends the ribbon drag: a paging touch settles on its page at once (a cancelled one ignores its flick),
// anything else snaps once scrolling stops.
function releaseDrag(e, cancelled) {
	// A tap that opened a project leaves the ribbon where it is, as `scheduleSnap` does
	const opening = projectTransition.loading || projectTransition.active;
	if (drag?.paging && !opening) {
		const velocity = cancelled || !drag.moved ? 0 : flickVelocity(drag.samples, e.timeStamp);
		target = drag.anchor + pageStep(drag.travel, velocity);
		requestRender();
	} else scheduleSnap();
	drag = null;
}

// Active ribbon drag, or null. Grid drags live in `gridView.drag`. Only the finger that started it moves it.
let drag = null;
canvas.addEventListener('pointerdown', e => {
	if (returningToFeatured()) return;
	if (drag && drag.pointerId !== e.pointerId) return;
	tooltipInput = e.pointerType === 'touch' ? 'touch' : 'pointer';
	tooltipPoint = { x: e.clientX, y: e.clientY };
	tooltipDismissed = false;
	clearProjectTooltip();
	clearTimeout(snapTimer);
	canvas.setPointerCapture(e.pointerId);
	if (gridView?.isActive()) {
		gridView.pointerDown(e);
		return;
	}
	// `anchor` is the slide the drag pages from; `travel` is the finger's unresisted travel from it, in slides
	const anchor = Math.round(target);
	drag = {
		pointerId: e.pointerId,
		paging: e.pointerType === 'touch' && document.querySelector('#snap').checked,
		anchor,
		travel: target - anchor,
		samples: [{ time: e.timeStamp, travel: target - anchor }],
		x: e.clientX,
		y: e.clientY,
		startX: e.clientX,
		startY: e.clientY,
		moved: false,
	};
	canvas.style.cursor = 'grabbing';
});
// Dragging converts pointer travel to slides: 30% of the viewport (at least 220 px) is one slide, scaled by
// the speed setting. `moved` flips past 5 px so a tap can be told from a drag.
canvas.addEventListener('pointermove', e => {
	if (returningToFeatured()) return;
	tooltipInput = e.pointerType === 'touch' ? 'touch' : 'pointer';
	tooltipPoint = { x: e.clientX, y: e.clientY };
	tooltipDismissed = false;
	if (gridView?.isActive()) {
		gridView.pointerMove(e);
		return;
	}
	if (!drag) {
		refreshFeaturedTooltip();
		return;
	}
	if (e.pointerId !== drag.pointerId) return;
	clearProjectTooltip();
	const delta =
		((state.vertical
			? (e.clientY - drag.y) / Math.max(220, innerHeight * 0.3)
			: (drag.x - e.clientX) / Math.max(220, innerWidth * 0.3)) *
			state.speed) /
		100;
	if (drag.paging) {
		drag.travel += delta;
		target = drag.anchor + resistOverdrag(drag.travel);
		drag.samples = drag.samples.filter(sample => e.timeStamp - sample.time <= TOUCH_PAGING.sampleMs);
		drag.samples.push({ time: e.timeStamp, travel: drag.travel });
	} else target += delta;
	drag.x = e.clientX;
	drag.y = e.clientY;
	drag.moved ||= Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5;
	requestRender();
});
// Opens a project. Unavailable ones show the tooltip; external links go to the host; non-featured case
// studies open in the host's modal; featured ones start the ribbon-to-page transition from the clicked
// slide (`hit`) and the click point, which is null for keyboard clicks.
function projectClick(project, hit) {
	if (!isProjectClickable(project)) {
		showProjectTooltip(
			project,
			tooltipInput === 'keyboard' ? { x: innerWidth / 2, y: innerHeight / 2 } : tooltipPoint
		);
		return;
	}
	clearProjectTooltip();
	if (/^https?:\/\//.test(project.href)) {
		if (window.parent !== window)
			window.parent.postMessage({ type: 'projects:open', href: project.href }, location.origin);
		else window.open(project.href, '_blank', 'noopener,noreferrer');
		return;
	} /* Non-featured case studies open in the host's project modal, with no hero expansion */
	if (project.featured === false && window.parent !== window) {
		window.parent.postMessage({ type: 'projects:modal', href: project.href }, location.origin);
		return;
	}
	projectTransition.open(project, hit || project.ribbonHit, tooltipInput === 'keyboard' ? null : tooltipPoint);
	canvas.dispatchEvent(new CustomEvent('project:select', { detail: { project }, bubbles: true }));
}
// Enter or Space: acts on whatever is under the viewport centre.
function projectKeyboardClick() {
	if (gridView?.isActive()) {
		const hit = gridView.hitTest(innerWidth / 2, innerHeight / 2);
		if (hit) projectClick(hit.project, { ...hit, grid: true });
	} else projectClick(pickFeatured(innerWidth / 2, innerHeight / 2));
}
// A release without movement counts as a click.
canvas.addEventListener('pointerup', e => {
	if (returningToFeatured()) return;
	tooltipInput = e.pointerType === 'touch' ? 'touch' : 'pointer';
	tooltipPoint = { x: e.clientX, y: e.clientY };
	if (gridView?.isActive()) {
		if (gridView.pointerUp()) {
			const hit = gridView.hitTest(e.clientX, e.clientY);
			if (hit) projectClick(hit.project, { ...hit, grid: true });
		}
	} else {
		if (drag && e.pointerId !== drag.pointerId) return;
		if (drag && !drag.moved) projectClick(pickFeatured(e.clientX, e.clientY));
		releaseDrag(e, false);
	}
	requestRender();
});
// The browser took the gesture (a system swipe, say): still settle on a whole slide.
canvas.addEventListener('pointercancel', e => {
	if (gridView) gridView.drag = null;
	if (!drag || e.pointerId !== drag.pointerId) return;
	releaseDrag(e, true);
});
canvas.addEventListener('pointerleave', e => {
	if (e.pointerType === 'touch') return;
	tooltipPoint = null;
	if (tooltipInput === 'pointer') tooltipInput = null;
	clearProjectTooltip();
	if (gridView) {
		gridView.pointer = null;
		gridView.clearHover();
		requestRender();
	}
});
canvas.addEventListener('focus', () => {
	tooltipInput = 'keyboard';
	tooltipDismissed = false;
	requestRender();
});
canvas.addEventListener('blur', () => {
	tooltipInput = null;
	tooltipPoint = null;
	clearProjectTooltip();
	if (gridView) gridView.pointer = null;
	requestRender();
});
// Hit-tests under the pointer (viewport centre for keyboard) and updates the cursor and tooltip.
// NOTE • Runs every ribbon frame (updateUI), so the cursor and label are only written when they change.
function refreshFeaturedTooltip() {
	const point = tooltipInput === 'keyboard' ? { x: innerWidth / 2, y: innerHeight / 2 } : tooltipPoint;
	const project = ready && point && !drag && !returningToFeatured() ? pickFeatured(point.x, point.y, false) : null;
	setChangedStyle(canvas, 'cursor', drag ? 'grabbing' : isProjectClickable(project) ? 'pointer' : 'grab');
	showProjectTooltip(project, point);
	if (!project)
		setChangedAttribute(canvas, 'aria-label', 'Featured projects. Scroll, drag, or use the arrow keys to explore.');
}
// Hit-test for the featured ribbon: the CPU mirror of the vertex shader's `surface()`, sharing the geometry helpers in
// project-transition.js. Returns the project under a client position plus `ribbonHit` ({ band, slide }), or null.
// 1. Map the pixel to view space: NDC scaled by the shader's focal factor and aspect, divided by scale.
// 2. Undo the head tilt, and swap axes in vertical mode.
// 3. Intersect the pointer ray with the cylinder (a quadratic in `t`; `A` is its leading coefficient).
// 4. `pitch` is the angle of one slide. Past the strip's half height only a stacked band can be hit.
// 5. The hit angle divided by `pitch` gives a slide; `shift` picks the same image as drawFeaturedRibbons.
function pickFeatured(clientX, clientY, exact = true) {
	const seen = liquid?.option?.tile ? liquid.pick(clientX, clientY, exact) : 'live';
	if (seen !== 'live') return seen;
	const shaped = featuredView();
	const x = ((((((clientX / innerWidth) * 2 - 1) * innerWidth) / innerHeight) * RIBBON_FOCAL) / shaped.scale) * 100,
		y = (((1 - (clientY / innerHeight) * 2) * RIBBON_FOCAL) / shaped.scale) * 100,
		a = (shaped.rotation * Math.PI) / 180;
	const unrolledX = Math.cos(a) * x + Math.sin(a) * y,
		unrolledY = -Math.sin(a) * x + Math.cos(a) * y;
	const rx = state.vertical ? unrolledY : unrolledX,
		ry = state.vertical ? unrolledX : unrolledY;
	const pitch = ribbonPitch(state.vertical);
	const radius = ribbonRadius(shaped.curve),
		distance = ribbonDistance(state.distance),
		z = radius - distance,
		A = rx * rx + 1;
	const t = (-z + Math.sqrt(z * z + A * (radius * radius - z * z))) / A;
	const halfHeight = ribbonHalfHeight(radius, pitch, state.vertical),
		vertical = t * ry;
	let band = 0;
	if (Math.abs(vertical) > halfHeight) {
		if (!state.stacked) return null;
		band = Math.sign(vertical);
		if (Math.abs(vertical - ribbonBandOffset(band, halfHeight)) > halfHeight) return null;
	}
	const angle = Math.atan2(t * rx, z + t),
		shift = ribbonBandShift(band);
	const index = band
		? mod(count - 1 - Math.floor(angle / pitch - position + count - 1 - shift + 1.0), count)
		: mod(Math.floor(angle / pitch + position + 0.5), count);
	const offset = band ? ribbonBandScroll(shift) : mod(position, count);
	return {
		...(featured[index] || { name: names[index], index }),
		ribbonHit: { band, slide: Math.floor(angle / pitch + offset + 0.5) },
	};
}
// Switches between the featured ribbon and the all-projects grid (desktop only). Resets drag and scroll
// state and updates the aria labels, toggles and panel copy.
function setProjectView(all) {
	if (mobile) all = false;
	if (!gridView) return;
	idleMotion.reset();
	introduction.finish();
	clearTimeout(snapTimer);
	drag = null;
	scrollVelocity = 0;
	target = position;
	const selected = gridView.setView(all, position, !!state.vertical);
	if (selected !== null) position = target = selected;
	tooltipInput = null;
	tooltipPoint = null;
	clearProjectTooltip();
	canvas.setAttribute(
		'aria-label',
		all
			? 'All projects. Drag in any direction or scroll vertically to explore the infinite grid.'
			: 'Featured projects. Scroll or drag to explore the curved ribbon.'
	);
	document.body.classList.toggle('all-projects', all);
	document.querySelector('#view-featured').setAttribute('aria-pressed', String(!all));
	document.querySelector('#view-all').setAttribute('aria-pressed', String(all));
	document.querySelector('#featured-controls').hidden = all;
	document.querySelector('#grid-controls').hidden = !all;
	document.querySelector('.panel-copy').textContent = all
		? 'A quieter grid. Curvature follows motion.'
		: 'Inside the ribbon. Find your perspective.';
	document.querySelector('.hint').innerHTML = all
		? 'Drag or scroll to explore <img src="assets/scroll-direction.svg" width="12" height="12" alt="">'
		: 'Scroll or drag to move <img src="assets/scroll-direction.svg" width="12" height="12" alt="">';
	if (mobile) canvas.setAttribute('aria-label', 'All projects. Scroll or drag to explore the curved ribbon.');
	syncDirection();
	requestRender();
}
document.querySelector('#view-featured').onclick = () => setProjectView(false);
document.querySelector('#view-all').onclick = () => setProjectView(true);
// Host message: the site's Projects link always lands on the featured ribbon. `instant` skips the
// grid's hand-back when the page isn't showing yet, so it arrives already settled.
window.addEventListener('message', event => {
	if (!fromHost(event) || event.data?.type !== 'projects:featured' || !gridView) return;
	if (gridView.target) setProjectView(false);
	if (event.data.instant === true) gridView.finishReturn();
	requestRender();
});
// Tuning panel
// ------------
// Opens or closes the panel; it is inert while closed so it cannot take focus.
function panel(open) {
	document.querySelector('#settings').classList.toggle('hidden', !open);
	document.querySelector('#settings').inert = !open;
	document.querySelector('#toggle').setAttribute('aria-expanded', String(open));
}
document.querySelector('#toggle').onclick = () =>
	panel(document.querySelector('#settings').classList.contains('hidden'));
document.querySelector('#close').onclick = () => {
	panel(false);
	document.querySelector('#toggle').focus();
};
panel(false);
// Reset restores the grid defaults while the grid is showing, otherwise the ribbon defaults.
document.querySelector('#reset').onclick = () => {
	if (gridView?.isActive()) {
		Object.assign(gridView.settings, { size: 100, gap: 32, curve: 8, response: 100, inertia: 95, exitEarly: 65 });
		gridView.pan = { x: 0, y: 0 };
		gridView.goal = { x: 0, y: 0 };
		document.querySelector('#grid-controls').innerHTML =
			'<summary>All projects <span>Layout & movement</span></summary><p class="grid-note">Drag in any direction. Movement brings the curve back.</p>';
		try {
			localStorage.removeItem('ribbon-grid-settings');
		} catch {}
		gridView.createControls();
		requestRender();
		return;
	}
	Object.assign(state, defaults);
	document.querySelector('#snap').checked = true;
	controls.forEach(([key, , , , unit]) => {
		document.getElementById(key).value = state[key];
		document.getElementById(key + '-value').textContent = state[key] + unit;
	});
	syncTwist();
	stackedToggle.checked = !!state.stacked;
	verticalToggle.checked = !!state.vertical;
	syncDirection();
	saveSettings();
	requestRender();
};
// The panel stays hidden unless the route has `?projectSettings` (the S key also toggles it, see the end of the file).
const showRibbonSettings = new URL(routeLocation.href).searchParams.has('projectSettings');
document.querySelector('#toggle').hidden = true;
panel(showRibbonSettings);
document.querySelector('#intro-controls').open = showRibbonSettings;
// Rendering setup
// ------------
// Entrance animation (intro.js). Its callback returns the view to the ribbon and settles `position` on `target`.
const introduction = new RibbonIntroduction(requestRender, () => {
	if (gridView?.target || gridView?.mix) {
		setProjectView(false);
		gridView.mix = 0;
		gridView.aligning = false;
		gridView.returnMotion = null;
		gridView.pan = { x: 0, y: 0 };
		gridView.goal = { x: 0, y: 0 };
	}
	position = target;
});
// Any scroll, press, arrow/Escape key or nav click skips the intro.
for (const event of ['wheel', 'pointerdown'])
	canvas.addEventListener(event, () => introduction.finish(), { capture: true, passive: true });
window.addEventListener(
	'keydown',
	e => {
		if (
			['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape'].includes(e.key) &&
			!['INPUT', 'SELECT'].includes(e.target.tagName)
		)
			introduction.finish();
	},
	{ capture: true }
);
document.querySelector('nav').addEventListener('click', () => introduction.finish(), true);
// Idle drift (idle.js); any input re-arms it.
const idleMotion = new IdleMotion(requestRender);
for (const event of ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown'])
	window.addEventListener(event, () => idleMotion.activity(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => idleMotion.reset());

// EXPERIMENT • A hundred alternatives to the ribbon, tried at /projects/?ribbon=1 to 100 (see liquid/engine.js). Null, and
// nothing loaded, unless the address asks for one.
let liquid = null;
async function loadLiquid() {
	const option = new URL(routeLocation.href).searchParams.get('ribbon');
	if (option === null) return;
	for (const file of ['engine', 'options', 'more-options', 'wild-options', 'band-options', 'band-mixes', 'band-sides', 'band-rooms', 'band-forms', 'settings'])
		await new Promise((resolve, reject) => {
			const script = document.createElement('script');
			script.src = `liquid/${file}.js`;
			script.onload = resolve;
			script.onerror = () => reject(Error('The ribbon options could not load.'));
			document.head.append(script);
		});
	liquid = new LiquidRibbon(gl);
	liquid.select(Number(option));
}

// GL objects created by `setup()`.
let program,
	uniforms = {},
	ribbonBuffer,
	ribbonIndices,
	ribbonAttrib,
	gridView = null;
// Ribbon-to-case-study transition (project-transition.js), drawing on the same GL context.
const projectTransition = new ProjectTransition(gl);
// A two-sided subdivided cylinder, with an upright texture mapping for either axis.
// Twist leaves the central 1.24 slides flat.
const meshSegments = mobile ? 320 : 1200,
	meshRows = mobile ? 4 : 8;
// Starts linking the ribbon program, builds the mesh and sets the fixed GL state. Returns the pending link.
// NOTE • The link isn't read back here, so the GPU process compiles it while the ribbon boots: the boot waits for
// whenLinked() (gl-async.js) and then finishSetup() reads the result, throwing any error as this once did.
function setup() {
	const linking = linkProgramAsync(gl, [
		[
			gl.VERTEX_SHADER,
			`
				precision highp float;
				attribute vec2 aPosition;
				uniform float uRotation, uDistance, uCurve, uScale, uAspect, uCount, uTwist, uAmount, uSpread;
				uniform float uReveal, uEffect, uIntensity, uBand, uVertical, uStackExit;
				varying vec2 vUV;
				varying float vLight;
				// Point on the ribbon for an angle around the cylinder (-PI..PI) and height (-1..1), in view space.
				// JS twin: projectSurface and the ribbon helpers in project-transition.js. Keep the numbers in step.
				vec3 surface(float angle, float height) {
					// Curvature shrinks the radius from 14 to 3.6; the viewing distance runs from 2.5 to 7.
					float radius = mix(14.0, 3.6, uCurve);
					float distance = mix(2.5, 7.0, uDistance);
					// Angle of one slide: PI/3 horizontal, PI/4.8 vertical.
					float pitch = mix(1.0471975512, .6544984695, uVertical);
					// Twist ramps in beyond .62 slides from the centre (over uSpread) and fades out towards the back.
					float slides = abs(angle) / pitch;
					float ramp = smoothstep(.62, .62 + uSpread, slides);
					float closure = 1.0 - smoothstep(2.5, 3.14159265359, abs(angle));
					float twist = sign(angle) * uAmount * uTwist * ramp * closure;
					// Keep upright 16:10 slides: arc width in horizontal mode, arc height in vertical mode.
					float halfHeight = radius * pitch * mix(.3125, .8, uVertical);
					float vertical = height * halfHeight;
					// Twist rotates the strip about its centre line: height and radial offset follow the twist angle.
					float radial = radius + vertical * sin(twist);
					vec2 xy = vec2(radial * sin(angle), vertical * cos(twist));
					// Vertical mode is the horizontal layout with x and y swapped.
					if (uVertical > .5)xy = xy.yx;
					return vec3(xy, radius - distance - radial * cos(angle));
				}

				void main() {
					float angle = aPosition.x;
					// Cubic ease-out of the reveal; remaining is what is left of it.
					float eased = 1.0 - pow(1.0 - uReveal, 3.0);
					float remaining = 1.0 - eased;
					vec3 p = surface(angle, aPosition.y);
					// Stacked bands sit one band height away (the 2.08 includes a small gap). JS twin: ribbonBandOffset.
					float bandOffset = uBand * mix(14.0, 3.6, uCurve) * mix(1.0471975512 * .3125, .6544984695 * .8, uVertical) * 2.08;
					if (uVertical > .5)p.x += bandOffset;
					else p.y += bandOffset;
					vLight = 1.0;
					// Twisted surfaces are lit from their normal (cross product of the surface tangents) so folds read as shading.
					if (uTwist > .001) {
						vec3 tangent = surface(angle + .001, aPosition.y) - surface(angle - .001, aPosition.y);
						vec3 across = surface(angle, aPosition.y + .001) - surface(angle, aPosition.y - .001);
						vec3 normal = normalize(cross(tangent, across));
						vLight = mix(1.0, .72 + .28 * abs(dot(normal, normalize(vec3(-.2, .6, 1.0)))), uTwist);
					}
					// Head tilt, then the uniform scale below.
					float c = cos(uRotation), s = sin(uRotation);
					// Scale the projected view uniformly; never stretch the slide height alone.
					vec2 xy = (mat2(c, s, -s, c) * p.xy) * uScale;
					// Effect 1 starts up to 15% smaller and grows to full size.
					if (uEffect == 1.0)xy *= 1.0 - remaining * .15 * uIntensity;
					// Perspective projection written out by hand: depth from p.z, w = -p.z, .77 focal factor, x corrected by aspect.
					float near = .04, far = 100.0;
					gl_Position = vec4(xy.x / (.77 * uAspect), xy.y / .77, -(far + near) / (far - near) * p.z - 2.0 * far * near / (far - near), -p.z);
					// Stacked bands slide off along the tilted axis as uStackExit goes 0 to 1 (3 clip-space widths).
					vec2 departureDirection = uVertical > .5 ? vec2(c, s) : vec2(-s, c);
					gl_Position.xy += departureDirection * sign(uBand) * uStackExit * 3.0 * gl_Position.w;
					// x is the slide coordinate / 6 (the fragment shader multiplies it back); y runs top to bottom.
					vUV = vec2(angle / mix(1.0471975512, .6544984695, uVertical) / 6.0, .5 - aPosition.y * .5);
				}
			`,
		],
		[
			gl.FRAGMENT_SHADER,
			`
				precision highp float;
				uniform sampler2D uTexture;
				uniform float uOffset, uCount, uReveal, uEffect, uIntensity, uMotionBlur, uReverse, uFade, uVertical, uOpacity;
				uniform float uCascadeEase, uCascadeStagger;
				uniform vec2 uAtlasSize;
				uniform vec2 uResolution;
				varying vec2 vUV;
				varying float vLight;
				// Samples one atlas tile: wraps the slide into the image count, optionally reverses it, and clamps the UV
				// just inside the tile so neighbours do not bleed in.
				vec4 sampleSlide(float slide, float y) {
					float index = mod(floor(slide), uCount);
					if (uReverse > .5)index = uCount - 1.0 - index;
					// Vertical mode runs the strip downwards, so the tile axes are swapped and flipped.
					vec2 imageUV = uVertical > .5 ? vec2(1.0 - y, 1.0 - fract(slide)) : vec2(fract(slide), y);
					return texture2D(uTexture, (vec2(mod(index, uAtlasSize.x), floor(index / uAtlasSize.x)) + clamp(imageUV, vec2(.001), vec2(.999))) / uAtlasSize);
				}

				void main() {
					// Continuous slide coordinate; uOffset is the scroll position in slides.
					float slide = vUV.x * 6.0 + uOffset + .5;
					vec2 uv = vec2(fract(slide / uCount), vUV.y);
					// The reverse keeps each image attached to its corresponding front slide.
					vec2 backUV = vec2(uv.x, 1.0 - vUV.y);
					// Vertical mode flips which face counts as the front.
					bool front = uVertical > .5 ? !gl_FrontFacing : gl_FrontFacing;
					vec4 colour = sampleSlide(slide, front ? vUV.y : 1.0 - vUV.y);
					// Motion blur: nine taps along the scroll direction, spread over uMotionBlur slides.
					if (uMotionBlur > .0001) {
						vec2 base = front ? uv : backUV;
						vec4 sum = vec4(0.0);
						float radius = uMotionBlur;
						for (int i = 0;i < 9;i++) {
							float t = float(i) / 8.0 - .5;
							vec2 delta = vec2(t * radius / uCount, 0.0);
							sum += sampleSlide(slide + delta.x * uCount, base.y + delta.y);
						}
						colour = sum / 9.0;
					}
					// Intro reveal: effect 0 fades in over the first 35%; effect 1 eases with an intensity-shaped power curve.
					float reveal = smoothstep(0.0, .35, uReveal);
					if (uEffect == 1.0)reveal = pow(smoothstep(0.0, 1.0, uReveal), uIntensity);
					// Cascade: each slide is revealed by a rounded clip that opens from its centre outwards.
					if (uEffect == 9.0) {
						// Stagger out from the visible centre, not the repeating atlas indices.
						float order = min(4.0, abs(floor(slide) - floor(uOffset + .5)));
						float progress = clamp((uReveal - order * uCascadeStagger) / (1.0 - 4.0 * uCascadeStagger), 0.0, 1.0);
						// Zero velocity and acceleration at both ends avoids a hard clip start/stop.
						float arrival = progress * progress * progress * (progress * (progress * 6.0 - 15.0) + 10.0);
						// Alternative easings: 1 cubic out, 2 quartic out, 3 sine, 4 linear (0 keeps the smootherstep above).
						if (uCascadeEase == 1.0)arrival = 1.0 - pow(1.0 - progress, 3.0);
						if (uCascadeEase == 2.0)arrival = 1.0 - pow(1.0 - progress, 4.0);
						if (uCascadeEase == 3.0)arrival = .5 - .5 * cos(progress * 3.14159265359);
						if (uCascadeEase == 4.0)arrival = progress;
						// Distance from the slide centre in its larger axis; the clip opens until it covers the half extent (.5).
						float inset = max(abs(fract(slide) - .5), abs(vUV.y - .5));
						float clipFeather = .006 + .008 * uIntensity;
						float opening = mix(-clipFeather, .5 + clipFeather, arrival);
						reveal = 1.0 - smoothstep(opening - clipFeather, opening + clipFeather, inset);
					}
					// Once revealed, skip the clip entirely.
					if (uReveal >= 1.0)reveal = 1.0;
					// Fade the entire surface into the scene, including the image's dark areas.
					gl_FragColor = vec4(colour.rgb * vLight, uOpacity * reveal * uFade);
				}
			`,
		],
	]);
	program = linking.program;
	// Mesh: (meshSegments + 1) by (meshRows + 1) vertices over angle -PI..PI and height -1..1, two triangles per quad.
	const vertices = [],
		indices = [];
	for (let i = 0; i <= meshSegments; i++)
		for (let j = 0; j <= meshRows; j++)
			vertices.push(-Math.PI + (i * 2 * Math.PI) / meshSegments, -1 + (2 * j) / meshRows);
	for (let i = 0; i < meshSegments; i++)
		for (let j = 0; j < meshRows; j++) {
			const a = i * (meshRows + 1) + j,
				b = a + meshRows + 1;
			indices.push(a, b, a + 1, a + 1, b, b + 1);
		}
	ribbonBuffer = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuffer);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
	ribbonIndices = gl.createBuffer();
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ribbonIndices);
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
	gl.enable(gl.DEPTH_TEST);
	gl.disable(gl.CULL_FACE);
	// Clear colour is the page background (computed rgb) so the opaque canvas blends with the host.
	const background = getComputedStyle(document.documentElement)
		.backgroundColor.match(/[\d.]+/g)
		.map(Number);
	gl.clearColor(background[0] / 255, background[1] / 255, background[2] / 255, 1);
	return linking;
}
// Once the ribbon program has linked: checks it, binds it with the mesh and caches the attribute and uniform locations.
function finishSetup(linking) {
	checkProgram(gl, linking);
	gl.useProgram(program);
	const a = gl.getAttribLocation(program, 'aPosition');
	ribbonAttrib = a;
	gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuffer);
	gl.enableVertexAttribArray(a);
	gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
	// Cache every uniform location as `uniforms.<Name>` for `u<Name>`.
	for (const n of [
		'Rotation',
		'Distance',
		'Curve',
		'Scale',
		'Aspect',
		'Offset',
		'Count',
		'Twist',
		'Amount',
		'Spread',
		'Reveal',
		'Effect',
		'Intensity',
		'Resolution',
		'MotionBlur',
		'Band',
		'Reverse',
		'Fade',
		'Vertical',
		'StackExit',
		'Opacity',
	])
		uniforms[n] = gl.getUniformLocation(program, 'u' + n);
	gl.uniform1i(gl.getUniformLocation(program, 'uTexture'), 0);
	uniforms.AtlasSize = gl.getUniformLocation(program, 'uAtlasSize');
	uniforms.CascadeEase = gl.getUniformLocation(program, 'uCascadeEase');
	uniforms.CascadeStagger = gl.getUniformLocation(program, 'uCascadeStagger');
}

// Rendering
// ------------
// Threshold is measured against slide velocity, independent of frame rate.
// A soft knee keeps the onset smooth while remaining exactly sharp below it.
function featuredBlur(velocity, threshold, strength) {
	const excess = Math.max(0, Math.abs(velocity) - threshold / 10);
	return (Math.min(0.75, (0.045 * excess * excess) / (excess + 1)) * strength) / 100;
}
// How many slides a band's images are shifted from the main strip, so stacked bands don't line up with it.
function ribbonBandShift(band) {
	return Math.max(1, Math.floor((count * (band === 1 ? 1 : 2)) / 3));
}
// Scroll offset of a stacked band, which runs in reverse and sits half a slide out of step.
function ribbonBandScroll(shift) {
	return mod(-position + count - 1 - shift + 0.5, count);
}
// Draws the main strip, faded out by the grid handoff, then (stacked mode) the two reversed bands that fly away
// as `stackedDeparture` rises.
function drawFeaturedRibbons() {
	gl.uniform1f(uniforms.CascadeEase, introduction.settings.cascadeEase);
	gl.uniform1f(
		uniforms.CascadeStagger,
		introduction.settings.cascadeStagger /
			(introduction.settings.duration * 1000 + 4 * introduction.settings.cascadeStagger)
	);
	gl.uniform2f(uniforms.AtlasSize, atlasColumns, atlasRows);
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ribbonIndices);
	const mix = gridView?.mix || 0;
	gl.uniform1f(uniforms.StackExit, 0);
	gl.uniform1f(uniforms.Opacity, 1);
	gl.uniform1f(uniforms.Fade, 1);
	gl.uniform1f(uniforms.Band, 0);
	gl.uniform1f(uniforms.Reverse, 0);
	gl.uniform1f(uniforms.Offset, mod(position, count));
	const handoff = gridView ? gridView.ribbonHandoff() : 1;
	if (liquid?.active) {
		if (handoff > 0) liquid.draw(handoff);
		return;
	}
	if (handoff > 0) {
		// Crossfade coverage, not image brightness: an opaque dimmed ribbon
		// leaves a black silhouette behind the morphing project tiles.
		gl.uniform1f(uniforms.Opacity, handoff);
		if (handoff < 1 || introduction.progress < 1) {
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
		}
		gl.drawElements(gl.TRIANGLES, meshSegments * meshRows * 6, gl.UNSIGNED_SHORT, 0);
		gl.disable(gl.BLEND);
	}
	if (state.stacked && stackedDeparture < 1) {
		// Smoothstep of `stackedDeparture`.
		const departure = stackedDeparture * stackedDeparture * (3 - 2 * stackedDeparture);
		gl.uniform1f(uniforms.Reverse, 1);
		gl.uniform1f(uniforms.Fade, 1);
		gl.uniform1f(uniforms.StackExit, departure);
		gl.uniform1f(uniforms.Opacity, 1 - departure);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
		gl.depthMask(false);
		for (const band of [-1, 1]) {
			gl.uniform1f(uniforms.Band, band);
			gl.uniform1f(uniforms.Offset, ribbonBandScroll(ribbonBandShift(band)));
			gl.drawElements(gl.TRIANGLES, meshSegments * meshRows * 6, gl.UNSIGNED_SHORT, 0);
		}
		gl.depthMask(true);
		gl.disable(gl.BLEND);
	}
}
// Schedules at most one frame; does nothing until the atlas is ready or while the host has the ribbon suspended.
function requestRender() {
	if (ready && !raf && canRender()) raf = requestAnimationFrame(render);
}
// Eases `stackedDeparture` towards 1 while the grid is (or is becoming) visible, else 0. Exponential, so independent of
// frame rate: rate 16 per second going out, 10 coming back.
function updateStackedDeparture(dt) {
	const destination = gridView && (gridView.target || gridView.mix > 0.12) ? 1 : 0;
	stackedDeparture += (destination - stackedDeparture) * (reduced ? 1 : 1 - Math.exp(-dt * (destination ? 16 : 10)));
	if (Math.abs(destination - stackedDeparture) < 0.0005) stackedDeparture = destination;
	if (state.stacked && stackedDeparture !== destination) requestRender();
}
// Matches the canvas to the viewport (DPR capped at 2, or 1.5 on phones, unless exporting). Assigning canvas.width clears
// the drawing buffer, so it only happens on a real change.
function resizeCanvas() {
	const dpr = exportPixelRatio || Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
	const w = Math.round(innerWidth * dpr),
		h = Math.round(innerHeight * dpr);
	if (canvas.width !== w || canvas.height !== h) {
		canvas.width = w;
		canvas.height = h;
		gl.viewport(0, 0, w, h);
	}
}
// Whether the last frame drew through the host's page-change reveal
let pageRevealWasOn = false;
// Whether this iframe covers the host's whole viewport
const fillsHostViewport = () => {
	const frame = window.frameElement?.getBoundingClientRect();
	return (
		!!frame &&
		Math.abs(frame.left) < 1 &&
		Math.abs(frame.top) < 1 &&
		Math.abs(frame.width - window.parent.innerWidth) < 1 &&
		Math.abs(frame.height - window.parent.innerHeight) < 1
	);
};
// Host hook: the frame on screen, as the page being left, for the page it changes to to ripple out over (see pageWave
// in the host). Drawn now, since the drawing buffer only holds a frame during the task that drew it, and copied out.
// Null unless the resting ribbon fills the viewport.
window.captureRibbon = () => {
	if (mobile || !ready || !gl || hostSuspended() || projectTransition.active || projectTransition.loading) return null;
	if (!fillsHostViewport()) return null;
	const copy = document.createElement('canvas');
	const context = copy.getContext('2d');
	if (!context) return null;
	cancelAnimationFrame(raf);
	raf = 0;
	render(performance.now());
	copy.width = canvas.width;
	copy.height = canvas.height;
	context.drawImage(canvas, 0, 0);
	return copy;
};
// NOTE • The labels over the ribbon are ordinary elements, not part of its picture, so over a page being left they
// are masked to the same ring the reveal pass draws: they would otherwise sit on that page ahead of the wave.
const revealLabels = [...document.querySelectorAll('.view-switch, footer, #toggle')];
let labelBounds = null;
function maskLabels(pass) {
	if (!pass) {
		if (labelBounds) for (const label of revealLabels) label.style.maskImage = '';
		labelBounds = null;
		return;
	}
	labelBounds ||= revealLabels.map(label => label.getBoundingClientRect());
	// The pass's ring, in px (see its shader): the origin's y runs bottom to top there
	const { originX, originY, width, softness } = pass.settings;
	const x = (innerWidth * originX) / 100,
		y = innerHeight * (1 - originY / 100);
	const feather = Math.max(0.001, 0.16 * width * softness) * innerHeight;
	const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
	const radius = -feather * 2 + (far + feather * 4) * pass.progress;
	revealLabels.forEach((label, index) => {
		const bounds = labelBounds[index];
		label.style.maskImage = `radial-gradient(circle at ${x - bounds.left}px ${y - bounds.top}px, #000 ${Math.max(0, radius - feather)}px, transparent ${Math.max(0.01, radius + feather)}px)`;
	});
}
// requestAnimationFrame callback. Sizes the canvas, draws the scene through the loader wave pass when active, and on the
// first frame tells the host the wave can start and warms the grid and heroes.
function render(time) {
	if (!canRender()) {
		raf = 0;
		return;
	}
	resizeCanvas();
	// The scene draws through one wave pass at most: the site loader's, else the host's page-change reveal
	let wavePass = null;
	try {
		if (loaderWave?.begin()) wavePass = loaderWave;
	} catch {
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		loaderWave?.dispose();
		loaderWave = null;
	}
	const reveal = wavePass || !pageReveal ? null : hostReveal();
	if (reveal) {
		pageReveal.progress = Math.max(0, Math.min(1, reveal.progress));
		pageReveal.backdrop = reveal.backdrop ?? null;
		for (const key of Object.keys(pageReveal.settings))
			if (Number.isFinite(reveal.settings?.[key])) pageReveal.settings[key] = reveal.settings[key];
		try {
			if (pageReveal.begin()) wavePass = pageReveal;
		} catch {
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		}
	} else if (pageRevealWasOn) {
		// The reveal has landed: let go of the frame it rippled over
		pageReveal.backdrop = null;
		pageReveal.syncBackdrop();
	}
	maskLabels(wavePass === pageReveal && pageReveal?.backdrop ? pageReveal : null);
	renderScene(time);
	restingFrame = false;
	if (wavePass) wavePass.end();
	// The reveal moves every frame, and one more frame lands the resting ribbon after it
	if (reveal || pageRevealWasOn) requestRender();
	pageRevealWasOn = !!reveal;
	if (!hostPrepared) {
		// Readiness follows an actual paint, which may have been deferred by Profile.
		hostPrepared = true;
		requestAnimationFrame(() => window.parent.postMessage({ type: 'projects:wave-ready' }, location.origin));
		// The grid is desktop-only; warm its tile textures in idle time so the first switch doesn't hitch
		if (!mobile) gridView?.prewarm();
		// Warm every featured case study's hero so a tap starts its transition straight away
		projectTransition.prefetch(featured);
	}
}
// Seconds since the last frame, capped so a stalled tab does not jump. A zero gap counts as 16 ms.
function advanceFrameClock(time) {
	const FALLBACK_DT = 0.016,
		MAX_DT = 0.05;
	const dt = Math.min((time - lastTime) / 1000 || FALLBACK_DT, MAX_DT);
	lastTime = time;
	return dt;
}
// Steps the idle drift, which waits while a project loads, the intro plays, or the user or grid is moving.
function updateIdleDrift(time, dt, introMoving) {
	return idleMotion.update(
		time,
		dt,
		gridView?.target ? 'all' : 'featured',
		projectTransition.loading ||
			introMoving ||
			!!drag ||
			!!gridView?.drag ||
			!!(gridView && gridView.mix !== gridView.target)
	);
}
function updateMouseTilt(dt, introMoving) {
	mouseTilt.update(
		dt,
		!introMoving && !mobile && !!state.mouseTilt,
		state.rotation,
		reduced,
		state.mouseTiltMin,
		state.mouseTiltMax
	);
	if (mouseTilt.moving) requestRender();
}
// Feeds the drift into the grid's pan or the ribbon's scroll target, and snaps once the ribbon's drift has stopped.
function applyIdleDrift(idle) {
	if (idle.delta) {
		if (gridView?.target) {
			gridView.goal.x += idle.delta;
			gridView.goal.y += idle.delta;
		} else {
			clearTimeout(snapTimer);
			target += idle.delta * (state.vertical ? -1 : 1);
		}
	}
	if (idle.stopped && !gridView?.target) scheduleSnap();
}
function bindRibbonProgram() {
	gl.useProgram(program);
	gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuffer);
	gl.enableVertexAttribArray(ribbonAttrib);
	gl.vertexAttribPointer(ribbonAttrib, 2, gl.FLOAT, false, 0, 0);
	gl.enable(gl.DEPTH_TEST);
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, texture);
}
// Exponential ease of `position` towards `target`, then `scrollVelocity` (slides per second) smoothed from the step taken.
function easeScrollPosition(dt) {
	const POSITION_EASE_RATE = 9,
		VELOCITY_EASE_RATE = 14,
		MIN_DT = 0.001;
	const previousPosition = position;
	position = reduced ? target : position + (target - position) * (1 - Math.exp(-dt * POSITION_EASE_RATE));
	if (Math.abs(target - position) < 0.0001) position = target;
	const velocity = (position - previousPosition) / Math.max(dt, MIN_DT);
	scrollVelocity += (velocity - scrollVelocity) * (1 - Math.exp(-dt * VELOCITY_EASE_RATE));
	if (Math.abs(scrollVelocity) < 0.001) scrollVelocity = 0;
}
// Speed-driven bend and tilt: only for a user scrolling the resting ribbon on desktop.
function updateVelocityShape(dt, introMoving, idle) {
	velocityShape.update(
		dt,
		scrollVelocity,
		state,
		!mobile && !reduced && !introMoving && !idle.delta && !gridView?.target && !(gridView?.mix > 0),
		reduced
	);
	if (velocityShape.moving) requestRender();
}
// Rebases `position` and `target` by whole loops when they drift far, to keep float precision. The picture is unchanged.
function rebaseScroll() {
	const REBASE_AFTER_LOOPS = 100;
	if (Math.abs(target) > count * REBASE_AFTER_LOOPS) {
		const shift = Math.trunc(target / count) * count;
		position -= shift;
		target -= shift;
	}
}
// Per-frame uniforms: angles in radians, percentages as 0..1 fractions.
function setRibbonUniforms(shaped, introMoving) {
	const w = canvas.width,
		h = canvas.height;
	gl.uniform1f(uniforms.Vertical, state.vertical);
	gl.uniform1f(uniforms.Rotation, (shaped.rotation * Math.PI) / 180);
	gl.uniform1f(uniforms.Distance, state.distance / 100);
	gl.uniform1f(uniforms.Curve, shaped.curve / 100);
	gl.uniform1f(uniforms.Scale, shaped.scale / 100);
	gl.uniform1f(uniforms.Aspect, w / h);
	gl.uniform1f(uniforms.Offset, mod(position, count));
	gl.uniform1f(uniforms.Count, count);
	gl.uniform1f(uniforms.Twist, state.twist);
	gl.uniform1f(uniforms.Amount, (state.amount * Math.PI) / 180);
	gl.uniform1f(uniforms.Spread, state.spread / 100);
	gl.uniform1f(uniforms.Reveal, introduction.progress);
	gl.uniform1f(uniforms.Effect, reduced ? 1 : introduction.settings.effect);
	gl.uniform1f(uniforms.Intensity, introduction.settings.intensity / 100);
	gl.uniform2f(uniforms.Resolution, w, h);
	// Motion blur is off for reduced motion and while the intro plays.
	gl.uniform1f(
		uniforms.MotionBlur,
		reduced || introMoving ? 0 : featuredBlur(scrollVelocity, state.blurThreshold, state.blur)
	);
}
// A click queued a transition: begin it from the view just drawn.
function beginQueuedTransition(shaped) {
	try {
		projectTransition.begin(shaped);
	} catch (error) {
		projectTransition.close();
		showCatalogError(error);
	}
}
function ribbonStillMoving(idle, introMoving, gridMoving) {
	return (
		(liquid?.active && !reduced && gridView?.mix !== 1) ||
		idle.moving ||
		introMoving ||
		gridMoving ||
		scrollVelocity !== 0 ||
		position !== target ||
		videoSlides.some(item => !item.video.requestVideoFrameCallback && !item.video.paused && !document.hidden)
	);
}
// One frame of the ribbon, or of the open case study, which takes over drawing. Each step reads what the one before it
// wrote and GL state carries across them, so keep the order. Requests another frame while anything is still moving.
function renderScene(time) {
	if (projectTransition.active) {
		raf = 0;
		projectTransition.draw(time);
		return;
	}
	frameMeter.begin(time);
	raf = 0;
	const dt = advanceFrameClock(time);
	const introMoving = introduction.update(time);
	const idle = updateIdleDrift(time, dt, introMoving);
	updateMouseTilt(dt, introMoving);
	updateStackedDeparture(dt);
	applyIdleDrift(idle);
	const gridMoving = gridView?.update(dt);
	updateVideoTextures();
	bindRibbonProgram();
	easeScrollPosition(dt);
	updateVelocityShape(dt, introMoving, idle);
	const shaped = featuredView();
	rebaseScroll();
	resizeCanvas();

	gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
	setRibbonUniforms(shaped, introMoving);
	drawFeaturedRibbons();
	if (gridView && gridView.mix > 0) gridView.render(texture, count, shaped);
	updateUI();
	frameMeter.end();
	// Beginning a transition requests no further ribbon frame.
	if (projectTransition.pending) {
		beginQueuedTransition(shaped);
		return;
	}
	if (ribbonStillMoving(idle, introMoving, gridMoving)) requestRender();
}
// Resize
// ------------
window.addEventListener('resize', requestRender);
// Crossing the phone breakpoint swaps in that layout's defaults and saved settings, re-runs the migrations and
// rebuilds the catalogue (phones show featured projects only).
mobileViewport.addEventListener('change', () => {
	mobile = mobileViewport.matches;
	mouseTilt.y = 0.5;
	settingsKey = mobile ? 'ribbon-settings-mobile' : 'ribbon-settings';
	Object.assign(defaults, desktopDefaults, mobile ? mobileDefaults : {});
	Object.assign(state, defaults);
	try {
		const saved = JSON.parse(localStorage.getItem(settingsKey) || '{}');
		for (const key in defaults) if (Number.isFinite(saved[key])) state[key] = saved[key];
	} catch {}
	migrateMobileSettings();
	restoreDesktopOrientation();
	migrateDesktopSettings();
	mouseTilt.rotation = state.rotation;
	velocityShape.tilt = velocityShape.curve = 0;
	controls.forEach(([key, , , , unit]) => {
		document.getElementById(key).value = state[key];
		document.getElementById(key + '-value').textContent = state[key] + unit;
	});
	verticalToggle.checked = !!state.vertical;
	stackedToggle.checked = !!state.stacked;
	syncTwist();
	syncDirection();
	if (gridView) gridView.vertical = !!state.vertical;
	if (allProjects.length) applyRibbonCatalog().catch(showCatalogError);
	requestRender();
});

// Atlas and textures
// ------------
// Host integration: a poster that fails or stalls is swapped for the CMS placeholder (src/data/site.ts) so the ribbon never breaks.
// Resolve only once decoded: WebKit can paint an image the host is still decoding (its poster preload) as nothing, leaving a black atlas tile
function imageLoad(src, allowFallback = true) {
	return new Promise((resolve, reject) => {
		const im = new Image();
		const fallback = allowFallback && window.ribbonPlaceholder;
		const recover = error => (fallback && src !== fallback ? resolve(imageLoad(fallback)) : reject(error));
		const timer = setTimeout(() => {
			im.onload = im.onerror = null;
			recover(Error('A project image is taking too long to load. Please reload.'));
		}, 20000);
		im.onload = () => {
			clearTimeout(timer);
			(im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => resolve(im));
		};
		im.onerror = () => {
			clearTimeout(timer);
			recover(Error('A project image could not load. Please reload.'));
		};
		im.crossOrigin = 'anonymous';
		im.src = src;
	});
}
// Draws `img` into the rect like CSS object-fit: cover (centred crop).
function cover(ctx, img, x, y, w, h) {
	const s = Math.max(w / img.width, h / img.height),
		sw = w / s,
		sh = h / s;
	ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}
// Packs the posters into one canvas of equal 16:10 tiles and uploads it into a new texture, which commitAtlas() then
// swaps in. Desktop uses one row; phones wrap at 12 columns. Tile width is at most 1024 and shrinks so the atlas fits
// the GPU and canvas limits, rounded down to a multiple of 16.
// NOTE • At boot, while nothing is on screen yet, this resolves once the GPU process has the upload (gl-async.js), so
// commitAtlas()'s getError and framebuffer check answer at once instead of holding the main thread (the host's too)
// until the 31 MB upload has run. A re-apply while the ribbon is showing (a breakpoint change, a file drop) swaps in the
// same task as it always did, so no frame draws the old atlas.
async function buildAtlas(images) {
	// Keep the backing canvas within mobile browser memory limits as well as
	// the GPU texture limit (the two limits are not necessarily the same).
	const max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), mobile ? 8192 : 16384);
	const columns = mobile ? Math.min(12, images.length) : images.length,
		rows = Math.ceil(images.length / columns);
	const W = Math.min(1024, Math.floor(max / columns / 16) * 16),
		H = (W * 10) / 16;
	const atlas = document.createElement('canvas');
	atlas.width = W * columns;
	atlas.height = H * rows;
	const c = atlas.getContext('2d');
	c.imageSmoothingEnabled = true;
	c.imageSmoothingQuality = 'high';
	images.forEach((im, i) => cover(c, im, (i % columns) * W, Math.floor(i / columns) * H, W, H));

	const next = gl.createTexture();
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, next);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
	if (!ready) await whenGpuCaughtUp(gl);
	return { texture: next, columns, rows, width: W, height: H };
}
// Swaps a built atlas in as the ribbon texture and attaches it to the video uploader.
function commitAtlas(atlas) {
	stopVideos();
	atlasColumns = atlas.columns;
	atlasRows = atlas.rows;
	atlasWidth = atlas.width;
	atlasHeight = atlas.height;
	if (texture) gl.deleteTexture(texture);
	texture = atlas.texture;
	if (gl.getError() !== gl.NO_ERROR) throw Error('The project images could not be loaded into WebGL. Please reload.');
	videoUploader.finishLink();
	videoUploader.attach(texture);
	ready = !!texture;
	requestRender();
}
// Tears down every video element (before the atlas is rebuilt).
function stopVideos() {
	for (const item of videoSlides) {
		item.stopped = true;
		if (item.callback && item.video.cancelVideoFrameCallback) item.video.cancelVideoFrameCallback(item.callback);
		item.video.pause();
		item.video.removeAttribute('src');
		item.video.load();
		item.video.remove();
	}
	videoSlides = [];
}
// True if the slide is within 3.5 slides of the front, in either stacked band, or visible as a grid tile; other
// videos are paused.
function videoIsVisible(index) {
	if (gridView && gridView.mix > 0.01 && gridView.visibleFeatured.has(index)) return true;
	if (gridView?.mix === 1) return false;
	const near = centre => Math.abs(mod(index - centre + count / 2, count) - count / 2) < 3.5;
	if (near(position)) return true;
	if (state.stacked && stackedDeparture < 1) {
		for (const band of [-1, 1]) {
			if (near(position + ribbonBandShift(band) - 0.5)) return true;
		}
	}
	return false;
}
// Per frame: play or pause each video by visibility, then upload fresh frames into the slide's atlas tile.
// Uploads wait for the frame callback (`dirty`) where supported, and are capped at 30 fps on phones.
function updateVideoTextures() {
	const now = performance.now();
	let uploaded = false;
	for (const item of videoSlides) {
		const video = item.video;
		{
			if (hostSuspended() || !videoIsVisible(item.index)) {
				if (!video.paused) video.pause();
				continue;
			}
			if (video.paused && !item.playPending && !item.playBlocked) {
				item.playPending = true;
				video
					.play()
					.then(() => {
						if (hostSuspended() || !videoIsVisible(item.index)) video.pause();
					})
					.catch(() => {
						item.playBlocked = true;
					})
					.finally(() => {
						item.playPending = false;
					});
			}
		}
		if (!videoIsVisible(item.index) || video.readyState < 2 || (!item.dirty && video.requestVideoFrameCallback))
			continue;
		if (mobile && now - (item.lastUpload || 0) < 1000 / 30) continue;
		item.lastUpload = now;
		item.dirty = false;
		videoUploader.upload(video, item.index, atlasWidth, atlasHeight, atlasColumns);
		uploaded = true;
	}
	if (uploaded) videoUploader.finish();
}

// Creates a hidden muted, looping <video> per video slide. Decoded frames mark the slide dirty and stream into the atlas.
function startFeaturedVideos() {
	for (const entry of featured.filter(item => item.type === 'video')) {
		const index = entry.index,
			src = entry.video;
		const video = document.createElement('video');
		video.muted = true;
		video.defaultMuted = true;
		video.loop = true;
		video.autoplay = false;
		video.playsInline = true;
		video.preload = 'metadata';
		video.setAttribute('muted', '');
		video.setAttribute('playsinline', '');
		video.setAttribute('aria-hidden', 'true');
		video.tabIndex = -1;
		video.crossOrigin = 'anonymous';
		video.className = 'texture-video';
		video.dataset.slide = String(index + 1);
		video.src = src;
		document.body.append(video);
		const item = { index, video, dirty: true, stopped: false, callback: 0 };
		videoSlides.push(item);
		const frame = () => {
			item.callback = 0;
			if (item.stopped) return;
			if (hostSuspended()) {
				video.pause();
				return;
			}
			item.dirty = true;
			if (videoIsVisible(item.index)) requestRender();
			if (video.requestVideoFrameCallback) item.callback = video.requestVideoFrameCallback(frame);
		};
		video.addEventListener('loadeddata', () => {
			item.dirty = true;
			requestRender();
		});
		video.addEventListener('playing', () => {
			if (hostSuspended()) {
				video.pause();
				return;
			}
			if (video.requestVideoFrameCallback && !item.callback)
				item.callback = video.requestVideoFrameCallback(frame);
			requestRender();
			if (videoSlides.every(item => !item.video.error && !item.video.paused))
				document.querySelector('#upload-note').textContent = 'Each image or video appears on both sides.';
		});
		video.addEventListener('error', () => {
			document.querySelector('#upload-note').textContent = 'A video could not load. Its poster is shown instead.';
		});
		if (video.requestVideoFrameCallback) item.callback = video.requestVideoFrameCallback(frame);
		if (!hostSuspended() && videoIsVisible(index))
			video
				.play()
				.then(() => {
					if (hostSuspended()) video.pause();
				})
				.catch(() => {
					item.playBlocked = true;
					document.querySelector('#upload-note').textContent =
						'Click or scroll the ribbon to start the muted videos.';
				});
	}
}
// After a user gesture, retries videos whose play() was rejected.
function resumeVideos() {
	if (hostSuspended() || projectTransition.active) return;
	for (const item of videoSlides) {
		item.playBlocked = false;
		if (item.video.paused && videoIsVisible(item.index))
			item.video
				.play()
				.then(() => {
					if (hostSuspended()) item.video.pause();
				})
				.catch(() => {
					item.playBlocked = true;
				});
	}
}
canvas.addEventListener('pointerdown', resumeVideos);
canvas.addEventListener('wheel', resumeVideos, { passive: true });
document.addEventListener('visibilitychange', syncHostActivity);

// Upload your own images
// ------------
// The tuning panel can replace the ribbon with up to 12 local images, held in this tab only.
document.querySelector('#upload').onclick = () => document.querySelector('#files').click();
document.querySelector('#files').onchange = async e => {
	const files = [...e.target.files].filter(f => f.type.startsWith('image/')).slice(0, 12);
	if (!files.length) return;
	const urls = files.map(f => URL.createObjectURL(f));
	try {
		const images = await Promise.all(urls.map(imageLoad));
		const atlas = await buildAtlas(images);
		names = files.map(f => f.name.replace(/\.[^.]+$/, ''));
		count = names.length;
		position = target = 0;
		commitAtlas(atlas);
		featured = names.map((name, index) => ({ name, index, poster: urls[index] }));
		gridView.setProjects(featured, featured);
		document.querySelector('#all-count').textContent = featured.length;
		setProjectView(false);
		buildDots();
		document.querySelector('#upload-note').textContent =
			`${count} image${count === 1 ? '' : 's'} loaded. Stored only in this tab.`;
	} catch {
		document.querySelector('#upload-note').textContent = 'Could not read those images. Try JPG, PNG, or WebP.';
	} finally {
		urls.forEach(URL.revokeObjectURL);
		e.target.value = '';
	}
};
// Catalogue
// ------------
function showCatalogError(error) {
	const status = document.querySelector('#error');
	status.hidden = false;
	status.textContent = error.message || 'Images could not load. Please reload the page.';
	console.error(error);
}
// (Re)builds the ribbon from `featuredProjects`: resets the grid, loads posters (cached), builds the atlas and
// videos and keeps the previously centred poster in view. A newer call supersedes an older one (`catalogRevision`).
async function applyRibbonCatalog() {
	// Host integration: phones show only the featured case studies — fewer posters to load before the first frame
	const revision = ++catalogRevision,
		items = featuredProjects;
	if (!items.length) throw Error('No projects are available yet. Please check back soon.');
	const previousPoster = featured[mod(Math.round(position), count)]?.poster;
	// Reset the outgoing layout before changing the atlas or its item indices.
	Object.assign(gridView, {
		target: 0,
		mix: 0,
		returning: false,
		aligning: false,
		returnMotion: null,
		drag: null,
		pan: { x: 0, y: 0 },
		goal: { x: 0, y: 0 },
	});
	stackedDeparture = 0;
	setProjectView(false);
	document.querySelector('#view-all').disabled = mobile;
	document.querySelector('#view-featured').disabled = mobile;
	const images = await Promise.all(
		items.map(item => {
			if (!posterCache.has(item.poster))
				posterCache.set(
					item.poster,
					imageLoad(item.poster).catch(error => {
						posterCache.delete(item.poster);
						throw error;
					})
				);
			return posterCache.get(item.poster);
		})
	);
	await waitForUncoveredScene();
	if (revision !== catalogRevision) return;
	const atlas = await buildAtlas(images);
	if (revision !== catalogRevision) {
		gl.deleteTexture(atlas.texture);
		return;
	}
	featured = items.map((item, index) => ({ ...item, index }));
	names = featured.map(item => item.name);
	count = names.length;
	position = target = Math.max(
		0,
		featured.findIndex(item => item.poster === previousPoster)
	);
	commitAtlas(atlas);
	gridView.setProjects(featured, allProjects);
	buildDots();
	startFeaturedVideos();
	canvas.setAttribute('aria-label', 'Featured projects. Scroll or drag to explore the curved ribbon.');
	document.querySelector('#all-count').textContent = allProjects.length;
	document.querySelector('#error').hidden = true;
	requestRender();
}

// Boot: set up GL and the grid, fetch the catalogue (the host's preloaded promise if any), build the ribbon, then finish
// the entrance and open a deep-linked `?project=`.
(async () => {
	const status = document.querySelector('#error');
	status.hidden = false;
	status.textContent = 'Loading projects…';
	try {
		if (!gl) throw Error('WebGL is unavailable. Please open this in a browser with hardware acceleration enabled.');
		await waitForUncoveredScene();
		const ribbonLink = setup();
		gridView = new ProjectGrid(gl, requestRender);
		videoUploader = new VideoAtlasUploader(gl);
		gridView.setPaused(hostSuspended());
		syncDirection();
		// Only the published CMS catalogue may populate the live ribbon.
		const loadJson = url =>
			fetch(url).then(response => {
				if (!response.ok) throw Error('Project items could not load. Please reload.');
				return response.json();
			});
		const preloaded = window.parent.getPreloadedProjects?.();
		const catalog = (
			preloaded ? preloaded.catch(() => loadJson('/api/projects-ribbon/')) : loadJson('/api/projects-ribbon/')
		).then(data => {
			window.ribbonPlaceholder = data.placeholder;
			return [data.featured, data.all];
		});
		// A shader error below is reported instead, as before; don't also report this as unhandled.
		catalog.catch(() => {});
		// NOTE • The three programs compile in the GPU process while the catalogue loads; their results are read once
		// they're done, in the order the old synchronous setup threw its errors (the video uploader's when the atlas
		// first attaches).
		await Promise.all(
			[ribbonLink.program, gridView.program, videoUploader.program].map(item => whenLinked(gl, item))
		);
		finishSetup(ribbonLink);
		gridView.finishCompile();
		[featuredProjects, allProjects] = await catalog;
		allProjects = allProjects.map((project, index) => ({ ...project, index }));
		await loadLiquid();
		await applyRibbonCatalog();
		// Internal navigation already has its page wave: only cascade the slides afterwards.
		if (new URL(location.href).searchParams.get('entrance') === 'cascade') {
			introduction.settings.effect = 9;
			introduction.sync();
		}
		if (loaderWave) {
			introduction.finish();
			if (window.parent.document.querySelector('[data-site-loader]')?.dataset.complete === 'true') {
				loaderWave.dispose();
				loaderWave = null;
			}
			// Host integration: no card entrance — the ribbon appears in its resting state (the page transition
			// still plays). The cascade stays available from the tuning panel's Replay button.
		} else introduction.finish();
		const projectSlug = new URL(routeLocation.href).searchParams.get('project');
		if (projectSlug) projectTransition.openRoute(projectSlug);
	} catch (error) {
		showCatalogError(error);
		window.parent.postMessage({ type: 'projects:error' }, location.origin);
	}
})();

// There is no recovery path, so ask for a reload.
canvas.addEventListener('webglcontextlost', e => {
	e.preventDefault();
	ready = false;
	document.querySelector('#error').hidden = false;
	document.querySelector('#error').textContent =
		'The graphics connection was interrupted. Reload to restore the ribbon.';
});

// Navigation and shortcuts
// ------------
// Keep the tuning panel available without competing with the portfolio navigation.
const projectsNav = document.querySelector('#nav-projects');
if (projectsNav)
	projectsNav.onclick = () => {
		if (projectTransition.active || projectTransition.loading)
			projectTransition.page.querySelector('button').click();
		else if (!projectTransition.returning) setProjectView(false);
	};
// S toggles the tuning panel when `?projectSettings` is set.
window.addEventListener('keydown', e => {
	if (
		showRibbonSettings &&
		e.key.toLowerCase() === 's' &&
		!e.metaKey &&
		!e.ctrlKey &&
		!e.altKey &&
		!['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)
	) {
		e.preventDefault();
		panel(document.querySelector('#settings').classList.contains('hidden'));
	}
});

// View switch pill
// ------------
// Measure the selected label so the pill also fits loaded fonts and mobile sizes.
const projectSwitch = document.querySelector('.view-switch');
function syncProjectPill() {
	const selected = projectSwitch.querySelector('button[aria-pressed="true"]');
	if (!selected) return;
	projectSwitch.style.setProperty('--pill-x', selected.offsetLeft + 'px');
	projectSwitch.style.setProperty('--pill-y', selected.offsetTop + 'px');
	projectSwitch.style.setProperty('--pill-width', selected.offsetWidth + 'px');
	projectSwitch.style.setProperty('--pill-height', selected.offsetHeight + 'px');
}
const pillSelectionObserver = new MutationObserver(syncProjectPill);
pillSelectionObserver.observe(projectSwitch, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
const pillSizeObserver = new ResizeObserver(syncProjectPill);
projectSwitch.querySelectorAll('button').forEach(button => pillSizeObserver.observe(button));
syncProjectPill();
document.fonts.ready.then(syncProjectPill);
