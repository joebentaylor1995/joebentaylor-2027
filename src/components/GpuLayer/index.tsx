'use client';

// Imports
// ------------
import { PerformanceContext } from '@parts/Contexts/Performance';
import { use, useEffect, useRef } from 'react';

// Styles + Interfaces
// ------------
import type * as I from './interface';
import s from './styles.module.scss';

// Constants
// ------------
// NOTE • ?gpu=off shows the plain HTML, for comparing. Read once: opening the panel changes the URL.
const isOff = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('gpu') === 'off';

// Component
// ------------
// EXPERIMENT • Draws the panel and everything in its [data-gpu-root] with WebGPU, exactly where the HTML
// is, and bulges it towards you with scroll speed. The HTML turns see-through but stays in charge of
// layout, links and screen readers. Without WebGPU, or with reduced motion, the HTML simply shows.
const GpuLayer = ({ active, panelRef, coverRef }: I.GpuLayerProps) => {
	// Context
	const { isReducedMotion } = use(PerformanceContext);

	// Refs
	const canvasRef = useRef<HTMLCanvasElement>(null);

	// Effects
	useEffect(() => {
		const canvas = canvasRef.current;
		const panel = panelRef.current;
		if (!canvas || !panel || !active || isReducedMotion || isOff || !navigator.gpu) return;
		const controller = new AbortController();
		import('./engine')
			.then(({ createLayer }) => createLayer(canvas, panel, controller.signal, coverRef?.current))
			.catch(error => console.warn('GpuLayer: showing the HTML instead', error));
		return () => controller.abort();
	}, [active, isReducedMotion, panelRef, coverRef]);

	// Render
	return (
		<div className={s.jacket} aria-hidden='true' data-gpu-layer>
			<canvas ref={canvasRef} className={s.canvas} />
		</div>
	);
};

// Exports
// ------------
GpuLayer.displayName = 'GpuLayer';
export default GpuLayer;
