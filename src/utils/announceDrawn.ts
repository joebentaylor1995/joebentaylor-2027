// Exports
// ------------
export const DRAWN_EVENT = 'scenedrawn';

// Says a live scene has just drawn. GpuLayer copies its canvas on the spot: a WebGL canvas can't be read
// once the browser has shown it.
export const announceDrawn = (canvas: HTMLCanvasElement) =>
	canvas.dispatchEvent(new Event(DRAWN_EVENT, { bubbles: true }));
