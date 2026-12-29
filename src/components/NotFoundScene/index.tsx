'use client';

// Imports
// ------------
import FetchGame from '@parts/FetchGame';
import PageTransition from '@parts/PageTransition';
import button from '@parts/ProjectOverview/styles.module.scss';
import { prepareNavigationScene, waitForNavigationScene } from '@utils/navigationScene';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

// Styles + Interfaces
// ------------
import type { NotFoundSceneProps } from './interface';
import s from './styles.module.scss';

// Component
// ------------
// 404 page: falling blue glyph rain drawn by a lazy-loaded WebGL engine. The CSS fallback "404"
// shows until the engine reports ready, and the pause button only appears once it is running. Play opens the
// driving game over the top, which rests the rain until the game is closed.
export default function NotFoundScene({ standalone = false }: NotFoundSceneProps) {
	// Refs
	const canvas = useRef<HTMLCanvasElement>(null);

	// State
	const [ready, setReady] = useState(false);
	const [paused, setPaused] = useState(false);
	const [playing, setPlaying] = useState(false);

	// Engine handle, set once the dynamic import has mounted the scene
	const controller = useRef<{ destroy: () => void; pause: (value: boolean) => void } | null>(null);

	// Effects
	// Wait for the page transition to settle, then import and mount the engine
	useEffect(() => {
		const abort = new AbortController();
		void (async () => {
			try {
				await waitForNavigationScene(abort.signal);
				const { mountNotFoundRain } = await import('./engine');
				if (abort.signal.aborted || !canvas.current) return;
				controller.current = mountNotFoundRain(canvas.current, setReady);
			} catch {
				setReady(false);
			}
		})();
		return () => {
			abort.abort();
			controller.current?.destroy();
			controller.current = null;
		};
	}, []);

	// Forward the pause toggle and the open game to the engine, and again once it is ready: the game may have
	// been opened before then
	// biome-ignore lint/correctness/useExhaustiveDependencies: ready is the moment the engine can take it
	useEffect(() => controller.current?.pause(paused || playing), [paused, playing, ready]);

	// Derived
	const label = (
		<>
			<span className={button.websiteFill} aria-hidden='true' />
			<span className={button.websiteInner}>
				<span className={button.websiteText}>Back to home</span>
			</span>
		</>
	);

	// Render
	return (
		<PageTransition>
			<section className={s.jacket} data-not-found-scene data-ready={ready} aria-labelledby='not-found-title'>
				<h1 id='not-found-title' className={s.srOnly}>
					Page not found
				</h1>
				<div className={s.fallback} aria-hidden='true'>
					404
				</div>
				<canvas
					ref={canvas}
					className={s.canvas}
					role='img'
					aria-label='404 formed from falling blue digital rain'
				/>
				<div className={s.content}>
					<p data-type='bodyS'>
						Simulation not found.
						<br />
						Break the simulation?
					</p>
					<div className={s.actions}>
						<FetchGame onPlayingChange={setPlaying} />
						{standalone ? (
							<a href='/' className={`${button.website} ${s.home}`} data-button-050='' data-type='bodyS'>
								{label}
							</a>
						) : (
							<Link
								href='/'
								onNavigate={() => prepareNavigationScene('/')}
								className={`${button.website} ${s.home}`}
								data-button-050=''
								data-cursor-sticky
								data-cursor-fit
								data-type='bodyS'
							>
								{label}
							</Link>
						)}
					</div>
					<p className={s.caption} data-type='captionS'>
						Page got lost in the rain
					</p>
				</div>
				{ready && (
					<button
						className={s.pause}
						type='button'
						aria-pressed={paused}
						onClick={() => setPaused(value => !value)}
						data-type='captionS'
					>
						{paused ? 'Play rain' : 'Pause rain'}
					</button>
				)}
			</section>
		</PageTransition>
	);
}
