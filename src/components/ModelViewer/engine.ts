// Model viewer engine
// ------------
// NOTE • Only ever loaded by a dynamic import() when a visitor presses "View in
// 3D", so three.js and its loaders stay out of every page's bundle. Draws on
// GSAP's shared ticker (no second rAF loop) and only while on screen.
//
// Compressed geometry: meshopt decodes inline; Draco fetches its decoder from
// public/draco (copied from three/examples/jsm/libs/draco/gltf — refresh it
// when three is upgraded) only when a model actually uses it. Both compile
// WebAssembly, which is why the CSP allows 'wasm-unsafe-eval' and blob: workers.

// Imports
// ------------
import { announceDrawn } from '@utils/announceDrawn';
import { frameStep } from '@utils/frameClock';
import gsap from 'gsap';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Types
// ------------
export interface ModelViewer {
	setRotating: (isRotating: boolean) => void;
	dispose: () => void;
}

interface Options {
	// 0–1 as the file downloads, or null when the server doesn't send its size
	onProgress: (progress: number | null) => void;
	isRotating: boolean;
	signal: AbortSignal;
}

// Constants
// ------------
// Vertical camera field of view, in degrees
const FIELD_OF_VIEW = 30;
// NOTE • Breathing room round the model's bounding sphere — larger sits the model
// smaller in the frame (1.55 leaves a round coin at about 45% of the height)
const FRAME_PADDING = 1.55;
// A little above the model, looking slightly down
const VIEW_ELEVATION = THREE.MathUtils.degToRad(12);
// NOTE • OrbitControls' speed 2 is one turn per 30s; 3 is one per 20s
const AUTO_ROTATE_SPEED = 3;
// Seconds after a drag before the model starts turning on its own again
const RESUME_AFTER = 1.5;
// How far a drag may tilt the model above and below its starting angle
const TILT_UP = THREE.MathUtils.degToRad(28);
const TILT_DOWN = THREE.MathUtils.degToRad(18);
// Caps render resolution on high-density screens
const MAX_PIXEL_RATIO = 2;

// Public path the Draco decoder files are served from
const DRACO_DECODER = '/draco/';

// The camera pose as last drawn: position (x, y, z), then quaternion (x, y, z, w)
const POSE_LENGTH = 7;
const QUATERNION_OFFSET = 3;

// Helpers
// ------------
// Frees GPU memory (geometry, materials and their textures) for every mesh under root
const disposeObject = (root: THREE.Object3D) =>
	root.traverse(node => {
		if (!(node instanceof THREE.Mesh)) return;
		node.geometry.dispose();
		for (const material of [node.material].flat() as THREE.Material[]) {
			for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
			material.dispose();
		}
	});

// NOTE • Fits the bounding sphere inside whichever field of view is tighter,
// so a portrait block doesn't crop a wide model
const distanceFor = (radius: number, aspect: number) => {
	const vertical = THREE.MathUtils.degToRad(FIELD_OF_VIEW) / 2;
	const horizontal = Math.atan(Math.tan(vertical) * aspect);
	return (radius * FRAME_PADDING) / Math.sin(Math.min(vertical, horizontal));
};

// Exports
// ------------
// Loads the model, sets up the renderer, camera and orbit controls, and returns handles to
// toggle auto-rotation and dispose everything. Rejects with the signal's reason (having freed what
// it made) if aborted while the model loads or its shaders compile.
export const createModelViewer = async (
	canvas: HTMLCanvasElement,
	url: string,
	{ onProgress, isRotating, signal }: Options
): Promise<ModelViewer> => {
	// Load
	const draco = new DRACOLoader().setDecoderPath(DRACO_DECODER);
	const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(draco);
	const gltf = await loader
		.loadAsync(url, event => onProgress(event.lengthComputable ? event.loaded / event.total : null))
		// NOTE • The decoder's workers are only needed while the file is parsed
		.finally(() => draco.dispose());

	if (signal.aborted) {
		disposeObject(gltf.scene);
		throw signal.reason;
	}

	// Scene
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
	renderer.toneMapping = THREE.NeutralToneMapping;
	const scene = new THREE.Scene();
	// NOTE • A procedural studio for image-based lighting — no HDR file to fetch
	const pmrem = new THREE.PMREMGenerator(renderer);
	const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
	scene.environment = environment;

	// Model, centred on the origin
	const model = gltf.scene;
	const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
	model.position.sub(sphere.center);
	scene.add(model);

	// Camera and controls
	const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, sphere.radius / 100, sphere.radius * 100);
	const controls = new OrbitControls(camera, canvas);
	controls.enableDamping = true;
	controls.enableZoom = false;
	controls.enablePan = false;
	controls.autoRotate = isRotating;
	controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
	controls.minPolarAngle = Math.PI / 2 - VIEW_ELEVATION - TILT_UP;
	controls.maxPolarAngle = Math.PI / 2 - VIEW_ELEVATION + TILT_DOWN;
	// NOTE • OrbitControls blocks all touch scrolling; let vertical swipes scroll
	// the page past the block, so only sideways drags turn the model
	canvas.style.touchAction = 'pan-y';
	// NOTE • OrbitControls writes an inline cursor, which would beat the stylesheet's
	canvas.style.removeProperty('cursor');

	// Drag pauses auto-rotation; it resumes RESUME_AFTER seconds after release if still wanted
	let wantsRotation = isRotating;
	let resumeCall: gsap.core.Tween | null = null;
	const onDragStart = () => {
		resumeCall?.kill();
		controls.autoRotate = false;
	};
	const onDragEnd = () => {
		resumeCall = gsap.delayedCall(RESUME_AFTER, () => {
			controls.autoRotate = wantsRotation;
		});
	};
	controls.addEventListener('start', onDragStart);
	controls.addEventListener('end', onDragEnd);

	// Frees the controls and everything on the GPU
	const release = () => {
		resumeCall?.kill();
		controls.removeEventListener('start', onDragStart);
		controls.removeEventListener('end', onDragEnd);
		controls.dispose();
		disposeObject(model);
		environment.dispose();
		pmrem.dispose();
		renderer.dispose();
	};

	// NOTE • Why: the first render would otherwise compile the model's PBR programs right
	// after the click, blocking the page for hundreds of ms on a cold shader cache. This
	// compiles the same programs in parallel (KHR_parallel_shader_compile), so the first
	// render below finds them ready. Until then the poster shows, as it did while blocked.
	// A context lost mid-compile (and not restored) never settles it, so teardown or a loss
	// ends the wait too.
	const waiting = new AbortController();
	await Promise.race([
		renderer.compileAsync(scene, camera),
		new Promise<void>(resolve => {
			if (signal.aborted) return resolve();
			signal.addEventListener('abort', () => resolve(), { once: true, signal: waiting.signal });
			canvas.addEventListener('webglcontextlost', () => resolve(), { once: true, signal: waiting.signal });
		}),
	]);
	waiting.abort();
	if (signal.aborted) {
		release();
		throw signal.reason;
	}

	// Drawing
	// NOTE • Why: the model and its lighting never change, so a frame only differs when the
	// camera moved (auto-rotation, a drag or its damping) or the canvas was resized. Re-drawing
	// an unchanged pose gave the identical image every frame. The damping comes to rest on an
	// exact pose, so a paused model stops drawing a few seconds after its last drag.
	const drawnPose = Array.from({ length: POSE_LENGTH }, () => Number.NaN);
	let needsRender = true;
	const render = () => {
		needsRender = false;
		renderer.render(scene, camera);
		announceDrawn(canvas);
		camera.position.toArray(drawnPose);
		camera.quaternion.toArray(drawnPose, QUATERNION_OFFSET);
	};
	const cameraMoved = () => {
		const { position, quaternion } = camera;
		return (
			position.x !== drawnPose[0] ||
			position.y !== drawnPose[1] ||
			position.z !== drawnPose[2] ||
			quaternion.x !== drawnPose[3] ||
			quaternion.y !== drawnPose[4] ||
			quaternion.z !== drawnPose[5] ||
			quaternion.w !== drawnPose[6]
		);
	};
	// A restored context comes back blank
	const onContextRestored = () => {
		needsRender = true;
	};
	canvas.addEventListener('webglcontextrestored', onContextRestored);

	// Sizing
	// NOTE • Keeps the camera's direction, re-fitting its distance to the new shape
	const resize = () => {
		const { clientWidth: width, clientHeight: height } = canvas;
		if (!width || !height) return;
		renderer.setSize(width, height, false);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		const distance = distanceFor(sphere.radius, camera.aspect);
		const direction = camera.position.lengthSq()
			? camera.position.clone().normalize()
			: new THREE.Vector3(0, Math.sin(VIEW_ELEVATION), Math.cos(VIEW_ELEVATION));
		camera.position.copy(direction.multiplyScalar(distance));
		controls.update();
		// A resized canvas is cleared, and the projection changed
		needsRender = true;
	};

	// Frame loop
	// NOTE • Steps by the vsync interval (see src/utils/frameClock.ts) so auto-rotation turns
	// evenly; GSAP's own delta is whole milliseconds. Its delta covers a run's first frame.
	const tick = (_time: number, deltaTime: number) => {
		controls.update((frameStep() || deltaTime) / 1000);
		if (needsRender || cameraMoved()) render();
	};

	// Only ticks while the canvas is on screen; coming back on screen draws afresh
	let isTicking = false;
	const setTicking = (shouldTick: boolean) => {
		if (shouldTick === isTicking) return;
		if (shouldTick) {
			needsRender = true;
			gsap.ticker.add(tick);
		} else gsap.ticker.remove(tick);
		isTicking = shouldTick;
	};

	// Observe, then draw one frame immediately so the first paint isn't blank
	const resizeObserver = new ResizeObserver(resize);
	const visibility = new IntersectionObserver(([entry]) => setTicking(Boolean(entry?.isIntersecting)));
	resizeObserver.observe(canvas);
	visibility.observe(canvas);
	resize();
	render();

	// Handle
	return {
		setRotating: next => {
			wantsRotation = next;
			resumeCall?.kill();
			controls.autoRotate = next;
		},
		dispose: () => {
			setTicking(false);
			resizeObserver.disconnect();
			visibility.disconnect();
			canvas.removeEventListener('webglcontextrestored', onContextRestored);
			release();
		},
	};
};
