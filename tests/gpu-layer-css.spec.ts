import { expect, test } from '@playwright/test';
import { toInset, toTextCopy, toWave } from '../src/components/GpuLayer/css';

// GpuLayer reads these off computed styles, so each case is written the way a browser reports it
test('a clip-path inset is read in every form the browser writes it', () => {
	const box = [200, 100] as const;

	expect(toInset('none', ...box)).toBeNull();
	expect(toInset('polygon(0 0, 100% 0, 0 100%)', ...box)).toBeNull();
	expect(toInset('inset(10px)', ...box)).toEqual({ top: 10, right: 10, bottom: 10, left: 10, radius: 0 });
	expect(toInset('inset(0px 0px 0px 40%)', ...box)).toEqual({ top: 0, right: 0, bottom: 0, left: 80, radius: 0 });
	expect(toInset('inset(10% 5% round 12px)', ...box)).toEqual({
		top: 10,
		right: 10,
		bottom: 10,
		left: 10,
		radius: 12,
	});
	// Partway through a transition
	expect(toInset('inset(calc(50% - 20px) 0px 0px)', ...box)).toMatchObject({ top: 30, right: 0, left: 0 });
	// Closed: nothing shows, and no negative radius
	expect(toInset('inset(50% round 12px)', ...box)).toMatchObject({ top: 50, left: 100, radius: 0 });
});

test('a text-shadow counts as a copy of the text only when it is solid and straight below', () => {
	expect(toTextCopy('rgb(18, 18, 18) 0px 32px 0px')).toEqual({ colour: 'rgb(18, 18, 18)', drop: 32 });
	expect(toTextCopy('rgb(18, 18, 18) 0px 32px 4px')).toBeNull();
	expect(toTextCopy('none')).toBeNull();
});

test("a title's wave is read from its gradient, however many stops it has", () => {
	const dim = 'color(srgb 1 1 1 / 0.2)';
	const white = 'rgb(255, 255, 255)';
	const accent = 'rgb(22, 83, 255)';

	// The profile's titles: an accent, and the dim colour again at 100%
	expect(
		toWave(`linear-gradient(97deg, ${white} 0%, ${white} 103%, ${accent} 111%, ${dim} 119%, ${dim} 100%)`)
	).toEqual({ fill: 111, dim, accent });
	// The project outro's: white straight to dim
	expect(toWave(`linear-gradient(97deg, ${white} -24%, ${dim} -8%)`)).toEqual({ fill: -16, dim, accent: null });
	expect(toWave('none')).toBeNull();
});
