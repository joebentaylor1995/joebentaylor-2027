// Imports
// ------------
import { decodePhoto } from '@utils/webgl';
import { coverUv, toGradient } from './css';
import { MIP_SHADER } from './shaders';
import { isChromium, paintIcon, paintText, prepareRaster } from './text';
import { isWord, type LayerNode } from './tree';

// Constants
// ------------
const TEXTURE_FORMAT = 'rgba8unorm';
// Room for glyphs that overhang their line box, as a share of the font size
const TEXT_PAD = 0.3;

// Types
// ------------
// NOTE • TypeScript's DOM types have WebGPU's interfaces but not this global yet
declare const GPUTextureUsage: Record<'TEXTURE_BINDING' | 'COPY_DST' | 'RENDER_ATTACHMENT', number>;

// Exports
// ------------
// Turns what the page shows (text, photos, videos, live canvases, gradients) into textures
export function createPictures(
	device: GPUDevice,
	artLayout: GPUBindGroupLayout,
	sampler: GPUSampler,
	canvas: HTMLCanvasElement,
	onChange: () => void,
	signal: AbortSignal
) {
	const bind = (texture: GPUTexture) =>
		device.createBindGroup({ layout: artLayout, entries: [{ binding: 0, resource: texture.createView() }] });

	const createTexture = (width: number, height: number, mipLevelCount = 1) =>
		device.createTexture({
			size: [width, height],
			format: TEXTURE_FORMAT,
			mipLevelCount,
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
		});

	// Copies a picture into the node's texture, making a new one only when the size changes
	const copy = ({ picture }: LayerNode, source: GPUCopyExternalImageSource, width: number, height: number) => {
		if (!width || !height) return;
		if (picture.texture?.width !== width || picture.texture.height !== height) {
			picture.texture?.destroy();
			picture.texture = createTexture(width, height);
			picture.bindGroup = bind(picture.texture);
		}
		device.queue.copyExternalImageToTexture({ source }, { texture: picture.texture, premultipliedAlpha: true }, [
			width,
			height,
		]);
		onChange();
	};

	// SECTION • Text and icons
	// In the page (unseen) so its text takes font smoothing from CSS. macOS thickens canvas text
	// unless told not to. Chrome doesn't thicken the panel's own text; Safari does.
	const createRaster = (willReadFrequently: boolean) => {
		const raster = document.createElement('canvas');
		raster.hidden = true;
		if (isChromium) raster.style.setProperty('-webkit-font-smoothing', 'antialiased');
		canvas.after(raster);
		const context = raster.getContext('2d', { willReadFrequently });
		if (!context) throw new Error('No 2D canvas for text');
		return context;
	};
	// Chrome draws the page's text from CPU glyphs, but very large letters as GPU shapes. The flag
	// picks the same route for each, or the strokes come out a hair different.
	const smallRaster = createRaster(true);
	const largeRaster = createRaster(false);

	// Paints a node's bitmap, snapped to the page's own pixels so it is as sharp as the HTML
	const paintBitmap = (node: LayerNode, page: DOMRect, ratio: number) => {
		const { element, art, css, picture } = node;
		if (art === 'vector' && !(element as HTMLImageElement).complete) return;
		picture.isStale = false;
		const box = element.getBoundingClientRect();
		if (!box.width || !box.height) return;

		// A word still sliding in is painted for where it comes to rest
		const slide = new DOMMatrixReadOnly(isWord(element) ? css.transform : 'none');
		const origin = { left: page.left + slide.e, top: page.top + slide.f };
		const pad = art === 'text' ? Number.parseFloat(css.fontSize) * TEXT_PAD : 0;
		const left = Math.floor((box.left - origin.left - pad) * ratio) / ratio;
		const top = Math.floor((box.top - origin.top - pad) * ratio) / ratio;
		const width = Math.ceil((box.right - origin.left + pad) * ratio) / ratio - left;
		const height = Math.ceil((box.bottom - origin.top + pad) * ratio) / ratio - top;
		const bounds = new DOMRect(left + origin.left, top + origin.top, width, height);
		picture.offset = { x: bounds.left - box.left, y: bounds.top - box.top };
		picture.size = { width, height };

		const raster = art === 'title' ? largeRaster : smallRaster;
		prepareRaster(raster, bounds, ratio);
		if (art === 'icon') paintIcon(raster, element, bounds);
		else if (art === 'vector') {
			const image = element as HTMLImageElement;
			const [x, y, shownWidth, shownHeight] =
				css.objectFit === 'cover' ? coverUv(css, box, image.naturalWidth, image.naturalHeight) : [0, 0, 1, 1];
			const [fullWidth, fullHeight] = [width / shownWidth, height / shownHeight];
			raster.drawImage(image, -x * fullWidth, -y * fullHeight, fullWidth, fullHeight);
		} else {
			const anchor = node.anchor.getBoundingClientRect().top - page.top;
			paintText(
				raster,
				element,
				bounds,
				origin.top + Math.round(anchor * window.devicePixelRatio) / window.devicePixelRatio
			);
		}
		copy(node, raster.canvas, raster.canvas.width, raster.canvas.height);
	};

	// SECTION • Photos
	const mipModule = device.createShaderModule({ code: MIP_SHADER });
	const mipPipeline = device.createRenderPipeline({
		layout: 'auto',
		vertex: { module: mipModule },
		fragment: { module: mipModule, targets: [{ format: TEXTURE_FORMAT }] },
	});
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
	const photos = new Map<string, Promise<GPUBindGroup | null>>();
	const shared: GPUTexture[] = [];
	const loadPhoto = (element: HTMLImageElement) => {
		const url = element.currentSrc || element.src;
		const known = photos.get(url);
		if (known) return known;
		// Big enough to cover the canvas whichever way up a phone is held
		const photo = decodePhoto(element, Math.max(canvas.width, canvas.height))
			.then(source => {
				if (signal.aborted) return null;
				const { width, height } = source;
				const texture = createTexture(width, height, Math.floor(Math.log2(Math.max(width, height))) + 1);
				device.queue.copyExternalImageToTexture({ source }, { texture, premultipliedAlpha: true }, [
					width,
					height,
				]);
				source.close();
				buildMips(texture);
				shared.push(texture);
				return bind(texture);
			})
			.catch(error => {
				console.warn('GpuLayer: a photo could not be drawn', error);
				return null;
			});
		photos.set(url, photo);
		return photo;
	};
	const showPhoto = async ({ element, picture }: LayerNode) => {
		const group = await loadPhoto(element as HTMLImageElement);
		if (signal.aborted) return;
		picture.bindGroup = group;
		onChange();
	};

	// SECTION • Boxes
	const white = createTexture(1, 1);
	device.queue.writeTexture({ texture: white }, new Uint8Array([255, 255, 255, 255]), {}, [1, 1]);
	shared.push(white);
	const plain = bind(white);

	const gradients = new Map<string, GPUBindGroup | null>();
	const gradientFor = (value: string, height: number) => {
		const key = value.includes('px') ? `${value} ${Math.round(height)}` : value;
		const known = gradients.get(key);
		if (known !== undefined) return known;
		const gradient = toGradient(value, height);
		if (!gradient) {
			gradients.set(key, null);
			return null;
		}
		const texture = createTexture(1, gradient.steps);
		device.queue.writeTexture({ texture }, gradient.pixels, { bytesPerRow: 4 }, [1, gradient.steps]);
		shared.push(texture);
		const group = bind(texture);
		gradients.set(key, group);
		return group;
	};

	return {
		plain,
		gradientFor,
		paintBitmap,
		showPhoto,
		copyCanvas: (node: LayerNode) => {
			const { width, height } = node.element as HTMLCanvasElement;
			copy(node, node.element as HTMLCanvasElement, width, height);
		},
		copyVideo: (node: LayerNode) => {
			const video = node.element as HTMLVideoElement;
			if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.currentTime === node.picture.time)
				return;
			try {
				copy(node, video, video.videoWidth, video.videoHeight);
				node.picture.time = video.currentTime;
			} catch (error) {
				// The browser has no frame to hand just now: keep the last one, and try again next frame
				if (!(error instanceof DOMException && error.name === 'OperationError')) throw error;
			}
		},
		destroy: () => {
			for (const texture of shared) texture.destroy();
			smallRaster.canvas.remove();
			largeRaster.canvas.remove();
		},
	};
}
