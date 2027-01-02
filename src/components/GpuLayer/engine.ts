// Imports
// ------------
import { getBulge } from '@parts/ProfileReveal/Settings/store';
import { DRAWN_EVENT } from '@utils/announceDrawn';
import { frameStep } from '@utils/frameClock';
import { observeScenePause } from '@utils/observeScenePause';
import { gsap } from 'gsap';
import { type Colour, coverUv, px, toColour, toInset, toRadius, toRings, toTextCopy, toWave } from './css';
import { createPictures } from './pictures';
import { cellsAlong, LAYER_SHADER, verticesIn } from './shaders';
import { selectedBoxes } from './text';
import { isBitmap, type LayerNode, LIVE, levelOf, readTree } from './tree';

// Constants
// ------------
// NOTE • The bulge's own numbers are settings (ProfileReveal/Settings/store.ts, tuned at ?modalSettings):
// how far its centre comes towards the viewer (0 is the screen, 1 their eye) per px/ms of scroll speed, up
// to a limit, and the spring that carries it there and back.
// A bouncy spring overshoots; past this it would reach the viewer's eye
const FURTHEST = 0.8;
const LONGEST_STEP = 1 / 30;
const AT_REST = 1e-4;

const MAX_RATIO = 2;
// Elements further than this (px) from the screen are skipped, along with what is inside them
const FAR = 300;
const FLOATS_PER_ITEM = 48;
const LAYER_FLOATS = 12;
// Room for what isn't an element of its own: shadows, selected lines, the focus ring
const SPARE_ITEMS = 128;
const NOWHERE = 1e5;
const CLEAR: Colour = [0, 0, 0, 0];
const WHITE: Colour = [1, 1, 1, 1];
const WHOLE = [0, 0, 1, 1];
const MIRRORED = [1, 0, -1, 1];
const NO_BORDER = [0, 0, 0, 0];

// Types
// ------------
// NOTE • TypeScript's DOM types have WebGPU's interfaces but not these globals yet
declare const GPUBufferUsage: Record<'UNIFORM' | 'STORAGE' | 'COPY_DST', number>;
declare const GPUShaderStage: Record<'VERTEX' | 'FRAGMENT', number>;

// Left, top, right, bottom
type Edges = [number, number, number, number];

// What an element passes down to the ones inside it
interface Scope {
	opacity: number;
	clip: Edges;
	round: Edges;
	roundRadius: number;
	isLighten: boolean;
	isMoved: boolean;
	turn: DOMMatrix | null;
}

interface Look {
	place: DOMMatrix | [x: number, y: number];
	width: number;
	height: number;
	group: GPUBindGroup;
	colour?: Colour;
	uv?: number[];
	radius?: number;
	border?: number[];
	borderColour?: Colour;
	opacity?: number;
	title?: { fill: number; hover: number; unfilled: number };
}

interface Dome {
	leftFall: number;
	roundness: number;
	peakX: number;
	peakY: number;
}

interface Draw {
	group: GPUBindGroup;
	isLighten: boolean;
	vertices: number;
}

// Helpers
// ------------
// One GPU device for the whole page, whatever the number of canvases
let shared: Promise<GPUDevice> | undefined;
const getDevice = () => {
	shared ??= (async () => {
		const adapter = await navigator.gpu.requestAdapter();
		if (!adapter) throw new Error('No WebGPU adapter');
		const device = await adapter.requestDevice();
		void device.lost.then(() => {
			shared = undefined;
		});
		return device;
	})();
	shared.catch(() => {
		shared = undefined;
	});
	return shared;
};

// The shader's dome, from -1 to 1 across the panel
const domeAt = (x: number, y: number, { leftFall, roundness, peakX, peakY }: Dome) => {
	const slope = (at: number, peak: number) => (Math.abs(at - peak) / (at > peak ? 1 - peak : 1 + peak)) ** roundness;
	return Math.max(0, 1 - (x > peakX ? 1 : leftFall) * slope(x, peakX)) * Math.max(0, 1 - slope(y, peakY));
};

const overlap = (one: Edges, other: Edges): Edges => [
	Math.max(one[0], other[0]),
	Math.max(one[1], other[1]),
	Math.min(one[2], other[2]),
	Math.min(one[3], other[3]),
];
const isEmpty = ([left, top, right, bottom]: Edges) => right <= left || bottom <= top;

// A ::before or ::after has no box to measure: its styles place it inside its element's
const pseudoBox = (css: CSSStyleDeclaration, parent: DOMRect) => {
	const { a, d, e, f } = new DOMMatrixReadOnly(css.transform);
	const [originX, originY] = css.transformOrigin.split(' ').map(px);
	return new DOMRect(
		parent.left + px(css.left) + originX - originX * a + e,
		parent.top + px(css.top) + originY - originY * d + f,
		px(css.width) * a,
		px(css.height) * d
	);
};

// Exports
// ------------
// `cover` is what the panel is uncovered from under, as its clip-path wipes back from the right
export async function createLayer(
	canvas: HTMLCanvasElement,
	panel: HTMLElement,
	closed: AbortSignal,
	cover?: HTMLElement | null
) {
	// The side panel holds the profile and a project, one of them hidden
	const root = panel.querySelector<HTMLElement>(':not([hidden]) > [data-gpu-root]');
	const holder = canvas.parentElement;
	const context = canvas.getContext('webgpu') as unknown as GPUCanvasContext | null;
	if (!root || !holder || !context) throw new Error('No content or WebGPU canvas');
	// Stops the layer: when the panel closes, or if the GPU fails
	const controller = new AbortController();
	const { signal } = controller;
	closed.addEventListener('abort', () => controller.abort(), { once: true });
	if (closed.aborted) return;
	const [device] = await Promise.all([getDevice(), document.fonts.ready]);
	if (signal.aborted) return;

	// SECTION • GPU set-up
	const format = navigator.gpu.getPreferredCanvasFormat();
	context.configure({ device, format, alphaMode: 'premultiplied' });

	const both = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
	const layerLayout = device.createBindGroupLayout({
		entries: [
			{ binding: 0, visibility: both, buffer: { type: 'uniform' } },
			{ binding: 1, visibility: both, buffer: { type: 'read-only-storage' } },
			{ binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
		],
	});
	const artLayout = device.createBindGroupLayout({
		entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }],
	});
	const layout = device.createPipelineLayout({ bindGroupLayouts: [layerLayout, artLayout] });
	const module = device.createShaderModule({ code: LAYER_SHADER });
	const createPipeline = (blend: GPUBlendComponent) =>
		device.createRenderPipelineAsync({
			layout,
			vertex: { module },
			fragment: { module, targets: [{ format, blend: { color: blend, alpha: blend } }] },
		});
	const [over, lighten] = await Promise.all([
		createPipeline({ srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }),
		// mix-blend-mode: lighten, over an opaque background
		createPipeline({ operation: 'max', srcFactor: 'one', dstFactor: 'one' }),
	]);
	if (signal.aborted) return;

	const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
	const layerBuffer = device.createBuffer({
		size: LAYER_FLOATS * 4,
		usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
	});
	let isDirty = true;
	const pictures = createPictures(
		device,
		artLayout,
		sampler,
		canvas,
		() => {
			isDirty = true;
		},
		signal
	);

	// SECTION • What the panel paints
	let tree: LayerNode;
	let nodes = new Map<Element, LayerNode>();
	let itemData = new Float32Array(0);
	let previousData = new Float32Array(0);
	let itemBuffer: GPUBuffer | undefined;
	let layerGroup: GPUBindGroup;
	let isOutdated = true;
	let isLive = false;
	let floating: HTMLElement[] = [];

	// The HTML turns see-through, all but what the browser has to draw and the elements around it
	const hidden = new Set<HTMLElement>();
	const hide = (element: HTMLElement) => {
		if (element.matches(LIVE)) return;
		hidden.add(element);
		if (element.querySelector(LIVE)) {
			element.style.background = 'transparent';
			for (const child of element.children) hide(child as HTMLElement);
		} else element.style.opacity = '0';
	};

	const sizes = new ResizeObserver(entries => {
		for (const { target } of entries) {
			const node = nodes.get(target);
			if (node) node.picture.isStale = true;
		}
	});

	const forget = ({ element, art, picture }: LayerNode) => {
		sizes.unobserve(element);
		// Photos share their textures
		if (art !== 'photo') picture.texture?.destroy();
	};

	const readPanel = () => {
		isOutdated = false;
		const known = nodes;
		({ tree, nodes } = readTree(root, known));
		for (const [element, node] of known) if (nodes.get(element) !== node) forget(node);
		for (const [element, node] of nodes) {
			if (known.get(element) === node) continue;
			const { art } = node;
			if (isBitmap(node)) sizes.observe(element);
			if (art === 'photo' && (element as HTMLImageElement).complete) void pictures.showPhoto(node);
		}
		floating = Array.from(panel.querySelectorAll<HTMLElement>(`[data-gpu-float], ${LIVE}`));
		if (isLive) hide(root);

		const capacity = (nodes.size * 2 + SPARE_ITEMS) * FLOATS_PER_ITEM;
		if (capacity <= itemData.length) return;
		itemData = new Float32Array(capacity);
		previousData = new Float32Array(capacity);
		itemBuffer?.destroy();
		itemBuffer = device.createBuffer({
			size: itemData.byteLength,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
		});
		layerGroup = device.createBindGroup({
			layout: layerLayout,
			entries: [
				{ binding: 0, resource: { buffer: layerBuffer } },
				{ binding: 1, resource: { buffer: itemBuffer } },
				{ binding: 2, resource: sampler },
			],
		});
	};

	const changes = new MutationObserver(records => {
		for (const { type, target } of records) {
			const node = type === 'characterData' && target.parentElement && nodes.get(target.parentElement);
			if (node) node.picture.isStale = true;
			else isOutdated = true;
		}
	});
	changes.observe(root, {
		subtree: true,
		childList: true,
		characterData: true,
		attributes: true,
		attributeFilter: ['data-state', 'data-reveal-pending', 'hidden'],
	});

	// A live scene's pixels only last until the browser shows them, so they are copied as it draws
	root.addEventListener(
		DRAWN_EVENT,
		({ target }) => {
			const node = nodes.get(target as Element);
			if (node) pictures.copyCanvas(node);
		},
		{ signal }
	);
	// `load` fires again when a resize picks another file
	root.addEventListener(
		'load',
		({ target }) => {
			const node = nodes.get(target as Element);
			if (node?.art === 'photo') void pictures.showPhoto(node);
		},
		{ capture: true, signal }
	);

	// SECTION • Canvas size
	// 0 until the canvas has its size
	let ratio = 0;
	const resize = new ResizeObserver(() => {
		ratio = Math.min(window.devicePixelRatio || 1, MAX_RATIO);
		canvas.width = Math.round(holder.clientWidth * ratio);
		canvas.height = Math.round(holder.clientHeight * ratio);
		// Whole pixels, or the browser stretches the canvas a hair and softens it
		canvas.style.width = `${canvas.width / ratio}px`;
		canvas.style.height = `${canvas.height / ratio}px`;
		for (const node of nodes.values()) if (isBitmap(node)) node.picture.isStale = true;
		isDirty = true;
	});
	resize.observe(holder);

	// SECTION • Bulge
	let bulge = 0;
	let bulgeSpeed = 0;
	let lastTop: number | undefined;
	// `top` is where the content starts on the canvas, whatever it is that scrolls it
	const stepBulge = (
		top: number,
		{ bulgeMax, bulgePerSpeed, bulgeStiffness, bulgeDamping, bulgeHold }: ReturnType<typeof getBulge>
	) => {
		const elapsed = frameStep();
		const speed = elapsed ? Math.abs(top - (lastTop ?? top)) / elapsed : 0;
		lastTop = top;

		const height = Math.abs(bulgeMax);
		const target = Math.sign(bulgeMax) * (bulgeHold ? height : Math.min(speed * bulgePerSpeed, height));
		const step = Math.min(elapsed / 1000, LONGEST_STEP);
		bulgeSpeed += ((target - bulge) * bulgeStiffness - bulgeSpeed * bulgeDamping) * step;
		bulge = Math.min(FURTHEST, Math.max(-FURTHEST, bulge + bulgeSpeed * step));
		if (!target && Math.abs(bulge) < AT_REST && Math.abs(bulgeSpeed) < AT_REST) bulge = bulgeSpeed = 0;
	};

	// The close button stays with the browser (it blurs what is behind it on phones), as does what only the
	// browser can draw. They move to where the dome puts them, without bending.
	const moveFloating = (element: HTMLElement, home: DOMRect, dome: Dome) => {
		if (element.style.scale) element.style.scale = element.style.translate = '';
		if (!bulge) return;
		const box = element.getBoundingClientRect();
		const x = ((box.left + box.width / 2 - home.left) / home.width) * 2 - 1;
		const y = ((box.top + box.height / 2 - home.top) / home.height) * 2 - 1;
		const scale = 1 / (1 - bulge * domeAt(x, y, dome));
		const push = (scale - 1) / 2;
		element.style.scale = String(scale);
		element.style.translate = `${x * home.width * push}px ${y * home.height * push}px`;
	};

	// SECTION • Painting
	const sheet = toColour(getComputedStyle(panel).backgroundColor);
	const highlight = toColour('Highlight');
	const panelCss = getComputedStyle(panel);
	let home = new DOMRect();
	let page = new DOMRect();
	let draws: Draw[] = [];
	// Something on screen has no bitmap yet
	let isMissing = false;

	const snap = (value: number) => Math.round(value * ratio) / ratio;
	const toEdges = (box: DOMRect, isMoved: boolean): Edges => {
		const edges: Edges = [box.left - home.left, box.top - home.top, box.right - home.left, box.bottom - home.top];
		return isMoved ? edges : (edges.map(snap) as Edges);
	};

	const emit = (look: Look, scope: Scope) => {
		const { place, width, height, group, uv = WHOLE, colour = WHITE, radius = 0, title } = look;
		if (width <= 0 || height <= 0) return;
		if (
			Array.isArray(place) &&
			isEmpty(overlap(scope.clip, [place[0], place[1], place[0] + width, place[1] + height]))
		)
			return;
		const start = draws.length * FLOATS_PER_ITEM;
		if (start >= itemData.length) return;
		const matrix = Array.isArray(place)
			? [1, 0, 0, 0, 0, 1, 0, 0, place[0], place[1], 1, 0]
			: [
					...[place.m11, place.m12, place.m14, 0],
					...[place.m21, place.m22, place.m24, 0],
					...[place.m41, place.m42, place.m44, 0],
				];
		// One cell is enough while the panel is flat
		const columns = bulge ? cellsAlong(width) : 1;
		const rows = bulge ? cellsAlong(height) : 1;
		itemData.set(matrix, start);
		itemData.set(uv, start + 12);
		itemData.set(scope.clip, start + 16);
		itemData.set(scope.round, start + 20);
		itemData.set(colour, start + 24);
		itemData.set(look.border ?? NO_BORDER, start + 28);
		itemData.set(look.borderColour ?? CLEAR, start + 32);
		itemData.set([width, height, radius, scope.roundRadius], start + 36);
		itemData.set(
			[look.opacity ?? scope.opacity, title?.fill ?? 0, title?.hover ?? -NOWHERE, title ? 1 : 0],
			start + 40
		);
		itemData.set([columns, rows, title?.unfilled ?? 0, 0], start + 44);
		draws.push({ group, isLighten: scope.isLighten, vertices: verticesIn(columns, rows) });
	};

	const paintBox = ({ css, border }: LayerNode, edges: Edges, scope: Scope) => {
		const [left, top, right, bottom] = edges;
		const width = right - left;
		const height = bottom - top;
		const radius = toRadius(css.borderTopLeftRadius, width, height);
		for (const { colour, spread } of toRings(css.boxShadow))
			emit(
				{
					place: [left - spread, top - spread],
					width: width + spread * 2,
					height: height + spread * 2,
					group: pictures.plain,
					colour: toColour(colour),
					radius: radius + spread,
				},
				scope
			);

		const hasBorder = border.some(Boolean);
		// A plain colour is cut to the screen, so a section thousands of px tall costs one screen's cells
		const shown = radius || hasBorder ? edges : overlap(edges, [left, 0, right, home.height]);
		emit(
			{
				place: [shown[0], shown[1]],
				width: shown[2] - shown[0],
				height: shown[3] - shown[1],
				group: pictures.plain,
				colour: toColour(css.backgroundColor),
				radius,
				border,
				borderColour: hasBorder ? toColour(css.borderBottomColor) : CLEAR,
			},
			scope
		);
		const gradient = css.backgroundImage === 'none' ? null : pictures.gradientFor(css.backgroundImage, height);
		if (gradient) emit({ place: [left, top], width, height, group: gradient, radius }, scope);
	};

	const paintArt = (node: LayerNode, box: DOMRect, edges: Edges, scope: Scope) => {
		const { element, css, art, picture } = node;
		const isPainted = isBitmap(node);
		if (isPainted && picture.isStale) pictures.paintBitmap(node, page, ratio);
		if (art === 'video') pictures.copyVideo(node);
		const group = picture.bindGroup;
		if (!group) {
			isMissing ||= isPainted || (element instanceof HTMLImageElement && !element.complete);
			return;
		}

		if (isPainted) {
			const { offset, size } = picture;
			const selection = document.getSelection();
			if (art === 'text' && selection?.rangeCount && !selection.isCollapsed)
				for (const line of selectedBoxes(element, selection)) {
					const [left, top, right, bottom] = toEdges(line, scope.isMoved);
					emit(
						{
							place: [left, top],
							width: right - left,
							height: bottom - top,
							group: pictures.plain,
							colour: highlight,
						},
						scope
					);
				}
			const look: Look = {
				place: [box.left - home.left + offset.x, box.top - home.top + offset.y],
				...size,
				group,
			};
			if (art === 'text' || art === 'title') look.colour = toColour(css.color);
			if (art === 'vector' && node.isMirrored) look.uv = MIRRORED;
			const lit = art === 'title' ? css : node.wave;
			const wave = lit?.backgroundClip === 'text' && toWave(lit.backgroundImage);
			if (wave) {
				const unfilled = toColour(wave.dim)[3];
				const halfway = (1 + unfilled) / 2;
				look.colour = wave.accent ? toColour(wave.accent) : [halfway, halfway, halfway, halfway];
				look.title = {
					fill: wave.fill,
					hover: css.maskImage === 'none' ? -NOWHERE : px(css.getPropertyValue('--hover-fill')),
					unfilled,
				};
			}
			const copy = art === 'text' && css.textShadow !== 'none' && toTextCopy(css.textShadow);
			if (copy) {
				const place: [number, number] = [
					box.left - home.left + offset.x,
					box.top - home.top + offset.y + copy.drop,
				];
				emit({ ...look, place, colour: toColour(copy.colour) }, scope);
			}
			emit(look, scope);
			return;
		}

		let uv = WHOLE;
		if (css.objectFit === 'cover') {
			if (element instanceof HTMLImageElement)
				uv = coverUv(css, box, element.naturalWidth, element.naturalHeight);
			if (element instanceof HTMLVideoElement) uv = coverUv(css, box, element.videoWidth, element.videoHeight);
		}
		if (scope.turn) {
			const place = scope.turn.translate(px(css.left), px(css.top));
			emit({ place, width: px(css.width), height: px(css.height), group, uv }, scope);
			return;
		}
		const [left, top, right, bottom] = edges;
		const width = right - left;
		const height = bottom - top;
		const radius = toRadius(css.borderTopLeftRadius, width, height);
		emit({ place: [left, top], width, height, group, uv, radius }, scope);
	};

	const paint = (node: LayerNode, outer: Scope, parent: DOMRect) => {
		const { element, css, border } = node;
		if (!node.pseudo && !element.checkVisibility({ visibilityProperty: true })) return;
		// What the layer hid is see-through only as HTML
		const opacity = hidden.has(element) && !node.pseudo ? outer.opacity : outer.opacity * Number(css.opacity);
		if (!opacity) return;
		const box = node.pseudo ? pseudoBox(css, parent) : element.getBoundingClientRect();
		if (box.height && (box.bottom < home.top - FAR || box.top > home.bottom + FAR)) return;

		const scope: Scope = {
			...outer,
			opacity,
			isLighten: outer.isLighten || node.isLighten,
			// Not the content as a whole: a project page scrolls it with a transform
			isMoved: outer.isMoved || (node.isMoved && node !== tree),
		};
		const edges = toEdges(box, scope.isMoved);
		if (node.isTurned && element.offsetParent) {
			// Turned about its centre, from where its layout puts it
			const holder = element.offsetParent.getBoundingClientRect();
			const width = px(css.width) / 2;
			const height = px(css.height) / 2;
			scope.turn = new DOMMatrix()
				.translate(holder.left - home.left + px(css.left) + width, holder.top - home.top + px(css.top) + height)
				.multiply(new DOMMatrix(css.transform))
				.translate(-width, -height);
		}
		const cut = node.isCut && toInset(css.clipPath, edges[2] - edges[0], edges[3] - edges[1]);
		if (cut) {
			scope.round = [edges[0] + cut.left, edges[1] + cut.top, edges[2] - cut.right, edges[3] - cut.bottom];
			scope.roundRadius = cut.radius;
			scope.clip = overlap(scope.clip, scope.round);
			if (isEmpty(scope.clip)) return;
		}
		if (node.hasBox) paintBox(node, edges, scope);
		if (node.clips) {
			const inner: Edges = [
				edges[0] + border[3],
				edges[1] + border[0],
				edges[2] - border[1],
				edges[3] - border[2],
			];
			scope.clip = overlap(scope.clip, inner);
			if (isEmpty(scope.clip)) return;
			const radius = toRadius(css.borderTopLeftRadius, edges[2] - edges[0], edges[3] - edges[1]);
			if (radius && !cut) {
				scope.round = inner;
				scope.roundRadius = Math.max(0, radius - border[0]);
			}
		}
		if (node.art) paintArt(node, box, edges, scope);
		if (node.hasVideos) {
			for (const child of node.children) child.level = levelOf(child.css);
			node.children.sort((one, other) => one.level - other.level);
		}
		for (const child of node.children) paint(child, scope, box);
	};

	// The browser's focus ring is hidden with the HTML
	const paintFocus = (scope: Scope) => {
		const focused = document.activeElement as HTMLElement | null;
		if (!focused || !root.contains(focused) || !focused.matches(':focus-visible')) return;
		const css = getComputedStyle(focused);
		const thickness = css.outlineStyle === 'none' ? 0 : px(css.outlineWidth);
		if (!thickness) return;
		const reach = px(css.outlineOffset) + thickness;
		const [left, top, right, bottom] = toEdges(focused.getBoundingClientRect(), false);
		const isPlain = css.transform === 'none';
		const width = isPlain ? right - left : focused.offsetWidth;
		const height = isPlain ? bottom - top : focused.offsetHeight;
		const radius = toRadius(css.borderTopLeftRadius, width, height);
		// Turned with its element, about the centre
		const place = new DOMMatrix(css.transform);
		place.e = (left + right) / 2;
		place.f = (top + bottom) / 2;

		let { clip } = scope;
		for (let holder = focused.parentElement; holder && holder !== root; holder = holder.parentElement)
			if (getComputedStyle(holder).overflowX !== 'visible')
				clip = overlap(clip, toEdges(holder.getBoundingClientRect(), false));
		emit(
			{
				place: place.translate(-width / 2 - reach, -height / 2 - reach),
				width: width + reach * 2,
				height: height + reach * 2,
				group: pictures.plain,
				colour: CLEAR,
				radius: radius && Math.max(0, radius + reach),
				border: [thickness, thickness, thickness, thickness],
				borderColour: toColour(css.outlineColor),
			},
			{ ...scope, clip }
		);
	};

	// SECTION • Frame loop
	const layerData = new Float32Array(LAYER_FLOATS);
	let drawnItems = 0;
	let isPaused = false;
	// A project's own page stays as it is while the side panel is open over it
	const stopWatchingPause = observeScenePause(canvas, paused => {
		isPaused = paused;
	});

	const update = () => {
		if (signal.aborted || isPaused) return;
		const frame = canvas.getBoundingClientRect();
		if (!frame.width || !ratio) return;
		if (isOutdated) readPanel();

		// Where the open panel sits: the canvas's right-hand side
		const box = panel.getBoundingClientRect();
		const { width } = box;
		home = new DOMRect(frame.right - width, frame.top, width, frame.height);
		page = root.getBoundingClientRect();
		const settings = getBulge();
		stepBulge(page.top - frame.top, settings);
		const dome: Dome = {
			// The left edge bows out over the page. On a screen the panel fills it stays put, or the bulge
			// would push content off the side.
			leftFall: home.left > 0 ? 1 - settings.bulgeEdge / 100 : 1,
			roundness: settings.bulgeRoundness,
			peakX: settings.bulgeX / 100,
			peakY: settings.bulgeY / 100,
		};
		for (const element of floating) moveFloating(element, home, dome);

		// The panel's own box, cut by the clip-path that wipes it open and closed, or by its cover's
		const wiped = panelCss.clipPath.match(/([\d.]+)%\)$/);
		const uncovered = cover?.style.clipPath.match(/ ([\d.]+)px/);
		const left = Math.max(
			box.left - home.left + (box.width * Number(wiped?.[1] ?? 0)) / 100,
			uncovered ? width - Number(uncovered[1]) : -NOWHERE
		);
		const clip: Edges = [left, box.top - home.top, box.right - home.left, box.bottom - home.top];
		const scope: Scope = {
			opacity: 1,
			clip,
			round: [-NOWHERE, -NOWHERE, NOWHERE, NOWHERE],
			roundRadius: 0,
			isLighten: false,
			isMoved: false,
			turn: null,
		};

		const previousDraws = draws;
		draws = [];
		isMissing = false;
		if (!isEmpty(clip)) {
			emit({ place: [0, 0], width, height: home.height, group: pictures.plain, colour: sheet }, scope);
			paint(tree, scope, box);
			paintFocus(scope);
		}
		// Off screen, one bitmap a frame until all are ready: measuring a paragraph's lines is slow
		for (const node of nodes.values()) {
			if (!node.picture.isStale) continue;
			pictures.paintBitmap(node, page, ratio);
			break;
		}

		// Everything on screen is ready: the canvas takes over from the HTML, in one go
		if (!isLive && !isMissing) {
			isLive = true;
			isDirty = true;
			hide(root);
			panel.style.background = 'transparent';
		}
		if (!isLive) return;

		// Nothing moved: leave the last frame up
		const used = draws.length * FLOATS_PER_ITEM;
		const layer = [
			...[frame.width, frame.height, ratio, bulge],
			...[snap(home.left - frame.left), 0, width, home.height],
			...[dome.leftFall, dome.roundness, dome.peakX, dome.peakY],
		];
		const isSame =
			!isDirty &&
			layer.every((value, index) => layerData[index] === Math.fround(value)) &&
			drawnItems === draws.length &&
			draws.every(({ group }, index) => group === previousDraws[index]?.group) &&
			itemData.subarray(0, used).every((value, index) => value === previousData[index]);
		if (isSame) return;
		isDirty = false;
		drawnItems = draws.length;
		previousData.set(itemData.subarray(0, used));

		layerData.set(layer);
		device.queue.writeBuffer(layerBuffer, 0, layerData);
		if (itemBuffer) device.queue.writeBuffer(itemBuffer, 0, itemData, 0, used);

		const encoder = device.createCommandEncoder();
		const pass = encoder.beginRenderPass({
			colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
		});
		pass.setPipeline(over);
		pass.setBindGroup(0, layerGroup);
		let isLighten = false;
		for (const [index, draw] of draws.entries()) {
			if (draw.isLighten !== isLighten) {
				isLighten = draw.isLighten;
				pass.setPipeline(isLighten ? lighten : over);
			}
			pass.setBindGroup(1, draw.group);
			pass.draw(draw.vertices, 1, 0, index);
		}
		pass.end();
		device.queue.submit([encoder.finish()]);
	};

	// SECTION • Clean-up: the HTML shows again
	const destroy = () => {
		gsap.ticker.remove(tick);
		resize.disconnect();
		sizes.disconnect();
		changes.disconnect();
		stopWatchingPause();
		for (const element of hidden) element.style.opacity = element.style.background = '';
		panel.style.background = '';
		for (const element of floating) element.style.scale = element.style.translate = '';
		for (const node of nodes.values()) forget(node);
		pictures.destroy();
		layerBuffer.destroy();
		itemBuffer?.destroy();
		context.unconfigure();
	};

	// A microtask, so it runs once every other ticker callback has: Lenis, the scrubs, the live scenes and
	// anything that joined later. It draws what they left, in the same frame.
	const tick = () =>
		queueMicrotask(() => {
			try {
				update();
			} catch (error) {
				console.warn('GpuLayer: showing the HTML instead', error);
				controller.abort();
			}
		});
	gsap.ticker.add(tick);

	signal.addEventListener('abort', destroy, { once: true });
	void device.lost.then(() => controller.abort());
}
