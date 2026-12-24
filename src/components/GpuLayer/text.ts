// Helpers
// ------------
const ownTextNodes = (element: Element) =>
	Array.from(element.childNodes).filter((node): node is Text => node instanceof Text && Boolean(node.data.trim()));

// A word's box on each line it sits on: nearly always one, but a hyphenated word can wrap.
// `apart` places every letter by itself, for spacing a canvas can't do (such as tabular figures).
function* wordRuns(node: Text, apart: boolean) {
	const range = document.createRange();
	for (const match of node.data.matchAll(/\S+/g)) {
		const end = match.index + match[0].length;
		range.setStart(node, match.index);
		range.setEnd(node, end);
		if (!apart && range.getClientRects().length === 1) {
			yield { text: match[0], box: range.getBoundingClientRect(), index: match.index };
			continue;
		}
		let run: { text: string; box: DOMRect; index: number } | undefined;
		for (let index = match.index; index < end; index++) {
			range.setStart(node, index);
			range.setEnd(node, index + 1);
			const box = range.getBoundingClientRect();
			if (run && !apart && Math.abs(run.box.top - box.top) < 1) run.text += node.data[index];
			else {
				if (run) yield run;
				run = { text: node.data[index], box, index };
			}
		}
		if (run) yield run;
	}
}

// Exports
// ------------
export const isChromium = 'userAgentData' in navigator;

export const hasOwnText = (element: Element) => ownTextNodes(element).length > 0;

// Sizes a canvas to cover `bounds` (viewport px, on whole device pixels), ready to paint in CSS px
export function prepareRaster(context: CanvasRenderingContext2D, bounds: DOMRect, ratio: number) {
	context.canvas.width = Math.round(bounds.width * ratio);
	context.canvas.height = Math.round(bounds.height * ratio);
	context.setTransform(ratio, 0, 0, ratio, 0, 0);
	context.fillStyle = '#fff';
}

// Paints an element's own text in white, for the shader to colour. Each word goes exactly where the browser
// laid it out. Baselines land on whole screen pixels from `anchorTop`, as the browser's do.
export function paintText(context: CanvasRenderingContext2D, element: Element, bounds: DOMRect, anchorTop: number) {
	const css = getComputedStyle(element);
	const scale = window.devicePixelRatio;
	const setFont = (size: number) => {
		context.font = `${css.fontStyle} ${css.fontWeight} ${size}px ${css.fontFamily}`;
	};
	const size = Number.parseFloat(css.fontSize);
	// Measured at the size it has on screen: browsers round it there
	setFont(size * scale);
	const ascent = Math.round(context.measureText('x').fontBoundingBoxAscent);
	setFont(size);
	context.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
	const cased = (text: string) => (css.textTransform === 'uppercase' ? text.toUpperCase() : text);
	for (const node of ownTextNodes(element)) {
		let line = { top: Number.NaN, left: 0, index: 0 };
		for (const { text, box, index } of wordRuns(node, css.fontVariantNumeric !== 'normal')) {
			const baseline = Math.round((box.top - anchorTop) * scale + ascent) / scale + anchorTop - bounds.top;
			if (box.top !== line.top) line = { top: box.top, left: box.left, index };
			// Safari reports a word's left rounded down to a whole pixel, which would leave uneven gaps.
			// Measuring from the start of the line puts the fraction back. Chrome's is already exact.
			const measured = isChromium
				? box.left
				: line.left + context.measureText(cased(node.data.slice(line.index, index))).width;
			const left = Math.abs(measured - box.left) < 1 ? measured : box.left;
			context.fillText(cased(text), left - bounds.left, baseline);
		}
	}
}

export function paintIcon(context: CanvasRenderingContext2D, icon: Element, bounds: DOMRect) {
	for (const path of icon.querySelectorAll<SVGPathElement>('path')) {
		const matrix = path.getScreenCTM();
		if (!matrix) continue;
		context.save();
		context.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e - bounds.left, matrix.f - bounds.top);
		context.fillStyle = getComputedStyle(path).fill;
		context.fill(new Path2D(path.getAttribute('d') ?? ''));
		context.restore();
	}
}

// The boxes behind an element's selected text
export function* selectedBoxes(element: Element, selection: Selection) {
	const selected = selection.getRangeAt(0);
	const range = document.createRange();
	for (const node of ownTextNodes(element)) {
		if (!selected.intersectsNode(node)) continue;
		range.setStart(node, node === selected.startContainer ? selected.startOffset : 0);
		range.setEnd(node, node === selected.endContainer ? selected.endOffset : node.length);
		// As tall as the line, so there are no gaps between them
		for (const box of range.getClientRects()) {
			const gap = Math.max(0, (Number.parseFloat(getComputedStyle(element).lineHeight) || 0) - box.height);
			yield new DOMRect(box.left, box.top - gap / 2, box.width, box.height + gap);
		}
	}
}
