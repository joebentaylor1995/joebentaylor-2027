'use client';

// Imports
// ------------
import button from '@parts/ProjectOverview/styles.module.scss';
import { cn } from '@utils/cn';
import { useEffect, useRef, useState } from 'react';

// Styles + Interfaces
// ------------
import type * as I from './interface';
import s from './styles.module.scss';

// Config
// ------------
// NOTE • Built from games/fetch by `bun run fetch`. It runs in a frame of its own because it takes over the
// whole page (keyboard, scrolling, a second three.js), and so that closing it hands all its memory back
const GAME_URL = '/fetch/index.html';

// Helpers
// ------------
const canDraw3D = () => 'gpu' in navigator || Boolean(document.createElement('canvas').getContext('webgl2'));

// Component
// ------------
// The Play button on the 404 page, and the game it opens over the whole screen. Nothing of the game is
// downloaded until Play is pressed.
const FetchGame = ({ onPlayingChange }: I.FetchGameProps) => {
	// Refs
	const playRef = useRef<HTMLButtonElement>(null);
	const dialogRef = useRef<HTMLDialogElement>(null);
	const frameRef = useRef<HTMLIFrameElement>(null);

	// State
	const [isSupported, setIsSupported] = useState(true);
	const [isPlaying, setIsPlaying] = useState(false);
	// Goes up when the game asks to start again (a lost graphics card, "Try again"), for a fresh frame
	const [attempt, setAttempt] = useState(0);

	// Handlers
	// NOTE • Phones only allow sound that a tap on this page started, and a tap here doesn't count inside the
	// frame. So the sound and the song player are made and woken now, and the game borrows them
	const play = () => {
		const audio = new AudioContext();
		const song = new Audio();
		void audio.resume();
		song.load();
		window.fetchHost = {
			audio,
			song,
			close: () => setIsPlaying(false),
			restart: () => setAttempt(count => count + 1),
		};
		setIsPlaying(true);
	};

	// Effects
	useEffect(() => setIsSupported(canDraw3D()), []);

	useEffect(() => {
		if (!isPlaying) return;
		const playButton = playRef.current;
		dialogRef.current?.showModal();
		onPlayingChange?.(true);

		return () => {
			const host = window.fetchHost;
			host?.song.pause();
			host?.song.removeAttribute('src');
			void host?.audio.close();
			delete window.fetchHost;
			onPlayingChange?.(false);
			// Also covers leaving with the browser's back button, which keeps this page around but hidden
			setIsPlaying(false);
			playButton?.focus({ preventScroll: true });
		};
	}, [isPlaying, onPlayingChange]);

	// Render
	if (!isSupported) return null;

	return (
		<>
			<button
				ref={playRef}
				type='button'
				className={cn(button.website, s.play)}
				onClick={play}
				data-button-050=''
				data-cursor-sticky
				data-cursor-fit
				data-type='bodyS'
			>
				<span className={cn(button.websiteFill, s.fill)} aria-hidden='true' />
				<span className={button.websiteInner}>
					<span className={button.websiteText}>Play</span>
				</span>
			</button>
			{isPlaying && (
				<dialog
					ref={dialogRef}
					className={s.jacket}
					aria-label='Fetch, a driving game'
					onClose={() => setIsPlaying(false)}
					data-lenis-prevent
				>
					<iframe
						key={attempt}
						ref={frameRef}
						className={s.frame}
						src={GAME_URL}
						title='Fetch, a driving game'
						allow='autoplay; fullscreen; gamepad; clipboard-write'
						onLoad={() => frameRef.current?.contentWindow?.focus()}
					/>
				</dialog>
			)}
		</>
	);
};

// Exports
// ------------
FetchGame.displayName = 'FetchGame';
export default FetchGame;
