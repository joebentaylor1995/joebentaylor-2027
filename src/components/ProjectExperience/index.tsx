'use client';

// Imports
// ------------
import GpuLayer from '@parts/GpuLayer';
import { HERO_PARALLAX_COMPENSATION } from '@parts/ProjectHero/framing';
import { DESKTOP_HOVER_QUERY, TOUCH_LAYOUT_QUERY } from '@utils/desktopHover';
import { useAnimation } from '@utils/useAnimation';
import { gsap } from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { useLenis } from 'lenis/react';
import { useRef, useState } from 'react';

// Styles + Interfaces
// ------------
import type { ProjectExperienceProps } from './interface';
import s from './styles.module.scss';

// Setup
// ------------
gsap.registerPlugin(ScrollTrigger);

// Constants
// ------------
// NOTE • How far (percent of its width) the panel drifts in as the hero uncovers it
const PANEL_DRIFT = 12;
// NOTE • Lets a burst of media resizes settle into one re-measure of the scroll
const CONTENT_RESIZE_SETTLE = 0.2;
// NOTE • gsap.set() rounds tweened CSS values to 4 decimals (CSSPlugin's _renderCSSProp); the
// quick setters below write raw numbers, so they round the same way to keep every string equal
const GSAP_ROUNDING = 10000;

// Helpers
// ------------
const gsapRound = (value: number) => Math.round(value * GSAP_ROUNDING) / GSAP_ROUNDING;

// Sets an inline custom property only when its value changes
const setVariable = (element: HTMLElement | null | undefined, name: string, value: string) => {
	if (element && element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
};

// NOTE • Media can change height after a trigger measures (a video with no poster takes its
// shape once its metadata loads), which leaves the trigger's end short of the outro. Calls
// `remeasure` once a burst of height changes has settled; returns the cleanup.
const onHeightChange = (element: HTMLElement, remeasure: () => void) => {
	let height = element.scrollHeight;
	let settle: gsap.core.Tween | undefined;
	const observer = new ResizeObserver(() => {
		if (element.scrollHeight === height) return;
		height = element.scrollHeight;
		settle?.kill();
		settle = gsap.delayedCall(CONTENT_RESIZE_SETTLE, remeasure);
	});
	observer.observe(element);
	return () => {
		observer.disconnect();
		settle?.kill();
	};
};

// NOTE • Why: a quickSetter that skips the write (and the style invalidation) when the value
// it would write is the one already there. These elements are only ever moved from here.
const changedSetter = (target: Element, property: string, unit?: string) => {
	const setter = gsap.quickSetter(target, property, unit) as (value: number) => void;
	let last = Number.NaN;
	return (value: number) => {
		const rounded = gsapRound(value);
		if (rounded === last) return;
		last = rounded;
		setter(rounded);
	};
};

// Component
// ------------
// NOTE • Desktop case study: one pinned stage scrubbed by scroll. First the hero scrolls
// away at parallax speed, then the details panel slides in over it, then the panel's
// own content scrolls. Phones use a plain CSS layout with only the outro animated.
const ProjectExperience = ({ hero, children }: ProjectExperienceProps) => {
	// Refs
	const ref = useRef<HTMLDivElement>(null);
	const heroClipRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLElement>(null);
	const returnRef = useRef<HTMLButtonElement>(null);

	// State
	// NOTE • The panel's WebGPU copy gets ready on the first scroll, a screen before the panel shows
	const [isScrolled, setIsScrolled] = useState(false);
	const lenis = useLenis(({ scroll }) => {
		if (scroll > 0) setIsScrolled(true);
	});

	// Handlers
	// Scrolls back to the top, through Lenis when it's available
	const returnToTop = () => {
		if (lenis) lenis.scrollTo(0, { duration: 1.6 });
		else window.scrollTo({ top: 0, behavior: 'smooth' });
	};

	// Animations
	useAnimation(
		() => {
			const root = ref.current;
			if (!root || !lenis) return;
			// Everything is scoped to a matchMedia, so it reverts when the breakpoint or motion preference changes
			const media = gsap.matchMedia();
			const outro = root.querySelector<HTMLElement>('[data-project-outro]');
			// NOTE • Phones and touch tablets need no script for the hero: its image sticks in CSS and
			// the title scrolls natively over it (ProjectHero styles). The pin below can't work with a
			// finger: touch scrolls natively, off the main thread, so the pin's correction lands a
			// frame late and the page jumps.
			media.add(
				TOUCH_LAYOUT_QUERY.split(', ')
					.map(query => `${query} and (prefers-reduced-motion: no-preference)`)
					.join(', '),
				() => {
					if (!outro) return;
					const fill = gsap.fromTo(
						outro,
						{ '--project-outro-progress': 0 },
						{
							'--project-outro-progress': 1,
							ease: 'none',
							scrollTrigger: {
								trigger: outro,
								scroller: lenis.rootElement,
								start: () => `bottom bottom+=${lenis.rootElement.clientHeight * 0.35}`,
								end: 'bottom bottom',
								scrub: true,
							},
						}
					);
					// Only this trigger re-measures: nothing on phones is pinned
					return onHeightChange(root, () => fill.scrollTrigger?.refresh());
				}
			);
			// Desktop: the pinned scroll sequence
			media.add(`${DESKTOP_HOVER_QUERY} and (prefers-reduced-motion: no-preference)`, () => {
				const stage = root.querySelector<HTMLElement>('[data-project-stage]');
				const heroLayer = root.querySelector<HTMLElement>('[data-project-hero-layer]');
				const heroClip = root.querySelector<HTMLElement>('[data-project-hero-clip]');
				const heroMedia = root.querySelector<HTMLElement>('[data-project-hero-media]');
				const hero = root.querySelector<HTMLElement>('[data-project-hero]');
				const panel = root.querySelector<HTMLElement>('[data-project-panel]');
				const content = root.querySelector<HTMLElement>('[data-project-panel-content]');
				const objectives = root.querySelector<HTMLElement>('[data-objectives-layout]');
				const label = root.querySelector<HTMLElement>('[data-objectives-label]');
				const shade = returnRef.current;
				if (!stage || !heroLayer || !heroClip || !heroMedia || !panel || !content || !shade) return;

				const parallaxCompensation = HERO_PARALLAX_COMPENSATION;
				// Flags that the scripted layout is active (removed again on teardown)
				root.dataset.enhanced = 'true';
				// Scroll distances (px) of the three phases: hero scrolling away, panel sliding in, panel content scrolling. The label values place the objectives label.
				let heroTravel = 0,
					revealTravel = 0,
					contentTravel = 0,
					panelWidth = 0;
				let labelBottom = 0,
					labelTravel = 0,
					labelGap = 40;

				// Recomputes the travel distances; returns the total pinned scroll length
				const measure = () => {
					heroTravel = Math.max(0, heroLayer.offsetHeight - stage.clientHeight);
					// Extend above the hero so the slower image never reveals an empty edge.
					gsap.set(heroMedia, { top: -heroTravel * parallaxCompensation });
					revealTravel = stage.clientHeight * 0.9;
					panelWidth = panel.offsetWidth;
					contentTravel = Math.max(0, content.scrollHeight - stage.clientHeight);
					if (objectives && label) {
						const css = getComputedStyle(objectives);
						const paddingBottom = Number.parseFloat(css.paddingBottom);
						labelGap = Number.parseFloat(getComputedStyle(label).bottom) || 40;
						labelBottom =
							objectives.getBoundingClientRect().bottom -
							content.getBoundingClientRect().top -
							paddingBottom;
						labelTravel = Math.max(
							0,
							objectives.clientHeight -
								Number.parseFloat(css.paddingTop) -
								paddingBottom -
								label.offsetHeight
						);
					}
					return heroTravel + revealTravel + contentTravel;
				};
				measure();

				// NOTE • Why: update() runs every scroll frame. A gsap.set() builds a throwaway tween
				// (about 840 a second at 120Hz); these setters write the same strings directly, and
				// only when a value changes — most of them hold still for most of the scroll.
				const setHeroY = changedSetter(heroLayer, 'y', 'px');
				const setHeroX = changedSetter(heroLayer, 'xPercent');
				const setMediaY = changedSetter(heroMedia, 'y', 'px');
				const setPanelX = changedSetter(panel, 'xPercent');
				const setContentY = changedSetter(content, 'y', 'px');
				const setLabelY = label ? changedSetter(label, 'y', 'px') : undefined;
				const setShadeOpacity = changedSetter(shade, 'opacity');
				let heroClipPath = '';

				// Maps the pinned scroll position (px) onto every moving part
				const update = (raw: number) => {
					// NOTE • Read before this frame's writes: a layout read after them forces a style
					// recalc of the hero mid-update. Nothing written below changes the stage's height.
					const stageHeight = stage.clientHeight;
					// The hero has no scroll of its own, so the reveal starts at 0px. Sub-pixel
					// ScrollTrigger rounding at the top must not open it: the return-to-top
					// layer would then cover the hero and catch its clicks.
					const scroll = raw < 1 ? 0 : raw;
					// reveal runs 0 to 1 as the panel slides in; the hero fades out over its first 70% (text) and 40% (image)
					const contentScroll = gsap.utils.clamp(0, contentTravel, scroll - heroTravel - revealTravel);
					const reveal = gsap.utils.clamp(0, 1, (scroll - heroTravel) / revealTravel);
					const textFade = gsap.utils.clamp(0, 1, reveal / 0.7);
					const imageFade = gsap.utils.clamp(0, 1, reveal / 0.4);
					// Smoothstep easing for the fades
					setVariable(
						hero,
						'--project-image-saturation',
						String(1 - imageFade * imageFade * (3 - 2 * imageFade))
					);
					setVariable(hero, '--project-text-opacity', String(1 - textFade * textFade * (3 - 2 * textFade)));

					// Hero slides up and left, the panel in from the right, then the panel content scrolls
					setHeroY(-Math.min(scroll, heroTravel));
					setHeroX(-12 * reveal);
					setMediaY(Math.min(scroll, heroTravel) * parallaxCompensation);
					// NOTE • The hero's edge wipes across to the panel's left edge, uncovering it
					// from beneath. Closed, the panel waits off-stage: under the hero it would still
					// count as in view, and its media would load and its reveals play unseen.
					const clipPath = reveal > 0 ? `inset(0 ${panelWidth * reveal}px 0 0)` : '';
					if (clipPath !== heroClipPath) {
						heroClipPath = clipPath;
						heroClip.style.clipPath = clipPath;
					}
					setPanelX(reveal > 0 ? PANEL_DRIFT * (1 - reveal) : 100);
					setContentY(-contentScroll);
					setLabelY?.(
						gsap.utils.clamp(-labelTravel, 0, contentScroll + stageHeight - labelGap - labelBottom)
					);

					// The outro eases in over the last 35% of the content scroll
					if (outro) {
						const progress = gsap.utils.clamp(
							0,
							1,
							1 - (contentTravel - contentScroll) / (stageHeight * 0.35)
						);
						setVariable(outro, '--project-outro-progress', String(progress));
					}

					// The return-to-top layer dims the hero and only takes clicks once the panel is moving
					setShadeOpacity(reveal * 0.85);
					const closed = reveal === 0;
					if (panel.inert !== closed) panel.inert = closed;

					const open = String(reveal >= 1);
					if (panel.dataset.open !== open) {
						panel.dataset.open = open;
						window.dispatchEvent(new Event('project-panel:change'));
					}
					if (shade.disabled !== closed) shade.disabled = closed;
				};

				update(0);

				// Pin the stage for the whole sequence; both callbacks recompute progress in px
				ScrollTrigger.create({
					trigger: stage,
					scroller: lenis.rootElement,
					start: 'top top',
					end: () => `+=${measure()}`,
					pin: true,
					invalidateOnRefresh: true,
					onUpdate: self => update(self.progress * (self.end - self.start)),
					onRefresh: self => update(self.progress * (self.end - self.start)),
				});
				// The pin's length depends on the content, so everything re-measures
				const stopWatchingContent = onHeightChange(content, () => ScrollTrigger.refresh());
				return () => {
					stopWatchingContent();
					heroClip.style.removeProperty('clip-path');
					// Undo every inline style and attribute this block set
					gsap.set([heroLayer, panel, content], { clearProps: 'transform' });
					gsap.set(shade, { clearProps: 'opacity' });
					gsap.set(heroMedia, { clearProps: 'transform,top' });
					if (label) gsap.set(label, { clearProps: 'transform' });
					hero?.style.removeProperty('--project-text-opacity');
					hero?.style.removeProperty('--project-image-saturation');
					outro?.style.removeProperty('--project-outro-progress');
					delete root.dataset.enhanced;
					panel.inert = false;
					delete panel.dataset.open;
					window.dispatchEvent(new Event('project-panel:change'));
					shade.disabled = true;
				};
			});
		},
		{ scope: ref, dependencies: [lenis], revertOnUpdate: true }
	);

	// Render
	return (
		<div ref={ref} className={s.jacket} data-project-experience>
			<div className={s.stage} data-project-stage>
				<div ref={heroClipRef} className={s.heroClip} data-project-hero-clip>
					<div className={s.hero} data-project-hero-layer>
						{hero}
					</div>
					<button
						ref={returnRef}
						type='button'
						className={s.returnToTop}
						aria-label='Return to the top of the project'
						data-project-backdrop
						onClick={returnToTop}
					/>
				</div>
				<GpuLayer active={isScrolled} panelRef={panelRef} coverRef={heroClipRef} />
				<section ref={panelRef} className={s.panel} aria-label='Project details' data-project-panel>
					<div data-project-panel-content data-gpu-root>
						{children}
					</div>
				</section>
			</div>
		</div>
	);
};

// Exports
// ------------
export default ProjectExperience;
