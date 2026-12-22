// Imports
// ------------
import { frameStep } from '@utils/frameClock';
import { decodeTextureImage } from '@utils/webgl';
import { gsap } from 'gsap';
import { LAYER_SHADER, MESH_VERTICES, MIP_SHADER } from './shaders';
import { paintText } from './text';

// Constants
// ------------
// The bulge: how far the centre comes towards the viewer (0 is the screen, 1 their eye) per px/ms of
// scroll speed, up to a limit. The spring that carries it there and back is a little under critical
// damping, so it settles with one soft overshoot.
const BULGE_PER_SPEED = 0.08;
const MAX_BULGE = 0.25;
const SPRING_STIFFNESS = 120;
const SPRING_DAMPING = 14;
const LONGEST_STEP = 1 / 30;
const AT_REST = 1e-4;

const MAX_RATIO = 2;
// Room for glyphs that overhang their line box, as a share of the font size
const TEXT_PAD = 0.3;
// How far off screen (px) an element is still drawn, for those overhanging glyphs
const OFF_SCREEN = 40;
const NO_CLIP = 1e5;
const FLOATS_PER_ITEM = 16;
const LAYER_FLOATS = 8;
const TEXTURE_FORMAT = 'rgba8unorm';

// Every element drawn, in page order
const DRAWN = '[data-title-text], [data-type]:not(:has([data-title-text])), img';

// Types
// ------------
// NOTE • TypeScript's DOM types have WebGPU's interfaces but not these globals yet
declare const GPUBufferUsage: Record<'UNIFORM' | 'STORAGE' | 'COPY_DST', number>;
declare const GPUTextureUsage: Record<'TEXTURE_BINDING' | 'COPY_DST' | 'RENDER_ATTACHMENT', number>;

interface Item {
	element: HTMLElement;
	kind: 'title' | 'text' | 'image';
	// Ancestors that clip or fade it, nearest first
	parents: Element[];
	bindGroup: GPUBindGroup | null;
	texture: GPUTexture | null;
	// The text bitmap's box: its offset from the element's own corner, and its size (CSS px)
	offset: { x: number; y: number };
	size: { width: number; height: number };
	stale: boolean;
	hidden: boolean;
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

// The shader's dome, from -1 to 1 across the panel: 0 at its edges, 1 at the centre
const domeAt = (x: number, y: number) => Math.max(0, 1 - x * x) * Math.max(0, 1 - y * y);

// Hides an element's own pixels but keeps its layout, clicks, text selection and accessibility.
// The heading's icon needs `visibility`: its finished reveal animation overrides opacity.
const setHidden = (item: Item, hidden: boolean) => {
	const { element, kind } = item;
	item.hidden = hidden;
	if (kind === 'image') {
		element.style.opacity = hidden ? '0' : '';
		return;
	}
	element.style.setProperty('-webkit-text-fill-color', hidden ? 'transparent' : '');
	if (kind === 'title') element.style.backgroundImage = hidden ? 'none' : '';
	for (const icon of element.querySelectorAll('svg')) icon.style.visibility = hidden ? 'hidden' : '';
};

// A section heading wipes in with CSS animations; the browser draws it until they finish
const isRevealing = ({ element }: Item) => {
	const { revealTrigger, revealed } = element.dataset;
	if (!revealTrigger) return false;
	if (revealTrigger === 'view' && !revealed) return true;
	const animations = element.getAnimations({ subtree: true });
	return !animations.length || animations.some(animation => animation.playState !== 'finished');
};

// Where an object-fit: cover image sits in its box, as the part of the texture that shows
const coverUv = (image: HTMLImageElement, box: DOMRect) => {
	const scale = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight);
	const width = box.width / (image.naturalWidth * scale);
	const height = box.height / (image.naturalHeight * scale);
	const [x, y] = getComputedStyle(image)
		.objectPosition.split(' ')
		.map(part => Number.parseFloat(part) / 100);
	return [(1 - width) * x, (1 - height) * y, width, height];
};

// Exports
// ------------
export async function createLayer(canvas: HTMLCanvasElement, signal: AbortSignal) {
	const scroller = canvas.closest<HTMLElement>('#profile-panel');
	const context = canvas.getContext('webgpu') as unknown as GPUCanvasContext | null;
	if (!scroller || !context) throw new Error('No panel or WebGPU canvas');
	const [device] = await Promise.all([getDevice(), document.fonts.ready]);
	if (signal.aborted) return;

	// SECTION • GPU set-up
	const format = navigator.gpu.getPreferredCanvasFormat();
	context.configure({ device, format, alphaMode: 'premultiplied' });

	const layerModule = device.createShaderModule({ code: LAYER_SHADER });
	const mipModule = device.createShaderModule({ code: MIP_SHADER });
	const [pipeline, mipPipeline] = await Promise.all([
		device.createRenderPipelineAsync({
			layout: 'auto',
			vertex: { module: layerModule },
			fragment: {
				module: layerModule,
				targets: [
					{
						format,
						blend: {
							color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
							alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
						},
					},
				],
			},
		}),
		device.createRenderPipelineAsync({
			layout: 'auto',
			vertex: { module: mipModule },
			fragment: { module: mipModule, targets: [{ format: TEXTURE_FORMAT }] },
		}),
	]);
	if (signal.aborted) return;

	// SECTION • The elements to draw
	const items = Array.from(scroller.querySelectorAll<HTMLElement>('[data-gpu-section]')).flatMap(section =>
		Array.from(section.querySelectorAll<HTMLElement>(DRAWN), (element): Item => {
			const parents: Element[] = [];
			for (let parent = element.parentElement; parent && parent !== section; parent = parent.parentElement)
				parents.push(parent);
			return {
				element,
				kind: element.matches('img') ? 'image' : element.matches('[data-title-text]') ? 'title' : 'text',
				parents,
				bindGroup: null,
				texture: null,
				offset: { x: 0, y: 0 },
				size: { width: 0, height: 0 },
				stale: !element.matches('img'),
				hidden: false,
			};
		})
	);

	const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
	const layerBuffer = device.createBuffer({
		size: LAYER_FLOATS * 4,
		usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
	});
	const itemData = new Float32Array(Math.max(1, items.length) * FLOATS_PER_ITEM);
	const itemBuffer = device.createBuffer({
		size: itemData.byteLength,
		usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
	});
	const layerGroup = device.createBindGroup({
		layout: pipeline.getBindGroupLayout(0),
		entries: [
			{ binding: 0, resource: { buffer: layerBuffer } },
			{ binding: 1, resource: { buffer: itemBuffer } },
			{ binding: 2, resource: sampler },
		],
	});

	// The canvas resolves CSS colours, whatever way they are written
	const resolver = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
	const accent = [0, 0, 0, 1];
	if (resolver) {
		resolver.fillStyle = getComputedStyle(scroller).getPropertyValue('--brand-c1');
		resolver.fillRect(0, 0, 1, 1);
		for (const [index, value] of resolver.getImageData(0, 0, 1, 1).data.entries()) accent[index] = value / 255;
	}

	// SECTION • Textures
	// In the page (unseen) so its text takes font smoothing from CSS. macOS thickens canvas text
	// unless told not to, and the panel's own text isn't thickened.
	const createRaster = (willReadFrequently: boolean) => {
		const raster = document.createElement('canvas');
		raster.hidden = true;
		raster.style.setProperty('-webkit-font-smoothing', 'antialiased');
		canvas.after(raster);
		const raster2d = raster.getContext('2d', { willReadFrequently });
		if (!raster2d) throw new Error('No 2D canvas for text');
		return raster2d;
	};
	// Chrome draws the page's text from CPU glyphs, but very large letters as GPU shapes. The flag
	// picks the same route for each, or the strokes come out a hair different.
	const textRaster = createRaster(true);
	const titleRaster = createRaster(false);
	let ratio = 1;
	let dirty = true;

	const setTexture = (item: Item, texture: GPUTexture) => {
		item.texture = texture;
		item.bindGroup = device.createBindGroup({
			layout: pipeline.getBindGroupLayout(1),
			entries: [{ binding: 0, resource: texture.createView() }],
		});
		dirty = true;
	};

	const createTexture = (source: GPUCopyExternalImageSource, width: number, height: number, mipLevelCount = 1) => {
		const texture = device.createTexture({
			size: [width, height],
			format: TEXTURE_FORMAT,
			mipLevelCount,
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
		});
		device.queue.copyExternalImageToTexture({ source }, { texture, premultipliedAlpha: true }, [width, height]);
		return texture;
	};

	// Draws an element's text once, snapped to the canvas's own pixels so it is as sharp as the HTML
	const drawText = (item: Item, origin: DOMRect) => {
		const { element, kind } = item;
		const box = element.getBoundingClientRect();
		item.stale = false;
		if (!box.width || !box.height) return;

		const pad = kind === 'text' ? Number.parseFloat(getComputedStyle(element).fontSize) * TEXT_PAD : 0;
		const left = Math.floor((box.left - origin.left - pad) * ratio) / ratio;
		const top = Math.floor((box.top - origin.top - pad) * ratio) / ratio;
		const width = Math.ceil((box.right - origin.left + pad) * ratio) / ratio - left;
		const height = Math.ceil((box.bottom - origin.top + pad) * ratio) / ratio - top;
		const bounds = new DOMRect(left + origin.left, top + origin.top, width, height);

		setHidden(item, false);
		// The title's glyphs are see-through in CSS (its gradient fills them): draw them as a mask
		if (kind === 'title') element.style.color = '#fff';
		const raster = kind === 'title' ? titleRaster : textRaster;
		paintText(raster, element, bounds, ratio);
		if (kind === 'title') element.style.color = '';

		item.offset = { x: left - (box.left - origin.left), y: top - (box.top - origin.top) };
		item.size = { width, height };
		item.texture?.destroy();
		setTexture(item, createTexture(raster.canvas, raster.canvas.width, raster.canvas.height));
	};

	const buildMips = (texture: GPUTexture) => {
		const encoder = device.createCommandEncoder();
		for (let level = 1; level < texture.mipLevelCount; level++) {
			const pass = encoder.beginRenderPass({
				colorAttachments: [
					{
						view: texture.createView({ baseMipLevel: level, mipLevelCount: 1 }),
						loadOp: 'clear',
						storeOp: 'store',
					},
				],
			});
			pass.setPipeline(mipPipeline);
			pass.setBindGroup(
				0,
				device.createBindGroup({
					layout: mipPipeline.getBindGroupLayout(0),
					entries: [
						{ binding: 0, resource: texture.createView({ baseMipLevel: level - 1, mipLevelCount: 1 }) },
						{ binding: 1, resource: sampler },
					],
				})
			);
			pass.draw(3);
			pass.end();
		}
		device.queue.submit([encoder.finish()]);
	};

	// The About sequence repeats its portraits, so each file is decoded and uploaded once
	const photos = new Map<string, Promise<GPUTexture>>();
	const loadPhoto = (image: HTMLImageElement) => {
		const url = image.currentSrc || image.src;
		const existing = photos.get(url);
		if (existing) return existing;
		const photo = decodeTextureImage(image).then(source => {
			const width = source instanceof ImageBitmap ? source.width : source.naturalWidth;
			const height = source instanceof ImageBitmap ? source.height : source.naturalHeight;
			const texture = createTexture(source, width, height, Math.floor(Math.log2(Math.max(width, height))) + 1);
			if (source instanceof ImageBitmap) source.close();
			buildMips(texture);
			return texture;
		});
		photos.set(url, photo);
		return photo;
	};
	const showPhoto = async (item: Item) => {
		const texture = await loadPhoto(item.element as HTMLImageElement);
		if (!signal.aborted) setTexture(item, texture);
	};
	for (const item of items) {
		if (item.kind !== 'image') continue;
		const image = item.element as HTMLImageElement;
		// A failed photo stays an <img>. `load` fires again when a resize picks another file.
		const show = () => void showPhoto(item).catch(() => {});
		image.addEventListener('load', show, { signal });
		if (image.complete && image.naturalWidth) show();
	}

	// SECTION • Sizes
	const resize = new ResizeObserver(entries => {
		for (const { target } of entries) {
			if (target === canvas) {
				ratio = Math.min(window.devicePixelRatio || 1, MAX_RATIO);
				canvas.width = Math.round(canvas.clientWidth * ratio);
				canvas.height = Math.round(canvas.clientHeight * ratio);
				dirty = true;
			}
			for (const item of items)
				if (item.kind !== 'image' && (target === canvas || target === item.element)) item.stale = true;
		}
	});
	resize.observe(canvas);
	for (const item of items) if (item.kind !== 'image') resize.observe(item.element);

	// SECTION • Frame loop
	const layerData = new Float32Array(LAYER_FLOATS);
	const previousData = new Float32Array(itemData.length);
	let bulge = 0;
	let bulgeSpeed = 0;
	let lastScroll = scroller.scrollTop;

	const stepBulge = () => {
		const elapsed = frameStep();
		const scroll = scroller.scrollTop;
		const speed = elapsed ? Math.abs(scroll - lastScroll) / elapsed : 0;
		lastScroll = scroll;

		const target = Math.min(speed * BULGE_PER_SPEED, MAX_BULGE);
		const step = Math.min(elapsed / 1000, LONGEST_STEP);
		bulgeSpeed += ((target - bulge) * SPRING_STIFFNESS - bulgeSpeed * SPRING_DAMPING) * step;
		bulge += bulgeSpeed * step;
		if (!target && Math.abs(bulge) < AT_REST && Math.abs(bulgeSpeed) < AT_REST) bulge = bulgeSpeed = 0;
	};

	// Writes an element's box, clip and opacity as they are this frame; false when it is off screen
	const measure = (item: Item, index: number, origin: DOMRect) => {
		const box = item.element.getBoundingClientRect();
		const isNear = box.bottom > origin.top - OFF_SCREEN && box.top < origin.bottom + OFF_SCREEN;
		if (!isNear || !box.width || !box.height) return false;

		const x = box.left - origin.left;
		const y = box.top - origin.top;
		let clip = [-NO_CLIP, -NO_CLIP, NO_CLIP, NO_CLIP];
		let opacity = 1;
		let uv = [0, 0, 1, 1];
		let rect = [x + item.offset.x, y + item.offset.y, item.size.width, item.size.height];
		let fill = 0;

		if (item.kind === 'title') {
			clip = [x, y, x + box.width, y + box.height];
			fill = Number.parseFloat(getComputedStyle(item.element).getPropertyValue('--tfw-fill'));
		}
		if (item.kind === 'image') {
			if (getComputedStyle(item.element).visibility === 'hidden') return false;
			rect = [x, y, box.width, box.height];
			uv = coverUv(item.element as HTMLImageElement, box);
			clip = [x, y, x + box.width, y + box.height];
			for (const parent of item.parents) {
				const css = getComputedStyle(parent);
				opacity *= Number(css.opacity);
				if (css.overflow === 'visible') continue;
				const edge = parent.getBoundingClientRect();
				clip = [
					Math.max(clip[0], edge.left - origin.left),
					Math.max(clip[1], edge.top - origin.top),
					Math.min(clip[2], edge.right - origin.left),
					Math.min(clip[3], edge.bottom - origin.top),
				];
			}
			if (!opacity || clip[2] <= clip[0] || clip[3] <= clip[1]) return false;
		}

		const isTitle = item.kind === 'title' ? 1 : 0;
		itemData.set([...rect, ...uv, ...clip, opacity, fill, isTitle, 0], index * FLOATS_PER_ITEM);
		return true;
	};

	const update = () => {
		stepBulge();
		const origin = canvas.getBoundingClientRect();
		if (!origin.width) return;

		// Back to flat before anything is measured
		for (const { element } of items) if (element.style.scale) element.style.scale = element.style.translate = '';

		// One bitmap a frame: measuring a paragraph's lines is the slow part
		const next = items.find(item => item.stale && !isRevealing(item));
		if (next) drawText(next, origin);

		const visible: number[] = [];
		itemData.fill(0);
		for (const [index, item] of items.entries()) {
			if (item.bindGroup && measure(item, index, origin)) visible.push(index);
			if (item.bindGroup && !item.hidden) setHidden(item, true);
			if (bulge && !item.bindGroup && item.element.dataset.revealTrigger) {
				// Still drawn by the browser, so CSS moves it to where the dome would
				const box = item.element.getBoundingClientRect();
				const x = ((box.left + box.width / 2 - origin.left) / origin.width) * 2 - 1;
				const y = ((box.top + box.height / 2 - origin.top) / origin.height) * 2 - 1;
				const dome = domeAt(x, y);
				if (!dome) continue;
				const scale = 1 / (1 - bulge * dome);
				const push = (scale - 1) / 2;
				item.element.style.scale = String(scale);
				item.element.style.translate = `${x * origin.width * push}px ${y * origin.height * push}px`;
			}
		}

		// Nothing moved: leave the last frame up
		const isSame = !dirty && layerData[3] === bulge && itemData.every((value, i) => value === previousData[i]);
		if (isSame) return;
		dirty = false;
		previousData.set(itemData);
		layerData.set([origin.width, origin.height, ratio, bulge, ...accent]);
		device.queue.writeBuffer(layerBuffer, 0, layerData);
		device.queue.writeBuffer(itemBuffer, 0, itemData);

		const encoder = device.createCommandEncoder();
		const pass = encoder.beginRenderPass({
			colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
		});
		pass.setPipeline(pipeline);
		pass.setBindGroup(0, layerGroup);
		for (const index of visible) {
			pass.setBindGroup(1, items[index].bindGroup);
			pass.draw(MESH_VERTICES, 1, 0, index);
		}
		pass.end();
		device.queue.submit([encoder.finish()]);
	};
	// After Lenis, the scrubs and the tweens, so it draws this frame's positions
	gsap.ticker.add(update);

	// SECTION • Clean-up: the HTML shows again
	const destroy = () => {
		gsap.ticker.remove(update);
		resize.disconnect();
		for (const item of items) {
			setHidden(item, false);
			item.element.style.scale = item.element.style.translate = '';
			if (item.kind !== 'image') item.texture?.destroy();
		}
		for (const photo of photos.values())
			void photo.then(
				texture => texture.destroy(),
				() => {}
			);
		layerBuffer.destroy();
		itemBuffer.destroy();
		context.unconfigure();
		textRaster.canvas.remove();
		titleRaster.canvas.remove();
	};
	signal.addEventListener('abort', destroy, { once: true });
	void device.lost.then(() => {
		if (!signal.aborted) destroy();
	});
}
