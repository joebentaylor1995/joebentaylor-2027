'use client';

// Imports
// ------------
import { ProfilePresenceContext } from '@parts/ProfileReveal/context';
import { getSettings, subscribe } from '@parts/ProfileReveal/Settings/store';
import { announceDrawn } from '@utils/announceDrawn';
import { canHover } from '@utils/desktopHover';
import { warmScene, whenPanelOpens } from '@utils/prepareScene';
import { gsap } from 'gsap';
import NextImage from 'next/image';
import { use, useEffect, useRef } from 'react';

// Styles
// ------------
import s from './styles.module.scss';

// Constants
// ------------
// The keycap is a 33-frame image sequence (0 = resting, LAST_FRAME = fully pressed); hovering eases to HOVER_FRAME
const LAST_FRAME = 32;
const HOVER_FRAME = 4;

// Frames decoding at once; every frame's file is still requested up front
const DECODE_CONCURRENCY = 4;

// Helpers
// ------------
// Frame files are numbered from 0001
const frameUrl = (frame: number) => `/images/keycap/frames/${String(frame + 1).padStart(4, '0')}.webp`;

// Downloads every frame once per page load (into the HTTP cache the key then decodes from)
let framesWarmed: Promise<unknown> | undefined;
const warmFrames = () => {
	framesWarmed ??= Promise.all(
		Array.from(
			{ length: LAST_FRAME + 1 },
			(_, frame) =>
				new Promise<void>(resolve => {
					const image = new Image();
					image.fetchPriority = 'low';
					image.onload = image.onerror = () => resolve();
					image.src = frameUrl(frame);
				})
		)
	);
	return framesWarmed;
};

// Component
// ------------
// A clickable mechanical keycap. Its press animation is a preloaded image sequence painted to a canvas
// and eased with GSAP; pointer, Space and Enter all press it, with optional click sounds and hover tilt.
const Keycap = () => {
	// Context
	const profilePresent = use(ProfilePresenceContext);

	// Refs
	const buttonRef = useRef<HTMLButtonElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);

	// Effects
	// Mirror the live settings panel values into CSS variables
	useEffect(() => {
		const apply = () => {
			const button = buttonRef.current;
			if (!button) return;
			const settings = getSettings();
			button.style.setProperty('--keycap-x', `${settings.keycapX}%`);
			button.style.setProperty('--keycap-y', `${settings.keycapY}%`);
			button.style.setProperty('--keycap-size', `${settings.keycapSize}%`);
			button.style.setProperty('--keycap-rotation', `${settings.keycapRotation}deg`);
			if (!settings.keycapTilt) {
				button.style.setProperty('--keycap-tilt-x', '0deg');
				button.style.setProperty('--keycap-tilt-y', '0deg');
			}
		};
		apply();
		return subscribe(apply);
	}, []);

	// Fetches the frames while the profile is still closed
	useEffect(() => warmScene(buttonRef.current, warmFrames), []);

	// Frames, sounds and input handling, set up once the profile is present
	useEffect(() => {
		const button = buttonRef.current;
		const canvas = canvasRef.current;
		const context = canvas?.getContext('2d');
		if (!profilePresent || !button || !canvas || !context) return;

		// held = key is currently pressed; hovered = a mouse is over it (drives the half-raised hover frame)
		let disposed = false;
		let ready = false;
		let held = false;
		let hovered = false;
		let pointerId: number | null = null;
		let tween: gsap.core.Tween | undefined;

		// pose.frame is tweened (fractional); draw() rounds it to a whole frame
		const pose = { frame: 0 };
		// The frame on the canvas (-1: nothing drawn yet)
		let drawn = -1;
		const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
		const frames: HTMLImageElement[] = [];

		// Press and release sounds, in that order (indexes 0 and 1)
		const sounds = ['down', 'up'].map(direction => {
			const audio = new Audio(`/audio/keycap/${direction}.mp3`);
			audio.volume = 0.45;
			audio.preload = 'auto';
			return audio;
		});

		// NOTE • Why: the tween updates every display frame, but the rounded frame changes far less
		// often (a 0.18s hover ease at 120Hz is ~22 updates over 4 frames), and each update
		// repainted the 1200px canvas. The frames are opaque and drawn over the whole canvas, so
		// drawing the frame that is already there changes nothing.
		const draw = () => {
			const frame = Math.max(0, Math.min(LAST_FRAME, Math.round(pose.frame)));
			if (frame === drawn) return;
			drawn = frame;
			context.drawImage(frames[frame], 0, 0, canvas.width, canvas.height);
			button.dataset.frame = String(frame);
			announceDrawn(canvas);
		};
		// A restored 2D context comes back blank: the next update repaints, as every update did
		const restored = () => {
			drawn = -1;
		};

		// Ease towards a frame: quick while held, slower on release, instant under reduced motion
		const animate = (frame: number) => {
			if (!ready) return;
			tween?.kill();
			tween = gsap.to(pose, {
				frame,
				duration: reducedMotion.matches ? 0 : held ? 0.085 : 0.18,
				ease: 'power2.out',
				onUpdate: draw,
			});
		};

		const play = (index: number) => {
			if (!getSettings().keycapSound) return;
			for (const sound of sounds) sound.pause();
			sounds[index].currentTime = 0;
			void sounds[index].play().catch(() => {});
		};

		// Press and release can come from pointer or keyboard; release(false) is silent
		const press = () => {
			if (!ready || held) return;
			held = true;
			button.dataset.pressed = 'true';
			animate(LAST_FRAME);
			play(0);
		};
		const release = (audible = true) => {
			if (!held) return;
			held = false;
			button.dataset.pressed = 'false';
			animate(hovered && !reducedMotion.matches ? HOVER_FRAME : 0);
			if (audible) play(1);
		};

		const enter = (event: PointerEvent) => {
			hovered = canHover() && event.pointerType === 'mouse';
			if (!held && !reducedMotion.matches && hovered) animate(HOVER_FRAME);
		};
		const leave = () => {
			hovered = false;
			button.style.setProperty('--keycap-tilt-x', '0deg');
			button.style.setProperty('--keycap-tilt-y', '0deg');
			if (!held) animate(0);
		};

		// Tilt the whole key a few degrees towards the pointer
		const move = (event: PointerEvent) => {
			if (!canHover() || !getSettings().keycapTilt || reducedMotion.matches || event.pointerType === 'touch')
				return;
			const bounds = button.getBoundingClientRect();
			button.style.setProperty('--keycap-tilt-x', `${(0.5 - (event.clientY - bounds.y) / bounds.height) * 8}deg`);
			button.style.setProperty('--keycap-tilt-y', `${((event.clientX - bounds.x) / bounds.width - 0.5) * 8}deg`);
		};

		const down = (event: PointerEvent) => {
			if (event.button !== 0 || pointerId !== null || !ready) return;
			pointerId = event.pointerId;
			button.setPointerCapture(event.pointerId);
			press();
		};
		const up = (event: PointerEvent) => {
			if (event.pointerId !== pointerId) return;
			pointerId = null;
			release(event.type === 'pointerup');
		};

		const keyDown = (event: KeyboardEvent) => {
			if (event.code !== 'Space' && event.code !== 'Enter') return;
			event.preventDefault();
			if (!event.repeat) press();
		};
		const keyUp = (event: KeyboardEvent) => {
			if (event.code !== 'Space' && event.code !== 'Enter') return;
			event.preventDefault();
			release();
		};

		// Drop any held state, e.g. when focus or the tab is lost mid-press
		const reset = () => {
			pointerId = null;
			leave();
			release(false);
			for (const sound of sounds) sound.pause();
		};
		const visibility = () => {
			if (document.hidden) reset();
		};

		// NOTE • Why: 33 parallel decodes of 1200px frames all land on the decode threads at once,
		// competing with the panel's scrolling and raster work. Every file is requested up front
		// as before; decoding runs DECODE_CONCURRENCY at a time, in frame order.
		const decodeFrames = async () => {
			for (let frame = 0; frame <= LAST_FRAME; frame++) {
				const image = new Image();
				image.src = frameUrl(frame);
				frames[frame] = image;
			}
			let next = 0;
			const worker = async () => {
				while (next <= LAST_FRAME && !disposed) await frames[next++].decode();
			};
			await Promise.all(Array.from({ length: DECODE_CONCURRENCY }, worker));
		};

		// NOTE • Why: the frames used to decode once the key was 150px from the viewport, so it sat
		// on screen unpressable while 33 frames decoded. They now decode as the profile opens, so
		// the key is ready before it is scrolled to. Decoding runs off the main thread, so it
		// doesn't take a turn in the scenes' build queue (which its download would hold up).
		const stopPreparing = whenPanelOpens(button, () => {
			void decodeFrames()
				.then(() => {
					if (disposed) return;
					ready = true;
					draw();
					button.dataset.state = 'ready';
				})
				.catch(() => {
					if (!disposed) button.dataset.state = 'error';
				});
		});

		button.addEventListener('pointerenter', enter);
		button.addEventListener('pointerleave', leave);
		button.addEventListener('pointermove', move);
		button.addEventListener('pointerdown', down);
		button.addEventListener('pointerup', up);
		button.addEventListener('pointercancel', up);
		button.addEventListener('lostpointercapture', up);
		button.addEventListener('keydown', keyDown);
		button.addEventListener('keyup', keyUp);
		button.addEventListener('blur', reset);
		canvas.addEventListener('contextrestored', restored);
		window.addEventListener('blur', reset);
		document.addEventListener('visibilitychange', visibility);

		return () => {
			disposed = true;
			stopPreparing();
			tween?.kill();
			for (const sound of sounds) {
				sound.pause();
				sound.removeAttribute('src');
				sound.load();
			}
			button.removeEventListener('pointerenter', enter);
			button.removeEventListener('pointerleave', leave);
			button.removeEventListener('pointermove', move);
			button.removeEventListener('pointerdown', down);
			button.removeEventListener('pointerup', up);
			button.removeEventListener('pointercancel', up);
			button.removeEventListener('lostpointercapture', up);
			button.removeEventListener('keydown', keyDown);
			button.removeEventListener('keyup', keyUp);
			button.removeEventListener('blur', reset);
			canvas.removeEventListener('contextrestored', restored);
			window.removeEventListener('blur', reset);
			document.removeEventListener('visibilitychange', visibility);
			button.dataset.state = 'loading';
			button.dataset.pressed = 'false';
			button.style.removeProperty('--keycap-tilt-x');
			button.style.removeProperty('--keycap-tilt-y');
		};
	}, [profilePresent]);

	// Render
	return (
		<button
			ref={buttonRef}
			type='button'
			className={s.jacket}
			aria-label='Press mechanical keycap'
			data-keycap
			data-state='loading'
			data-pressed='false'
			disabled={!profilePresent}
		>
			<div className={s.artwork}>
				<NextImage src={frameUrl(0)} alt='' width={1200} height={1200} unoptimized draggable={false} />
				<canvas ref={canvasRef} width={1200} height={1200} aria-hidden='true' tabIndex={-1} />
			</div>
		</button>
	);
};

// Exports
// ------------
Keycap.displayName = 'Keycap';
export default Keycap;
