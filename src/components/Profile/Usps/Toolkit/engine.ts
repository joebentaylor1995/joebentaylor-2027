// Imports
// ------------

import { getSettings, subscribe } from '@parts/ProfileReveal/Settings/store';
import { announceDrawn } from '@utils/announceDrawn';
import { frameStep } from '@utils/frameClock';
import { yieldSceneWork } from '@utils/prepareScene';
import { gsap } from 'gsap';
import { Body, Sleeping } from 'matter-js';
import * as THREE from 'three';
import type { ToolkitItem } from './interface';
import { createPhysics, STEP } from './physics';

// Constants
// ------------
// Tile size and corner radius in design pixels, and the canvas supersampling used for its artwork
const SIZE = 98;
const RADIUS = 16;
const RESOLUTION = 3;

// Longest frame time (ms) fed to the physics, so a stalled tab doesn't fast-forward the simulation
const MAX_DELTA = 50;

// NOTE • Why: frame times on the vsync clock land a hair either side of the physics step
// (8.333 vs 8.3333ms at 120Hz), so a strict comparison ran 0 steps one frame and 2 the next.
// A step is taken once the accumulator is within this much of a whole step; the remainder
// (now possibly slightly negative) carries over, so the simulation keeps exact time overall.
const STEP_TOLERANCE = 1;

// Physics steps run up front when motion is reduced, so tiles appear already at rest
const SETTLE_STEPS = 600;

// Keyboard nudge strength (design pixels); Space tosses at double
const KEY_STEP = 20;

// Artwork
// ------------
// Loads an image so it can be drawn to canvas
async function loadImage(src: string) {
	const image = new Image();
	// NOTE • Sanity CDN logos are cross-origin; without CORS the canvas would be
	// tainted and couldn't become a WebGL texture
	image.crossOrigin = 'anonymous';
	image.src = src;
	await image.decode();
	return image;
}

// Paints one tile: rounded square in the item's colour with each layer drawn on top (optionally masked and rotated)
async function artwork(item: ToolkitItem) {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = SIZE * RESOLUTION;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('Canvas unavailable');
	context.scale(RESOLUTION, RESOLUTION);
	context.beginPath();
	context.roundRect(0, 0, SIZE, SIZE, RADIUS);
	context.clip();
	context.fillStyle = item.background;
	context.fillRect(0, 0, SIZE, SIZE);

	const images = await Promise.all(
		item.layers.map(async layer => ({
			layer,
			image: await loadImage(layer.src),
			mask: layer.mask ? await loadImage(layer.mask) : undefined,
		}))
	);

	for (const { layer, image, mask } of images) {
		await yieldSceneWork();
		const stamp = document.createElement('canvas');
		stamp.width = Math.ceil(layer.width * RESOLUTION);
		stamp.height = Math.ceil(layer.height * RESOLUTION);
		const drawing = stamp.getContext('2d');
		if (!drawing) continue;
		drawing.drawImage(image, 0, 0, stamp.width, stamp.height);

		// The mask keeps only the part of the layer where the mask is opaque
		if (mask) {
			drawing.globalCompositeOperation = 'destination-in';
			drawing.drawImage(mask, 0, 0, stamp.width, stamp.height);
		}

		context.save();
		context.translate(layer.x + layer.width / 2, layer.y + layer.height / 2);
		context.rotate(((layer.angle ?? 0) * Math.PI) / 180);
		context.drawImage(stamp, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
		context.restore();
	}
	return canvas;
}

// NOTE • Why: each scene fetched, decoded and painted its tiles from nothing once the panel
// was open, so the tools dropped in late. A tile's artwork depends only on its item, so it is
// painted once per page load, by a warm-up while the profile is closed or by the first scene,
// and every later scene (a reopened profile) textures from the same canvas. A failed paint is
// forgotten so the next caller tries again.
const painted = new Map<string, Promise<HTMLCanvasElement>>();
function paint(item: ToolkitItem) {
	const key = JSON.stringify(item);
	let canvas = painted.get(key);
	if (!canvas) {
		canvas = artwork(item);
		painted.set(key, canvas);
		canvas.catch(() => painted.delete(key));
	}
	return canvas;
}

// Paints every tile ahead of the scene; never rejects
export const warmToolkit = (items: readonly ToolkitItem[]) => Promise.all(items.map(paint)).catch(() => undefined);

// Engine
// ------------
// Builds the toolkit scene: tile artwork is baked to canvases, drawn as textured planes by three.js
// (falling back to a 2D canvas without WebGL) and moved by the Matter.js world in ./physics. Each tile's
// DOM button follows its body through CSS variables so it can be focused and dragged. The ticker
// runs only while visible and the physics is awake. Resolves to { setVisible, destroy }.
export async function createToolkit(element: HTMLElement, items: readonly ToolkitItem[], signal?: AbortSignal) {
	// Setup
	signal?.throwIfAborted();
	const artworkCanvases = await Promise.all(items.map(paint));
	signal?.throwIfAborted();

	const buttons = Array.from(element.querySelectorAll('button'));
	// Keep physics in design units; the camera and hit targets scale with rem sizing.
	const getScale = () =>
		((parseFloat(getComputedStyle(document.documentElement).fontSize) / 10) *
			// The label is the section's CMS title ('Design Toolkit'), so it matches without case
			(element.dataset.toolkit?.toLowerCase() === 'design toolkit'
				? getSettings().designToolkitSize
				: getSettings().developmentToolkitSize)) /
		100;

	// scale converts design units to CSS px; width/height are the box in design units
	let scale = getScale();
	let width = Math.max(SIZE + 16, element.clientWidth / scale);
	let height = Math.max(SIZE + 16, element.clientHeight / scale);
	const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

	// Tiles start spread across the width and stacked above the box so they fall in one by one
	const physics = createPhysics(
		width,
		height,
		items.map((item, index) => ({
			label: item.label,
			width: SIZE,
			height: SIZE,
			x: SIZE / 2 + 8 + ((index * 113) % Math.max(1, width - SIZE - 16)),
			y: -SIZE - index * 110,
			angle: (index % 2 ? 1 : -1) * 0.12,
		})),
		{ intro: true }
	);
	if (motion.matches) for (let i = 0; i < SETTLE_STEPS; i++) physics.step();

	// Renderer: top-left origin orthographic camera in design units; WebGL if available, otherwise a 2D canvas
	const scene = new THREE.Scene();
	const camera = new THREE.OrthographicCamera(0, width, 0, height, 0.1, 100);
	camera.position.z = 10;
	let renderer: THREE.WebGLRenderer | undefined;
	let fallback: CanvasRenderingContext2D | null = null;
	let canvas: HTMLCanvasElement;
	try {
		renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
		renderer.setClearColor(0, 0);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		canvas = renderer.domElement;
	} catch {
		canvas = document.createElement('canvas');
		fallback = canvas.getContext('2d');
	}

	canvas.setAttribute('aria-hidden', 'true');
	element.prepend(canvas);

	// One textured plane per tile
	const meshes = artworkCanvases.map(art => {
		const texture = new THREE.CanvasTexture(art);
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.flipY = false;
		const mesh = new THREE.Mesh(
			new THREE.PlaneGeometry(SIZE, SIZE),
			new THREE.MeshBasicMaterial({
				map: texture,
				transparent: true,
				side: THREE.DoubleSide,
				depthTest: false,
				// NOTE • Why: a transparent double-sided material is otherwise drawn twice (back
				// faces, then front) and its program re-checked for both passes, every tile every
				// frame. A tile is a flat plane turned only about z, so one pass always drew
				// nothing, and MeshBasicMaterial without lights or an env map shades both faces alike.
				forceSinglePass: true,
			})
		);
		scene.add(mesh);
		return mesh;
	});

	// Frees GPU/physics resources and removes the canvas
	const releaseAssets = () => {
		physics.destroy();
		for (const mesh of meshes) {
			mesh.geometry.dispose();
			mesh.material.map?.dispose();
			mesh.material.dispose();
		}
		renderer?.dispose();
		renderer?.forceContextLoss();
		canvas.remove();
	};

	// Warm up shaders and textures one at a time so the first frame doesn't hitch
	try {
		if (renderer) {
			await renderer.compileAsync(scene, camera);
			for (const mesh of meshes) {
				await yieldSceneWork();
				signal?.throwIfAborted();
				if (mesh.material.map) renderer.initTexture(mesh.material.map);
			}
		}
		signal?.throwIfAborted();
	} catch (error) {
		releaseAssets();
		throw error;
	}

	// Runtime state
	let visible = false;
	let listening = false;
	let destroyed = false;
	let accumulator = 0;
	let activePointer: number | null = null;
	let activeButton: HTMLButtonElement | undefined;
	const events = new AbortController();
	const options = { signal: events.signal };

	// NOTE • Why: each button's variables were rewritten every frame, including for tiles that
	// are asleep. The last value written per button and property is kept, so an unchanged
	// value skips setProperty (and its CSS parse) altogether.
	const written = buttons.map(() => new Map<string, string>());
	function setToolProperty(index: number, property: string, value: string) {
		if (written[index].get(property) === value) return;
		written[index].set(property, value);
		buttons[index].style.setProperty(property, value);
	}

	// Copy each body's position/angle to its mesh (or 2D draw) and to its button's CSS variables, then render
	function draw() {
		fallback?.clearRect(0, 0, width, height);
		physics.bodies.forEach((body, index) => {
			const mesh = meshes[index];
			mesh.position.set(body.position.x, body.position.y, 0);
			mesh.rotation.z = body.angle;
			setToolProperty(index, '--tool-size', `${SIZE * scale}px`);
			setToolProperty(index, '--tool-x', `${(body.position.x - SIZE / 2) * scale}px`);
			setToolProperty(index, '--tool-y', `${(body.position.y - SIZE / 2) * scale}px`);
			setToolProperty(index, '--tool-angle', `${body.angle}rad`);
			if (fallback) {
				fallback.save();
				fallback.translate(body.position.x, body.position.y);
				fallback.rotate(body.angle);
				fallback.drawImage(artworkCanvases[index], -SIZE / 2, -SIZE / 2, SIZE, SIZE);
				fallback.restore();
			}
		});
		renderer?.render(scene, camera);
		announceDrawn(canvas);
	}

	// Ticker control: the loop only runs while visible and the physics is awake
	function stop() {
		gsap.ticker.remove(tick);
		listening = false;
		accumulator = 0;
	}
	function start() {
		if (destroyed || listening || !visible || document.hidden) return;
		listening = true;
		gsap.ticker.add(tick);
	}

	// Fixed-timestep physics from accumulated frame time (this frame's vsync interval)
	function tick() {
		accumulator += Math.min(frameStep(), MAX_DELTA);
		while (accumulator >= STEP - STEP_TOLERANCE) {
			physics.step();
			accumulator -= STEP;
		}
		draw();
		if (!physics.active) stop();
	}

	// End any drag and give up pointer capture
	function release() {
		physics.release();
		if (activePointer !== null && activeButton?.hasPointerCapture(activePointer))
			activeButton.releasePointerCapture(activePointer);
		activePointer = null;
		activeButton = undefined;
	}

	// Pointer position in design units
	function point(event: PointerEvent) {
		const bounds = element.getBoundingClientRect();
		return {
			x: ((event.clientX - bounds.left) * width) / bounds.width,
			y: ((event.clientY - bounds.top) * height) / bounds.height,
		};
	}

	// Make each button live: pointer drag grabs its body; arrow keys nudge it and Space tosses it upwards
	buttons.forEach((button, index) => {
		button.tabIndex = 0;
		button.disabled = false;
		button.addEventListener(
			'pointerdown',
			event => {
				if (event.button !== 0 || activePointer !== null) return;
				event.preventDefault();
				physics.grab(point(event), index);
				activePointer = event.pointerId;
				activeButton = button;
				button.setPointerCapture(event.pointerId);
				button.focus({ preventScroll: true });
				start();
			},
			options
		);
		button.addEventListener(
			'pointermove',
			event => {
				if (activePointer === event.pointerId) physics.move(point(event));
			},
			options
		);
		for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
			button.addEventListener(type, release, options);
		button.addEventListener(
			'keydown',
			event => {
				const direction: Record<string, [number, number]> = {
					ArrowLeft: [-KEY_STEP, 0],
					ArrowRight: [KEY_STEP, 0],
					ArrowUp: [0, -KEY_STEP],
					ArrowDown: [0, KEY_STEP],
					' ': [0, -KEY_STEP * 2],
				};
				const movement = direction[event.key];
				if (!movement) return;
				event.preventDefault();
				const body = physics.bodies[index];
				Sleeping.set(body, false);
				Body.setVelocity(body, { x: movement[0] / 3, y: movement[1] / 3 });
				start();
			},
			options
		);
	});

	// Re-measure the box (also on setting changes), resize the physics world and renderer, then redraw
	function resize() {
		scale = getScale();
		const nextWidth = Math.max(SIZE + 16, element.clientWidth / scale);
		const nextHeight = Math.max(SIZE + 16, element.clientHeight / scale);
		if (width !== nextWidth || height !== nextHeight) {
			physics.resize(nextWidth, nextHeight);
			if (motion.matches) for (let i = 0; i < SETTLE_STEPS; i++) physics.step();
		}
		width = nextWidth;
		height = nextHeight;
		camera.right = width;
		camera.bottom = height;
		camera.updateProjectionMatrix();
		if (renderer) renderer.setSize(width * scale, height * scale, false);
		else {
			canvas.width = width * scale * RESOLUTION;
			canvas.height = height * scale * RESOLUTION;
			fallback?.setTransform(RESOLUTION * scale, 0, 0, RESOLUTION * scale, 0, 0);
		}
		draw();
		start();
	}

	const unsubscribe = subscribe(resize);
	const resizeObserver = new ResizeObserver(resize);
	resizeObserver.observe(element);
	document.addEventListener(
		'visibilitychange',
		() => {
			if (document.hidden) {
				release();
				stop();
			} else start();
		},
		options
	);
	window.addEventListener('blur', release, options);

	// Switching to reduced motion settles the tiles immediately
	motion.addEventListener(
		'change',
		() => {
			if (motion.matches) {
				release();
				for (let i = 0; i < SETTLE_STEPS; i++) physics.step();
				draw();
			}
		},
		options
	);

	resize();
	element.dataset.state = 'ready';
	element.dataset.renderer = renderer ? 'webgl' : 'canvas';

	// Handle
	return {
		setVisible(next: boolean) {
			visible = next;
			if (next) start();
			else {
				release();
				stop();
			}
		},
		destroy() {
			destroyed = true;
			stop();
			release();
			events.abort();
			resizeObserver.disconnect();
			unsubscribe();
			releaseAssets();
		},
	};
}
