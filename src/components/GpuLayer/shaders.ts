// Constants
// ------------
// Cells along each side of an element's mesh, so its surface follows the bulge
const CELLS = 24;
export const MESH_VERTICES = CELLS * CELLS * 6;

// Exports
// ------------
// One mesh per HTML element, laid out in CSS px from the canvas's top left. The panel's surface is a
// dome seen in perspective: flat at the panel's edges, and at the centre `bulge` of the way from
// the screen to the viewer. domeAt() in engine.ts is the same dome for elements the browser draws.
export const LAYER_SHADER = /* wgsl */ `
struct Layer {
	size: vec2f,
	ratio: f32,
	bulge: f32,
	accent: vec4f,
}

struct Item {
	rect: vec4f, // x, y, width, height
	uv: vec4f, // x, y, width, height
	clip: vec4f, // left, top, right, bottom
	opacity: f32,
	fill: f32,
	isTitle: f32,
}

struct Varyings {
	@builtin(position) position: vec4f,
	@location(0) uv: vec2f,
	@location(1) point: vec2f,
	@location(2) @interpolate(flat) index: u32,
}

@group(0) @binding(0) var<uniform> layer: Layer;
@group(0) @binding(1) var<storage, read> items: array<Item>;
@group(0) @binding(2) var artSampler: sampler;
@group(1) @binding(0) var art: texture_2d<f32>;

// Room around each element for the smoothed edge
const BLEED = 1.0;
// Keeps shrunken photos as crisp as the browser draws them
const MIP_BIAS = -0.5;
// The title's CSS gradient: 97deg, with 8% either side of the wave
const WAVE_DIRECTION = vec2f(0.99255, 0.12187);
const WAVE_WIDTH = 8.0;
const UNFILLED = 0.2;

@vertex
fn vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) index: u32) -> Varyings {
	const CORNERS = array(vec2u(0, 0), vec2u(1, 0), vec2u(0, 1), vec2u(0, 1), vec2u(1, 0), vec2u(1, 1));
	let item = items[index];
	let cell = corner / 6u;
	let along = vec2f(vec2u(cell % ${CELLS}u, cell / ${CELLS}u) + CORNERS[corner % 6u]) / ${CELLS}.0;
	let offset = along * (item.rect.zw + 2.0 * BLEED) - BLEED;
	let point = item.rect.xy + offset;
	let fromCentre = point / layer.size * 2.0 - 1.0;
	let dome = max(vec2f(0.0), 1.0 - fromCentre * fromCentre);

	var out: Varyings;
	// The GPU divides by w (the distance to the viewer), which is what makes near parts bigger
	out.position = vec4f(fromCentre.x, -fromCentre.y, 0.0, 1.0 - layer.bulge * dome.x * dome.y);
	out.uv = item.uv.xy + offset / item.rect.zw * item.uv.zw;
	out.point = point;
	out.index = index;
	return out;
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
	let item = items[in.index];
	var colour = textureSampleBias(art, artSampler, in.uv, MIP_BIAS);

	if (item.isTitle > 0.5) {
		let size = item.clip.zw - item.clip.xy;
		let length = dot(size, WAVE_DIRECTION);
		let along = (dot(in.point - item.clip.xy - size * 0.5, WAVE_DIRECTION) / length + 0.5) * 100.0;
		var wave = mix(vec4f(1.0), layer.accent, saturate((along - item.fill + WAVE_WIDTH) / WAVE_WIDTH));
		wave = mix(wave, vec4f(UNFILLED), saturate((along - item.fill) / WAVE_WIDTH));
		colour = wave * colour.a;
	}

	// Clipped on the flat page, so an overflow: hidden edge bulges with what it clips
	let inside = min(in.point - item.clip.xy, item.clip.zw - in.point);
	let coverage = saturate(min(inside.x, inside.y) * layer.ratio + 0.5);
	return colour * item.opacity * coverage;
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
