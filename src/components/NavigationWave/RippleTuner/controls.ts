// Imports
// ------------
import type { RippleSettings } from '../ripple';

// Types
// ------------
// One slider. `min`, `max` and `step` are in the units the panel shows; `show` and `store`
// convert between those and the saved value where the two differ.
export interface RippleControl {
	key: Exclude<keyof RippleSettings, 'ease'>;
	label: string;
	hint: string;
	min: number;
	max: number;
	step: number;
	unit?: string;
	show?: (stored: number) => number;
	store?: (shown: number) => number;
}

export interface RippleGroup {
	title: string;
	note: string;
	isOpen: boolean;
	// The group that also holds the easing select
	hasEase?: boolean;
	controls: RippleControl[];
}

// Helpers
// ------------
const round = (value: number) => Math.round(value * 100) / 100;

// Constants
// ------------
// Every setting of the page ripple, grouped by what it changes on screen, in panel order
export const rippleGroups: RippleGroup[] = [
	{
		title: 'Timing',
		note: 'When the wave sets off, and how it travels.',
		isOpen: true,
		hasEase: true,
		controls: [
			{
				key: 'start',
				label: 'Wait',
				hint: 'How long the old page holds still before the wave sets off.',
				min: 0,
				max: 1.5,
				step: 0.05,
				unit: 's',
			},
			{
				// Saved as a speed (1 ÷ seconds), shown as the seconds it takes
				key: 'speed',
				label: 'Length',
				hint: 'How long the wave takes to cross the screen.',
				min: 0.35,
				max: 5,
				step: 0.05,
				unit: 's',
				show: speed => round(1 / speed),
				store: seconds => 1 / seconds,
			},
		],
	},
	{
		title: 'Start point',
		note: 'Where on screen the wave grows from.',
		isOpen: true,
		controls: [
			{
				key: 'originX',
				label: 'Across',
				hint: '0 is the left edge, 100 the right.',
				min: 0,
				max: 100,
				step: 1,
				unit: '%',
			},
			{
				key: 'originY',
				label: 'Up',
				hint: '0 is the bottom edge, 100 the top.',
				min: 0,
				max: 100,
				step: 1,
				unit: '%',
			},
		],
	},
	{
		title: 'Ring',
		note: 'The moving edge where the new page takes over from the old one.',
		isOpen: true,
		controls: [
			{
				key: 'width',
				label: 'Thickness',
				hint: 'Scales the whole wave: its soft edge and its bend together.',
				min: 0.1,
				max: 3,
				step: 0.05,
			},
			{
				key: 'softness',
				label: 'Edge softness',
				hint: 'Low is a crisp line between the pages; high blends them over a wide band.',
				min: 0.1,
				max: 3,
				step: 0.05,
			},
		],
	},
	{
		title: 'Bend',
		note: 'How the wave pushes the picture as it passes. This also shapes the pinch before it opens.',
		isOpen: true,
		controls: [
			{
				key: 'bend',
				label: 'Amount',
				hint: 'How far the picture is pushed. 0 is no bend at all.',
				min: 0,
				max: 6,
				step: 0.05,
			},
			{
				key: 'lensWidth',
				label: 'Reach',
				hint: 'How far either side of the ring the bend spreads.',
				min: 0.1,
				max: 3,
				step: 0.05,
			},
			{
				key: 'lensFalloff',
				label: 'Shape',
				hint: 'Low is a gentle swell; high is a flat band with steep sides.',
				min: 0.5,
				max: 4,
				step: 0.05,
			},
			{
				key: 'strength',
				label: 'Overall strength',
				hint: 'Turns the bend and the shadow up or down together.',
				min: 0,
				max: 3,
				step: 0.05,
			},
		],
	},
	{
		title: 'Finish',
		note: 'The colour and shading that ride on the wave.',
		isOpen: true,
		controls: [
			{
				key: 'lensChroma',
				label: 'Colour fringe',
				hint: 'The red and blue split along the bend. 0 is none.',
				min: 0,
				max: 4,
				step: 0.05,
			},
			{
				key: 'lensShadow',
				label: 'Shadow',
				hint: 'The darkening on the ring. 0 is none.',
				min: 0,
				max: 8,
				step: 0.05,
			},
		],
	},
	{
		title: 'Trailing ripples',
		note: 'Extra ripples that follow behind the ring. Off unless Amount is above 0.',
		isOpen: false,
		controls: [
			{
				key: 'rings',
				label: 'Amount',
				hint: 'How strong the extra ripples are. 0 is off.',
				min: 0,
				max: 2,
				step: 0.05,
			},
			{
				key: 'frequency',
				label: 'Spacing',
				hint: 'Higher packs the ripples closer together.',
				min: 1,
				max: 12,
				step: 0.1,
			},
			{
				key: 'decay',
				label: 'Fade',
				hint: 'Higher makes them die away sooner behind the ring.',
				min: 0.5,
				max: 10,
				step: 0.1,
			},
		],
	},
];
