// Types
// ------------
export type Colour = [red: number, green: number, blue: number, alpha: number];

// Constants
// ------------
// How finely a gradient is stored; the GPU blends between the steps
const GRADIENT_STEPS = 512;
const COLOUR = /^(?:rgba?|color)\([^)]*\)/;

// Colours
// ------------
const colours = new Map<string, Colour>();
let swatch: CanvasRenderingContext2D | null = null;

// Any CSS colour as 0-1 numbers with the alpha multiplied in, which is how the layer blends.
// A canvas reads it, whatever way it is written.
export const toColour = (value: string): Colour => {
	const known = colours.get(value);
	if (known) return known;
	swatch ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
	if (!swatch) return [0, 0, 0, 0];
	swatch.clearRect(0, 0, 1, 1);
	swatch.fillStyle = value;
	swatch.fillRect(0, 0, 1, 1);
	const [red, green, blue, opacity] = swatch.getImageData(0, 0, 1, 1).data;
	const alpha = opacity / 255;
	const colour: Colour = [(red / 255) * alpha, (green / 255) * alpha, (blue / 255) * alpha, alpha];
	colours.set(value, colour);
	return colour;
};

// Boxes
// ------------
export const px = (value: string) => Number.parseFloat(value) || 0;

export const toRadius = (value: string, width: number, height: number) => {
	const radius = value.includes('%') ? (px(value) / 100) * width : px(value);
	return Math.min(radius, width / 2, height / 2);
};

// What a clip-path: inset() leaves showing of a box, or null if it isn't one. Halfway through a transition
// the browser writes its lengths as calc(50% - 3px).
export const toInset = (value: string, width: number, height: number) => {
	const [, sides, round = ''] = value.match(/^inset\((.*?)(?: round (.*))?\)$/) ?? [];
	if (!sides) return null;
	const parts = sides.match(/calc\([^)]*\)|\S+/g) ?? [];
	const toLength = (part: string, whole: number) =>
		Array.from(part.matchAll(/(-?)\s*([\d.]+)(%|px)/g)).reduce(
			(sum, [, sign, size, unit]) => sum + Number(`${sign}${size}`) * (unit === '%' ? whole / 100 : 1),
			0
		);
	const [top = '', right = top, bottom = top, left = right] = parts;
	const inset = {
		top: toLength(top, height),
		right: toLength(right, width),
		bottom: toLength(bottom, height),
		left: toLength(left, width),
	};
	const radius = toRadius(round, width - inset.left - inset.right, height - inset.top - inset.bottom);
	return { ...inset, radius: Math.max(0, radius) };
};

// A solid copy of the text, straight above or below it: how far down it is, and its colour
// shortcut: blurred or sideways text shadows aren't drawn, add them when the panel has one
export const toTextCopy = (shadow: string) => {
	const [, colour, drop] = shadow.match(/^((?:rgba?|color)\([^)]*\)) 0px (-?[\d.]+)px 0px$/) ?? [];
	return colour ? { colour, drop: Number(drop) } : null;
};

// Where an object-fit: cover picture sits in its box, as the part of the texture that shows
export const coverUv = (css: CSSStyleDeclaration, box: DOMRect, width: number, height: number) => {
	const scale = Math.max(box.width / width, box.height / height);
	const shownWidth = box.width / (width * scale);
	const shownHeight = box.height / (height * scale);
	const [x, y] = css.objectPosition.split(' ').map(part => px(part) / 100);
	return [(1 - shownWidth) * x, (1 - shownHeight) * y, shownWidth, shownHeight];
};

// The rings of a box-shadow made only of spread, such as `0 0 0 4px`
// shortcut: blurred or offset shadows aren't drawn, add them when the panel has one
export const toRings = (shadow: string) =>
	Array.from(shadow.matchAll(/((?:rgba?|color)\([^)]*\)) 0px 0px 0px ([\d.]+)px/g), ([, colour, spread]) => ({
		colour,
		spread: Number(spread),
	}));

// Gradients
// ------------
// How far the titles' wave has got, read from their CSS gradient: white, an accent if there is one, then dim.
// The dim part starts WAVE_WIDTH after the wave.
export const WAVE_WIDTH = 8;
export const toWave = (gradient: string) => {
	const stops = Array.from(gradient.matchAll(/((?:rgba?|color)\([^)]*\)) (-?[\d.]+)%/g), ([, colour, at]) => ({
		colour,
		at: Number(at),
	}));
	const dim = stops.at(-1)?.colour;
	// Some gradients repeat the dim colour at 100%: the wave ends where it first shows
	const end = stops.findIndex(({ colour }) => colour === dim);
	if (!dim || end < 1) return null;
	const before = stops[end - 1].colour;
	return { fill: stops[end].at - WAVE_WIDTH, dim, accent: before === stops[0].colour ? null : before };
};

// CSS blends a gradient in Oklab when any of its colours is written the modern way (a color-mix, say)
const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const toGamma = (value: number) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

const toOklab = ([red, green, blue, alpha]: Colour): Colour => {
	if (!alpha) return [0, 0, 0, 0];
	const [r, g, b] = [red, green, blue].map(value => toLinear(value / alpha));
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s) * alpha,
		(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s) * alpha,
		(0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s) * alpha,
		alpha,
	];
};

const fromOklab = (colour: Colour): Colour => {
	const alpha = colour[3];
	if (!alpha) return [0, 0, 0, 0];
	const [lightness, greenRed, blueYellow] = colour.map(value => value / alpha);
	const l = (lightness + 0.3963377774 * greenRed + 0.2158037573 * blueYellow) ** 3;
	const m = (lightness - 0.1055613458 * greenRed - 0.0638541728 * blueYellow) ** 3;
	const s = (lightness - 0.0894841775 * greenRed - 1.291485548 * blueYellow) ** 3;
	const [red, green, blue] = [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	].map(value => Math.min(1, Math.max(0, toGamma(value))) * alpha);
	return [red, green, blue, alpha];
};

// A stop's position along a gradient `length` px long, from 0 to 1
const toPosition = (value: string, length: number) => {
	const fromEnd = value.match(/calc\(100% - ([\d.]+)px\)/);
	if (fromEnd) return 1 - Number(fromEnd[1]) / length;
	return value.endsWith('%') ? px(value) / 100 : px(value) / length;
};

// A top-to-bottom CSS gradient as a column of pixels, blended the way CSS does (alpha multiplied in)
// shortcut: null for any other direction, add angles when the panel has one
export const toGradient = (value: string, length: number) => {
	const stops = value
		.replace(/^linear-gradient\(/, '')
		.replace(/\)$/, '')
		.split(/,\s*(?![^(]*\))/)
		.map((stop, index, all) => {
			const colour = stop.match(COLOUR)?.[0];
			const position = colour ? stop.slice(colour.length).trim() : '';
			return {
				colour,
				at: position ? toPosition(position, length) : index / (all.length - 1),
			};
		});
	if (stops.some(({ colour }) => !colour)) return null;

	const isModern = stops.some(({ colour }) => /^(color|okl|lab|lch)/.test(colour ?? ''));
	const blended = stops.map(({ colour = '' }) => (isModern ? toOklab(toColour(colour)) : toColour(colour)));
	const pixels = new Uint8Array(GRADIENT_STEPS * 4);
	for (let step = 0; step < GRADIENT_STEPS; step++) {
		const at = (step + 0.5) / GRADIENT_STEPS;
		const next = stops.findIndex(stop => stop.at > at);
		const to = next === -1 ? stops.length - 1 : next;
		const from = next === -1 ? to : Math.max(0, next - 1);
		const span = stops[to].at - stops[from].at;
		const mix = span > 0 ? Math.max(0, (at - stops[from].at) / span) : 0;
		const colour = blended[from].map((value, index) => value + (blended[to][index] - value) * mix) as Colour;
		pixels.set(
			(isModern ? fromOklab(colour) : colour).map(value => Math.round(value * 255)),
			step * 4
		);
	}
	return { pixels, steps: GRADIENT_STEPS };
};
