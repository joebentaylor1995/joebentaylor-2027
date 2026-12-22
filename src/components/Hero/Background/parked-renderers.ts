// Imports
// ------------
import type { DepthController } from './renderer';

// Constants
// ------------
// How often parked renderers are checked for a canvas that has left the document
const SWEEP_INTERVAL_MS = 10_000;

// State
// ------------
// NOTE • Next keeps the page you navigate away from in the document, hidden, and shows the very
// same elements again on return: only its effects are torn down and re-run. Rebuilding the hero's
// renderer on return takes ~350ms, which lands after the page wave has already finished, so the
// hero could never take part in the wave. A parked renderer keeps its WebGL state while its page
// is hidden (its frame loop is already stopped: a hidden canvas is never on screen) and is handed
// back to the same canvas on return, ready on the wave's first frame.
// Each is kept with the conditions it was mounted under; a change while hidden means a fresh mount.
const parked = new Map<HTMLCanvasElement, { controller: DepthController; conditions: string }>();
let sweepTimer = 0;

// Helpers
// ------------
// A hidden page can be dropped for good without any effect running again: its canvas then
// leaves the document, and its renderer goes with it
function sweep() {
	for (const [canvas, { controller }] of parked) {
		if (canvas.isConnected) continue;
		controller.destroy();
		parked.delete(canvas);
	}
	if (parked.size) return;
	window.clearInterval(sweepTimer);
	sweepTimer = 0;
}

// Exports
// ------------
// Keeps a renderer alive for its canvas's return
export function parkRenderer(canvas: HTMLCanvasElement, controller: DepthController, conditions: string) {
	parked.set(canvas, { controller, conditions });
	if (!sweepTimer) sweepTimer = window.setInterval(sweep, SWEEP_INTERVAL_MS);
}

// The renderer parked for this canvas, if it was mounted under the same conditions (else it is destroyed)
export function reclaimRenderer(canvas: HTMLCanvasElement, conditions: string) {
	const entry = parked.get(canvas);
	if (!entry) return null;
	parked.delete(canvas);
	if (entry.conditions === conditions) return entry.controller;
	entry.controller.destroy();
	return null;
}
