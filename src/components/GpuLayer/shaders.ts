// Imports
// ------------
import { WAVE_WIDTH } from './css';

// Constants
// ------------
// The surface is a grid of cells about this wide (px), fine enough to follow the bulge
const CELL_SIZE = 40;

// Exports
// ------------
export const cellsAlong = (length: number) => Math.max(1, Math.ceil(length / CELL_SIZE));
export const verticesIn = (columns: number, rows: number) => columns * rows * 6;

// One mesh per painted thing (a box, a line of text, a photo), in CSS px from the panel's top left.
// The panel's surface is a dome seen in perspective: `bulge` of the way from the screen to the viewer at
// its centre, and on the screen at its top, bottom and right. Its left edge is part of the dome too, so it
// bows out over the page. domeAt() in engine.ts is the same dome, for what the browser still draws.
export const LAYER_SHADER = /* wgsl */ `
struct Layer {
	canvas: vec2f,
	ratio: f32,
	bulge: f32,
	home: vec2f, // the panel's top left in the canvas
	size: vec2f, // the panel's size
	leftFall: f32, // how much of the dome is gone by the left edge
	roundness: f32, // the power of its curve: 2 is a parabola
	peak: vec2f, // its highest point, from -1 to 1 across the panel
}

struct Item {
	place: mat3x3f, // from the item's own px to the panel's
	uv: vec4f, // x, y, width, height
	clip: vec4f, // left, top, right, bottom
	round: vec4f, // the nearest rounded clip: left, top, right, bottom
	colour: vec4f, // premultiplied; tints the texture
	border: vec4f, // widths: top, right, bottom, left
	borderColour: vec4f, // premultiplied
	size: vec2f,
	radius: f32,
	roundRadius: f32,
	opacity: f32,
	fill: f32,
	hover: f32,
	isTitle: f32,
	cells: vec2f,
	unfilled: f32, // how bright a title is before its wave reaches it
}

struct Varyings {
	@builtin(position) position: vec4f,
	@location(0) uv: vec2f,
	@location(1) point: vec2f,
	@location(2) local: vec2f,
	@location(3) @interpolate(flat) index: u32,
}

@group(0) @binding(0) var<uniform> layer: Layer;
@group(0) @binding(1) var<storage, read> items: array<Item>;
@group(0) @binding(2) var artSampler: sampler;
@group(1) @binding(0) var art: texture_2d<f32>;

// Room around each item for its smoothed edge
const BLEED = 1.0;
// Keeps shrunken photos as crisp as the browser draws them
const MIP_BIAS = -0.5;
// The titles' CSS gradients: 97deg, with 8% either side of the wave
const WAVE_DIRECTION = vec2f(0.99255, 0.12187);
const WAVE_WIDTH = ${WAVE_WIDTH}.0;
const HOVER_DIMMED = 0.4;

@vertex
fn vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) index: u32) -> Varyings {
	const CORNERS = array(vec2u(0, 0), vec2u(1, 0), vec2u(0, 1), vec2u(0, 1), vec2u(1, 0), vec2u(1, 1));
	let item = items[index];
	let cell = corner / 6u;
	let columns = u32(item.cells.x);
	let along = vec2f(vec2u(cell % columns, cell / columns) + CORNERS[corner % 6u]) / item.cells;
	let local = along * (item.size + 2.0 * BLEED) - BLEED;
	let placed = item.place * vec3f(local, 1.0);
	let point = placed.xy / placed.z;

	let fromCentre = point / layer.size * 2.0 - 1.0;
	let isPast = fromCentre > layer.peak;
	let fromPeak = abs(fromCentre - layer.peak) / select(1.0 + layer.peak, 1.0 - layer.peak, isPast);
	let fall = vec2f(select(layer.leftFall, 1.0, isPast.x), 1.0);
	let dome = max(vec2f(0.0), 1.0 - fall * pow(fromPeak, vec2f(layer.roundness)));
	// The GPU divides by w (the distance to the viewer), which is what makes near parts bigger
	let w = 1.0 - layer.bulge * dome.x * dome.y;
	let centre = layer.home + layer.size * 0.5;
	let onScreen = (fromCentre * layer.size * 0.5 + w * centre) * 2.0 / layer.canvas;

	var out: Varyings;
	out.position = vec4f(onScreen.x - w, w - onScreen.y, 0.0, w);
	out.uv = item.uv.xy + local / item.size * item.uv.zw;
	out.point = point;
	out.local = local;
	out.index = index;
	return out;
}

// How far (px) a point is inside a rounded box; negative outside
fn insideOf(point: vec2f, edges: vec4f, radius: f32) -> f32 {
	let extent = (edges.zw - edges.xy) * 0.5;
	let corner = abs(point - (edges.xy + edges.zw) * 0.5) - extent + radius;
	return radius - length(max(corner, vec2f(0.0))) - min(max(corner.x, corner.y), 0.0);
}

fn coverage(inside: f32) -> f32 {
	return saturate(inside * layer.ratio + 0.5);
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
	let item = items[in.index];
	var colour = textureSampleBias(art, artSampler, in.uv, MIP_BIAS);

	if (item.isTitle > 0.5) {
		let length = dot(item.size, WAVE_DIRECTION);
		let along = (dot(in.local - item.size * 0.5, WAVE_DIRECTION) / length + 0.5) * 100.0;
		var wave = mix(vec4f(1.0), item.colour, saturate((along - item.fill + WAVE_WIDTH) / WAVE_WIDTH));
		wave = mix(wave, vec4f(item.unfilled), saturate((along - item.fill) / WAVE_WIDTH));
		let lit = saturate((along - item.hover + WAVE_WIDTH) / (2.0 * WAVE_WIDTH));
		colour = wave * colour.a * mix(HOVER_DIMMED, 1.0, lit);
	} else {
		colour *= item.colour;
	}

	if (any(item.border > vec4f(0.0))) {
		let inner = vec4f(item.border.wx, item.size - item.border.yz);
		let edge = 1.0 - coverage(insideOf(in.local, inner, max(0.0, item.radius - item.border.x)));
		colour = item.borderColour * edge + colour * (1.0 - item.borderColour.a * edge);
	}

	// Clipped on the flat page, so an overflow: hidden edge bulges with what it clips
	let own = coverage(insideOf(in.local, vec4f(0.0, 0.0, item.size), item.radius));
	let clipped = coverage(insideOf(in.point, item.clip, 0.0));
	let rounded = coverage(insideOf(in.point, item.round, item.roundRadius));
	return colour * item.opacity * min(own, min(clipped, rounded));
}
`;

// Halves a texture into its next mip level (WebGPU has no generateMipmap)
export const MIP_SHADER = /* wgsl */ `
struct Varyings {
	@builtin(position) position: vec4f,
	@location(0) uv: vec2f,
}

@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;

@vertex
fn vertex(@builtin(vertex_index) corner: u32) -> Varyings {
	let uv = vec2f(f32((corner << 1u) & 2u), f32(corner & 2u));
	return Varyings(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
	return textureSampleLevel(source, sourceSampler, in.uv, 0.0);
}
`;
