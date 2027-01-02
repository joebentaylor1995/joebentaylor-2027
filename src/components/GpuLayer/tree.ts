// Imports
// ------------
import { px } from './css';
import { hasOwnText } from './text';

// Types
// ------------
export interface LayerNode {
	element: HTMLElement;
	// Live: reads this frame's value, animations and hover included
	css: CSSStyleDeclaration;
	pseudo: '' | '::before' | '::after';
	// text, title and icon are painted into a bitmap; so is a vector (an .svg file), to stay sharp
	art: 'text' | 'title' | 'icon' | 'vector' | 'photo' | 'canvas' | 'video' | null;
	hasBox: boolean;
	border: number[];
	clips: boolean;
	// The nearest element with a transform (or the root), which the browser lines text up from
	anchor: Element;
	isMoved: boolean;
	isTurned: boolean;
	isMirrored: boolean;
	isLighten: boolean;
	// Has a clip-path: inset() that may be moving
	isCut: boolean;
	// The styles of a reveal that sweeps a wave of light through this text, while it runs
	wave: CSSStyleDeclaration | null;
	// Its videos swap stacking order as they crossfade
	hasVideos: boolean;
	level: number;
	children: LayerNode[];
	picture: {
		texture: GPUTexture | null;
		bindGroup: GPUBindGroup | null;
		// A bitmap's box: its offset from the element's own corner, and its size (CSS px)
		offset: { x: number; y: number };
		size: { width: number; height: number };
		isStale: boolean;
		// The moment of a video that was last copied
		time: number;
	};
}

// Helpers
// ------------
const artOf = (element: Element, css: CSSStyleDeclaration): LayerNode['art'] => {
	if (element instanceof HTMLImageElement) return /\.svg(\?|$)/.test(element.src) ? 'vector' : 'photo';
	if (element instanceof HTMLCanvasElement) return 'canvas';
	if (element instanceof HTMLVideoElement) return 'video';
	if (element instanceof SVGSVGElement) return 'icon';
	if (!hasOwnText(element)) return null;
	return css.backgroundClip === 'text' ? 'title' : 'text';
};

// CSS's painting order among siblings: below, in the flow, positioned, then above
export const levelOf = (css: CSSStyleDeclaration) => {
	const level = Number(css.zIndex) || 0;
	if (level) return level;
	return css.position === 'static' && css.transform === 'none' && css.opacity === '1' ? 0 : 0.5;
};

const createNode = (element: HTMLElement, pseudo: LayerNode['pseudo']): LayerNode => {
	const node: LayerNode = {
		element,
		css: getComputedStyle(element, pseudo || null),
		pseudo,
		art: null,
		hasBox: false,
		border: [],
		clips: false,
		anchor: element,
		isMoved: false,
		isTurned: false,
		isMirrored: false,
		isLighten: false,
		isCut: false,
		wave: null,
		hasVideos: false,
		level: 0,
		children: [],
		picture: {
			texture: null,
			bindGroup: null,
			offset: { x: 0, y: 0 },
			size: { width: 0, height: 0 },
			isStale: false,
			time: -1,
		},
	};
	node.art = pseudo ? null : artOf(element, node.css);
	node.picture.isStale = isBitmap(node);
	return node;
};

// Exports
// ------------
// Content only the browser can draw (a YouTube player, say). It keeps showing, over the canvas.
export const LIVE = '[data-gpu-live]';

// A word that a reveal slides into place
export const isWord = (element: HTMLElement) => 'revealWord' in element.dataset;

export const isBitmap = ({ art }: LayerNode) => art === 'text' || art === 'title' || art === 'icon' || art === 'vector';

// Reads which elements paint something, and what about them never changes from frame to frame.
// `known` carries nodes (and their textures) over from the last read, unless their text came or went.
export function readTree(root: HTMLElement, known: Map<Element, LayerNode>) {
	const nodes = new Map<Element, LayerNode>();

	const inspect = (node: LayerNode) => {
		const { css } = node;
		const { a, b, is2D } = new DOMMatrixReadOnly(css.transform);
		node.border = [css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth].map(px);
		node.hasBox =
			(css.backgroundImage !== 'none' && node.art !== 'title') ||
			css.boxShadow !== 'none' ||
			css.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
			node.border.some(Boolean);
		node.clips = css.overflowX !== 'visible' && !node.art;
		node.isMoved = css.transform !== 'none';
		node.isTurned = !is2D || Math.abs(b) > 1e-4;
		node.isMirrored = a < 0;
		node.isLighten = css.mixBlendMode === 'lighten';
		node.isCut = css.clipPath !== 'none';
		node.level = levelOf(css);
		return node;
	};

	const readPseudo = (element: HTMLElement, pseudo: '::before' | '::after') => {
		const node = createNode(element, pseudo);
		if (node.css.content === 'none' || node.css.content === 'normal' || node.css.display === 'none') return [];
		return inspect(node).hasBox ? [node] : [];
	};

	const read = (element: HTMLElement, anchor: Element, wave: LayerNode['wave']): LayerNode[] => {
		// What the browser draws, and text for screen readers only
		if (element.matches(LIVE)) return [];
		if (element.offsetWidth <= 1 && getComputedStyle(element).clipPath !== 'none') return [];
		// Splitting text into lines moves it into child elements: a node kept from before would go on
		// drawing the whole text over them
		const last = known.get(element);
		const isSame = last && Boolean(last.art) === Boolean(artOf(element, last.css));
		const node = inspect(isSame ? last : createNode(element, ''));
		node.wave = element.dataset.revealVariant === 'wave' ? node.css : wave;
		node.anchor = node.isMoved && !isWord(element) ? element : anchor;
		const inner = node.art === 'icon' ? [] : (Array.from(element.children) as HTMLElement[]);
		node.children = [
			...readPseudo(element, '::before'),
			...inner.flatMap(child => read(child, node.anchor, node.wave)),
			...readPseudo(element, '::after'),
		].sort((one, other) => one.level - other.level);
		node.hasVideos = node.children.some(({ art }) => art === 'video');
		if (!node.art && !node.hasBox && !node.children.length) return [];
		nodes.set(element, node);
		return [node];
	};

	const [tree] = read(root, root, null);
	return { tree, nodes };
}
