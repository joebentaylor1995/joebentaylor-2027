// Helpers
// ------------
// A word's box on each line it sits on: nearly always one, but a hyphenated word can wrap
function* wordRuns(node: Text) {
	const range = document.createRange();
	for (const match of node.data.matchAll(/\S+/g)) {
		const end = match.index + match[0].length;
		range.setStart(node, match.index);
		range.setEnd(node, end);
		if (range.getClientRects().length === 1) {
			yield { text: match[0], box: range.getBoundingClientRect() };
			continue;
		}
		let run: { text: string; box: DOMRect } | undefined;
		for (let index = match.index; index < end; index++) {
			range.setStart(node, index);
			range.setEnd(node, index + 1);
			const box = range.getBoundingClientRect();
			if (run && Math.abs(run.box.top - box.top) < 1) run.text += node.data[index];
			else {
				if (run) yield run;
				run = { text: node.data[index], box };
			}
		}
		if (run) yield run;
	}
}

// Exports
// ------------
// Paints an element's text and icons into a canvas that covers `bounds` (viewport px, on whole
// device pixels). Each word goes exactly where the browser laid it out. Baselines land on whole
// CSS px, as they do in the page.
export function paintText(context: CanvasRenderingContext2D, element: HTMLElement, bounds: DOMRect, ratio: number) {
	context.canvas.width = Math.round(bounds.width * ratio);
	context.canvas.height = Math.round(bounds.height * ratio);
	context.setTransform(ratio, 0, 0, ratio, 0, 0);

	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		const parent = node.parentElement;
		if (!parent || !node.data.trim() || parent.closest('svg')) continue;
		const css = getComputedStyle(parent);
		context.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
		context.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
		context.fillStyle = css.color;
		const ascent = Math.round(context.measureText('x').fontBoundingBoxAscent);
		for (const { text, box } of wordRuns(node)) {
			const baseline = Math.round(box.top + ascent) - bounds.top;
			const cased = css.textTransform === 'uppercase' ? text.toUpperCase() : text;
			context.fillText(cased, box.left - bounds.left, baseline);
		}
	}

	for (const path of element.querySelectorAll<SVGPathElement>('svg path')) {
		const matrix = path.getScreenCTM();
		if (!matrix) continue;
		context.save();
		context.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e - bounds.left, matrix.f - bounds.top);
		context.fillStyle = getComputedStyle(path).fill;
		context.fill(new Path2D(path.getAttribute('d') ?? ''));
		context.restore();
	}
}
